-- Connected development network: additive, disabled until reviewed/activated.
-- No production payments, new accounts or changes to existing bookings.
begin;
create table nearby_private.network_config(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into nearby_private.network_config default values;
create table nearby_private.network_anchors(
 point_id text primary key, lng numeric not null, lat numeric not null
);
insert into nearby_private.network_anchors(point_id,lng,lat) values
 ('abj-wuse',7.487,9.081),('abj-garki',7.491,9.035),('abj-jabi',7.420,9.066),('abj-maitama',7.499,9.095),
 ('fct-gwagwalada',7.060,8.930),('lag-ikeja',3.352,6.602),('lag-yaba',3.379,6.512),('lag-lekki',3.470,6.441),
 ('lag-ikorodu',3.510,6.619),('oyo-ibadan',3.913,7.435),('oyo-ibadan-2',3.886,7.391),('oyo-ogbomoso',4.250,8.133),
 ('kan-nassarawa',8.555,11.997),('kan-sabon',8.541,12.019),('kad-barnawa',7.451,10.471),('kad-kawo',7.447,10.573),
 ('riv-gra',7.000,4.824),('riv-diobu',6.994,4.791),('enu-independence',7.514,6.448),('enu-newhaven',7.524,6.458),('edo-gra',5.619,6.304);
create table nearby_private.network_vehicles(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id),
 label text not null check(length(label) between 2 and 60), kind text not null check(kind in ('bike','car','van','truck')),
 area_id text not null references nearby_private.network_anchors(point_id), capacity_kg numeric(8,2) not null check(capacity_kg between 0.01 and 5000),
 available boolean not null default true, created_at timestamptz not null default clock_timestamp(),
 unique(owner_id,label)
);
create table nearby_private.network_riders(
 user_id uuid primary key references public.profiles(id), area_id text not null references nearby_private.network_anchors(point_id),
 available boolean not null, updated_at timestamptz not null default clock_timestamp()
);
create table nearby_private.network_jobs(
 booking_id uuid primary key references public.bookings(id),
 vehicle_id uuid references nearby_private.network_vehicles(id), allocated_at timestamptz,
 hub_received_at timestamptz, hub_released_at timestamptz,
 pin_code text not null check(pin_code~'^[0-9]{6}$'), failed_attempts int not null default 0 check(failed_attempts between 0 and 5),
 locked_until timestamptz, proof_verified_at timestamptz, proof_photo text,
 rider_lng numeric, rider_lat numeric, rider_location_at timestamptz,
 location_source text check(location_source in ('device','test_pin')),
 settled_at timestamptz,
 check((vehicle_id is null)=(allocated_at is null)),
 check(hub_released_at is null or hub_received_at is not null),
 check((rider_lng is null)=(rider_lat is null) and (rider_lng is null)=(rider_location_at is null)),
 check(rider_lng is null or (rider_lng between 2 and 15 and rider_lat between 4 and 14))
);
create index network_vehicle_jobs_idx on nearby_private.network_jobs(vehicle_id);
create table nearby_private.network_ledger(
 booking_id uuid not null references nearby_private.network_jobs(booking_id), role text not null
 check(role in ('rider','owner','outlet','carrier','transport_partner','platform')),
 amount_minor bigint not null check(amount_minor>=0), primary key(booking_id,role)
);
create table nearby_private.network_events(
 id bigint generated always as identity primary key, booking_id uuid not null references nearby_private.network_jobs(booking_id),
 kind text not null, actor_role text not null, occurred_at timestamptz not null default clock_timestamp()
);
create index network_events_booking_idx on nearby_private.network_events(booking_id,id desc);
create table nearby_private.network_reads(
 event_id bigint not null references nearby_private.network_events(id), user_id uuid not null references public.profiles(id),
 role text not null, primary key(event_id,user_id,role)
);
alter table nearby_private.network_config enable row level security;
alter table nearby_private.network_anchors enable row level security;
alter table nearby_private.network_vehicles enable row level security;
alter table nearby_private.network_riders enable row level security;
alter table nearby_private.network_jobs enable row level security;
alter table nearby_private.network_ledger enable row level security;
alter table nearby_private.network_events enable row level security;
alter table nearby_private.network_reads enable row level security;
revoke all on nearby_private.network_config,nearby_private.network_anchors,nearby_private.network_vehicles,
 nearby_private.network_riders,nearby_private.network_jobs,nearby_private.network_ledger,nearby_private.network_events,nearby_private.network_reads from public,anon,authenticated;

