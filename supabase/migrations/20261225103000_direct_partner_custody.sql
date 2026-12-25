begin;
alter table nearby_private.partner_rates add column direct_origin_area text references nearby_private.network_anchors(point_id);
alter table nearby_private.partner_trips add column rider_handoff_at timestamptz, add column direct_received_at timestamptz;
create function nearby_private.direct_partner_available(p_pickup text,p_dropoff text,p_kg numeric)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled)
 and exists(select 1 from nearby_private.journey_price_versions)
 and exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_kg,'rider'))
 and exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_kg,'owner'))
 and nearby_private.dispatch_availability(p_dropoff,p_kg)='eligible'
$$;
create or replace function nearby_private.partner_profile_payload(p_id uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('providerId',p.provider_id,'companyName',p.company_name,'state',p.state,'revision',p.revision,'mode','manual_portal',
 'reviewedAt',p.reviewed_at,'rates',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'originArea',r.origin_area,'destinationArea',r.destination_area,'maxKg',r.max_kg,'etaHours',r.eta_hours,'components',r.components,'enabled',r.enabled,'directOriginArea',r.direct_origin_area,'totalMinor',nearby_private.partner_component_total(r.components)) order by r.origin_area,r.destination_area) from nearby_private.partner_rates r where r.provider_id=p.provider_id),'[]'::jsonb))
 from nearby_private.partner_profiles p where p.provider_id=p_id
$$;
create or replace function public.nearby_pilot_marketplace_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); p nearby_private.partner_profiles%rowtype; h nearby_private.hybrid_config%rowtype; id uuid; org uuid; name text; origin text; dest text; kg numeric; eta numeric; expected numeric; next_state text; terminal text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 then raise sqlstate 'PT400' using message='invalid_partner';end if;
 if p_action='apply' then
  if p_role<>'transport_partner' or not nearby_private.partner_operator_valid(actor) then raise sqlstate 'PT403' using message='forbidden';end if;
  name:=btrim(p_data->>'companyName');
  if jsonb_typeof(p_data->'companyName') is distinct from 'string' or length(name) not between 2 and 80 or name ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_partner';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby:partner:application',0));
  select * into p from nearby_private.partner_profiles where operator_id=actor;
  if found then
   if p.company_name=name then return public.nearby_pilot_marketplace(p_role);end if;
   raise sqlstate 'PT409' using message='partner_conflict';
  end if;
  if (select count(*) from nearby_private.partner_profiles)>=100 then raise sqlstate 'PT429' using message='network_capacity';end if;
  select organization_id into strict org from nearby_private.connected_config where singleton;
  insert into public.providers(organization_id,display_name,module_id,status) values(org,name,'logistics','pending') returning providers.id into id;
  insert into nearby_private.partner_profiles(provider_id,operator_id,company_name) values(id,actor,name);
  perform nearby_private.sync_emit(c.admin_id,'administrator') from nearby_private.connected_config c where c.singleton;
  return public.nearby_pilot_marketplace(p_role);
 end if;
 perform nearby_private.require_pilot_manager(p_role);
 if jsonb_typeof(p_data->'expectedRevision') is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_partner';end if;
 expected:=(p_data->>'expectedRevision')::numeric;
 if expected<>trunc(expected) or expected<0 then raise sqlstate 'PT400' using message='invalid_partner';end if;
 if p_action='hybrid' then
  if jsonb_typeof(p_data->'directEnabled') is distinct from 'boolean' or jsonb_typeof(p_data->'maxKm') is distinct from 'number' or jsonb_typeof(p_data->'maxKg') is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_partner';end if;
  select * into h from nearby_private.hybrid_config where singleton for update;
  if h.revision<>expected then raise sqlstate 'PT409' using message='partner_conflict';end if;
  if (p_data->>'maxKm')::numeric not between 1 and 50 or (p_data->>'maxKg')::numeric not between .01 and 25 then raise sqlstate 'PT400' using message='invalid_partner';end if;
  update nearby_private.hybrid_config set revision=revision+1,direct_enabled=(p_data->>'directEnabled')::boolean,max_km=(p_data->>'maxKm')::numeric,max_kg=(p_data->>'maxKg')::numeric where singleton;
  return public.nearby_pilot_marketplace(p_role);
 end if;
 select * into p from nearby_private.partner_profiles where provider_id::text=p_data->>'providerId' for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p.revision<>expected then raise sqlstate 'PT409' using message='partner_conflict';end if;
 if p_action='review' then
  next_state:=p_data->>'state';
  if next_state not in ('approved','paused') or next_state is null or (next_state='approved' and not nearby_private.partner_operator_valid(p.operator_id)) then raise sqlstate 'PT400' using message='invalid_partner';end if;
  update nearby_private.partner_profiles set state=next_state,reviewed_by=actor,reviewed_at=clock_timestamp(),revision=revision+1 where provider_id=p.provider_id;
  update public.providers set status=case when next_state='approved' then 'verified' else 'paused' end where providers.id=p.provider_id;
 elsif p_action='rate' then
  if p.state<>'approved' then raise sqlstate 'PT409' using message='partner_conflict';end if;
  origin:=p_data->>'originArea';dest:=p_data->>'destinationArea';
  if nearby_private.network_area_region(origin) is null or nearby_private.network_area_region(dest) is null or nearby_private.network_area_region(origin)=nearby_private.network_area_region(dest)
   or jsonb_typeof(p_data->'maxKg') is distinct from 'number' or jsonb_typeof(p_data->'etaHours') is distinct from 'number' or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise sqlstate 'PT400' using message='invalid_partner';end if;
  kg:=(p_data->>'maxKg')::numeric;eta:=(p_data->>'etaHours')::numeric;
  if kg not between .01 and 25 or kg<>round(kg,2) or eta<>trunc(eta) or eta not between 1 and 336 then raise sqlstate 'PT400' using message='invalid_partner';end if;
  perform nearby_private.partner_component_total(p_data->'components');
  terminal:=nullif(p_data->>'directOriginArea','');
  if terminal is not null and nearby_private.network_area_region(terminal) is distinct from nearby_private.network_area_region(origin) then raise sqlstate 'PT400' using message='invalid_partner';end if;
  if (select count(*) from nearby_private.partner_rates where provider_id=p.provider_id)>=100 and not exists(select 1 from nearby_private.partner_rates where provider_id=p.provider_id and origin_area=origin and destination_area=dest) then raise sqlstate 'PT429' using message='network_capacity';end if;
  insert into nearby_private.partner_rates(provider_id,origin_area,destination_area,max_kg,eta_hours,components,enabled,approved_by,direct_origin_area)
  values(p.provider_id,origin,dest,kg,eta::int,p_data->'components',(p_data->>'enabled')::boolean,actor,terminal)
  on conflict(provider_id,origin_area,destination_area) do update set max_kg=excluded.max_kg,eta_hours=excluded.eta_hours,components=excluded.components,enabled=excluded.enabled,approved_by=excluded.approved_by,approved_at=clock_timestamp(),direct_origin_area=excluded.direct_origin_area;
  update nearby_private.partner_profiles set revision=revision+1 where provider_id=p.provider_id;
 else raise sqlstate 'PT400' using message='invalid_partner';end if;
 perform nearby_private.sync_emit(p.operator_id,'transport_partner');
 return public.nearby_pilot_marketplace(p_role);
