-- Journey pricing: immutable manager-approved test policy, frozen leg costs,
-- participant-specific entitlements, and custody-measured storage reconciliation.
-- This migration neither collects money nor activates a commercial tariff.
begin;
create table nearby_private.journey_price_versions(
 revision bigint generated always as identity primary key, rules jsonb not null,
 published_by uuid not null references public.profiles(id), published_at timestamptz not null default clock_timestamp()
);
create table nearby_private.journey_entitlements(
 booking_id uuid not null references public.bookings(id), component text not null,
 role text not null check(role in ('rider','owner','carrier','outlet','transport_partner','platform')),
 actor_id uuid not null references public.profiles(id), amount_minor bigint not null check(amount_minor>=0),
 milestone text not null check(milestone in ('origin_release','linehaul_arrival','destination_release','delivery')),
 primary key(booking_id,component,role)
);
create table nearby_private.journey_storage_reviews(
 booking_id uuid primary key references public.bookings(id), reviewed_by uuid not null references public.profiles(id),
 reviewed_at timestamptz not null default clock_timestamp(), snapshot jsonb not null
);
alter table nearby_private.journey_storage_reviews enable row level security;
revoke all on nearby_private.journey_storage_reviews from public,anon,authenticated;
create index journey_entitlements_actor_idx on nearby_private.journey_entitlements(actor_id,role,booking_id);
alter table nearby_private.journey_price_versions enable row level security;
alter table nearby_private.journey_entitlements enable row level security;
revoke all on nearby_private.journey_price_versions,nearby_private.journey_entitlements from public,anon,authenticated;

create function nearby_private.validate_journey_policy(p jsonb)
returns void language plpgsql stable set search_path='' as $$
declare k text; v numeric; region text; hub text;
begin
 if jsonb_typeof(p) is distinct from 'object' or (select count(*) from jsonb_object_keys(p))<>15 then raise sqlstate 'PT400' using message='invalid_journey';end if;
 foreach k in array array['dispatchBase','dispatchKm','dispatchKg','hubHandling','storageNight','linehaulBase','linehaulKm','linehaulKg','platformFee','originNights','destinationNights','riderBps','ownerBps','carrierBps'] loop
  if jsonb_typeof(p->k) is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_journey';end if;
  v:=(p->>k)::numeric;
  if v<>trunc(v) or v<0 or v>10000000 then raise sqlstate 'PT400' using message='invalid_journey';end if;
 end loop;
 if (p->>'originNights')::int>7 or (p->>'destinationNights')::int>7 or (p->>'riderBps')::int+(p->>'ownerBps')::int+(p->>'carrierBps')::int<>10000
 or (p->>'riderBps')::int=0 or (p->>'dispatchBase')::int<100 or (p->>'linehaulBase')::int<100 then raise sqlstate 'PT400' using message='invalid_journey';end if;
 if jsonb_typeof(p->'hubs') is distinct from 'object' or (select count(*) from jsonb_object_keys(p->'hubs')) not between 1 and 40 then raise sqlstate 'PT400' using message='invalid_journey';end if;
 for region,hub in select key,value from jsonb_each_text(p->'hubs') loop
  if nearby_private.network_area_region(hub) is distinct from region or not exists(select 1 from nearby_private.network_anchors where point_id=hub) then raise sqlstate 'PT400' using message='invalid_journey';end if;
 end loop;
end $$;
create function public.nearby_pilot_journey_settings(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); v nearby_private.journey_price_versions%rowtype;
begin
 select * into v from nearby_private.journey_price_versions order by revision desc limit 1;
 return jsonb_build_object('revision',coalesce(v.revision,0),'rules',v.rules,'publishedAt',v.published_at,'pilotOnly',true);
end $$;
create function public.nearby_pilot_journey_publish(p_role text,p_expected_revision bigint,p_rules jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); v nearby_private.journey_price_versions%rowtype;
begin
 perform nearby_private.validate_journey_policy(p_rules);perform pg_advisory_xact_lock(hashtextextended('nearby:journey:publish',0));
 if p_expected_revision is distinct from (select coalesce(max(revision),0) from nearby_private.journey_price_versions) then raise sqlstate 'PT409' using message='tariff_conflict';end if;
 insert into nearby_private.journey_price_versions(rules,published_by) values(p_rules,actor) returning * into v;
 return jsonb_build_object('revision',v.revision,'rules',v.rules,'publishedAt',v.published_at,'pilotOnly',true);
end $$;

-- All monetary values are integer kobo. Hub areas are manager-selected reference
-- anchors, not a claim of exact building or road distance.
create function nearby_private.journey_leg_cost(p jsonb, prefix text, km numeric, kg numeric)
returns bigint language sql immutable set search_path='' as $$
 select (p->>(prefix||'Base'))::bigint+ceil(km*(p->>(prefix||'Km'))::numeric)::bigint+ceil(kg*(p->>(prefix||'Kg'))::numeric)::bigint
