-- Partner-operated marketplace and manager-controlled hybrid routing.
-- All rates and partner actions are protected pilot records, never external
-- API confirmations or actual money movement. No company is pre-approved.
begin;
create table nearby_private.partner_profiles(
 provider_id uuid primary key references public.providers(id),
 operator_id uuid not null unique references public.profiles(id),
 company_name text not null check(length(company_name) between 2 and 80),
 state text not null default 'pending' check(state in ('pending','approved','paused')),
 revision bigint not null default 0, created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz, reviewed_by uuid references public.profiles(id)
);
create table nearby_private.partner_rates(
 id uuid primary key default gen_random_uuid(), provider_id uuid not null references nearby_private.partner_profiles(provider_id),
 origin_area text not null references nearby_private.network_anchors(point_id),
 destination_area text not null references nearby_private.network_anchors(point_id),
 max_kg numeric(8,2) not null check(max_kg between .01 and 25),
 eta_hours integer not null check(eta_hours between 1 and 336),
 components jsonb not null, enabled boolean not null default true,
 approved_by uuid not null references public.profiles(id), approved_at timestamptz not null default clock_timestamp(),
 check(origin_area<>destination_area), unique(provider_id,origin_area,destination_area)
);
create table nearby_private.partner_trips(
 booking_id uuid primary key references public.bookings(id),
 provider_id uuid not null references nearby_private.partner_profiles(provider_id),
 operator_id uuid not null references public.profiles(id), rate_snapshot jsonb not null,
 external_reference text, accepted_at timestamptz, departed_at timestamptz, arrived_at timestamptz,
 unique(provider_id,external_reference),
 check((accepted_at is null)=(external_reference is null)),
 check(departed_at is null or accepted_at is not null),check(arrived_at is null or departed_at is not null)
);
create table nearby_private.hybrid_config(
 singleton boolean primary key default true check(singleton),revision bigint not null default 0,
 direct_enabled boolean not null default false, max_km numeric not null default 15 check(max_km between 1 and 50),
 max_kg numeric not null default 5 check(max_kg between .01 and 25)
);
insert into nearby_private.hybrid_config default values;
alter table nearby_private.network_jobs add column direct_departed_at timestamptz;
alter table nearby_private.partner_profiles enable row level security;
alter table nearby_private.partner_rates enable row level security;
alter table nearby_private.partner_trips enable row level security;
alter table nearby_private.hybrid_config enable row level security;
revoke all on nearby_private.partner_profiles,nearby_private.partner_rates,nearby_private.partner_trips,nearby_private.hybrid_config from public,anon,authenticated;

create function nearby_private.partner_operator_valid(p_actor uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active
 join nearby_private.connected_config c on c.organization_id=m.organization_id
 where a.user_id=p_actor and a.role='transport_partner' and a.active)
$$;
create function nearby_private.partner_component_total(p_components jsonb)
returns bigint language plpgsql immutable set search_path='' as $$
declare k text; v numeric; total bigint:=0;
begin
 if jsonb_typeof(p_components) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_components))<>6 then raise sqlstate 'PT400' using message='invalid_partner';end if;
 foreach k in array array['pickup','originHub','linehaul','destinationHub','lastMile','platform'] loop
  if jsonb_typeof(p_components->k) is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_partner';end if;
  v:=(p_components->>k)::numeric;
  if v<>trunc(v) or v<0 or v>100000000 then raise sqlstate 'PT400' using message='invalid_partner';end if;total:=total+v;
 end loop;
 if total<100 or total>100000000 or (p_components->>'linehaul')::numeric<100 then raise sqlstate 'PT400' using message='invalid_partner';end if;
 return total;
end $$;
create function nearby_private.partner_profile_payload(p_id uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('providerId',p.provider_id,'companyName',p.company_name,'state',p.state,'revision',p.revision,'mode','manual_portal',
 'reviewedAt',p.reviewed_at,'rates',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'originArea',r.origin_area,'destinationArea',r.destination_area,'maxKg',r.max_kg,'etaHours',r.eta_hours,'components',r.components,'enabled',r.enabled,'totalMinor',nearby_private.partner_component_total(r.components)) order by r.origin_area,r.destination_area) from nearby_private.partner_rates r where r.provider_id=p.provider_id),'[]'::jsonb))
 from nearby_private.partner_profiles p where p.provider_id=p_id
