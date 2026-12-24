-- Interstate custody for NEW pooled bookings; legacy fixed-account pilot unchanged.
begin;
create table nearby_private.interstate_transfers(
 booking_id uuid primary key references nearby_private.network_jobs(booking_id),
 destination_area text not null references nearby_private.network_anchors(point_id),
 destination_outlet uuid not null references public.profiles(id),
 destination_rider uuid not null references public.profiles(id),
 destination_owner uuid not null references public.profiles(id),
 destination_vehicle uuid not null references nearby_private.network_vehicles(id),
 origin_outlet uuid references public.profiles(id),
 origin_rider uuid references public.profiles(id),
 arrived_at timestamptz, received_at timestamptz, released_at timestamptz,
 check(received_at is null or arrived_at is not null),
 check(released_at is null or received_at is not null)
);
alter table nearby_private.interstate_transfers enable row level security;
revoke all on nearby_private.interstate_transfers from public,anon,authenticated;
create index interstate_destination_vehicle_idx on nearby_private.interstate_transfers(destination_vehicle);
create index interstate_destination_rider_idx on nearby_private.interstate_transfers(destination_rider);
create index interstate_destination_outlet_idx on nearby_private.interstate_transfers(destination_outlet);
create index interstate_destination_owner_idx on nearby_private.interstate_transfers(destination_owner);

create or replace function nearby_private.network_load(p_vehicle uuid)
returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(nearby_private.network_weight(j.booking_id)),0) from (
 select n.booking_id from nearby_private.network_jobs n where n.vehicle_id=p_vehicle
 union select t.booking_id from nearby_private.interstate_transfers t where t.destination_vehicle=p_vehicle
 ) j join public.bookings b on b.id=j.booking_id where b.status<>'delivered'
$$;
create or replace function nearby_private.dispatch_candidates(p_pickup text,p_weight numeric,p_role text)
returns table(candidate_id uuid,active_jobs bigint,distance_km numeric)
language sql stable set search_path='' as $$
 select m.user_id,load.jobs,nearby_private.network_distance(a.lng,a.lat,p.lng,p.lat)
 from nearby_private.dispatch_pool_members m
 join nearby_private.network_anchors a on a.point_id=m.area_id
 join nearby_private.network_anchors p on p.point_id=p_pickup
 left join nearby_private.network_riders rr on rr.user_id=m.user_id
 cross join lateral (select count(*) as jobs from (
  select t.booking_id from nearby_private.connected_tasks t where t.user_id=m.user_id and t.role=m.role
  union select t.booking_id from nearby_private.pilot_assignments t where t.user_id=m.user_id and t.role=m.role and t.active
  union select t.booking_id from nearby_private.interstate_transfers t where
   (m.role='rider' and t.destination_rider=m.user_id) or
   (m.role='outlet' and t.destination_outlet=m.user_id) or
   (m.role='owner' and t.destination_owner=m.user_id)
 ) jobs join public.bookings b on b.id=jobs.booking_id where b.status<>'delivered') load
 where p_weight between 0.01 and 25 and p_role in ('rider','owner','outlet')
 and m.role=p_role and nearby_private.dispatch_eligible(m.user_id,m.role)
 and nearby_private.network_area_region(m.area_id)=nearby_private.network_area_region(p_pickup) and load.jobs<m.max_jobs
 and (m.role<>'rider' or (rr.available and rr.updated_at>=now()-interval '8 hours' and nearby_private.network_area_region(rr.area_id)=nearby_private.network_area_region(p_pickup)))
 and (m.role<>'owner' or exists(select 1 from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id
   where v.owner_id=m.user_id and v.available and coalesce(vr.state,'legacy') in ('passed','legacy')
   and nearby_private.network_area_region(v.area_id)=nearby_private.network_area_region(p_pickup)
   and v.capacity_kg-nearby_private.network_load(v.id)>=p_weight))
$$;

create function nearby_private.interstate_availability(p_pickup text,p_dropoff text,p_weight numeric)
returns text language sql stable set search_path='' as $$
 select case when nearby_private.dispatch_availability(p_pickup,p_weight)<>'eligible'
 then nearby_private.dispatch_availability(p_pickup,p_weight)
 when nearby_private.network_area_region(p_pickup)=nearby_private.network_area_region(p_dropoff) then 'eligible'
 when nearby_private.dispatch_availability(p_dropoff,p_weight)='eligible' then 'eligible'
 else 'unavailable' end