$$;
create function nearby_private.journey_offer(p_offer jsonb,p_pickup text,p_dropoff text,p_weight numeric,p_stops jsonb,p_mode text,p_version nearby_private.journey_price_versions)
returns jsonb language plpgsql stable set search_path='' as $$
declare p jsonb:=p_version.rules; a nearby_private.network_anchors%rowtype; b nearby_private.network_anchors%rowtype;
 h nearby_private.network_anchors%rowtype; d nearby_private.network_anchors%rowtype; x numeric;y numeric;u numeric;w numeric;
 first_km numeric; last_km numeric:=0; haul_km numeric:=0; first_cost bigint; last_cost bigint:=0; haul_cost bigint:=0;
 origin_hub bigint:=0; dest_hub bigint:=0; onights int:=0; dnights int:=0; night bigint:=(p->>'storageNight')::bigint;
 os bigint:=0; ds bigint:=0; fee bigint:=(p->>'platformFee')::bigint; total bigint; comp jsonb;
begin
 select * into strict a from nearby_private.network_anchors where point_id=p_pickup;
 select * into strict b from nearby_private.network_anchors where point_id=p_dropoff;
 x:=coalesce((p_stops->'pickup'->>'lng')::numeric,a.lng);y:=coalesce((p_stops->'pickup'->>'lat')::numeric,a.lat);
 u:=coalesce((p_stops->'dropoff'->>'lng')::numeric,b.lng);w:=coalesce((p_stops->'dropoff'->>'lat')::numeric,b.lat);
 if p_mode='direct_delivery' then
  first_km:=nearby_private.network_distance(x,y,u,w);
 else
  select * into h from nearby_private.network_anchors where point_id=p->'hubs'->>nearby_private.network_area_region(p_pickup);
  if not found then raise sqlstate 'PT503' using message='journey_unavailable';end if;
  first_km:=nearby_private.network_distance(x,y,h.lng,h.lat);origin_hub:=(p->>'hubHandling')::bigint;
  onights:=(p->>'originNights')::int;os:=onights*night;
  if p_mode='hub_to_hub' then
   select * into d from nearby_private.network_anchors where point_id=p->'hubs'->>nearby_private.network_area_region(p_dropoff);
   if not found then raise sqlstate 'PT503' using message='journey_unavailable';end if;
   haul_km:=nearby_private.network_distance(h.lng,h.lat,d.lng,d.lat);last_km:=nearby_private.network_distance(d.lng,d.lat,u,w);
   haul_cost:=case when p_offer->>'integrationMode'='manual_portal' then (p_offer->'components'->>'linehaul')::bigint else nearby_private.journey_leg_cost(p,'linehaul',haul_km,p_weight) end;
   dest_hub:=(p->>'hubHandling')::bigint;dnights:=(p->>'destinationNights')::int;ds:=dnights*night;
  else last_km:=nearby_private.network_distance(h.lng,h.lat,u,w);end if;
  last_cost:=nearby_private.journey_leg_cost(p,'dispatch',last_km,p_weight);
 end if;
 first_cost:=nearby_private.journey_leg_cost(p,'dispatch',first_km,p_weight);
 comp:=jsonb_build_object('pickup',first_cost,'originHub',origin_hub,'originStorage',os,'linehaul',haul_cost,'destinationHub',dest_hub,'destinationStorage',ds,'lastMile',last_cost,'platform',fee);
 total:=first_cost+origin_hub+os+haul_cost+dest_hub+ds+last_cost+fee;
 if total>100000000 or total<100 then raise sqlstate 'PT503' using message='journey_unavailable';end if;
 return p_offer||jsonb_build_object('components',comp,'amount',jsonb_build_object('minor',total,'currency','NGN'),
 'breakdown',jsonb_build_object('base',first_cost+origin_hub+dest_hub+last_cost,'route',haul_cost,'parcel',os+ds+fee),
 'journey',jsonb_build_object('revision',p_version.revision,'mode',p_mode,'pickupKm',first_km,'linehaulKm',haul_km,'lastMileKm',last_km,
 'originHubArea',h.point_id,'destinationHubArea',d.point_id,'originNights',onights,'destinationNights',dnights,'nightMinor',night,
 'distanceSource',case when p_stops is null then 'area_centres' else 'declared_pins' end,'approximateDistance',true,
 'riderBps',(p->>'riderBps')::int,'ownerBps',(p->>'ownerBps')::int,'carrierBps',(p->>'carrierBps')::int,
 'storagePolicy','fixed_quote_actual_dwell_reconciled','pilotOnly',true));