end $$;
create or replace function nearby_private.partner_offers(p_pickup text,p_dropoff text,p_weight numeric)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(x.offer order by x.total,x.provider_id),'[]') from (
 select r.provider_id,nearby_private.partner_component_total(r.components) total,
 jsonb_build_object('providerId',r.provider_id,'provider',p.company_name,'service','Partner linehaul','icon','truck',
 'estimate',r.eta_hours::text||' hours (partner-declared estimate)','amount',jsonb_build_object('minor',nearby_private.partner_component_total(r.components),'currency','NGN'),
 'breakdown',jsonb_build_object('base',(r.components->>'pickup')::bigint+(r.components->>'originHub')::bigint+(r.components->>'destinationHub')::bigint+(r.components->>'lastMile')::bigint,'route',(r.components->>'linehaul')::bigint,'parcel',(r.components->>'platform')::bigint),
 'components',r.components,'partnerRateId',r.id,'source','manual','eligible',true,'routeMode',case when r.direct_origin_area is not null and nearby_private.direct_partner_available(p_pickup,p_dropoff,p_weight) then 'direct_partner' else 'hub_to_hub' end,'directOriginArea',r.direct_origin_area,'integrationMode','manual_portal') offer
 from nearby_private.partner_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id join public.providers v on v.id=r.provider_id
 where r.enabled and p.state='approved' and v.status='verified' and nearby_private.partner_operator_valid(p.operator_id)
 and r.origin_area=p_pickup and r.destination_area=p_dropoff and p_weight<=r.max_kg
 and (nearby_private.interstate_availability(p_pickup,p_dropoff,p_weight)='eligible' or (r.direct_origin_area is not null and nearby_private.direct_partner_available(p_pickup,p_dropoff,p_weight)))
 order by total,r.provider_id limit 20
 ) x
