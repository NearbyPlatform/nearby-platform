-- Managed private-pilot tariffs. Published versions are immutable, quotes freeze
-- server-calculated amounts, and no live money or road-provider call is enabled.
begin;
create table nearby_private.tariff_versions(
 revision bigint generated always as identity primary key,
 rules jsonb not null, published_by uuid not null references public.profiles(id),
 published_at timestamptz not null default clock_timestamp()
);
alter table nearby_private.tariff_versions enable row level security;
revoke all on nearby_private.tariff_versions from public,anon,authenticated;

create function nearby_private.require_pilot_manager(p_role text)
returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
begin
 if p_role<>'administrator' or not exists(select 1 from nearby_private.connected_config where singleton and admin_id=actor) then
  raise sqlstate 'PT403' using message='forbidden';
 end if;
 return actor;
end $$;

-- Rules cover every distance through 3000 estimate km for all three route types.
-- Each band has a total-distance rate (not marginal tier billing), a base and
-- weight rate, with explicit service premiums. All money uses integer kobo.
create function nearby_private.validate_tariff_rules(p_rules jsonb)
returns void language plpgsql immutable set search_path='' as $$
declare k text; band jsonb; max_km numeric; prior numeric; field text; val numeric;
begin
 if jsonb_typeof(p_rules) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_rules))<>3 then
  raise sqlstate 'PT400' using message='invalid_tariff';
 end if;
 foreach k in array array['local','intrastate','interstate'] loop
  if jsonb_typeof(p_rules->k) is distinct from 'array' or jsonb_array_length(p_rules->k) not between 1 and 8 then
   raise sqlstate 'PT400' using message='invalid_tariff';end if;
  prior:=0;
  for band in select value from jsonb_array_elements(p_rules->k) loop
   if jsonb_typeof(band) is distinct from 'object' or (select count(*) from jsonb_object_keys(band))<>6 then
    raise sqlstate 'PT400' using message='invalid_tariff';end if;
   foreach field in array array['maxKm','baseMinor','perKmMinor','perKgMinor','standardMinor','expressMinor'] loop
    if jsonb_typeof(band->field) is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_tariff';end if;
    val:=(band->>field)::numeric;
    if val<>trunc(val) or val<0 or val>10000000 then raise sqlstate 'PT400' using message='invalid_tariff';end if;
   end loop;
   max_km:=(band->>'maxKm')::numeric;
   if max_km<=prior or max_km>3000 or (band->>'baseMinor')::numeric<100 or (band->>'expressMinor')::numeric<(band->>'standardMinor')::numeric
    or (band->>'baseMinor')::numeric+max_km*(band->>'perKmMinor')::numeric+25*(band->>'perKgMinor')::numeric+(band->>'expressMinor')::numeric>100000000 then
    raise sqlstate 'PT400' using message='invalid_tariff';end if;
   prior:=max_km;
  end loop;
  if prior<>3000 then raise sqlstate 'PT400' using message='invalid_tariff';end if;
 end loop;
end $$;
create function public.nearby_pilot_tariff_settings(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); t nearby_private.tariff_versions%rowtype;
begin
 select * into t from nearby_private.tariff_versions order by revision desc limit 1;
 return jsonb_build_object('revision',coalesce(t.revision,0),'rules',t.rules,'publishedAt',t.published_at,'pilotOnly',true);
end $$;
create function public.nearby_pilot_tariff_publish(p_role text,p_expected_revision bigint,p_rules jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); t nearby_private.tariff_versions%rowtype; current_revision bigint;
begin
 perform nearby_private.validate_tariff_rules(p_rules);
 perform pg_advisory_xact_lock(hashtextextended('nearby:tariff:publish',0));
 select coalesce(max(revision),0) into current_revision from nearby_private.tariff_versions;
 if p_expected_revision is distinct from current_revision then raise sqlstate 'PT409' using message='tariff_conflict';end if;
 insert into nearby_private.tariff_versions(rules,published_by) values(p_rules,actor) returning * into t;
 return jsonb_build_object('revision',t.revision,'rules',t.rules,'publishedAt',t.published_at,'pilotOnly',true);