end $$;
create or replace function nearby_private.marketplace_preview(p_pickup text,p_dropoff text,p_size text,p_weight numeric,p_stops jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb; mode text; availability text; offers jsonb; v nearby_private.journey_price_versions%rowtype; o jsonb; priced jsonb;
begin
 result:=nearby_private.calculate_tariff(p_pickup,p_dropoff,p_size,p_weight,p_stops);
 mode:=nearby_private.hybrid_mode(p_pickup,p_dropoff,p_weight,(result->>'distanceKm')::numeric);
 availability:=nearby_private.interstate_availability(p_pickup,p_dropoff,p_weight);
 if mode='direct_delivery' then
  availability:=case when exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
   and exists(select 1 from nearby_private.network_config where singleton and enabled)
   and exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_weight,'rider'))
   and exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_weight,'owner'))
   then 'eligible' else 'unavailable' end;
 end if;
 select coalesce(jsonb_agg(val||jsonb_build_object('routeMode',mode) order by ord),'[]') into offers from jsonb_array_elements(result->'offers') with ordinality a(val,ord);
 offers:=offers||nearby_private.partner_offers(p_pickup,p_dropoff,p_weight);
 select * into v from nearby_private.journey_price_versions order by revision desc limit 1;
 if v.revision is not null then
  priced:='[]';
  for o in select value from jsonb_array_elements(offers) loop
   priced:=priced||jsonb_build_array(nearby_private.journey_offer(o,p_pickup,p_dropoff,p_weight,p_stops,mode,v));
  end loop;
  offers:=priced;
  if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then availability:='unavailable';end if;
 end if;
 select jsonb_agg(x order by (x->'amount'->>'minor')::bigint,x->>'providerId') into offers from jsonb_array_elements(offers) x;
 return result||jsonb_build_object('offers',offers,'routeMode',mode,'serviceAvailability',availability,'capacityReserved',false,'journeyRevision',coalesce(v.revision,0));
end $$;


-- New journey quotes may only book into a connected, pooled operational route.
-- Existing quotes/bookings are intentionally not repriced.
create function nearby_private.journey_booking_guard()
returns trigger language plpgsql set search_path='' as $$
declare offer jsonb;
begin
 if new.pilot_request_id is null then return new;end if;
 select pilot_offer into offer from public.quotes where id=new.quote_id;
 if offer?'journey' and (not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled)
 or not exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
 or not exists(select 1 from nearby_private.network_config where singleton and enabled)) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 return new;
end $$;
create trigger journey_booking_guard before insert on public.bookings for each row execute function nearby_private.journey_booking_guard();

-- Assign each leg to the actual participant. Origin assignments are frozen before
-- destination handover can replace them. Integer remainders go to carrier.
create function nearby_private.journey_enroll()
returns trigger language plpgsql set search_path='' as $$
declare b public.bookings%rowtype; o jsonb; j jsonb; c jsonb; t nearby_private.interstate_transfers%rowtype;
 rider uuid; owner_id uuid; hub uuid; carrier uuid; partner uuid; admin uuid;
 leg text; rr uuid; oo uuid; m text; value_minor bigint; ra bigint; oa bigint;
begin
 select * into b from public.bookings where id=new.booking_id;
 select pilot_offer into o from public.quotes where id=b.quote_id;
 if not (o?'journey') then return new;end if;
 if exists(select 1 from nearby_private.journey_entitlements where booking_id=b.id) then return new;end if;
 j:=o->'journey';c:=o->'components';
 select user_id into rider from nearby_private.pilot_assignments where booking_id=b.id and role='rider';
 select user_id into hub from nearby_private.pilot_assignments where booking_id=b.id and role='outlet';
 select user_id into owner_id from nearby_private.connected_tasks where booking_id=b.id and role='owner';
 select user_id into carrier from nearby_private.connected_tasks where booking_id=b.id and role='carrier';
 select user_id into partner from nearby_private.connected_tasks where booking_id=b.id and role='transport_partner';
 select user_id into admin from nearby_private.connected_tasks where booking_id=b.id and role='administrator';
 select * into t from nearby_private.interstate_transfers where booking_id=b.id;
 if rider is null or owner_id is null or carrier is null or admin is null or (j->>'mode'<>'direct_delivery' and hub is null)
 or (j->>'mode'='hub_to_hub' and (t.booking_id is null or partner is null)) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 foreach leg in array array['pickup','lastMile'] loop
  value_minor:=(c->>leg)::bigint;if value_minor=0 then continue;end if;
  rr:=case when leg='lastMile' and t.booking_id is not null then t.destination_rider else rider end;
  oo:=case when leg='lastMile' and t.booking_id is not null then t.destination_owner else owner_id end;
  m:=case when leg='pickup' and j->>'mode'<>'direct_delivery' then 'origin_release' else 'delivery' end;
  ra:=value_minor*(j->>'riderBps')::bigint/10000;oa:=value_minor*(j->>'ownerBps')::bigint/10000;
  insert into nearby_private.journey_entitlements values(b.id,leg,'rider',rr,ra,m),(b.id,leg,'owner',oo,oa,m),(b.id,leg,'carrier',carrier,value_minor-ra-oa,m)
  ;
 end loop;
 if hub is not null then
  insert into nearby_private.journey_entitlements values(b.id,'originHub','outlet',hub,(c->>'originHub')::bigint,'origin_release'),(b.id,'originStorage','outlet',hub,(c->>'originStorage')::bigint,'origin_release');
 end if;
 if t.booking_id is not null then
  insert into nearby_private.journey_entitlements values(b.id,'linehaul','transport_partner',partner,(c->>'linehaul')::bigint,'linehaul_arrival'),(b.id,'destinationHub','outlet',t.destination_outlet,(c->>'destinationHub')::bigint,'destination_release'),(b.id,'destinationStorage','outlet',t.destination_outlet,(c->>'destinationStorage')::bigint,'destination_release');
 end if;
 insert into nearby_private.journey_entitlements values(b.id,'platform','platform',admin,(c->>'platform')::bigint,'delivery');
 if (select sum(amount_minor) from nearby_private.journey_entitlements where booking_id=b.id) is distinct from b.amount_minor then raise sqlstate 'PT409' using message='journey_conflict';end if;
 -- Replace the legacy percentage ledger with exact grouped charges.
 delete from nearby_private.network_ledger where booking_id=b.id;
 insert into nearby_private.network_ledger(booking_id,role,amount_minor) select booking_id,role,sum(amount_minor) from nearby_private.journey_entitlements where booking_id=b.id group by booking_id,role;
 return new;