$$;
create or replace function nearby_private.journey_offer(p_offer jsonb,p_pickup text,p_dropoff text,p_weight numeric,p_stops jsonb,p_mode text,p_version nearby_private.journey_price_versions)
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
  select * into h from nearby_private.network_anchors where point_id=case when p_mode='direct_partner' then p_offer->>'directOriginArea' else p->'hubs'->>nearby_private.network_area_region(p_pickup) end;
  if not found then raise sqlstate 'PT503' using message='journey_unavailable';end if;
  first_km:=nearby_private.network_distance(x,y,h.lng,h.lat);origin_hub:=(p->>'hubHandling')::bigint;
  onights:=(p->>'originNights')::int;os:=onights*night;
  if p_mode='direct_partner' then origin_hub:=0;onights:=0;os:=0;end if;
  if p_mode in ('hub_to_hub','direct_partner') then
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
 'originHubArea',case when p_mode='direct_partner' then null else h.point_id end,'partnerTerminalArea',case when p_mode='direct_partner' then h.point_id else null end,'destinationHubArea',d.point_id,'originNights',onights,'destinationNights',dnights,'nightMinor',night,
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
   priced:=priced||jsonb_build_array(nearby_private.journey_offer(o,p_pickup,p_dropoff,p_weight,p_stops,o->>'routeMode',v));
  end loop;
  offers:=priced;
  if exists(select 1 from jsonb_array_elements(offers) x where x->>'routeMode'='direct_partner') then availability:='eligible';end if;
  if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then availability:='unavailable';end if;
 end if;
 select jsonb_agg(x order by (x->'amount'->>'minor')::bigint,x->>'providerId') into offers from jsonb_array_elements(offers) x;
 return result||jsonb_build_object('offers',offers,'routeMode',mode,'serviceAvailability',availability,'capacityReserved',false,'journeyRevision',coalesce(v.revision,0));
end $$;
create or replace function nearby_private.marketplace_booking_guard()
returns trigger language plpgsql set search_path='' as $$
declare o jsonb; r jsonb; p nearby_private.partner_profiles%rowtype;
begin
 if new.pilot_request_id is null then return new;end if;
 select pilot_offer into o from public.quotes where id=new.quote_id;
 select route into r from nearby_private.pilot_quote_requests where id=new.pilot_request_id;
 if o->>'integrationMode'='manual_portal' then
  perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
  select * into p from nearby_private.partner_profiles where provider_id=new.provider_id for share;
  if not found or p.state<>'approved' or not nearby_private.partner_operator_valid(p.operator_id)
   or not exists(select 1 from nearby_private.partner_rates x where x.id::text=o->>'partnerRateId' and x.provider_id=new.provider_id and x.enabled and x.max_kg>=(r->'parcelDetails'->>'weightKg')::numeric)
   or (case when o->>'routeMode'='direct_partner' then
     not nearby_private.direct_partner_available(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric)
     or not exists(select 1 from nearby_private.partner_rates x where x.id::text=o->>'partnerRateId' and x.direct_origin_area=o->>'directOriginArea')
    else nearby_private.interstate_availability(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric)<>'eligible' end) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 elsif o->>'routeMode'='direct_delivery' then
  perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
  if nearby_private.hybrid_mode(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric,(r->'pricing'->>'distanceKm')::numeric)<>'direct_delivery'
   or not exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
   or not exists(select 1 from nearby_private.network_config where singleton and enabled) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 end if;
 return new;
end $$;
create or replace function nearby_private.dispatch_select_assignment()
returns trigger language plpgsql set search_path='' as $$
declare pickup text;weight numeric;chosen uuid;
begin
 if new.role not in ('owner','rider','outlet') then return new;end if;
 if new.role='outlet' and nearby_private.booking_mode(new.booking_id)='direct_delivery' then return null;end if;
 if new.role='outlet' and nearby_private.booking_mode(new.booking_id)='direct_partner' then
  if exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=new.booking_id and t.arrived_at is not null and t.destination_outlet=new.user_id) then return new;end if;
  return null;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return new;end if;
 select q.route->'pickup'->>'id',(q.route->'parcelDetails'->>'weightKg')::numeric into pickup,weight
 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id where b.id=new.booking_id;
 select candidate_id into chosen from nearby_private.dispatch_candidates(pickup,weight,new.role)
 order by active_jobs,distance_km,candidate_id limit 1;
 if chosen is null then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 new.user_id:=chosen;return new;
end $$;
create or replace function nearby_private.journey_enroll()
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
 if rider is null or owner_id is null or carrier is null or admin is null or (j->>'mode' not in ('direct_delivery','direct_partner') and hub is null)
 or (j->>'mode' in ('hub_to_hub','direct_partner') and (t.booking_id is null or partner is null)) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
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
create or replace function nearby_private.journey_storage(p_booking uuid)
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
 if j->>'mode' in ('direct_delivery','direct_partner') then actual_o:=0;end if;
 if j->>'mode' not in ('hub_to_hub','direct_partner') then actual_d:=0;end if;
 return jsonb_build_object('originPlanned',planned_o,'destinationPlanned',planned_d,'originActual',actual_o,'destinationActual',actual_d,
 'unusedMinor',(greatest(0,planned_o-coalesce(actual_o,planned_o))+greatest(0,planned_d-coalesce(actual_d,planned_d)))*night,
 'overstayMinor',(greatest(0,coalesce(actual_o,planned_o)-planned_o)+greatest(0,coalesce(actual_d,planned_d)-planned_d))*night,
 'customerExtraMinor',0,'reviewed',exists(select 1 from nearby_private.journey_storage_reviews where booking_id=p_booking),'reviewRequired',night>0 and ((actual_o is not null and actual_o<>planned_o) or (actual_d is not null and actual_d<>planned_d)));