create function nearby_private.network_distance(a_lng numeric,a_lat numeric,b_lng numeric,b_lat numeric)
returns numeric language sql immutable set search_path='' as $$
 select round((6371*2*asin(sqrt(least(1.0,power(sin(radians((b_lat-a_lat)::double precision)/2),2)+
 cos(radians(a_lat::double precision))*cos(radians(b_lat::double precision))*power(sin(radians((b_lng-a_lng)::double precision)/2),2)))))::numeric,2)
$$;
create function nearby_private.network_visible(p_id uuid,p_role text,p_actor uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id
 join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id
 where n.booking_id=p_id and
 ((p_role in ('customer','merchant') and r.customer_id=p_actor and r.portal_role=p_role)
 or (p_role in ('rider','outlet') and exists(select 1 from nearby_private.pilot_assignments a where a.booking_id=p_id and a.role=p_role and a.user_id=p_actor and a.active))
 or (p_role in ('owner','carrier','transport_partner','administrator') and
 exists(select 1 from nearby_private.connected_tasks t where t.booking_id=p_id and t.role=p_role and t.user_id=p_actor)
 and (p_role='administrator' or exists(select 1 from nearby_private.connected_config c join public.memberships m on m.organization_id=c.organization_id where m.user_id=p_actor and m.role=p_role and m.active)))))
$$;
create function nearby_private.network_weight(p_id uuid)
returns numeric language sql stable set search_path='' as $$
 select (r.route->'parcelDetails'->>'weightKg')::numeric from public.bookings b join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_id
$$;
create function nearby_private.network_load(p_vehicle uuid)
returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(nearby_private.network_weight(n.booking_id)),0) from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id where n.vehicle_id=p_vehicle and b.status<>'delivered'
$$;
create function nearby_private.network_area_region(p_area text)
returns text language sql stable set search_path='' as $$
 select p.value->>'region' from nearby_private.pilot_catalog c cross join lateral jsonb_array_elements(c.catalog->'points') p where c.singleton and p.value->>'id'=p_area
$$;
create function nearby_private.network_event(p_id uuid,p_kind text,p_role text)
returns void language sql set search_path='' as $$
 insert into nearby_private.network_events(booking_id,kind,actor_role)
 select p_id,p_kind,p_role where exists(select 1 from nearby_private.network_jobs n where n.booking_id=p_id)