$$;
create function public.nearby_pilot_marketplace(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); profiles jsonb; h nearby_private.hybrid_config%rowtype;
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role<>'transport_partner' or not nearby_private.partner_operator_valid(actor) then raise sqlstate 'PT403' using message='forbidden';end if;
 select coalesce(jsonb_agg(nearby_private.partner_profile_payload(p.provider_id) order by p.created_at),'[]') into profiles from nearby_private.partner_profiles p where p_role='administrator' or p.operator_id=actor;
 select * into h from nearby_private.hybrid_config where singleton;
 return jsonb_build_object('partners',profiles,'pilotOnly',true,'hybrid',case when p_role='administrator' then jsonb_build_object('revision',h.revision,'directEnabled',h.direct_enabled,'maxKm',h.max_km,'maxKg',h.max_kg) else null end);
end $$;
create function public.nearby_pilot_marketplace_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); p nearby_private.partner_profiles%rowtype; h nearby_private.hybrid_config%rowtype; id uuid; org uuid; name text; origin text; dest text; kg numeric; eta numeric; expected numeric; next_state text;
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
  if (select count(*) from nearby_private.partner_rates where provider_id=p.provider_id)>=100 and not exists(select 1 from nearby_private.partner_rates where provider_id=p.provider_id and origin_area=origin and destination_area=dest) then raise sqlstate 'PT429' using message='network_capacity';end if;
  insert into nearby_private.partner_rates(provider_id,origin_area,destination_area,max_kg,eta_hours,components,enabled,approved_by)
  values(p.provider_id,origin,dest,kg,eta::int,p_data->'components',(p_data->>'enabled')::boolean,actor)
  on conflict(provider_id,origin_area,destination_area) do update set max_kg=excluded.max_kg,eta_hours=excluded.eta_hours,components=excluded.components,enabled=excluded.enabled,approved_by=excluded.approved_by,approved_at=clock_timestamp();
  update nearby_private.partner_profiles set revision=revision+1 where provider_id=p.provider_id;
 else raise sqlstate 'PT400' using message='invalid_partner';end if;
 perform nearby_private.sync_emit(p.operator_id,'transport_partner');
 return public.nearby_pilot_marketplace(p_role);
end $$;
-- Frozen price components in integer kobo; no unapproved company or fictitious external API call.
create function nearby_private.partner_offers(p_pickup text,p_dropoff text,p_weight numeric)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(x.offer order by x.total,x.provider_id),'[]') from (
 select r.provider_id,nearby_private.partner_component_total(r.components) total,
 jsonb_build_object('providerId',r.provider_id,'provider',p.company_name,'service','Partner linehaul','icon','truck',
 'estimate',r.eta_hours::text||' hours (partner-declared estimate)','amount',jsonb_build_object('minor',nearby_private.partner_component_total(r.components),'currency','NGN'),
 'breakdown',jsonb_build_object('base',(r.components->>'pickup')::bigint+(r.components->>'originHub')::bigint+(r.components->>'destinationHub')::bigint+(r.components->>'lastMile')::bigint,'route',(r.components->>'linehaul')::bigint,'parcel',(r.components->>'platform')::bigint),
 'components',r.components,'partnerRateId',r.id,'source','manual','eligible',true,'routeMode','hub_to_hub','integrationMode','manual_portal') offer
 from nearby_private.partner_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id join public.providers v on v.id=r.provider_id
 where r.enabled and p.state='approved' and v.status='verified' and nearby_private.partner_operator_valid(p.operator_id)
 and r.origin_area=p_pickup and r.destination_area=p_dropoff and p_weight<=r.max_kg
 and nearby_private.interstate_availability(p_pickup,p_dropoff,p_weight)='eligible'
 order by total,r.provider_id limit 20
 ) x