end $$;
create or replace function nearby_private.journey_stage_ready(p_booking uuid,p_milestone text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(case p_milestone when 'origin_release' then (n.hub_released_at is not null or exists(select 1 from nearby_private.partner_trips p where p.booking_id=p_booking and p.direct_received_at is not null)) when 'linehaul_arrival' then t.arrived_at is not null when 'destination_release' then t.released_at is not null when 'delivery' then b.status='delivered' and n.proof_verified_at is not null else false end,false)
 and not exists(select 1 from nearby_private.support_cases s where s.booking_id=p_booking and s.status<>'resolved' and s.category in ('payment_question','parcel_condition'))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.interstate_transfers t on t.booking_id=b.id where n.booking_id=p_booking
$$;
create or replace function nearby_private.network_guard_status()
returns trigger language plpgsql set search_path='' as $$
declare n nearby_private.network_jobs%rowtype;
begin
 if old.status=new.status then return new;end if;
 select * into n from nearby_private.network_jobs where booking_id=old.id;
 if not found then return new;end if;
 if (old.status='booked' and n.vehicle_id is null) or (old.status='picked_up' and (case when nearby_private.booking_mode(old.id)='direct_delivery' then n.direct_departed_at is null when nearby_private.booking_mode(old.id)='direct_partner' then not exists(select 1 from nearby_private.partner_trips p where p.booking_id=old.id and p.direct_received_at is not null) else n.hub_received_at is null end))
 or (old.status='in_transit' and ((case when nearby_private.booking_mode(old.id)='direct_delivery' then n.direct_departed_at is null when nearby_private.booking_mode(old.id)='direct_partner' then not exists(select 1 from nearby_private.partner_trips p where p.booking_id=old.id and p.direct_received_at is not null) else n.hub_released_at is null end) or n.proof_verified_at is null)) then
 raise sqlstate 'PT409' using message='network_gate';end if;
 return new;
end $$;
create or replace function nearby_private.network_guard_task()
returns trigger language plpgsql set search_path='' as $$
declare n nearby_private.network_jobs%rowtype;
begin
 if old.step=new.step then return new;end if;
 select * into n from nearby_private.network_jobs where booking_id=old.booking_id;
 if not found then return new;end if;
 if (old.role='owner' and n.vehicle_id is null) or (old.role='transport_partner' and old.step=1 and n.hub_released_at is null and not exists(select 1 from nearby_private.partner_trips p where p.booking_id=old.booking_id and p.direct_received_at is not null)) then
 raise sqlstate 'PT409' using message='network_gate';end if;return new;
end $$;
create or replace function nearby_private.network_action_base(p_role text,p_action text,p_booking_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); n nearby_private.network_jobs%rowtype; b public.bookings%rowtype;
 cfg nearby_private.connected_config%rowtype; v nearby_private.network_vehicles%rowtype; area text; label_text text; kind_text text; capacity numeric; flag boolean;
 weight numeric; pickup_area text; chosen uuid; code text; photo text; raw bytea; lng numeric; lat numeric; source text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>130000 then raise sqlstate 'PT400' using message='invalid_network';end if;
 select * into cfg from nearby_private.connected_config where singleton;
 if p_role in ('owner','carrier','transport_partner') and not exists(select 1 from public.memberships m where m.organization_id=cfg.organization_id and m.user_id=actor and m.role=p_role and m.active) then
 raise sqlstate 'PT403' using message='forbidden';end if;
 if p_action='register_vehicle' then
   if p_role<>'owner' or not nearby_private.dispatch_member_allowed(actor,'owner') then raise sqlstate 'PT403' using message='forbidden';end if;
   if not exists(select 1 from nearby_private.network_config where singleton and enabled) then raise sqlstate 'PT503' using message='network_unavailable';end if;
   if jsonb_typeof(p_data->'label') is distinct from 'string' or jsonb_typeof(p_data->'kind') is distinct from 'string' or jsonb_typeof(p_data->'areaId') is distinct from 'string'
    or jsonb_typeof(p_data->'capacityKg') is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_network';end if;
   label_text:=btrim(p_data->>'label');kind_text:=p_data->>'kind';area:=p_data->>'areaId';capacity:=(p_data->>'capacityKg')::numeric;
   if length(label_text) not between 2 and 60 or kind_text not in ('bike','car','van','truck') or capacity not between 0.01 and 5000 or capacity<>round(capacity,2)
     or not exists(select 1 from nearby_private.network_anchors where point_id=area) then raise sqlstate 'PT400' using message='invalid_network';end if;
   perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
   select * into v from nearby_private.network_vehicles where owner_id=actor and label=label_text;
   if found then
     if v.kind<>kind_text or v.area_id<>area or v.capacity_kg<>capacity then raise sqlstate 'PT409' using message='vehicle_conflict';end if;
     return jsonb_build_object('ok',true,'id',v.id);
   end if;
   if (select count(*) from nearby_private.network_vehicles where owner_id=actor)>=20 then raise sqlstate 'PT429' using message='network_capacity';end if;
   insert into nearby_private.network_vehicles(owner_id,label,kind,area_id,capacity_kg) values(actor,label_text,kind_text,area,capacity) returning id into chosen;
   return jsonb_build_object('ok',true,'id',chosen);
 elsif p_action='vehicle_availability' then
   if p_role<>'owner' or not nearby_private.dispatch_member_allowed(actor,'owner') then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'available') is distinct from 'boolean' or jsonb_typeof(p_data->'vehicleId') is distinct from 'string' then raise sqlstate 'PT400' using message='invalid_network';end if;
   flag:=(p_data->>'available')::boolean;
   perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
   select * into v from nearby_private.network_vehicles where owner_id=actor and id::text=p_data->>'vehicleId' for update;
   if not found then raise sqlstate 'PT404' using message='not_found';end if;
   if not flag and nearby_private.network_load(v.id)>0 then raise sqlstate 'PT409' using message='vehicle_reserved';end if;
   update nearby_private.network_vehicles set available=flag where id=v.id;
   return jsonb_build_object('ok',true);
 elsif p_action='rider_availability' then
   if p_role<>'rider' or not nearby_private.dispatch_member_allowed(actor,'rider') then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'available') is distinct from 'boolean' or jsonb_typeof(p_data->'areaId') is distinct from 'string' then raise sqlstate 'PT400' using message='invalid_network';end if;
   flag:=(p_data->>'available')::boolean;area:=p_data->>'areaId';
   if not exists(select 1 from nearby_private.network_anchors where point_id=area) then raise sqlstate 'PT400' using message='invalid_network';end if;
   perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
   insert into nearby_private.network_riders(user_id,area_id,available) values(actor,area,flag) on conflict(user_id) do update set area_id=excluded.area_id,available=excluded.available,updated_at=clock_timestamp();
   return jsonb_build_object('ok',true);
 elsif p_action='read_notifications' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>50 then raise sqlstate 'PT400' using message='invalid_network';end if;
   insert into nearby_private.network_reads(event_id,user_id,role) select e.id,actor,p_role from nearby_private.network_events e
     where e.id::text in (select value from jsonb_array_elements_text(p_data->'ids')) and nearby_private.network_visible(e.booking_id,p_role,actor)
     on conflict do nothing;
   return jsonb_build_object('ok',true);
 end if;

 if not nearby_private.network_visible(p_booking_id,p_role,actor) then raise sqlstate 'PT404' using message='not_found';end if;
 -- Lock order: booking, network job, then shared fleet advisory lock if needed.
 select * into strict b from public.bookings where id=p_booking_id for update;
 select * into strict n from nearby_private.network_jobs where booking_id=p_booking_id for update;
 if p_action='allocate' then
   if p_role<>'carrier' then raise sqlstate 'PT403' using message='forbidden';end if;
   if n.vehicle_id is not null then return jsonb_build_object('ok',true,'vehicleId',n.vehicle_id);end if;
   if b.status<>'booked' or not exists(select 1 from nearby_private.connected_tasks where booking_id=b.id and role='carrier' and step=1) then raise sqlstate 'PT409' using message='network_gate';end if;
   weight:=nearby_private.network_weight(b.id);
   select r.route->'pickup'->>'id' into pickup_area from nearby_private.pilot_quote_requests r where r.id=b.pilot_request_id;
   perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
   if not exists(select 1 from nearby_private.pilot_assignments a join nearby_private.network_riders rr on rr.user_id=a.user_id
     join public.portal_access pa on pa.user_id=a.user_id and pa.role='rider' and pa.active
     where a.booking_id=b.id and a.role='rider' and a.active and rr.available and rr.updated_at>=now()-interval '8 hours'
     and nearby_private.network_area_region(rr.area_id)=nearby_private.network_area_region(pickup_area)) then raise sqlstate 'PT409' using message='rider_unavailable';end if;
   select x.id into chosen from nearby_private.network_vehicles x join nearby_private.connected_tasks t on t.booking_id=b.id and t.role='owner' and t.user_id=x.owner_id
     join nearby_private.network_anchors a on a.point_id=x.area_id join nearby_private.network_anchors p on p.point_id=pickup_area
     join public.portal_access pa on pa.user_id=x.owner_id and pa.role='owner' and pa.active
     where x.available and weight is not null and x.capacity_kg-nearby_private.network_load(x.id)>=weight
       and nearby_private.network_area_region(x.area_id)=nearby_private.network_area_region(pickup_area)
       and exists(select 1 from public.memberships m where m.user_id=x.owner_id and m.organization_id=cfg.organization_id and m.role='owner' and m.active)
     order by nearby_private.network_distance(a.lng,a.lat,p.lng,p.lat),x.capacity_kg-nearby_private.network_load(x.id)-weight,x.id limit 1;
   if chosen is null then raise sqlstate 'PT409' using message='vehicle_unavailable';end if;
   update nearby_private.network_jobs set vehicle_id=chosen,allocated_at=clock_timestamp() where booking_id=b.id;
   perform nearby_private.network_event(b.id,'vehicle_allocated',p_role);
   return jsonb_build_object('ok',true,'vehicleId',chosen);
 elsif p_action='partner_handoff' then
   if p_role<>'rider' or nearby_private.booking_mode(b.id)<>'direct_partner' then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'tracking') is distinct from 'string' or upper(btrim(p_data->>'tracking'))<>b.tracking_reference then raise sqlstate 'PT400' using message='invalid_scan';end if;
   if b.status<>'picked_up' or not exists(select 1 from nearby_private.partner_trips p where p.booking_id=b.id and p.accepted_at is not null) then raise sqlstate 'PT409' using message='network_gate';end if;
   if exists(select 1 from nearby_private.partner_trips p where p.booking_id=b.id and p.rider_handoff_at is not null) then return jsonb_build_object('ok',true);end if;
   update nearby_private.partner_trips set rider_handoff_at=coalesce(rider_handoff_at,clock_timestamp()) where booking_id=b.id;
   perform nearby_private.network_event(b.id,'partner_handoff',p_role);perform nearby_private.sync_booking(b.id);
   return jsonb_build_object('ok',true);
 elsif p_action='direct_depart' then
   if p_role<>'rider' then raise sqlstate 'PT403' using message='forbidden';end if;
   if nearby_private.booking_mode(b.id) is distinct from 'direct_delivery' then raise sqlstate 'PT409' using message='network_gate';end if;
   if n.direct_departed_at is not null then return jsonb_build_object('ok',true);end if;
   if b.status<>'picked_up' or n.vehicle_id is null then raise sqlstate 'PT409' using message='network_gate';end if;
   update nearby_private.network_jobs set direct_departed_at=clock_timestamp() where booking_id=b.id;
   update public.bookings set status='in_transit' where id=b.id;
   insert into public.tracking_events(booking_id,status,source,occurred_at,actor_id,actor_role) values(b.id,'in_transit','operator',clock_timestamp(),actor,p_role);
   return jsonb_build_object('ok',true);
 elsif p_action='hub_receive' then
   if p_role<>'outlet' then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'tracking') is distinct from 'string' or upper(btrim(p_data->>'tracking'))<>b.tracking_reference then raise sqlstate 'PT400' using message='invalid_scan';end if;
   if n.hub_received_at is not null then return jsonb_build_object('ok',true);end if;
   if b.status<>'picked_up' then raise sqlstate 'PT409' using message='network_gate';end if;
   update nearby_private.network_jobs set hub_received_at=clock_timestamp() where booking_id=b.id;
   perform public.nearby_pilot_advance(p_role,b.id,'picked_up');
   return jsonb_build_object('ok',true);
 elsif p_action='hub_release' then
   if p_role<>'outlet' then raise sqlstate 'PT403' using message='forbidden';end if;
   if n.hub_released_at is not null then return jsonb_build_object('ok',true);end if;
   if b.status<>'in_transit' or n.hub_received_at is null then raise sqlstate 'PT409' using message='network_gate';end if;
   update nearby_private.network_jobs set hub_released_at=clock_timestamp() where booking_id=b.id;
   perform nearby_private.network_event(b.id,'hub_released',p_role);
   return jsonb_build_object('ok',true);
 elsif p_action='deliver' then
   if p_role<>'rider' then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'pin') is distinct from 'string' or p_data->>'pin' !~ '^[0-9]{6}$' then raise sqlstate 'PT400' using message='invalid_pin';end if;
   code:=p_data->>'pin';
   if b.status='delivered' and n.proof_verified_at is not null and code=n.pin_code then return jsonb_build_object('ok',true,'accepted',true);end if;
   if b.status<>'in_transit' or (case when nearby_private.booking_mode(b.id)='direct_delivery' then n.direct_departed_at is null when nearby_private.booking_mode(b.id)='direct_partner' then not exists(select 1 from nearby_private.partner_trips p where p.booking_id=b.id and p.direct_received_at is not null) else n.hub_released_at is null end) or not nearby_private.connected_can_handoff(b.id,b.status) then raise sqlstate 'PT409' using message='network_gate';end if;
   if n.locked_until>clock_timestamp() then return jsonb_build_object('ok',true,'accepted',false,'lockedUntil',n.locked_until);end if;
   if n.locked_until is not null then n.failed_attempts:=0;end if;
   if code<>n.pin_code then
     update nearby_private.network_jobs set failed_attempts=n.failed_attempts+1,locked_until=case when n.failed_attempts+1>=5 then clock_timestamp()+interval '15 minutes' else null end where booking_id=b.id returning locked_until into n.locked_until;
     return jsonb_build_object('ok',true,'accepted',false,'remaining',greatest(0,4-n.failed_attempts),'lockedUntil',n.locked_until);
   end if;
   if p_data?'photo' and jsonb_typeof(p_data->'photo')<>'null' then
     if jsonb_typeof(p_data->'photo') is distinct from 'string' then raise sqlstate 'PT400' using message='invalid_parcel_photo';end if;
     photo:=p_data->>'photo';
     if length(photo)>120000 or photo !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$' then raise sqlstate 'PT400' using message='invalid_parcel_photo';end if;
     begin raw:=decode(substring(photo from 24),'base64');
       if octet_length(raw)<4 or substring(raw from 1 for 3)<>decode('ffd8ff','hex') or substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') then raise sqlstate 'PT400' using message='invalid_parcel_photo';end if;
     exception when others then raise sqlstate 'PT400' using message='invalid_parcel_photo';end;
   end if;
   update nearby_private.network_jobs set proof_verified_at=clock_timestamp(),proof_photo=photo,failed_attempts=0,locked_until=null,
    rider_lng=null,rider_lat=null,rider_location_at=null,location_source=null where booking_id=b.id;
   perform public.nearby_pilot_advance(p_role,b.id,'in_transit');
   return jsonb_build_object('ok',true,'accepted',true);
 elsif p_action='proof_photo' then
   if p_role not in ('customer','merchant','rider','administrator') then raise sqlstate 'PT403' using message='forbidden';end if;
   return jsonb_build_object('ok',true,'photo',n.proof_photo);
 elsif p_action='location' then
   if p_role<>'rider' then raise sqlstate 'PT403' using message='forbidden';end if;
   if b.status not in ('picked_up','in_transit') then raise sqlstate 'PT409' using message='network_gate';end if;
   if jsonb_typeof(p_data->'lng') is distinct from 'number' or jsonb_typeof(p_data->'lat') is distinct from 'number' or jsonb_typeof(p_data->'source') is distinct from 'string' then raise sqlstate 'PT400' using message='invalid_network';end if;
   lng:=(p_data->>'lng')::numeric;lat:=(p_data->>'lat')::numeric;source:=p_data->>'source';
   if lng not between 2 and 15 or lat not between 4 and 14 or source not in ('device','test_pin') then raise sqlstate 'PT400' using message='invalid_network';end if;
   if n.rider_location_at>clock_timestamp()-interval '5 seconds' then return jsonb_build_object('ok',true);end if;
   update nearby_private.network_jobs set rider_lng=round(lng,5),rider_lat=round(lat,5),rider_location_at=clock_timestamp(),location_source=source where booking_id=b.id;
   return jsonb_build_object('ok',true);
 elsif p_action='stop_location' then
   if p_role<>'rider' then raise sqlstate 'PT403' using message='forbidden';end if;
   update nearby_private.network_jobs set rider_lng=null,rider_lat=null,rider_location_at=null,location_source=null where booking_id=b.id;
   return jsonb_build_object('ok',true);
 elsif p_action='settle' then
   if p_role<>'administrator' then raise sqlstate 'PT403' using message='forbidden';end if;
   if n.settled_at is not null then return jsonb_build_object('ok',true);end if;
   if b.status<>'delivered' or n.proof_verified_at is null or not exists(select 1 from nearby_private.connected_tasks where booking_id=b.id and role='administrator' and step=max_step) then raise sqlstate 'PT409' using message='network_gate';end if;
   update nearby_private.network_jobs set settled_at=clock_timestamp() where booking_id=b.id;
   perform nearby_private.network_event(b.id,'simulated_settlement',p_role);
   return jsonb_build_object('ok',true);
 end if;
 raise sqlstate 'PT400' using message='invalid_network';