$$;
create function nearby_private.network_enroll()
returns trigger language plpgsql set search_path='' as $$
declare amount bigint:=new.amount_minor; interstate boolean; rider bigint; owner_amt bigint; hub bigint; carrier bigint; linehaul bigint;
begin
 if new.pilot_request_id is null or not exists(select 1 from nearby_private.network_config where singleton and enabled)
 or not exists(select 1 from nearby_private.connected_tasks where booking_id=new.id) then return new; end if;
 -- New connected bookings only. Shares are frozen integer-minor-unit test allocations.
 select r.route->>'type'='interstate' into interstate from nearby_private.pilot_quote_requests r where r.id=new.pilot_request_id;
 rider:=amount*25/100;owner_amt:=amount*20/100;hub:=amount*10/100;carrier:=amount*(case when interstate then 20 else 30 end)/100;linehaul:=case when interstate then amount*10/100 else 0 end;
 insert into nearby_private.network_jobs(booking_id,pin_code) values(new.id,lpad(mod(('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint,1000000)::text,6,'0'));
 insert into nearby_private.network_ledger values(new.id,'rider',rider),(new.id,'owner',owner_amt),(new.id,'outlet',hub),
 (new.id,'carrier',carrier),(new.id,'platform',amount-rider-owner_amt-hub-carrier-linehaul);
 if interstate then insert into nearby_private.network_ledger values(new.id,'transport_partner',linehaul); end if;
 return new;
end $$;
-- Alphabetical trigger order: enroll only after the original connected tasks.
create trigger zz_nearby_network_enroll after insert on public.bookings for each row execute function nearby_private.network_enroll();
create function nearby_private.network_tracking_event()
returns trigger language plpgsql set search_path='' as $$
begin perform nearby_private.network_event(new.booking_id,new.status,coalesce(new.actor_role,'system'));return new;end $$;
create trigger nearby_network_tracking_event after insert on public.tracking_events for each row execute function nearby_private.network_tracking_event();
create function nearby_private.network_task_event()
returns trigger language plpgsql set search_path='' as $$
begin perform nearby_private.network_event(new.booking_id,'step_'||new.step::text,new.role);return new;end $$;
create trigger nearby_network_task_event after insert on nearby_private.connected_events for each row execute function nearby_private.network_task_event();

-- Never allow old RPCs or a stale UI to bypass new pickup/custody/proof gates.
create function nearby_private.network_guard_status()
returns trigger language plpgsql set search_path='' as $$
declare n nearby_private.network_jobs%rowtype;
begin
 if old.status=new.status then return new;end if;
 select * into n from nearby_private.network_jobs where booking_id=old.id;
 if not found then return new;end if;
 if (old.status='booked' and n.vehicle_id is null) or (old.status='picked_up' and n.hub_received_at is null)
 or (old.status='in_transit' and (n.hub_released_at is null or n.proof_verified_at is null)) then
 raise sqlstate 'PT409' using message='network_gate';end if;
 return new;
end $$;
create trigger nearby_network_status_gate before update of status on public.bookings for each row execute function nearby_private.network_guard_status();
create function nearby_private.network_guard_task()
returns trigger language plpgsql set search_path='' as $$
declare n nearby_private.network_jobs%rowtype;
begin
 if old.step=new.step then return new;end if;
 select * into n from nearby_private.network_jobs where booking_id=old.booking_id;
 if not found then return new;end if;
 if (old.role='owner' and n.vehicle_id is null) or (old.role='transport_partner' and old.step=1 and n.hub_released_at is null) then
 raise sqlstate 'PT409' using message='network_gate';end if;return new;
end $$;
create trigger nearby_network_task_gate before update of step on nearby_private.connected_tasks for each row execute function nearby_private.network_guard_task();

-- Data is projected after the existing scoped operations function; proof codes
-- appear ONLY for the owning sender, never in notifications or rider responses.
create function nearby_private.network_job_data(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('allocated',n.vehicle_id is not null,'vehicle',case when v.id is null then null else jsonb_build_object('label',v.label,'kind',v.kind,'capacityKg',v.capacity_kg) end,
 'allocatedAt',n.allocated_at,'hubReceivedAt',n.hub_received_at,'hubReleasedAt',n.hub_released_at,
 'proofVerifiedAt',n.proof_verified_at,'hasProofPhoto',n.proof_photo is not null,'settledAt',n.settled_at,
 'pin',case when p_role in ('customer','merchant') and b.status<>'delivered' then n.pin_code else null end,
 'pinLockedUntil',case when p_role='rider' then n.locked_until else null end,
 'location',case when b.status in ('picked_up','in_transit') and n.rider_location_at>=now()-interval '5 minutes'
   then jsonb_build_object('lng',n.rider_lng,'lat',n.rider_lat,'at',n.rider_location_at,'source',n.location_source) else null end,
 'financial',jsonb_build_object('amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,
 'currency',b.currency,'collected',false,'shares',coalesce((select jsonb_agg(jsonb_build_object('role',l.role,'amountMinor',l.amount_minor) order by l.role)
 from nearby_private.network_ledger l where l.booking_id=p_id and (p_role='administrator' or l.role=p_role)),'[]'::jsonb)))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.network_vehicles v on v.id=n.vehicle_id where n.booking_id=p_id
$$;

create function public.nearby_pilot_network(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); base jsonb; items jsonb; fleet jsonb:='[]'; presence jsonb; notices jsonb; shipments jsonb:='[]'; enabled boolean;
begin
 base:=public.nearby_pilot_operations(p_role);
 enabled:=exists(select 1 from nearby_private.network_config nc where nc.singleton and nc.enabled);
 select coalesce(jsonb_agg(i.value||jsonb_build_object('network',nearby_private.network_job_data((i.value->>'id')::uuid,p_role)) order by i.ord),'[]') into items
 from jsonb_array_elements(base->'items') with ordinality i(value,ord);
 if p_role in ('customer','merchant','rider','outlet') then shipments:=public.nearby_pilot_list(p_role);end if;
 if p_role='owner' or p_role in ('carrier','administrator') then
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'kind',v.kind,'areaId',v.area_id,'capacityKg',v.capacity_kg,
 'available',v.available,'reservedKg',nearby_private.network_load(v.id)) order by v.created_at,v.id),'[]') into fleet
 from nearby_private.network_vehicles v join nearby_private.connected_config c on c.owner_id=v.owner_id
 where (p_role='owner' and v.owner_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active))
 or (p_role='carrier' and c.carrier_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active))
 or (p_role='administrator' and c.admin_id=actor);
 end if;
 if p_role in ('rider','carrier','administrator') then
 select jsonb_build_object('areaId',r.area_id,'available',r.available and r.updated_at>=now()-interval '8 hours','updatedAt',r.updated_at) into presence
 from nearby_private.network_riders r join nearby_private.pilot_config p on p.rider_id=r.user_id join nearby_private.connected_config c on c.organization_id=p.organization_id
 where (p_role='rider' and r.user_id=actor) or (p_role='administrator' and c.admin_id=actor)
 or (p_role='carrier' and c.carrier_id=actor and exists(select 1 from public.memberships m where m.organization_id=c.organization_id and m.user_id=actor and m.role=p_role and m.active));
 end if;
 select coalesce(jsonb_agg(z.item order by z.id desc),'[]') into notices from
 (select e.id,jsonb_build_object('id',e.id,'bookingId',e.booking_id,'tracking',b.tracking_reference,'kind',e.kind,'role',e.actor_role,'at',e.occurred_at,
 'read',exists(select 1 from nearby_private.network_reads r where r.event_id=e.id and r.user_id=actor and r.role=p_role)) item
 from nearby_private.network_events e join public.bookings b on b.id=e.booking_id where nearby_private.network_visible(e.booking_id,p_role,actor) order by e.id desc limit 50) z;
 return base||jsonb_build_object('items',items,'networkEnabled',enabled,'fleet',fleet,'presence',presence,'notifications',notices,'shipments',shipments);
