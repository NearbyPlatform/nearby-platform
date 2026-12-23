-- Opt-in operational readiness controls for the private pilot.
-- Existing fleet remains usable until its owner records a readiness check.
create table nearby_private.readiness_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into nearby_private.readiness_config(singleton) values(true);
create table nearby_private.vehicle_readiness (
 vehicle_id uuid primary key references nearby_private.network_vehicles(id) on delete cascade,
 state text not null check(state in ('pending','passed','hold')),
 checked_at timestamptz not null default clock_timestamp()
);
create table nearby_private.support_cases (
 id uuid primary key,
 booking_id uuid not null references public.bookings(id),
 reporter_id uuid not null references auth.users(id),
 reporter_role text not null check(reporter_role in ('customer','merchant','rider','owner','outlet','carrier','transport_partner')),
 category text not null check(category in ('delivery_delay','parcel_condition','address_issue','payment_question','other')),
 description text not null check(length(description) between 8 and 500),
 status text not null default 'open' check(status in ('open','in_review','resolved')),
 response text check(length(response) between 8 and 500),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create index support_cases_reporter on nearby_private.support_cases(reporter_id,reporter_role,created_at desc);
create index support_cases_booking on nearby_private.support_cases(booking_id);
alter table nearby_private.readiness_config enable row level security;
alter table nearby_private.vehicle_readiness enable row level security;
alter table nearby_private.support_cases enable row level security;
revoke all on nearby_private.readiness_config,nearby_private.vehicle_readiness,nearby_private.support_cases from public,anon,authenticated;

-- Retain the original, independently tested RPCs, but remove any direct client bypass.
alter function public.nearby_pilot_network(text) set schema nearby_private;
alter function nearby_private.nearby_pilot_network(text) rename to network_base;
alter function public.nearby_pilot_network_action(text,text,uuid,jsonb) set schema nearby_private;
alter function nearby_private.nearby_pilot_network_action(text,text,uuid,jsonb) rename to network_action_base;
revoke all on function nearby_private.network_base(text),nearby_private.network_action_base(text,text,uuid,jsonb) from public,anon,authenticated;

create function public.nearby_pilot_network(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); base jsonb; fleet jsonb; cases jsonb; items jsonb; enabled boolean;
begin
 base:=nearby_private.network_base(p_role);
 select r.enabled into enabled from nearby_private.readiness_config r where r.singleton;
 if not coalesce(enabled,false) then return base||jsonb_build_object('readinessEnabled',false);end if;
 select coalesce(jsonb_agg(v.item||jsonb_build_object('readiness',coalesce(s.state,'legacy'),'checkedAt',s.checked_at) order by v.ord),'[]') into fleet
 from jsonb_array_elements(base->'fleet') with ordinality v(item,ord)
 left join nearby_private.vehicle_readiness s on s.vehicle_id::text=v.item->>'id';
 select coalesce(jsonb_agg(c.item order by c.updated_at desc,c.id),'[]') into cases from (
 select s.id,s.updated_at,jsonb_build_object('id',s.id,'bookingId',s.booking_id,'tracking',b.tracking_reference,'reporterRole',s.reporter_role,
 'category',s.category,'description',s.description,'status',s.status,'response',s.response,'createdAt',s.created_at,'updatedAt',s.updated_at) item
 from nearby_private.support_cases s join public.bookings b on b.id=s.booking_id
 where nearby_private.network_visible(s.booking_id,p_role,actor)
 and (p_role='administrator' or (s.reporter_id=actor and s.reporter_role=p_role))
 order by s.updated_at desc,s.id limit 100) c;
 if p_role='administrator' then
  select coalesce(jsonb_agg(i.item||jsonb_build_object('settlementHold',i.item->'network'->>'settledAt' is null and exists(select 1 from nearby_private.support_cases s where s.booking_id::text=i.item->>'id' and s.status<>'resolved' and s.category in ('payment_question','parcel_condition'))) order by i.ord),'[]') into items from jsonb_array_elements(base->'items') with ordinality i(item,ord);
  base:=base||jsonb_build_object('items',items);
 end if;
 return base||jsonb_build_object('readinessEnabled',true,'fleet',fleet,'supportCases',cases);
end $$;

create function public.nearby_pilot_network_action(p_role text,p_action text,p_booking_id uuid,p_data jsonb)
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
  if p_role<>'owner' or actor is distinct from cfg.owner_id or not exists(select 1 from public.memberships m where m.organization_id=cfg.organization_id and m.user_id=actor and m.role='owner' and m.active) then raise sqlstate 'PT403' using message='forbidden';end if;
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
revoke all on function public.nearby_pilot_network(text),public.nearby_pilot_network_action(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_network(text),public.nearby_pilot_network_action(text,text,uuid,jsonb) to authenticated;