end $$;
create trigger journey_enroll after insert on nearby_private.pilot_assignments for each row execute function nearby_private.journey_enroll();

create function nearby_private.journey_storage(p_booking uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare j jsonb; n nearby_private.network_jobs%rowtype; t nearby_private.interstate_transfers%rowtype; actual_o int; actual_d int; planned_o int; planned_d int; night bigint;
begin
 select q.pilot_offer->'journey' into j from public.bookings b join public.quotes q on q.id=b.quote_id where b.id=p_booking;
 if j is null then return null;end if;
 select * into n from nearby_private.network_jobs where booking_id=p_booking;
 select * into t from nearby_private.interstate_transfers where booking_id=p_booking;
 planned_o:=(j->>'originNights')::int;planned_d:=(j->>'destinationNights')::int;night:=(j->>'nightMinor')::bigint;
 actual_o:=case when n.hub_received_at is not null and n.hub_released_at is not null then greatest(0,(n.hub_released_at at time zone 'Africa/Lagos')::date-(n.hub_received_at at time zone 'Africa/Lagos')::date) else null end;
 actual_d:=case when t.received_at is not null and t.released_at is not null then greatest(0,(t.released_at at time zone 'Africa/Lagos')::date-(t.received_at at time zone 'Africa/Lagos')::date) else null end;
 if j->>'mode'='direct_delivery' then actual_o:=0;end if;
 if j->>'mode'<>'hub_to_hub' then actual_d:=0;end if;
 return jsonb_build_object('originPlanned',planned_o,'destinationPlanned',planned_d,'originActual',actual_o,'destinationActual',actual_d,
 'unusedMinor',(greatest(0,planned_o-coalesce(actual_o,planned_o))+greatest(0,planned_d-coalesce(actual_d,planned_d)))*night,
 'overstayMinor',(greatest(0,coalesce(actual_o,planned_o)-planned_o)+greatest(0,coalesce(actual_d,planned_d)-planned_d))*night,
 'customerExtraMinor',0,'reviewed',exists(select 1 from nearby_private.journey_storage_reviews where booking_id=p_booking),'reviewRequired',night>0 and ((actual_o is not null and actual_o<>planned_o) or (actual_d is not null and actual_d<>planned_d)));
end $$;
create function public.nearby_pilot_journey_review(p_role text,p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); j jsonb;
begin
 if not nearby_private.network_visible(p_booking_id,p_role,actor) then raise sqlstate 'PT404' using message='not_found';end if;
 perform 1 from public.bookings where id=p_booking_id and status='delivered' for update;
 if not found then raise sqlstate 'PT409' using message='journey_conflict';end if;
 j:=nearby_private.journey_storage(p_booking_id);
 if j is null or j->>'reviewRequired'<>'true' then raise sqlstate 'PT409' using message='journey_conflict';end if;
 insert into nearby_private.journey_storage_reviews(booking_id,reviewed_by,snapshot) values(p_booking_id,actor,j) on conflict(booking_id) do nothing;
 perform nearby_private.sync_booking(p_booking_id);
 return nearby_private.journey_storage(p_booking_id);
end $$;
create function nearby_private.journey_stage_ready(p_booking uuid,p_milestone text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(case p_milestone when 'origin_release' then n.hub_released_at is not null when 'linehaul_arrival' then t.arrived_at is not null when 'destination_release' then t.released_at is not null when 'delivery' then b.status='delivered' and n.proof_verified_at is not null else false end,false)
 and not exists(select 1 from nearby_private.support_cases s where s.booking_id=p_booking and s.status<>'resolved' and s.category in ('payment_question','parcel_condition'))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.interstate_transfers t on t.booking_id=b.id where n.booking_id=p_booking
$$;
create function public.nearby_pilot_journey_earnings(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role not in ('rider','owner','carrier','outlet','transport_partner') then raise sqlstate 'PT403' using message='forbidden';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
  select b.tracking_reference as tracking,e.component,e.role,e.amount_minor as "quotedMinor",
   case when e.component='originStorage' then least(e.amount_minor,coalesce((nearby_private.journey_storage(b.id)->>'originActual')::bigint,(nearby_private.journey_storage(b.id)->>'originPlanned')::bigint)*(q.pilot_offer->'journey'->>'nightMinor')::bigint)
   when e.component='destinationStorage' then least(e.amount_minor,coalesce((nearby_private.journey_storage(b.id)->>'destinationActual')::bigint,(nearby_private.journey_storage(b.id)->>'destinationPlanned')::bigint)*(q.pilot_offer->'journey'->>'nightMinor')::bigint)
   else e.amount_minor end as "amountMinor",b.created_at,
   case when n.settled_at is not null then 'simulated_settled' when nearby_private.journey_storage(b.id)->>'reviewRequired'='true' and nearby_private.journey_storage(b.id)->>'reviewed'<>'true' and e.component in ('originStorage','destinationStorage') then 'storage_review' when nearby_private.journey_stage_ready(b.id,e.milestone) then 'eligible' else 'pending' end as state
  from nearby_private.journey_entitlements e join public.bookings b on b.id=e.booking_id join nearby_private.network_jobs n on n.booking_id=e.booking_id join public.quotes q on q.id=b.quote_id
  where p_role='administrator' or (e.actor_id=actor and e.role=p_role) order by b.created_at desc,e.component,e.role limit 250
 ) x),'[]');