$$;
create function nearby_private.interstate_enroll()
returns trigger language plpgsql set search_path='' as $$
declare q jsonb; d text; w numeric; hub uuid; rider uuid; owner uuid; vehicle uuid;
begin
 if new.pilot_request_id is null or not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return new;end if;
 select route into q from nearby_private.pilot_quote_requests where id=new.pilot_request_id;
 if q->>'type'<>'interstate' then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 d:=q->'dropoff'->>'id';w:=(q->'parcelDetails'->>'weightKg')::numeric;
 if not exists(select 1 from nearby_private.network_jobs where booking_id=new.id) then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 select candidate_id into hub from nearby_private.dispatch_candidates(d,w,'outlet') order by active_jobs,distance_km,candidate_id limit 1;
 select candidate_id into rider from nearby_private.dispatch_candidates(d,w,'rider') order by active_jobs,distance_km,candidate_id limit 1;
 select c.candidate_id,v.id into owner,vehicle
 from nearby_private.dispatch_candidates(d,w,'owner') c join nearby_private.network_vehicles v on v.owner_id=c.candidate_id
 left join nearby_private.vehicle_readiness r on r.vehicle_id=v.id
 join nearby_private.network_anchors a on a.point_id=v.area_id join nearby_private.network_anchors dest on dest.point_id=d
 where v.available and coalesce(r.state,'legacy') in ('passed','legacy')
 and nearby_private.network_area_region(v.area_id)=nearby_private.network_area_region(d)
 and v.capacity_kg-nearby_private.network_load(v.id)>=w
 order by c.active_jobs,nearby_private.network_distance(a.lng,a.lat,dest.lng,dest.lat),v.capacity_kg-nearby_private.network_load(v.id)-w,v.id limit 1;
 if hub is null or rider is null or owner is null or vehicle is null then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 insert into nearby_private.interstate_transfers(booking_id,destination_area,destination_outlet,destination_rider,destination_owner,destination_vehicle)
 values(new.id,d,hub,rider,owner,vehicle);
 perform nearby_private.sync_emit(owner,'owner');
 return new;
end $$;
-- Runs after the existing connected and network enrollment triggers.
create trigger zzz_nearby_interstate_enroll after insert on public.bookings for each row execute function nearby_private.interstate_enroll();

-- Record linehaul arrival only after origin release. The destination hub becomes
-- the sole active outlet; prior pickup rider/outlet lose shipment access.
create function nearby_private.interstate_arrive()
returns trigger language plpgsql set search_path='' as $$
declare t nearby_private.interstate_transfers%rowtype; prior uuid;
begin
 if new.role<>'transport_partner' or old.step<>1 or new.step<>2 then return new;end if;
 select * into t from nearby_private.interstate_transfers where booking_id=new.booking_id for update;
 if not found then return new;end if;
 if not exists(select 1 from nearby_private.network_jobs where booking_id=t.booking_id and hub_released_at is not null)
 or not nearby_private.dispatch_eligible(t.destination_outlet,'outlet') then raise sqlstate 'PT409' using message='network_gate';end if;
 select user_id into strict prior from nearby_private.pilot_assignments where booking_id=t.booking_id and role='outlet' and active;
 update nearby_private.interstate_transfers set arrived_at=clock_timestamp(),origin_outlet=prior where booking_id=t.booking_id;
 update nearby_private.pilot_assignments set user_id=t.destination_outlet,assigned_at=clock_timestamp() where booking_id=t.booking_id and role='outlet';
 perform nearby_private.sync_emit(prior,'outlet');
 perform nearby_private.network_event(t.booking_id,'destination_arrived','transport_partner');
 perform nearby_private.sync_booking(t.booking_id);
 return new;
end $$;
create trigger zz_nearby_interstate_arrive after update of step on nearby_private.connected_tasks for each row execute function nearby_private.interstate_arrive();

-- Defence in depth: no alternate RPC or stale client can complete delivery
-- while the parcel is still in linehaul/destination-hub custody.
create function nearby_private.interstate_delivery_gate()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='delivered' and old.status<>new.status and exists(
 select 1 from nearby_private.interstate_transfers t where t.booking_id=new.id and t.released_at is null
 ) then raise sqlstate 'PT409' using message='network_gate';end if;
 if new.status='delivered' and old.status<>new.status then
  perform nearby_private.sync_emit(t.destination_owner,'owner') from nearby_private.interstate_transfers t where t.booking_id=new.id;
 end if;
 return new;