end $$;

-- This calculation is common to live price previews and booked quote snapshots.
-- The distance is a transparent straight-line estimate, not an inaccurate road ETA.
create function nearby_private.calculate_tariff(p_pickup text,p_dropoff text,p_size text,p_weight numeric,p_stops jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare cat jsonb; a jsonb; b jsonb; route_type text; route_label text; km numeric; source text; t nearby_private.tariff_versions%rowtype;
 band jsonb; offer jsonb; result jsonb:='[]'; base bigint; route_charge bigint; weight_charge bigint; premium bigint; total bigint; mapped uuid; org uuid;
begin
 if p_size is null or p_size not in ('documents','small','medium') or p_weight is null or p_weight not between 0.01 and 25 or p_weight<>round(p_weight,2) then
  raise sqlstate 'PT400' using message='invalid_parcel';end if;
 select catalog into strict cat from nearby_private.pilot_catalog where singleton;
 select value into a from jsonb_array_elements(cat->'points') where value->>'id'=p_pickup;
 select value into b from jsonb_array_elements(cat->'points') where value->>'id'=p_dropoff;
 if a is null or b is null or (p_pickup=p_dropoff and p_stops is null) then raise sqlstate 'PT400' using message='invalid_route';end if;
 route_type:=case when a->>'region'<>b->>'region' then 'interstate' when a->>'city'<>b->>'city' then 'intrastate' else 'local' end;
 route_label:=case route_type when 'interstate' then 'Interstate delivery' when 'intrastate' then 'Within state / FCT' else 'Within city' end;
 if p_stops is not null then km:=(p_stops->>'straightLineKm')::numeric;source:='declared_pin';
 else
 select nearby_private.network_distance(x.lng,x.lat,y.lng,y.lat) into km from nearby_private.network_anchors x,nearby_private.network_anchors y where x.point_id=p_pickup and y.point_id=p_dropoff;
 source:='area_centres';end if;
 if km is null or km<=0 or km>3000 then raise sqlstate 'PT400' using message='invalid_route';end if;
 select * into t from nearby_private.tariff_versions order by revision desc limit 1;
 if t.revision is not null then
  select value into band from jsonb_array_elements(t.rules->route_type) with ordinality x(value,ord)
  where (value->>'maxKm')::numeric>=km order by ord limit 1;
  if band is null then raise sqlstate 'PT503' using message='tariff_unavailable';end if;
 end if;
 select organization_id into org from nearby_private.pilot_config where singleton;
 for offer in select value from jsonb_array_elements(cat->'rates'->route_type->p_size) loop
  select m.provider_id into mapped from nearby_private.pilot_provider_map m join public.providers p on p.id=m.provider_id
  where m.alias=offer->>'providerId' and p.organization_id=org and p.module_id='logistics' and p.status='verified';
  if mapped is null then continue;end if;
  if t.revision is not null then
   premium:=case offer->>'providerId' when 'demo-direct' then (band->>'standardMinor')::bigint when 'demo-priority' then (band->>'expressMinor')::bigint else 0 end;
   base:=(band->>'baseMinor')::bigint+premium;
   route_charge:=ceil(km*(band->>'perKmMinor')::numeric)::bigint;
   weight_charge:=ceil(p_weight*(band->>'perKgMinor')::numeric)::bigint;
   total:=base+route_charge+weight_charge;
   offer:=offer||jsonb_build_object('amount',jsonb_build_object('minor',total,'currency','NGN'),'breakdown',jsonb_build_object('base',base,'route',route_charge,'parcel',weight_charge),'tariffRevision',t.revision);
  end if;
  result:=result||jsonb_build_array(jsonb_set(offer,'{providerId}',to_jsonb(mapped)));
 end loop;
 if jsonb_array_length(result)=0 then raise sqlstate 'PT503' using message='provider_unavailable';end if;
 return jsonb_build_object('type',route_type,'label',route_label,'pickupRegion',a->>'region','dropoffRegion',b->>'region',
 'distanceKm',km,'distanceSource',source,'approximateDistance',true,'tariffRevision',coalesce(t.revision,0),
 'managed',t.revision is not null,'bandMaxKm',band->'maxKm','offers',result,'currency','NGN','pilotOnly',true);
end $$;
create function public.nearby_pilot_price_preview(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric,p_stops jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); normalized jsonb;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 normalized:=nearby_private.network_validate_stops(p_pickup_id,p_dropoff_id,p_stops);
 return nearby_private.calculate_tariff(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,normalized);
end $$;
create function nearby_private.reprice_pilot_quote(p_role text,p_quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); r jsonb; v jsonb; o jsonb; metadata jsonb; request_id uuid:=(p_quote->>'id')::uuid;
begin
 select route into strict r from nearby_private.pilot_quote_requests where id=request_id and customer_id=actor and portal_role=p_role;
 v:=nearby_private.calculate_tariff(r->'pickup'->>'id',r->'dropoff'->>'id',r->>'parcelType',(r->'parcelDetails'->>'weightKg')::numeric,r->'stops');
 metadata:=v-'offers';
 -- Preserve the existing catalogue when no manager has published rates.
 if (v->>'managed')::boolean then
  for o in select value from jsonb_array_elements(v->'offers') loop
   update public.quotes set amount_minor=(o->'amount'->>'minor')::bigint,pricing_components=o->'breakdown',pilot_offer=o
   where pilot_request_id=request_id and provider_id=(o->>'providerId')::uuid and customer_id=actor;
   if not found then raise sqlstate 'PT409' using message='tariff_conflict';end if;
  end loop;
  p_quote:=jsonb_set(p_quote,'{offers}',v->'offers');
 end if;
 update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('pricing',metadata) where id=request_id and customer_id=actor;
 return jsonb_set(p_quote,'{route,pricing}',metadata);
end $$;
create or replace function public.nearby_pilot_quote_details(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select nearby_private.reprice_pilot_quote(p_role,nearby_private.network_quote_details(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,p_details,null))
$$;
create or replace function public.nearby_pilot_quote_network(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb,p_stops jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select nearby_private.reprice_pilot_quote(p_role,nearby_private.network_quote_details(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,p_details,p_stops))
$$;
revoke all on function nearby_private.require_pilot_manager(text),nearby_private.validate_tariff_rules(jsonb),nearby_private.calculate_tariff(text,text,text,numeric,jsonb),nearby_private.reprice_pilot_quote(text,jsonb) from public,anon,authenticated;
revoke all on function public.nearby_pilot_tariff_settings(text),public.nearby_pilot_tariff_publish(text,bigint,jsonb),public.nearby_pilot_price_preview(text,text,text,text,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_tariff_settings(text),public.nearby_pilot_tariff_publish(text,bigint,jsonb),public.nearby_pilot_price_preview(text,text,text,text,numeric,jsonb) to authenticated;

-- An optional manager-controlled roster of already authorized organization members.
create table nearby_private.dispatch_pool_config(singleton boolean primary key default true check(singleton),enabled boolean not null default false,revision bigint not null default 0);
insert into nearby_private.dispatch_pool_config default values;
create table nearby_private.dispatch_pool_members(
 user_id uuid not null references public.profiles(id),role text not null check(role in ('rider','owner','outlet')),
 area_id text not null references nearby_private.network_anchors(point_id),max_jobs integer not null check(max_jobs between 1 and 30),
 primary key(user_id,role)
);
alter table nearby_private.dispatch_pool_config enable row level security;
alter table nearby_private.dispatch_pool_members enable row level security;
revoke all on nearby_private.dispatch_pool_config,nearby_private.dispatch_pool_members from public,anon,authenticated;
create function nearby_private.dispatch_eligible(p_user uuid,p_role text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active
 join nearby_private.connected_config c on c.organization_id=m.organization_id where a.user_id=p_user and a.role=p_role and a.active and p_role in ('rider','owner','outlet'))
$$;
create function nearby_private.dispatch_member_allowed(p_user uuid,p_role text)
returns boolean language sql stable set search_path='' as $$
 select nearby_private.dispatch_eligible(p_user,p_role) and (
 exists(select 1 from nearby_private.dispatch_pool_members where user_id=p_user and role=p_role)
 or exists(select 1 from nearby_private.connected_config where p_role='owner' and owner_id=p_user)
 or exists(select 1 from nearby_private.pilot_config where p_role='rider' and rider_id=p_user)
 or exists(select 1 from nearby_private.connected_tasks t join public.bookings b on b.id=t.booking_id where t.user_id=p_user and t.role=p_role and b.status<>'delivered')
 or exists(select 1 from nearby_private.pilot_assignments a join public.bookings b on b.id=a.booking_id where a.user_id=p_user and a.role=p_role and a.active and b.status<>'delivered'))
$$;
create function public.nearby_pilot_dispatch_settings(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role);cfg nearby_private.dispatch_pool_config%rowtype; eligible jsonb; members jsonb;
begin
 select * into strict cfg from nearby_private.dispatch_pool_config where singleton;
 select coalesce(jsonb_agg(jsonb_build_object('userId',a.user_id,'role',a.role,'email',u.email) order by a.role,u.email),'[]') into eligible
 from public.portal_access a join auth.users u on u.id=a.user_id where nearby_private.dispatch_eligible(a.user_id,a.role);
 select coalesce(jsonb_agg(jsonb_build_object('userId',m.user_id,'role',m.role,'areaId',m.area_id,'maxJobs',m.max_jobs) order by m.role,m.user_id),'[]') into members from nearby_private.dispatch_pool_members m;
 return jsonb_build_object('enabled',cfg.enabled,'revision',cfg.revision,'eligible',eligible,'members',members,'pilotOnly',true);
end $$;
create function public.nearby_pilot_dispatch_update(p_role text,p_expected_revision bigint,p_enabled boolean,p_members jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role);cfg nearby_private.dispatch_pool_config%rowtype;member jsonb;who uuid;r text; area text; max_jobs numeric;
begin
 if p_enabled is null or jsonb_typeof(p_members) is distinct from 'array' then raise sqlstate 'PT400' using message='invalid_dispatch';end if;
 if jsonb_array_length(p_members)>60 then raise sqlstate 'PT400' using message='invalid_dispatch';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 select * into strict cfg from nearby_private.dispatch_pool_config where singleton for update;
 if p_expected_revision is distinct from cfg.revision then raise sqlstate 'PT409' using message='dispatch_conflict';end if;
 delete from nearby_private.dispatch_pool_members;
 for member in select value from jsonb_array_elements(p_members) loop
  if jsonb_typeof(member) is distinct from 'object' or jsonb_typeof(member->'maxJobs') is distinct from 'number' or coalesce(member->>'userId','')!~'^[0-9a-fA-F-]{36}$' then raise sqlstate 'PT400' using message='invalid_dispatch';end if;
  begin who:=(member->>'userId')::uuid;exception when invalid_text_representation then raise sqlstate 'PT400' using message='invalid_dispatch';end;
  r:=member->>'role';area:=member->>'areaId';max_jobs:=(member->>'maxJobs')::numeric;
  if not nearby_private.dispatch_eligible(who,r) or max_jobs not between 1 and 30 or max_jobs<>trunc(max_jobs)
   or not exists(select 1 from nearby_private.network_anchors where point_id=area) or exists(select 1 from nearby_private.dispatch_pool_members where user_id=who and role=r) then raise sqlstate 'PT400' using message='invalid_dispatch';end if;
  insert into nearby_private.dispatch_pool_members values(who,r,area,max_jobs::int);
 end loop;
 if p_enabled and (not exists(select 1 from nearby_private.network_config where singleton and enabled) or not exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
  or (select count(distinct role) from nearby_private.dispatch_pool_members)<>3) then raise sqlstate 'PT400' using message='invalid_dispatch';end if;
 update nearby_private.dispatch_pool_config set enabled=p_enabled,revision=revision+1 where singleton;
 perform nearby_private.sync_emit(actor,'administrator');
 return public.nearby_pilot_dispatch_settings(p_role);
end $$;

-- Selection is atomic with booking. No eligible roster member means the test
-- booking rolls back; no paid/unassigned booking is silently created.
create function nearby_private.dispatch_select_assignment()
returns trigger language plpgsql set search_path='' as $$
declare pickup text;weight numeric;chosen uuid;region text;
begin
 if new.role not in ('owner','rider','outlet') then return new;end if;
 -- Serialize against roster changes, duty changes and subsequent allocation.
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return new;end if;
 select q.route->'pickup'->>'id',(q.route->'parcelDetails'->>'weightKg')::numeric into pickup,weight
 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id where b.id=new.booking_id;
 region:=nearby_private.network_area_region(pickup);
 select m.user_id into chosen from nearby_private.dispatch_pool_members m
 join nearby_private.network_anchors a on a.point_id=m.area_id join nearby_private.network_anchors p on p.point_id=pickup
 left join nearby_private.network_riders rr on rr.user_id=m.user_id
 cross join lateral (select count(*) as jobs from (
  select t.booking_id from nearby_private.connected_tasks t where t.user_id=m.user_id and t.role=m.role
  union all select t.booking_id from nearby_private.pilot_assignments t where t.user_id=m.user_id and t.role=m.role and t.active
 ) jobs join public.bookings b on b.id=jobs.booking_id where b.status<>'delivered') load
 where m.role=new.role and nearby_private.dispatch_eligible(m.user_id,m.role) and nearby_private.network_area_region(m.area_id)=region and load.jobs<m.max_jobs
 and (m.role<>'rider' or (rr.available and rr.updated_at>=now()-interval '8 hours' and nearby_private.network_area_region(rr.area_id)=region))
 and (m.role<>'owner' or exists(select 1 from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id
   where v.owner_id=m.user_id and v.available and coalesce(vr.state,'legacy') in ('passed','legacy') and nearby_private.network_area_region(v.area_id)=region and v.capacity_kg-nearby_private.network_load(v.id)>=weight))
 order by load.jobs,nearby_private.network_distance(a.lng,a.lat,p.lng,p.lat),m.user_id limit 1;
 if chosen is null then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 new.user_id:=chosen;return new;
end $$;
create trigger nearby_pool_owner before insert on nearby_private.connected_tasks for each row execute function nearby_private.dispatch_select_assignment();
create trigger nearby_pool_participant before insert on nearby_private.pilot_assignments for each row execute function nearby_private.dispatch_select_assignment();

revoke all on function nearby_private.dispatch_eligible(uuid,text),nearby_private.dispatch_member_allowed(uuid,text),nearby_private.dispatch_select_assignment() from public,anon,authenticated;
revoke all on function public.nearby_pilot_dispatch_settings(text),public.nearby_pilot_dispatch_update(text,bigint,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_dispatch_settings(text),public.nearby_pilot_dispatch_update(text,bigint,boolean,jsonb) to authenticated;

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
   if b.status<>'in_transit' or n.hub_released_at is null or not nearby_private.connected_can_handoff(b.id,b.status) then raise sqlstate 'PT409' using message='network_gate';end if;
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
create or replace function public.nearby_pilot_network_action(p_role text,p_action text,p_booking_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); cfg nearby_private.connected_config%rowtype;
 enabled boolean; result jsonb; vehicle uuid; fleet_state text; row_case nearby_private.support_cases%rowtype; case_id uuid; detail text; category_text text; next_state text; existing boolean;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>130000 then raise sqlstate 'PT400' using message='invalid_network';end if;
 select r.enabled into enabled from nearby_private.readiness_config r where r.singleton;
 if p_action='settle' then
  if p_role<>'administrator' then raise sqlstate 'PT403' using message='forbidden';end if;
  if nearby_private.network_visible(p_booking_id,p_role,actor) is not true then raise sqlstate 'PT404' using message='not_found';end if;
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
create or replace function nearby_private.network_base(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); base jsonb; items jsonb; fleet jsonb:='[]'; presence jsonb; notices jsonb; shipments jsonb:='[]'; enabled boolean;
begin
 base:=public.nearby_pilot_operations(p_role);
 enabled:=exists(select 1 from nearby_private.network_config nc where nc.singleton and nc.enabled);
 select coalesce(jsonb_agg(i.value||jsonb_build_object('network',nearby_private.network_job_data((i.value->>'id')::uuid,p_role)) order by i.ord),'[]') into items
 from jsonb_array_elements(base->'items') with ordinality i(value,ord);
 if p_role in ('carrier','administrator') then
 select coalesce(jsonb_agg(i.value||jsonb_build_object(
  'dispatchPresence',(select jsonb_build_object('areaId',r.area_id,'available',r.available and r.updated_at>=now()-interval '8 hours','updatedAt',r.updated_at)
   from nearby_private.pilot_assignments a join nearby_private.network_riders r on r.user_id=a.user_id where a.booking_id::text=i.value->>'id' and a.role='rider' and a.active),
  'ownerFleetIds',coalesce((select jsonb_agg(v.id) from nearby_private.connected_tasks t join nearby_private.network_vehicles v on v.owner_id=t.user_id where t.booking_id::text=i.value->>'id' and t.role='owner'),'[]'::jsonb)) order by i.ord),'[]') into items
 from jsonb_array_elements(items) with ordinality i(value,ord);
 end if;
 if p_role in ('customer','merchant','rider','outlet') then shipments:=public.nearby_pilot_list(p_role);end if;
 if p_role='owner' or p_role in ('carrier','administrator') then
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'kind',v.kind,'areaId',v.area_id,'capacityKg',v.capacity_kg,
 'available',v.available,'reservedKg',nearby_private.network_load(v.id)) order by v.created_at,v.id),'[]') into fleet
 from nearby_private.network_vehicles v join nearby_private.connected_config c on c.singleton
 where nearby_private.dispatch_member_allowed(v.owner_id,'owner') and ((p_role='owner' and v.owner_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active))
 or (p_role='carrier' and c.carrier_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active))
 or (p_role='administrator' and c.admin_id=actor));
 end if;
 if p_role in ('rider','carrier','administrator') then
 select jsonb_build_object('areaId',r.area_id,'available',r.available and r.updated_at>=now()-interval '8 hours','updatedAt',r.updated_at) into presence
 from nearby_private.network_riders r join nearby_private.pilot_config p on (p.rider_id=r.user_id or (p_role='rider' and r.user_id=actor)) join nearby_private.connected_config c on c.organization_id=p.organization_id
 where (p_role='rider' and r.user_id=actor) or (p_role='administrator' and c.admin_id=actor)
 or (p_role='carrier' and c.carrier_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active));
 end if;
 select coalesce(jsonb_agg(z.item order by z.id desc),'[]') into notices from
 (select e.id,jsonb_build_object('id',e.id,'bookingId',e.booking_id,'tracking',b.tracking_reference,'kind',e.kind,'role',e.actor_role,'at',e.occurred_at,
 'read',exists(select 1 from nearby_private.network_reads r where r.event_id=e.id and r.user_id=actor and r.role=p_role)) item
 from nearby_private.network_events e join public.bookings b on b.id=e.booking_id where nearby_private.network_visible(e.booking_id,p_role,actor) order by e.id desc limit 50) z;
 return base||jsonb_build_object('items',items,'networkEnabled',enabled,'fleet',fleet,'presence',presence,'notifications',notices,'shipments',shipments);
end $$;
commit;