end $$;
create or replace function nearby_private.interstate_arrive()
returns trigger language plpgsql set search_path='' as $$
declare t nearby_private.interstate_transfers%rowtype; prior uuid;
begin
 if new.role<>'transport_partner' or old.step<>1 or new.step<>2 then return new;end if;
 select * into t from nearby_private.interstate_transfers where booking_id=new.booking_id for update;
 if not found then return new;end if;
 if not (exists(select 1 from nearby_private.network_jobs where booking_id=t.booking_id and hub_released_at is not null) or exists(select 1 from nearby_private.partner_trips p where p.booking_id=t.booking_id and p.direct_received_at is not null))
 or not nearby_private.dispatch_eligible(t.destination_outlet,'outlet') then raise sqlstate 'PT409' using message='network_gate';end if;
 select user_id into prior from nearby_private.pilot_assignments where booking_id=t.booking_id and role='outlet' and active;
 update nearby_private.interstate_transfers set arrived_at=clock_timestamp(),origin_outlet=prior where booking_id=t.booking_id;
 if nearby_private.booking_mode(t.booking_id)='direct_partner' then
  insert into nearby_private.pilot_assignments(booking_id,role,user_id) values(t.booking_id,'outlet',t.destination_outlet);
 else
  if prior is null then raise sqlstate 'PT409' using message='network_gate';end if;
  update nearby_private.pilot_assignments set user_id=t.destination_outlet,assigned_at=clock_timestamp() where booking_id=t.booking_id and role='outlet';
 end if;
 if prior is not null then perform nearby_private.sync_emit(prior,'outlet');end if;
 perform nearby_private.network_event(t.booking_id,'destination_arrived','transport_partner');
 perform nearby_private.sync_booking(t.booking_id);
 return new;
