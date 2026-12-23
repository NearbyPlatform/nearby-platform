-- Additive all-portal logistics coordination. Explicit opt-in for new synthetic
-- bookings; historical shipments and existing portal grants remain unchanged.
begin;
create table nearby_private.connected_config (
  singleton boolean primary key default true check(singleton),
  organization_id uuid not null references public.organizations(id),
  owner_id uuid not null references public.profiles(id),
  carrier_id uuid not null references public.profiles(id),
  transport_id uuid not null references public.profiles(id),
  admin_id uuid not null references public.profiles(id),
  enroll_new boolean not null default false,
  check(owner_id<>carrier_id and owner_id<>transport_id and owner_id<>admin_id and
        carrier_id<>transport_id and carrier_id<>admin_id and transport_id<>admin_id)
);
create table nearby_private.connected_tasks (
  booking_id uuid not null references public.bookings(id),
  role text not null check(role in ('customer','merchant','owner','carrier','transport_partner','administrator')),
  user_id uuid not null references public.profiles(id),
  step smallint not null default 0 check(step>=0),
  max_step smallint not null check(max_step in (1,2)),
  updated_at timestamptz not null default now(),
  check(step<=max_step),
  check((role='transport_partner' and max_step=2) or (role<>'transport_partner' and max_step=1)),
  primary key(booking_id,role)
);
create index connected_tasks_actor_idx on nearby_private.connected_tasks(user_id,role,booking_id);
create table nearby_private.connected_events (
  booking_id uuid not null references public.bookings(id),
  role text not null,
  step smallint not null check(step>0),
  actor_id uuid not null references public.profiles(id),
  occurred_at timestamptz not null default clock_timestamp(),
  primary key(booking_id,role,step),
  foreign key(booking_id,role) references nearby_private.connected_tasks(booking_id,role)
);
alter table nearby_private.connected_config enable row level security;
alter table nearby_private.connected_tasks enable row level security;
alter table nearby_private.connected_events enable row level security;
revoke all on nearby_private.connected_config,nearby_private.connected_tasks,nearby_private.connected_events from public,anon,authenticated;

-- Admin-only binding to specific existing pilot identities and organization.
-- This function cannot create users or grants, and it never enables enrollment.
create function nearby_private.provision_connected_operations(p_accounts jsonb)
returns void language plpgsql set search_path='' as $$
declare org uuid; item record; actor uuid;
begin
  if exists(select 1 from nearby_private.connected_config) then raise exception 'Connected pilot already provisioned'; end if;
  select organization_id into strict org from nearby_private.pilot_config where singleton;
  if jsonb_typeof(p_accounts) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_accounts))<>4
     or not (p_accounts ?& array['owner','carrier','transport_partner','administrator'])
     or (select count(distinct value::uuid) from jsonb_each_text(p_accounts))<>4 then
    raise exception 'Four distinct assigned pilot account UUIDs are required';
  end if;
  for item in select key,value from jsonb_each_text(p_accounts) loop
    actor:=item.value::uuid;
    if not exists(select 1 from public.portal_access where user_id=actor and role=item.key and active)
       or (item.key<>'administrator' and not exists(select 1 from public.memberships where organization_id=org and user_id=actor and role=item.key and active)) then
      raise exception 'Connected participant grant or organization membership missing';
    end if;
  end loop;
  insert into nearby_private.connected_config(organization_id,owner_id,carrier_id,transport_id,admin_id)
  values(org,(p_accounts->>'owner')::uuid,(p_accounts->>'carrier')::uuid,(p_accounts->>'transport_partner')::uuid,(p_accounts->>'administrator')::uuid);
end $$;
revoke all on function nearby_private.provision_connected_operations(jsonb) from public,anon,authenticated;

create function nearby_private.enroll_connected_booking()
returns trigger language plpgsql set search_path='' as $$
declare cfg nearby_private.connected_config%rowtype; req nearby_private.pilot_quote_requests%rowtype;
begin
  if new.pilot_request_id is null then return new; end if;
  select * into cfg from nearby_private.connected_config where singleton and enroll_new;
  if not found then return new; end if;
  select * into strict req from nearby_private.pilot_quote_requests where id=new.pilot_request_id;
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
revoke all on function nearby_private.enroll_connected_booking() from public,anon,authenticated;
create trigger nearby_connected_book after insert on public.bookings for each row execute function nearby_private.enroll_connected_booking();