end $$;

create function public.nearby_pilot_network_action(p_role text,p_action text,p_booking_id uuid,p_data jsonb)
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
   if p_role<>'owner' or actor is distinct from cfg.owner_id then raise sqlstate 'PT403' using message='forbidden';end if;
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
   if p_role<>'owner' or actor is distinct from cfg.owner_id then raise sqlstate 'PT403' using message='forbidden';end if;
   if jsonb_typeof(p_data->'available') is distinct from 'boolean' or jsonb_typeof(p_data->'vehicleId') is distinct from 'string' then raise sqlstate 'PT400' using message='invalid_network';end if;
   flag:=(p_data->>'available')::boolean;
   perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
   select * into v from nearby_private.network_vehicles where owner_id=actor and id::text=p_data->>'vehicleId' for update;
   if not found then raise sqlstate 'PT404' using message='not_found';end if;
   if not flag and nearby_private.network_load(v.id)>0 then raise sqlstate 'PT409' using message='vehicle_reserved';end if;
   update nearby_private.network_vehicles set available=flag where id=v.id;
   return jsonb_build_object('ok',true);
 elsif p_action='rider_availability' then
   if p_role<>'rider' or not exists(select 1 from nearby_private.pilot_config where singleton and rider_id=actor) then raise sqlstate 'PT403' using message='forbidden';end if;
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