$$;
create function nearby_private.hybrid_mode(p_pickup text,p_dropoff text,p_weight numeric,p_km numeric)
returns text language sql stable set search_path='' as $$
 select case when exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled)
 and exists(select 1 from nearby_private.hybrid_config where singleton and direct_enabled and p_km<=max_km and p_weight<=max_kg)
 and nearby_private.network_area_region(p_pickup)=nearby_private.network_area_region(p_dropoff)
 and exists(select 1 from nearby_private.pilot_catalog c cross join lateral jsonb_array_elements(c.catalog->'points') a cross join lateral jsonb_array_elements(c.catalog->'points') b where a->>'id'=p_pickup and b->>'id'=p_dropoff and a->>'city'=b->>'city')
 then 'direct_delivery' when nearby_private.network_area_region(p_pickup)<>nearby_private.network_area_region(p_dropoff) then 'hub_to_hub' else 'origin_hub' end
$$;
create function nearby_private.marketplace_preview(p_pickup text,p_dropoff text,p_size text,p_weight numeric,p_stops jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb; mode text; availability text; offers jsonb;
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
 select coalesce(jsonb_agg(v||jsonb_build_object('routeMode',mode) order by ord),'[]') into offers from jsonb_array_elements(result->'offers') with ordinality a(v,ord);
 offers:=offers||nearby_private.partner_offers(p_pickup,p_dropoff,p_weight);
 select jsonb_agg(v order by (v->'amount'->>'minor')::bigint,v->>'providerId') into offers from jsonb_array_elements(offers) v;
 return result||jsonb_build_object('offers',offers,'routeMode',mode,'serviceAvailability',availability,'capacityReserved',false);
end $$;

create or replace function public.nearby_pilot_price_preview(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric,p_stops jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); normalized jsonb;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 normalized:=nearby_private.network_validate_stops(p_pickup_id,p_dropoff_id,p_stops);
 return nearby_private.marketplace_preview(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,normalized);
end $$;
create or replace function nearby_private.reprice_pilot_quote(p_role text,p_quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); r jsonb; v jsonb; o jsonb; metadata jsonb; request_id uuid:=(p_quote->>'id')::uuid; original public.quotes%rowtype;
begin
 select route into strict r from nearby_private.pilot_quote_requests where id=request_id and customer_id=actor and portal_role=p_role;
 v:=nearby_private.marketplace_preview(r->'pickup'->>'id',r->'dropoff'->>'id',r->>'parcelType',(r->'parcelDetails'->>'weightKg')::numeric,r->'stops');
 metadata:=v-'offers';
 select * into strict original from public.quotes where pilot_request_id=request_id and customer_id=actor order by id limit 1;
 for o in select value from jsonb_array_elements(v->'offers') loop
  if o->>'integrationMode'='manual_portal' then
   insert into public.quotes(customer_id,provider_id,origin_id,destination_id,amount_minor,pricing_components,source,expires_at,pilot_request_id,pilot_offer)
   values(actor,(o->>'providerId')::uuid,original.origin_id,original.destination_id,(o->'amount'->>'minor')::bigint,o->'breakdown','manual',original.expires_at,request_id,o);
  else
   update public.quotes set amount_minor=(o->'amount'->>'minor')::bigint,pricing_components=o->'breakdown',pilot_offer=o
   where pilot_request_id=request_id and provider_id=(o->>'providerId')::uuid and customer_id=actor;
   if not found then raise sqlstate 'PT409' using message='tariff_conflict';end if;
  end if;
 end loop;
 p_quote:=jsonb_set(p_quote,'{offers}',v->'offers');
 update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('pricing',metadata) where id=request_id and customer_id=actor;
 return jsonb_set(p_quote,'{route,pricing}',metadata);
end $$;
-- Only the selected server-frozen offer determines the actual route.
create function nearby_private.booking_mode(p_booking uuid)
returns text language sql stable set search_path='' as $$
 select q.pilot_offer->>'routeMode' from public.bookings b join public.quotes q on q.id=b.quote_id where b.id=p_booking
$$;
create function nearby_private.marketplace_booking_guard()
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
   or nearby_private.interstate_availability(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric)<>'eligible' then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 elsif o->>'routeMode'='direct_delivery' then
  perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
  if nearby_private.hybrid_mode(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric,(r->'pricing'->>'distanceKm')::numeric)<>'direct_delivery'
   or not exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
   or not exists(select 1 from nearby_private.network_config where singleton and enabled) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 end if;
 return new;
end $$;
create trigger marketplace_booking_guard before insert on public.bookings for each row execute function nearby_private.marketplace_booking_guard();
create or replace function nearby_private.enroll_connected_booking()
returns trigger language plpgsql set search_path='' as $$
declare cfg nearby_private.connected_config%rowtype; req nearby_private.pilot_quote_requests%rowtype; partner uuid; o jsonb;
begin
  if new.pilot_request_id is null then return new; end if;
  select * into cfg from nearby_private.connected_config where singleton and enroll_new;
  if not found then return new; end if;
  select * into strict req from nearby_private.pilot_quote_requests where id=new.pilot_request_id;
  select pilot_offer into o from public.quotes where id=new.quote_id;
  if o->>'integrationMode'='manual_portal' then
   select operator_id into strict partner from nearby_private.partner_profiles where provider_id=new.provider_id and state='approved';
   cfg.transport_id:=partner;
   insert into nearby_private.partner_trips(booking_id,provider_id,operator_id,rate_snapshot) values(new.id,new.provider_id,partner,o);
  end if;
  if not exists(select 1 from nearby_private.pilot_config where singleton and enabled and organization_id=cfg.organization_id)
     or not exists(select 1 from public.providers where id=new.provider_id and organization_id=cfg.organization_id)
     or exists(select 1 from (values ('owner',cfg.owner_id),('carrier',cfg.carrier_id),('transport_partner',cfg.transport_id),('administrator',cfg.admin_id)) v(portal,actor)
       where not exists(select 1 from public.portal_access a where a.user_id=v.actor and a.role=v.portal and a.active)
       or (v.portal<>'administrator' and not exists(select 1 from public.memberships m where m.organization_id=cfg.organization_id and m.user_id=v.actor and m.role=v.portal and m.active))) then
    raise sqlstate 'PT503' using message='assignment_unavailable';
  end if;
  insert into nearby_private.connected_tasks(booking_id,role,user_id,max_step) values
    (new.id,req.portal_role,req.customer_id,1),(new.id,'owner',cfg.owner_id,1),
    (new.id,'carrier',cfg.carrier_id,1),(new.id,'administrator',cfg.admin_id,1);
  if req.route->>'type'='interstate' then
    insert into nearby_private.connected_tasks(booking_id,role,user_id,max_step) values(new.id,'transport_partner',cfg.transport_id,2);
  end if;
  return new;
end $$;
create or replace function nearby_private.dispatch_select_assignment()
returns trigger language plpgsql set search_path='' as $$
declare pickup text;weight numeric;chosen uuid;
begin
 if new.role not in ('owner','rider','outlet') then return new;end if;
 if new.role='outlet' and nearby_private.booking_mode(new.booking_id)='direct_delivery' then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return new;end if;
 select q.route->'pickup'->>'id',(q.route->'parcelDetails'->>'weightKg')::numeric into pickup,weight
 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id where b.id=new.booking_id;
 select candidate_id into chosen from nearby_private.dispatch_candidates(pickup,weight,new.role)
 order by active_jobs,distance_km,candidate_id limit 1;
 if chosen is null then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 new.user_id:=chosen;return new;
end $$;
create or replace function nearby_private.network_guard_status()
returns trigger language plpgsql set search_path='' as $$
declare n nearby_private.network_jobs%rowtype;
begin
 if old.status=new.status then return new;end if;
 select * into n from nearby_private.network_jobs where booking_id=old.id;
 if not found then return new;end if;
 if (old.status='booked' and n.vehicle_id is null) or (old.status='picked_up' and (case when nearby_private.booking_mode(old.id)='direct_delivery' then n.direct_departed_at is null else n.hub_received_at is null end))
 or (old.status='in_transit' and ((case when nearby_private.booking_mode(old.id)='direct_delivery' then n.direct_departed_at is null else n.hub_released_at is null end) or n.proof_verified_at is null)) then
 raise sqlstate 'PT409' using message='network_gate';end if;
 return new;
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
   if b.status<>'in_transit' or (case when nearby_private.booking_mode(b.id)='direct_delivery' then n.direct_departed_at is null else n.hub_released_at is null end) or not nearby_private.connected_can_handoff(b.id,b.status) then raise sqlstate 'PT409' using message='network_gate';end if;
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

create function nearby_private.partner_task_guard()
returns trigger language plpgsql set search_path='' as $$
declare t nearby_private.partner_trips%rowtype;
begin
 if new.role<>'transport_partner' or new.step=old.step then return new;end if;
 select * into t from nearby_private.partner_trips where booking_id=new.booking_id;
 if found and ((new.step=1 and t.accepted_at is null) or (new.step=2 and t.arrived_at is null)) then raise sqlstate 'PT409' using message='network_gate';end if;
 return new;
end $$;
create trigger nearby_partner_task_guard before update of step on nearby_private.connected_tasks for each row execute function nearby_private.partner_task_guard();
create function public.nearby_pilot_partner_progress(p_role text,p_booking_id uuid,p_action text,p_reference text)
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
 elsif p_action='depart' then
  if t.departed_at is not null then return jsonb_build_object('ok',true);end if;
  if status<>'in_transit' or t.accepted_at is null or n.hub_released_at is null then raise sqlstate 'PT409' using message='network_gate';end if;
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
 'partnerTrip',(select jsonb_build_object('companyName',p.company_name,'reference',t.external_reference,'acceptedAt',t.accepted_at,'departedAt',t.departed_at,'arrivedAt',t.arrived_at,'source','partner_reported') from nearby_private.partner_trips t join nearby_private.partner_profiles p on p.provider_id=t.provider_id where t.booking_id=p_id),
 'allocatedAt',n.allocated_at,'hubReceivedAt',n.hub_received_at,'hubReleasedAt',n.hub_released_at,
 'proofVerifiedAt',n.proof_verified_at,'hasProofPhoto',n.proof_photo is not null,'settledAt',n.settled_at,
 'pin',case when p_role in ('customer','merchant') and b.status<>'delivered' then n.pin_code else null end,
 'pinLockedUntil',case when p_role='rider' then n.locked_until else null end,
 'location',case when b.status in ('picked_up','in_transit') and n.rider_location_at>=now()-interval '5 minutes'
   then jsonb_build_object('lng',n.rider_lng,'lat',n.rider_lat,'at',n.rider_location_at,'source',n.location_source) else null end,
 'financial',jsonb_build_object('allocationPending',(coalesce(nearby_private.booking_mode(p_id)='direct_delivery',false) or exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)),'amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,
 'currency',b.currency,'collected',false,'shares',coalesce((select jsonb_agg(jsonb_build_object('role',l.role,'amountMinor',l.amount_minor) order by l.role)
 from nearby_private.network_ledger l where l.booking_id=p_id and (p_role='administrator' or (l.role=p_role and coalesce(nearby_private.booking_mode(p_id),'')<>'direct_delivery' and not exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)))),'[]'::jsonb)))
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
  if nearby_private.booking_mode(p_booking_id)='direct_delivery' or exists(select 1 from nearby_private.interstate_transfers where booking_id=p_booking_id) then raise sqlstate 'PT409' using message='settlement_disputed';end if;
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

revoke all on function nearby_private.partner_operator_valid(uuid),nearby_private.partner_component_total(jsonb),nearby_private.partner_profile_payload(uuid),nearby_private.partner_offers(text,text,numeric),nearby_private.hybrid_mode(text,text,numeric,numeric),nearby_private.marketplace_preview(text,text,text,numeric,jsonb),nearby_private.booking_mode(uuid),nearby_private.marketplace_booking_guard(),nearby_private.partner_task_guard() from public,anon,authenticated;
revoke all on function public.nearby_pilot_marketplace(text),public.nearby_pilot_marketplace_action(text,text,jsonb),public.nearby_pilot_partner_progress(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_marketplace(text),public.nearby_pilot_marketplace_action(text,text,jsonb),public.nearby_pilot_partner_progress(text,uuid,text,text) to authenticated;
commit;