end $$;
create function nearby_private.journey_financial(p_booking uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select case when exists(select 1 from nearby_private.journey_entitlements where booking_id=p_booking) then jsonb_build_object(
 'allocationPending',false,'amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,'currency',b.currency,'collected',false,
 'shares',coalesce((select jsonb_agg(jsonb_build_object('role',x.role,'amountMinor',x.amount) order by x.role) from
 (select e.role,sum(e.amount_minor) amount from nearby_private.journey_entitlements e where e.booking_id=p_booking and (p_role='administrator' or (e.role=p_role and e.actor_id=auth.uid())) group by e.role) x),'[]'),
 'storage',case when p_role in ('customer','merchant','administrator') then nearby_private.journey_storage(p_booking) else null end,
 'journeyPriced',true) else null end from public.bookings b where b.id=p_booking
$$;
create or replace function nearby_private.network_job_data(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('allocated',n.vehicle_id is not null,'vehicle',case when v.id is null then null else jsonb_build_object('label',v.label,'kind',v.kind,'capacityKg',v.capacity_kg) end,
 'transfer',(select jsonb_build_object('destinationArea',t.destination_area,'destinationVehicle',case when p_role in ('rider','outlet','carrier','administrator') then (select jsonb_build_object('label',dv.label,'kind',dv.kind,'capacityKg',dv.capacity_kg) from nearby_private.network_vehicles dv where dv.id=t.destination_vehicle) else null end,'arrivedAt',t.arrived_at,'receivedAt',t.received_at,'releasedAt',t.released_at)
 from nearby_private.interstate_transfers t where t.booking_id=p_id),
 'routeMode',nearby_private.booking_mode(p_id),'directDepartedAt',n.direct_departed_at,
 'partnerTrip',(select jsonb_build_object('companyName',p.company_name,'reference',t.external_reference,'acceptedAt',t.accepted_at,'departedAt',t.departed_at,'arrivedAt',t.arrived_at,'source','partner_reported') from nearby_private.partner_trips t join nearby_private.partner_profiles p on p.provider_id=t.provider_id where t.booking_id=p_id),
 'allocatedAt',n.allocated_at,'hubReceivedAt',n.hub_received_at,'hubReleasedAt',n.hub_released_at,
 'proofVerifiedAt',n.proof_verified_at,'hasProofPhoto',n.proof_photo is not null,'settledAt',n.settled_at,
 'pin',case when p_role in ('customer','merchant') and b.status<>'delivered' then n.pin_code else null end,
 'pinLockedUntil',case when p_role='rider' then n.locked_until else null end,
 'location',case when b.status in ('picked_up','in_transit') and n.rider_location_at>=now()-interval '5 minutes'
   then jsonb_build_object('lng',n.rider_lng,'lat',n.rider_lat,'at',n.rider_location_at,'source',n.location_source) else null end,
 'financial',coalesce(nearby_private.journey_financial(p_id,p_role),jsonb_build_object('allocationPending',(coalesce(nearby_private.booking_mode(p_id)='direct_delivery',false) or exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)),'amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,
 'currency',b.currency,'collected',false,'shares',coalesce((select jsonb_agg(jsonb_build_object('role',l.role,'amountMinor',l.amount_minor) order by l.role)
 from nearby_private.network_ledger l where l.booking_id=p_id and (p_role='administrator' or (l.role=p_role and coalesce(nearby_private.booking_mode(p_id),'')<>'direct_delivery' and not exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)))),'[]'::jsonb))))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.network_vehicles v on v.id=n.vehicle_id where n.booking_id=p_id