create function nearby_private.connected_can_handoff(p_id uuid,p_status text)
returns boolean language sql stable set search_path='' as $$
  select case p_status
    when 'booked' then not exists(select 1 from nearby_private.connected_tasks where booking_id=p_id and role in ('customer','merchant','owner','carrier','transport_partner') and step=0)
    when 'in_transit' then not exists(select 1 from nearby_private.connected_tasks where booking_id=p_id and role='transport_partner' and step<max_step)
    else true end
$$;
revoke all on function nearby_private.connected_can_handoff(uuid,text) from public,anon,authenticated;
create function nearby_private.guard_connected_custody()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.pilot_request_id is not null and new.status is distinct from old.status and not nearby_private.connected_can_handoff(old.id,old.status) then
    raise sqlstate 'PT409' using message='operation_blocked';
  end if;
  return new;
end $$;
revoke all on function nearby_private.guard_connected_custody() from public,anon,authenticated;
create trigger nearby_connected_custody before update of status on public.bookings for each row execute function nearby_private.guard_connected_custody();

-- Keep the original payload and existing read boundary, including old shipments.
-- New actionAllowed reflects live readiness and linehaul dependencies.
create or replace function nearby_private.pilot_booking_payload(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',b.id,'tracking',b.tracking_reference,'route',r.route,'status',b.status,
    'mode','database_pilot','events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'at',e.occurred_at,'source',e.source) order by e.occurred_at,e.id) from public.tracking_events e where e.booking_id=b.id),'[]'::jsonb))
    ||case when p_role in ('customer','merchant') then jsonb_build_object('offer',q.pilot_offer,'paymentStatus','not_collected','createdAt',b.created_at)
      else jsonb_build_object('actionAllowed',(case b.status when 'booked' then p_role='rider' when 'picked_up' then p_role='outlet' when 'in_transit' then p_role='rider' else false end) and nearby_private.connected_can_handoff(b.id,b.status)) end
  from public.bookings b join public.quotes q on q.id=b.quote_id
    join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_id
$$;
revoke all on function nearby_private.pilot_booking_payload(uuid,text) from public,anon,authenticated;

create function nearby_private.connected_task_allowed(p_id uuid,p_role text,p_step smallint,p_status text)
returns boolean language sql stable set search_path='' as $$
  select case
    when p_role in ('customer','merchant','owner','carrier') then p_step=0 and p_status='booked'
    when p_role='transport_partner' and p_step=0 then p_status='booked' and not exists(select 1 from nearby_private.connected_tasks where booking_id=p_id and role in ('owner','carrier') and step=0)
    when p_role='transport_partner' and p_step=1 then p_status='in_transit'
    when p_role='administrator' then p_step=0 and p_status='delivered'
    else false end
$$;
revoke all on function nearby_private.connected_task_allowed(uuid,text,smallint,text) from public,anon,authenticated;

create function nearby_private.connected_payload(p_id uuid,p_role text,p_actor uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',b.id,'tracking',b.tracking_reference,'route',r.route,'status',b.status,
    'tasks',(select jsonb_agg(jsonb_build_object('role',t.role,'step',t.step,'maxStep',t.max_step,'updatedAt',t.updated_at) order by case t.role when 'customer' then 1 when 'merchant' then 1 when 'owner' then 2 when 'carrier' then 3 when 'transport_partner' then 4 else 5 end) from nearby_private.connected_tasks t where t.booking_id=b.id),
    'ownTask',(select jsonb_build_object('role',t.role,'step',t.step,'maxStep',t.max_step,'actionAllowed',nearby_private.connected_task_allowed(b.id,p_role,t.step,b.status)) from nearby_private.connected_tasks t where t.booking_id=b.id and t.role=p_role and t.user_id=p_actor),
    'handoffAllowed',(case b.status when 'booked' then p_role='rider' when 'picked_up' then p_role='outlet' when 'in_transit' then p_role='rider' else false end) and nearby_private.connected_can_handoff(b.id,b.status),
    'events',coalesce((select jsonb_agg(jsonb_build_object('role',e.role,'step',e.step,'at',e.occurred_at) order by e.occurred_at,e.role,e.step) from nearby_private.connected_events e where e.booking_id=b.id),'[]'::jsonb))
  from public.bookings b join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_id
$$;
revoke all on function nearby_private.connected_payload(uuid,text,uuid) from public,anon,authenticated;

-- Shared synthetic shipment summary, scoped to the actual assigned user and
-- role. No contact details, other tenants' quotes, prices, or tokens exposed.
create function public.nearby_pilot_operations(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); result jsonb;
begin
  if p_role in ('owner','carrier','transport_partner') and not exists(select 1 from nearby_private.connected_config c join public.memberships m on m.organization_id=c.organization_id where m.user_id=actor and m.role=p_role and m.active) then
    return jsonb_build_object('enabled',false,'items','[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(nearby_private.connected_payload(x.id,p_role,actor) order by x.finished,x.created_at desc,x.id),'[]'::jsonb) into result
  from (select b.id,b.created_at,(b.status='delivered') as finished from public.bookings b
    where b.pilot_request_id is not null and exists(select 1 from nearby_private.connected_tasks where booking_id=b.id)
      and (exists(select 1 from nearby_private.connected_tasks t where t.booking_id=b.id and t.role=p_role and t.user_id=actor)
        or (p_role in ('rider','outlet') and exists(select 1 from nearby_private.pilot_assignments a where a.booking_id=b.id and a.role=p_role and a.user_id=actor and a.active)))
    order by finished,b.created_at desc,b.id limit 100) x;
  return jsonb_build_object('enabled',(exists(select 1 from nearby_private.connected_config where singleton and enroll_new) or jsonb_array_length(result)>0),'items',result);
end $$;
revoke all on function public.nearby_pilot_operations(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_operations(text) to authenticated;

create function public.nearby_pilot_operation_advance(p_role text,p_booking_id uuid,p_expected_step integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); task nearby_private.connected_tasks%rowtype; current_status text;
begin
  if p_role not in ('customer','merchant','owner','carrier','transport_partner','administrator') then raise sqlstate 'PT403' using message='forbidden'; end if;
  if p_role in ('owner','carrier','transport_partner') and not exists(select 1 from nearby_private.connected_config c join public.memberships m on m.organization_id=c.organization_id where m.user_id=actor and m.role=p_role and m.active) then
    raise sqlstate 'PT403' using message='forbidden';
  end if;
  if p_expected_step is null or p_expected_step not in (0,1) then raise sqlstate 'PT400' using message='invalid_operation'; end if;
  -- Same lock order as existing custody transitions: booking first, task second.
  select b.status into current_status from public.bookings b join nearby_private.connected_tasks t on t.booking_id=b.id
    where b.id=p_booking_id and t.role=p_role and t.user_id=actor for update of b;
  if not found then raise sqlstate 'PT404' using message='not_found'; end if;
  select * into strict task from nearby_private.connected_tasks where booking_id=p_booking_id and role=p_role and user_id=actor for update;
  if task.step=p_expected_step+1 then return nearby_private.connected_payload(p_booking_id,p_role,actor); end if;
  if task.step<>p_expected_step or task.step>=task.max_step then raise sqlstate 'PT409' using message='operation_conflict'; end if;
  if not nearby_private.connected_task_allowed(p_booking_id,p_role,task.step,current_status) then raise sqlstate 'PT409' using message='operation_blocked'; end if;
  update nearby_private.connected_tasks set step=step+1,updated_at=clock_timestamp() where booking_id=p_booking_id and role=p_role;
  insert into nearby_private.connected_events(booking_id,role,step,actor_id) values(p_booking_id,p_role,task.step+1,actor);
  return nearby_private.connected_payload(p_booking_id,p_role,actor);
end $$;
revoke all on function public.nearby_pilot_operation_advance(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.nearby_pilot_operation_advance(text,uuid,integer) to authenticated;
commit;