create function nearby_private.network_validate_stops(p_pickup text,p_dropoff text,p_stops jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare k text; a nearby_private.network_anchors%rowtype; s jsonb; address_text text; lng numeric; lat numeric; result jsonb:='{}'; distance numeric;
begin
 if p_stops is null or jsonb_typeof(p_stops)='null' then return null;end if;
 if not exists(select 1 from nearby_private.network_config where singleton and enabled) then raise sqlstate 'PT503' using message='network_unavailable';end if;
 if jsonb_typeof(p_stops) is distinct from 'object' then raise sqlstate 'PT400' using message='invalid_stops';end if;
 foreach k in array array['pickup','dropoff'] loop
   s:=p_stops->k;select * into a from nearby_private.network_anchors where point_id=case when k='pickup' then p_pickup else p_dropoff end;
   if not found or jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(s->'address') is distinct from 'string' or jsonb_typeof(s->'lat') is distinct from 'number'
      or jsonb_typeof(s->'lng') is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_stops';end if;
   address_text:=btrim(s->>'address');lng:=(s->>'lng')::numeric;lat:=(s->>'lat')::numeric;
   if length(address_text) not between 3 and 160 or lng not between 2 and 15 or lat not between 4 and 14
     or nearby_private.network_distance(a.lng,a.lat,lng,lat)>25 then raise sqlstate 'PT400' using message='invalid_stops';end if;
   result:=result||jsonb_build_object(k,jsonb_build_object('address',address_text,'lng',round(lng,5),'lat',round(lat,5)));
 end loop;
 distance:=nearby_private.network_distance((result->'pickup'->>'lng')::numeric,(result->'pickup'->>'lat')::numeric,
   (result->'dropoff'->>'lng')::numeric,(result->'dropoff'->>'lat')::numeric);
 if distance<0.05 then raise sqlstate 'PT400' using message='invalid_stops';end if;
 return result||jsonb_build_object('straightLineKm',distance,'source','declared_pin');
end $$;
create function nearby_private.network_quote_base(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_allow_same boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=nearby_private.require_pilot_role(p_role);
  catalog_data jsonb; pickup jsonb; dropoff jsonb; route_type text; route_label text; route_value jsonb;
  request_id uuid; origin uuid; destination uuid; expiry timestamptz:=now()+interval '15 minutes';
  offer jsonb; mapped_offer jsonb; mapped_id uuid; offers jsonb:='[]'::jsonb; configured_org uuid;
begin
  if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden'; end if;
  if p_parcel_type is null or p_parcel_type not in ('documents','small','medium') or p_pickup_id is null or p_dropoff_id is null or (p_pickup_id=p_dropoff_id and not p_allow_same) then
    raise sqlstate 'PT400' using message='invalid_route';
  end if;
  select c.catalog into strict catalog_data from nearby_private.pilot_catalog c where singleton;
  select value into pickup from jsonb_array_elements(catalog_data->'points') where value->>'id'=p_pickup_id;
  select value into dropoff from jsonb_array_elements(catalog_data->'points') where value->>'id'=p_dropoff_id;
  if pickup is null or dropoff is null then raise sqlstate 'PT400' using message='invalid_route'; end if;
  route_type:=case when pickup->>'region'<>dropoff->>'region' then 'interstate' when pickup->>'city'<>dropoff->>'city' then 'intrastate' else 'local' end;
  route_label:=case route_type when 'interstate' then 'Interstate delivery' when 'intrastate' then 'Within state / FCT' else 'Within city' end;
  route_value:=jsonb_build_object('origin',pickup->>'city','destination',dropoff->>'city','parcelType',p_parcel_type,
    'pickup',pickup,'dropoff',dropoff,'type',route_type,'label',route_label);
  perform pg_advisory_xact_lock(hashtextextended('nearby_quote:'||actor::text,0));
  if (select count(*) from nearby_private.pilot_quote_requests where customer_id=actor and created_at>=now()-interval '15 minutes')>=30 then
    raise sqlstate 'PT429' using message='quote_capacity';
  end if;
  select organization_id into configured_org from nearby_private.pilot_config where singleton;
  insert into public.locations(owner_id,label,locality) values(actor,pickup->>'label',pickup->>'city') returning id into origin;
  insert into public.locations(owner_id,label,locality) values(actor,dropoff->>'label',dropoff->>'city') returning id into destination;
  insert into nearby_private.pilot_quote_requests(customer_id,portal_role,route,expires_at) values(actor,p_role,route_value,expiry) returning id into request_id;
  for offer in select value from jsonb_array_elements(catalog_data->'rates'->route_type->p_parcel_type) loop
    select m.provider_id into mapped_id from nearby_private.pilot_provider_map m join public.providers p on p.id=m.provider_id
      where m.alias=offer->>'providerId' and p.organization_id=configured_org and p.module_id='logistics' and p.status='verified';
    if mapped_id is null then continue; end if;
    mapped_offer:=jsonb_set(offer,'{providerId}',to_jsonb(mapped_id));
    insert into public.quotes(customer_id,provider_id,origin_id,destination_id,amount_minor,pricing_components,source,expires_at,pilot_request_id,pilot_offer)
    values(actor,mapped_id,origin,destination,(offer->'amount'->>'minor')::bigint,offer->'breakdown','demo',expiry,request_id,mapped_offer);
    offers:=offers||jsonb_build_array(mapped_offer);
  end loop;
  if jsonb_array_length(offers)=0 then raise sqlstate 'PT503' using message='provider_unavailable'; end if;
  return jsonb_build_object('id',request_id,'route',route_value,'offers',offers,'expiresAt',floor(extract(epoch from expiry)*1000)::bigint,'mode','database_pilot');
end $$;
create function nearby_private.network_quote_details(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb,p_stops jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); q jsonb; details jsonb; weight numeric; description text; handling text; instructions text; photo text; raw bytea; stops jsonb;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden'; end if;
 if jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_details->'weightKg') is distinct from 'number'
    or jsonb_typeof(p_details->'description') is distinct from 'string'
    or jsonb_typeof(p_details->'handling') is distinct from 'string'
    or jsonb_typeof(p_details->'instructions') is distinct from 'string' then
   raise sqlstate 'PT400' using message='invalid_parcel';
 end if;
 weight:=(p_details->>'weightKg')::numeric; description:=btrim(p_details->>'description'); handling:=p_details->>'handling'; instructions:=btrim(p_details->>'instructions');
 if weight<0.01 or weight>25 or weight<>round(weight,2) or length(description) not between 3 and 250
    or handling not in ('standard','fragile','keep_upright','keep_dry') or length(instructions)>250 then
   raise sqlstate 'PT400' using message='invalid_parcel';
 end if;
 if p_details?'photo' and jsonb_typeof(p_details->'photo')<>'null' then
   if jsonb_typeof(p_details->'photo')<>'string' then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end if;
   photo:=p_details->>'photo';
   if length(photo)>120000 or photo !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$' then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end if;
   begin
     raw:=decode(substring(photo from 24),'base64');
     if octet_length(raw)<4 or substring(raw from 1 for 3)<>decode('ffd8ff','hex') or substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') then
       raise sqlstate 'PT400' using message='invalid_parcel_photo';
     end if;
   exception when others then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end;
 end if;
 details:=jsonb_build_object('weightKg',weight,'description',description,'handling',handling,'instructions',instructions,'hasPhoto',photo is not null);
 stops:=nearby_private.network_validate_stops(p_pickup_id,p_dropoff_id,p_stops);
 q:=nearby_private.network_quote_base(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,stops is not null);
 update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('parcelDetails',details)||case when stops is null then '{}'::jsonb else jsonb_build_object('stops',stops) end,parcel_photo=photo
 where id=(q->>'id')::uuid and customer_id=actor;
 q:=jsonb_set(q,'{route,parcelDetails}',details,true);
 if stops is not null then q:=jsonb_set(q,'{route,stops}',stops,true);end if;return q;
end $$;

create or replace function public.nearby_pilot_quote(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text)
returns jsonb language sql security definer set search_path='' as $$
 select nearby_private.network_quote_base(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,false)
$$;
create or replace function public.nearby_pilot_quote_details(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select nearby_private.network_quote_details(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,p_details,null)
$$;
create function public.nearby_pilot_quote_network(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb,p_stops jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select nearby_private.network_quote_details(p_role,p_pickup_id,p_dropoff_id,p_parcel_type,p_details,p_stops)
$$;
revoke all on function public.nearby_pilot_quote(text,text,text,text) from public,anon,authenticated;
revoke all on function public.nearby_pilot_quote_network(text,text,text,text,jsonb,jsonb),public.nearby_pilot_network(text),public.nearby_pilot_network_action(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_quote_network(text,text,text,text,jsonb,jsonb),public.nearby_pilot_network(text),public.nearby_pilot_network_action(text,text,uuid,jsonb) to authenticated;
-- Revoke all newly created private helper EXECUTE privileges (without altering
-- existing private schema policy helpers).
do $$
declare f record;
begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='nearby_private' and p.proname like 'network\_%' escape '\' loop
   execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end $$;
commit;