end $$;
create or replace function public.nearby_pilot_partner_progress(p_role text,p_booking_id uuid,p_action text,p_reference text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); t nearby_private.partner_trips%rowtype; n nearby_private.network_jobs%rowtype; status text; ref text:=upper(btrim(p_reference));
begin
 if p_role<>'transport_partner' or not nearby_private.partner_operator_valid(actor) then raise sqlstate 'PT403' using message='forbidden';end if;
 if not nearby_private.network_visible(p_booking_id,p_role,actor) then raise sqlstate 'PT404' using message='not_found';end if;
 select b.status into status from public.bookings b where b.id=p_booking_id for update;
 select * into strict n from nearby_private.network_jobs where booking_id=p_booking_id for update;
 select * into t from nearby_private.partner_trips where booking_id=p_booking_id and operator_id=actor for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p_action='accept' then
  if ref is null or ref !~ '^[A-Z0-9][A-Z0-9._/-]{3,63}$' then raise sqlstate 'PT400' using message='invalid_partner';end if;
  if t.accepted_at is not null then
   if t.external_reference<>ref then raise sqlstate 'PT409' using message='partner_conflict';end if;return jsonb_build_object('ok',true);
  end if;
  if status<>'booked' then raise sqlstate 'PT409' using message='network_gate';end if;
  begin update nearby_private.partner_trips set external_reference=ref,accepted_at=clock_timestamp() where booking_id=p_booking_id;
  exception when unique_violation then raise sqlstate 'PT409' using message='partner_conflict';end;
  perform public.nearby_pilot_operation_advance(p_role,p_booking_id,0);
 elsif p_action='receive' then
  if nearby_private.booking_mode(p_booking_id)<>'direct_partner' or ref is null or not exists(select 1 from public.bookings b where b.id=p_booking_id and b.tracking_reference=ref) then raise sqlstate 'PT400' using message='invalid_scan';end if;
  if t.direct_received_at is not null then return jsonb_build_object('ok',true);end if;
  if status<>'picked_up' or t.rider_handoff_at is null or t.accepted_at is null then raise sqlstate 'PT409' using message='network_gate';end if;
  update nearby_private.partner_trips set direct_received_at=clock_timestamp() where booking_id=p_booking_id;
  update nearby_private.interstate_transfers set origin_rider=(select user_id from nearby_private.pilot_assignments where booking_id=p_booking_id and role='rider') where booking_id=p_booking_id;
  update public.bookings set status='in_transit' where id=p_booking_id;
  insert into public.tracking_events(booking_id,status,source,occurred_at,actor_id,actor_role) values(p_booking_id,'in_transit','operator',clock_timestamp(),actor,null);
  update nearby_private.pilot_assignments set active=false where booking_id=p_booking_id and role='rider';
 elsif p_action='depart' then
  if t.departed_at is not null then return jsonb_build_object('ok',true);end if;
  if status<>'in_transit' or t.accepted_at is null or (n.hub_released_at is null and t.direct_received_at is null) then raise sqlstate 'PT409' using message='network_gate';end if;
  update nearby_private.partner_trips set departed_at=clock_timestamp() where booking_id=p_booking_id;
 elsif p_action='arrive' then
  if t.arrived_at is not null then return jsonb_build_object('ok',true);end if;
  if status<>'in_transit' or t.departed_at is null then raise sqlstate 'PT409' using message='network_gate';end if;
  update nearby_private.partner_trips set arrived_at=clock_timestamp() where booking_id=p_booking_id;
  perform public.nearby_pilot_operation_advance(p_role,p_booking_id,1);
 else raise sqlstate 'PT400' using message='invalid_partner';end if;
 perform nearby_private.network_event(p_booking_id,'partner_'||p_action,p_role);
 perform nearby_private.sync_booking(p_booking_id);
 return jsonb_build_object('ok',true);