end $$;
create trigger nearby_interstate_delivery_gate before update of status on public.bookings for each row execute function nearby_private.interstate_delivery_gate();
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
  if exists(select 1 from nearby_private.interstate_transfers where booking_id=p_booking_id) then raise sqlstate 'PT409' using message='settlement_disputed';end if;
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
create or replace function nearby_private.network_job_data(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('allocated',n.vehicle_id is not null,'vehicle',case when v.id is null then null else jsonb_build_object('label',v.label,'kind',v.kind,'capacityKg',v.capacity_kg) end,
 'transfer',(select jsonb_build_object('destinationArea',t.destination_area,'destinationVehicle',case when p_role in ('rider','outlet','carrier','administrator') then (select jsonb_build_object('label',dv.label,'kind',dv.kind,'capacityKg',dv.capacity_kg) from nearby_private.network_vehicles dv where dv.id=t.destination_vehicle) else null end,'arrivedAt',t.arrived_at,'receivedAt',t.received_at,'releasedAt',t.released_at)
 from nearby_private.interstate_transfers t where t.booking_id=p_id),
 'allocatedAt',n.allocated_at,'hubReceivedAt',n.hub_received_at,'hubReleasedAt',n.hub_released_at,
 'proofVerifiedAt',n.proof_verified_at,'hasProofPhoto',n.proof_photo is not null,'settledAt',n.settled_at,
 'pin',case when p_role in ('customer','merchant') and b.status<>'delivered' then n.pin_code else null end,
 'pinLockedUntil',case when p_role='rider' then n.locked_until else null end,
 'location',case when b.status in ('picked_up','in_transit') and n.rider_location_at>=now()-interval '5 minutes'
   then jsonb_build_object('lng',n.rider_lng,'lat',n.rider_lat,'at',n.rider_location_at,'source',n.location_source) else null end,
 'financial',jsonb_build_object('allocationPending',exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id),'amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,
 'currency',b.currency,'collected',false,'shares',coalesce((select jsonb_agg(jsonb_build_object('role',l.role,'amountMinor',l.amount_minor) order by l.role)
 from nearby_private.network_ledger l where l.booking_id=p_id and (p_role='administrator' or (l.role=p_role and not exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)))),'[]'::jsonb)))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.network_vehicles v on v.id=n.vehicle_id where n.booking_id=p_id
$$;
create or replace function public.nearby_pilot_price_preview(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric,p_stops jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); normalized jsonb; result jsonb;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 normalized:=nearby_private.network_validate_stops(p_pickup_id,p_dropoff_id,p_stops);
 result:=nearby_private.calculate_tariff(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,normalized);
 return result||jsonb_build_object('serviceAvailability',nearby_private.interstate_availability(p_pickup_id,p_dropoff_id,p_weight_kg),'capacityReserved',false);
end $$;
create or replace function nearby_private.reprice_pilot_quote(p_role text,p_quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); r jsonb; v jsonb; o jsonb; metadata jsonb; request_id uuid:=(p_quote->>'id')::uuid;
begin
 select route into strict r from nearby_private.pilot_quote_requests where id=request_id and customer_id=actor and portal_role=p_role;
 v:=nearby_private.calculate_tariff(r->'pickup'->>'id',r->'dropoff'->>'id',r->>'parcelType',(r->'parcelDetails'->>'weightKg')::numeric,r->'stops');
 metadata:=(v-'offers')||jsonb_build_object('serviceAvailability',nearby_private.interstate_availability(r->'pickup'->>'id',r->'dropoff'->>'id',(r->'parcelDetails'->>'weightKg')::numeric),'capacityReserved',false);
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
create or replace function public.nearby_pilot_launch_readiness(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); regions jsonb; cfg nearby_private.dispatch_pool_config%rowtype; rev bigint; configured int;
begin
 select * into strict cfg from nearby_private.dispatch_pool_config where singleton;
 select coalesce(max(revision),0) into rev from nearby_private.tariff_versions;
 select count(*) into configured from nearby_private.dispatch_pool_members;
 with areas as (
   select nearby_private.network_area_region(point_id) as region,min(point_id) as anchor,count(*) as area_count
   from nearby_private.network_anchors group by 1
 ), checks as (
 select a.region,a.area_count,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'rider')) as riders,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'owner')) as owners,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'outlet')) as hubs
 from areas a where a.region is not null
 )
 select coalesce(jsonb_agg(jsonb_build_object('region',region,'areas',area_count,'riders',riders,'owners',owners,'hubs',hubs,
 'eligible',riders>0 and owners>0 and hubs>0) order by region),'[]') into regions from checks;
 return jsonb_build_object(
 'pilotOnly',true,'checkedAt',statement_timestamp(),'benchmarkKg',5,
 'tariffRevision',rev,'poolEnabled',cfg.enabled,'rosterRevision',cfg.revision,'rosterMembers',configured,
 'networkEnabled',exists(select 1 from nearby_private.network_config where singleton and enabled),
 'connectedEnabled',exists(select 1 from nearby_private.connected_config where singleton and enroll_new),
 'syncEnabled',exists(select 1 from nearby_private.sync_config where singleton and enabled),
 'readinessEnabled',exists(select 1 from nearby_private.readiness_config where singleton and enabled),
 'roadBudgetEnabled',exists(select 1 from nearby_private.road_budget where singleton and enabled),
 'paymentLive',false,'destinationHubWorkflow',true,
 'onDutyRiders',(select count(*) from nearby_private.network_riders r where r.available and r.updated_at>=now()-interval '8 hours' and nearby_private.dispatch_eligible(r.user_id,'rider')),
 'availableVehicles',(select count(*) from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id where v.available and coalesce(vr.state,'legacy') in ('passed','legacy') and nearby_private.dispatch_eligible(v.owner_id,'owner')),
 'regions',regions
 );
end $$;

revoke all on function nearby_private.interstate_availability(text,text,numeric),nearby_private.interstate_enroll(),nearby_private.interstate_arrive(),nearby_private.interstate_delivery_gate() from public,anon,authenticated;
commit;