$$;
create or replace function public.nearby_pilot_network_action(p_role text,p_action text,p_booking_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); cfg nearby_private.connected_config%rowtype;
 enabled boolean; result jsonb; transfer nearby_private.interstate_transfers%rowtype; current_status text; prior uuid; vehicle uuid; fleet_state text; row_case nearby_private.support_cases%rowtype; case_id uuid; detail text; category_text text; next_state text; existing boolean;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>130000 then raise sqlstate 'PT400' using message='invalid_network';end if;
 select r.enabled into enabled from nearby_private.readiness_config r where r.singleton;
 if p_action in ('hub_receive','hub_release','deliver','location','stop_location') and p_booking_id is not null then
  -- Preserve lock order and validate the caller BEFORE inspecting custody.
  if not nearby_private.network_visible(p_booking_id,p_role,actor) then raise sqlstate 'PT404' using message='not_found';end if;
  select status into current_status from public.bookings where id=p_booking_id for update;
  perform 1 from nearby_private.network_jobs where booking_id=p_booking_id for update;
  select * into transfer from nearby_private.interstate_transfers where booking_id=p_booking_id for update;
  if found then
   if p_action='deliver' and transfer.released_at is null then raise sqlstate 'PT409' using message='network_gate';end if;
   if p_role='outlet' and actor=transfer.destination_outlet and p_action in ('hub_receive','hub_release') then
    if current_status<>'in_transit' and current_status<>'delivered' or transfer.arrived_at is null
     or not nearby_private.dispatch_eligible(actor,'outlet') then raise sqlstate 'PT409' using message='network_gate';end if;
    if p_action='hub_receive' then
     if jsonb_typeof(p_data->'tracking') is distinct from 'string' or not exists(select 1 from public.bookings where id=p_booking_id and tracking_reference=upper(btrim(p_data->>'tracking'))) then raise sqlstate 'PT400' using message='invalid_scan';end if;
     if transfer.received_at is not null then return jsonb_build_object('ok',true);end if;
     update nearby_private.interstate_transfers set received_at=clock_timestamp() where booking_id=p_booking_id;
     perform nearby_private.network_event(p_booking_id,'destination_received',p_role);
    else
     if transfer.released_at is not null then return jsonb_build_object('ok',true);end if;
     if transfer.received_at is null or current_status<>'in_transit' then raise sqlstate 'PT409' using message='network_gate';end if;
     perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
     if not nearby_private.dispatch_eligible(transfer.destination_rider,'rider')
      or not nearby_private.dispatch_eligible(transfer.destination_owner,'owner')
      or not exists(select 1 from nearby_private.network_riders r where r.user_id=transfer.destination_rider and r.available and r.updated_at>=now()-interval '8 hours' and nearby_private.network_area_region(r.area_id)=nearby_private.network_area_region(transfer.destination_area))
      or not exists(select 1 from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id where v.id=transfer.destination_vehicle and v.owner_id=transfer.destination_owner and v.available and coalesce(vr.state,'legacy') in ('passed','legacy') and nearby_private.network_load(v.id)<=v.capacity_kg)
      then raise sqlstate 'PT409' using message='network_gate';end if;
     update nearby_private.interstate_transfers set released_at=clock_timestamp() where booking_id=p_booking_id;
     update nearby_private.pilot_assignments set user_id=transfer.destination_rider,active=true,assigned_at=clock_timestamp() where booking_id=p_booking_id and role='rider';
     perform nearby_private.network_event(p_booking_id,'destination_released',p_role);
    end if;
    perform nearby_private.sync_booking(p_booking_id);
    return jsonb_build_object('ok',true);
   end if;
   if p_action='hub_release' and p_role='outlet' then
    result:=nearby_private.network_action_base(p_role,p_action,p_booking_id,p_data);
    if transfer.origin_rider is null then
     select user_id into strict prior from nearby_private.pilot_assignments where booking_id=p_booking_id and role='rider' and active;
     update nearby_private.interstate_transfers set origin_rider=prior where booking_id=p_booking_id;
     update nearby_private.pilot_assignments set active=false where booking_id=p_booking_id and role='rider';
     update nearby_private.network_jobs set rider_lng=null,rider_lat=null,rider_location_at=null,location_source=null where booking_id=p_booking_id;
     perform nearby_private.sync_emit(prior,'rider');
    end if;
    return result;
   end if;
   if p_action='deliver' and (p_role<>'rider' or actor<>transfer.destination_rider or not nearby_private.dispatch_eligible(actor,'rider')) then raise sqlstate 'PT403' using message='forbidden';end if;
  end if;
 end if;

 if p_action='settle' then
  if p_role<>'administrator' then raise sqlstate 'PT403' using message='forbidden';end if;
  if nearby_private.network_visible(p_booking_id,p_role,actor) is not true then raise sqlstate 'PT404' using message='not_found';end if;
  if not exists(select 1 from nearby_private.journey_entitlements where booking_id=p_booking_id) and (nearby_private.booking_mode(p_booking_id)='direct_delivery' or exists(select 1 from nearby_private.interstate_transfers where booking_id=p_booking_id)) then raise sqlstate 'PT409' using message='settlement_disputed';end if;
  if nearby_private.journey_storage(p_booking_id)->>'reviewRequired'='true' and nearby_private.journey_storage(p_booking_id)->>'reviewed'<>'true' then raise sqlstate 'PT409' using message='settlement_disputed';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby_support_booking:'||p_booking_id::text,0));
  if exists(select 1 from nearby_private.network_jobs j where j.booking_id=p_booking_id and j.settled_at is null) and exists(select 1 from nearby_private.support_cases s where s.booking_id=p_booking_id and s.status<>'resolved' and s.category in ('payment_question','parcel_condition')) then raise sqlstate 'PT409' using message='settlement_disputed';end if;
  return nearby_private.network_action_base(p_role,p_action,p_booking_id,p_data);
 end if;
 if p_action not in ('vehicle_readiness','support_open','support_update','register_vehicle','vehicle_availability') then
  return nearby_private.network_action_base(p_role,p_action,p_booking_id,p_data);
 end if;
 select * into cfg from nearby_private.connected_config where singleton;
 if p_action in ('vehicle_readiness','register_vehicle','vehicle_availability') then
  if p_role<>'owner' or not nearby_private.dispatch_member_allowed(actor,'owner') or not exists(select 1 from public.memberships m where m.organization_id=cfg.organization_id and m.user_id=actor and m.role='owner' and m.active) then raise sqlstate 'PT403' using message='forbidden';end if;
  if p_action='vehicle_readiness' and not coalesce(enabled,false) then raise sqlstate 'PT503' using message='network_unavailable';end if;
  if p_booking_id is not null then raise sqlstate 'PT400' using message='invalid_network';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
  if p_action='register_vehicle' then
   select exists(select 1 from nearby_private.network_vehicles v where v.owner_id=actor and v.label=btrim(p_data->>'label')) into existing;
   result:=nearby_private.network_action_base(p_role,p_action,p_booking_id,p_data);
   if coalesce(enabled,false) and not existing then
    vehicle:=(result->>'id')::uuid;
    insert into nearby_private.vehicle_readiness(vehicle_id,state) values(vehicle,'pending');
    update nearby_private.network_vehicles set available=false where id=vehicle;
   end if;
   return result;
  end if;
  select v.id into vehicle from nearby_private.network_vehicles v where v.owner_id=actor and v.id::text=p_data->>'vehicleId' for update;
  if vehicle is null then raise sqlstate 'PT404' using message='not_found';end if;
  select s.state into fleet_state from nearby_private.vehicle_readiness s where s.vehicle_id=vehicle;
  if p_action='vehicle_availability' then
   if p_data->'available'='true'::jsonb and fleet_state in ('pending','hold') then raise sqlstate 'PT409' using message='vehicle_check_required';end if;
   return nearby_private.network_action_base(p_role,p_action,p_booking_id,p_data);
  end if;
  if jsonb_typeof(p_data->'state') is distinct from 'string' or p_data->>'state' not in ('passed','hold','pending') then raise sqlstate 'PT400' using message='invalid_network';end if;
  next_state:=p_data->>'state';
  if nearby_private.network_load(vehicle)>0 then raise sqlstate 'PT409' using message='vehicle_reserved';end if;
  if next_state='passed' and (p_data->'brakes' is distinct from 'true'::jsonb or p_data->'tyres' is distinct from 'true'::jsonb or p_data->'lights' is distinct from 'true'::jsonb or p_data->'loadSecurity' is distinct from 'true'::jsonb) then raise sqlstate 'PT400' using message='invalid_network';end if;
  if next_state='passed' and fleet_state='hold' then raise sqlstate 'PT409' using message='vehicle_check_required';end if;
  insert into nearby_private.vehicle_readiness(vehicle_id,state,checked_at) values(vehicle,next_state,clock_timestamp())
  on conflict(vehicle_id) do update set state=excluded.state,checked_at=excluded.checked_at;
  -- Even a passed check requires explicit availability confirmation.
  update nearby_private.network_vehicles set available=false where id=vehicle;
  return jsonb_build_object('ok',true,'state',next_state);
 end if;

 if not coalesce(enabled,false) then raise sqlstate 'PT503' using message='network_unavailable';end if;
 if nearby_private.network_visible(p_booking_id,p_role,actor) is not true then raise sqlstate 'PT404' using message='not_found';end if;
 if jsonb_typeof(p_data->'caseId') is distinct from 'string' or p_data->>'caseId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise sqlstate 'PT400' using message='invalid_network';end if;
 case_id:=(p_data->>'caseId')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('nearby_support_booking:'||p_booking_id::text,0));
 if p_action='support_open' then
  if p_role not in ('customer','merchant','rider','owner','outlet','carrier','transport_partner') then raise sqlstate 'PT403' using message='forbidden';end if;
  category_text:=p_data->>'category';detail:=btrim(p_data->>'description');
  if jsonb_typeof(p_data->'description') is distinct from 'string' or jsonb_typeof(p_data->'category') is distinct from 'string' or category_text not in ('delivery_delay','parcel_condition','address_issue','payment_question','other') or length(detail) not between 8 and 500 then raise sqlstate 'PT400' using message='invalid_network';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby_support:'||actor::text,0));
  select * into row_case from nearby_private.support_cases s where s.id=case_id;
  if found then
   if row_case.reporter_id=actor and row_case.reporter_role=p_role and row_case.booking_id=p_booking_id and row_case.category=category_text and row_case.description=detail then return jsonb_build_object('ok',true,'id',case_id);end if;
   raise sqlstate 'PT409' using message='idempotency_conflict';
  end if;
  if (select count(*) from nearby_private.support_cases s where s.reporter_id=actor and s.created_at>now()-interval '24 hours')>=10 then raise sqlstate 'PT429' using message='support_limit';end if;
  insert into nearby_private.support_cases(id,booking_id,reporter_id,reporter_role,category,description) values(case_id,p_booking_id,actor,p_role,category_text,detail);
  perform nearby_private.sync_emit(actor,p_role);
  perform nearby_private.sync_emit(t.user_id,'administrator') from nearby_private.connected_tasks t where t.booking_id=p_booking_id and t.role='administrator';
  return jsonb_build_object('ok',true,'id',case_id);
 end if;
 if p_action='support_update' then
  if p_role<>'administrator' then raise sqlstate 'PT403' using message='forbidden';end if;
  select * into row_case from nearby_private.support_cases s where s.id=case_id and s.booking_id=p_booking_id for update;
  if not found then raise sqlstate 'PT404' using message='not_found';end if;
  next_state:=p_data->>'status';detail:=btrim(p_data->>'response');
  if jsonb_typeof(p_data->'status') is distinct from 'string' or next_state not in ('in_review','resolved') or jsonb_typeof(p_data->'response') is distinct from 'string' or length(detail) not between 8 and 500 then raise sqlstate 'PT400' using message='invalid_network';end if;
  if row_case.status=next_state and row_case.response=detail then return jsonb_build_object('ok',true,'id',case_id);end if;
  if (row_case.status='open' and next_state<>'in_review') or row_case.status='resolved' or row_case.status=next_state then raise sqlstate 'PT409' using message='support_conflict';end if;
  update nearby_private.support_cases set status=next_state,response=detail,updated_at=clock_timestamp() where id=case_id;
  perform nearby_private.sync_emit(row_case.reporter_id,row_case.reporter_role);
  perform nearby_private.sync_emit(actor,p_role);
  return jsonb_build_object('ok',true,'id',case_id);
 end if;
 raise sqlstate 'PT400' using message='invalid_network';
end $$;


revoke all on function nearby_private.validate_journey_policy(jsonb),nearby_private.journey_leg_cost(jsonb,text,numeric,numeric),nearby_private.journey_offer(jsonb,text,text,numeric,jsonb,text,nearby_private.journey_price_versions),nearby_private.journey_booking_guard(),nearby_private.journey_enroll(),nearby_private.journey_storage(uuid),nearby_private.journey_stage_ready(uuid,text),nearby_private.journey_financial(uuid,text) from public,anon,authenticated;
revoke all on function public.nearby_pilot_journey_settings(text),public.nearby_pilot_journey_publish(text,bigint,jsonb),public.nearby_pilot_journey_earnings(text),public.nearby_pilot_journey_review(text,uuid) from public,anon,authenticated;
grant execute on function public.nearby_pilot_journey_settings(text),public.nearby_pilot_journey_publish(text,bigint,jsonb),public.nearby_pilot_journey_earnings(text),public.nearby_pilot_journey_review(text,uuid) to authenticated;
commit;