end $$;
create or replace function nearby_private.network_job_data(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('allocated',n.vehicle_id is not null,'vehicle',case when v.id is null then null else jsonb_build_object('label',v.label,'kind',v.kind,'capacityKg',v.capacity_kg) end,
 'transfer',(select jsonb_build_object('destinationArea',t.destination_area,'destinationVehicle',case when p_role in ('rider','outlet','carrier','administrator') then (select jsonb_build_object('label',dv.label,'kind',dv.kind,'capacityKg',dv.capacity_kg) from nearby_private.network_vehicles dv where dv.id=t.destination_vehicle) else null end,'arrivedAt',t.arrived_at,'receivedAt',t.received_at,'releasedAt',t.released_at)
 from nearby_private.interstate_transfers t where t.booking_id=p_id),
 'routeMode',nearby_private.booking_mode(p_id),'directDepartedAt',n.direct_departed_at,
 'partnerTrip',(select jsonb_build_object('companyName',p.company_name,'reference',t.external_reference,'acceptedAt',t.accepted_at,'riderHandoffAt',t.rider_handoff_at,'directReceivedAt',t.direct_received_at,'departedAt',t.departed_at,'arrivedAt',t.arrived_at,'source','partner_reported') from nearby_private.partner_trips t join nearby_private.partner_profiles p on p.provider_id=t.provider_id where t.booking_id=p_id),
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

revoke all on function nearby_private.direct_partner_available(text,text,numeric) from public,anon,authenticated;
commit;
