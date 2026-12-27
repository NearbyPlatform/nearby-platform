begin;
-- Human-reviewed outcome references; no identity documents, guarantor names,
-- bank records or biometric material enter this platform.
alter table nearby_private.workforce_verification add column revision bigint not null default 0, add column programme text;
alter table nearby_private.workforce_verification add constraint verification_programme_role check(programme is null or (portal_role='rider' and programme in ('walk','independent')) or (portal_role='owner' and programme='fleet') or (portal_role='outlet' and programme in ('point','distribution','terminal')));
create table nearby_private.workforce_review_audit(
 review_id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id),
 portal_role text not null check(portal_role in ('rider','owner','outlet')), revision bigint not null,
 outcome text not null check(outcome in ('approved','rejected','suspended')),
 verification_reference uuid not null, programme text not null, reviewed_by uuid not null references public.profiles(id),
 reviewed_at timestamptz not null, expires_at timestamptz not null,
 unique(user_id,portal_role,revision));
alter table nearby_private.workforce_review_audit enable row level security;
revoke all on nearby_private.workforce_review_audit from public,anon,authenticated;
create function nearby_private.current_workforce_verified(p_id uuid,p_role text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from nearby_private.workforce_verification v where v.user_id=p_id and v.portal_role=p_role and v.outcome='approved' and v.expires_at>now())
 and exists(select 1 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active join nearby_private.connected_config c on c.organization_id=m.organization_id where a.user_id=p_id and a.role=p_role and a.active)
$$;
revoke all on function nearby_private.current_workforce_verified(uuid,text) from public,anon,authenticated;
create function public.nearby_pilot_workforce_review_list(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); items jsonb;
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role not in ('rider','owner','outlet') then raise sqlstate 'PT403' using message='forbidden';end if;
 select coalesce(jsonb_agg(jsonb_build_object('userId',a.user_id,'role',a.role,'outcome',coalesce(v.outcome,'pending'),
 'revision',coalesce(v.revision,0),'programme',v.programme,'expiresAt',v.expires_at,'verified',nearby_private.current_workforce_verified(a.user_id,a.role),
 'email',case when p_role='administrator' then u.email else null end) order by a.role,a.user_id),'[]'::jsonb) into items
 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active
 join nearby_private.connected_config c on c.organization_id=m.organization_id join auth.users u on u.id=a.user_id
 left join nearby_private.workforce_verification v on v.user_id=a.user_id and v.portal_role=a.role
 where a.active and a.role in ('rider','owner','outlet') and (p_role='administrator' or (a.user_id=actor and a.role=p_role));
 return jsonb_build_object('items',items,'enforced',(select enforce from nearby_private.workforce_verification_config where singleton),'pilotOnly',true);
end $$;
create function public.nearby_pilot_workforce_review(p_role text,p_user uuid,p_target_role text,p_outcome text,p_reference uuid,p_days int,p_expected bigint,p_attested boolean,p_programme text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); v nearby_private.workforce_verification%rowtype; stamp timestamptz:=clock_timestamp();
begin
 if p_user is null or p_user=actor or p_target_role is null or p_target_role not in ('rider','owner','outlet')
 or p_outcome is null or p_outcome not in ('approved','rejected','suspended') or p_reference is null or p_days is null or p_days not between 1 and 365
 or p_programme is null or not ((p_target_role='rider' and p_programme in ('walk','independent')) or (p_target_role='owner' and p_programme='fleet') or (p_target_role='outlet' and p_programme in ('point','distribution','terminal')))
 or p_attested is distinct from true or p_expected is null or p_expected<0 then raise sqlstate 'PT400' using message='invalid_workforce_review';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if not exists(select 1 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active join nearby_private.connected_config c on c.organization_id=m.organization_id where a.user_id=p_user and a.role=p_target_role and a.active)
 then raise sqlstate 'PT404' using message='not_found';end if;
 select * into v from nearby_private.workforce_verification where user_id=p_user and portal_role=p_target_role for update;
 if coalesce(v.revision,0)<>p_expected then raise sqlstate 'PT409' using message='review_conflict';end if;
 insert into nearby_private.workforce_verification(user_id,portal_role,outcome,verification_reference,reviewed_by,reviewed_at,expires_at,revision,programme)
 values(p_user,p_target_role,p_outcome,p_reference,actor,stamp,stamp+make_interval(days=>p_days),p_expected+1,p_programme)
 on conflict(user_id,portal_role) do update set outcome=excluded.outcome,verification_reference=excluded.verification_reference,
 reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at,expires_at=excluded.expires_at,revision=excluded.revision,programme=excluded.programme;
 insert into nearby_private.workforce_review_audit(user_id,portal_role,revision,outcome,verification_reference,reviewed_by,reviewed_at,expires_at,programme)
 values(p_user,p_target_role,p_expected+1,p_outcome,p_reference,actor,stamp,stamp+make_interval(days=>p_days),p_programme);
 return public.nearby_pilot_workforce_review_list(p_role);
end $$;
revoke all on function public.nearby_pilot_workforce_review_list(text),public.nearby_pilot_workforce_review(text,uuid,text,text,uuid,int,bigint,boolean,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_workforce_review_list(text),public.nearby_pilot_workforce_review(text,uuid,text,text,uuid,int,bigint,boolean,text) to authenticated;

-- One initial commercial business point per authorized outlet operator.
-- Published locations require the operator's explicit publication consent and
-- a separate manager review. No home addresses or private contact details.
create table nearby_private.point_profiles(
 id uuid primary key default gen_random_uuid(), operator_id uuid not null unique references public.profiles(id),
 label text not null check(length(label) between 2 and 80), kind text not null check(kind in ('point','distribution','terminal')),
 business_address text not null check(length(business_address) between 5 and 180),
 public_hours text not null check(length(public_hours) between 3 and 100),
 area_id text not null references nearby_private.network_anchors(point_id),
 max_kg numeric(6,2) not null check(max_kg between .01 and 25), slots int not null check(slots between 1 and 500),
 consent boolean not null, state text not null default 'pending' check(state in ('pending','approved','paused')),
 revision bigint not null default 1, reviewed_by uuid references public.profiles(id), reviewed_at timestamptz);
alter table nearby_private.point_profiles enable row level security;
revoke all on nearby_private.point_profiles from public,anon,authenticated;
create function public.nearby_pilot_point_manage(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); items jsonb;
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role<>'outlet' then raise sqlstate 'PT403' using message='forbidden';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,'kind',p.kind,'businessAddress',p.business_address,'hours',p.public_hours,'areaId',p.area_id,'maxKg',p.max_kg,'slots',p.slots,'state',p.state,'revision',p.revision,'consent',p.consent,'verified',nearby_private.current_workforce_verified(p.operator_id,'outlet')) order by p.label,p.id),'[]'::jsonb)
 into items from nearby_private.point_profiles p where p_role='administrator' or p.operator_id=actor;
 return jsonb_build_object('items',items,'pilotOnly',true);
end $$;
create function public.nearby_pilot_point_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); p nearby_private.point_profiles%rowtype; label_text text; address_text text; hours_text text; area text; kind_text text; kg numeric; capacity numeric; rev numeric;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>3000 or jsonb_typeof(p_data->'expectedRevision') is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_point';end if;
 rev:=(p_data->>'expectedRevision')::numeric;
 if rev<0 or rev<>trunc(rev) then raise sqlstate 'PT400' using message='invalid_point';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if p_action='submit' then
  if p_role<>'outlet' or not exists(select 1 from public.memberships m join nearby_private.connected_config c on c.organization_id=m.organization_id where m.user_id=actor and m.role='outlet' and m.active) then raise sqlstate 'PT403' using message='forbidden';end if;
  select * into p from nearby_private.point_profiles where operator_id=actor for update;
  if coalesce(p.revision,0)<>rev then raise sqlstate 'PT409' using message='review_conflict';end if;
  if jsonb_typeof(p_data->'label') is distinct from 'string' or jsonb_typeof(p_data->'businessAddress') is distinct from 'string' or jsonb_typeof(p_data->'hours') is distinct from 'string'
  or jsonb_typeof(p_data->'maxKg') is distinct from 'number' or jsonb_typeof(p_data->'slots') is distinct from 'number' or p_data->'consent' is distinct from 'true'::jsonb then raise sqlstate 'PT400' using message='invalid_point';end if;
  label_text:=btrim(p_data->>'label');address_text:=btrim(p_data->>'businessAddress');hours_text:=btrim(p_data->>'hours');area:=p_data->>'areaId';kind_text:=p_data->>'kind';kg:=(p_data->>'maxKg')::numeric;capacity:=(p_data->>'slots')::numeric;
  if length(label_text) not between 2 and 80 or length(address_text) not between 5 and 180 or length(hours_text) not between 3 and 100 or concat(label_text,address_text,hours_text)~'[[:cntrl:]]'
  or kind_text is null or kind_text not in ('point','distribution','terminal') or kg not between .01 and 25 or kg<>round(kg,2) or capacity not between 1 and 500 or capacity<>trunc(capacity)
  or not exists(select 1 from nearby_private.network_anchors where point_id=area) then raise sqlstate 'PT400' using message='invalid_point';end if;
  insert into nearby_private.point_profiles(operator_id,label,kind,business_address,public_hours,area_id,max_kg,slots,consent)
  values(actor,label_text,kind_text,address_text,hours_text,area,kg,capacity::int,true)
  on conflict(operator_id) do update set label=excluded.label,kind=excluded.kind,business_address=excluded.business_address,public_hours=excluded.public_hours,area_id=excluded.area_id,max_kg=excluded.max_kg,slots=excluded.slots,consent=true,state='pending',revision=nearby_private.point_profiles.revision+1,reviewed_by=null,reviewed_at=null;
 elsif p_action in ('approve','pause') then
  perform nearby_private.require_pilot_manager(p_role);
  select * into p from nearby_private.point_profiles where id::text=p_data->>'id' for update;
  if not found then raise sqlstate 'PT404' using message='not_found';end if;
  if p.revision<>rev then raise sqlstate 'PT409' using message='review_conflict';end if;
  if p_action='approve' and (p.consent is not true or not nearby_private.current_workforce_verified(p.operator_id,'outlet') or not exists(select 1 from nearby_private.workforce_verification v where v.user_id=p.operator_id and v.portal_role='outlet' and v.programme=p.kind) or p_data->'attested' is distinct from 'true'::jsonb) then raise sqlstate 'PT409' using message='point_unverified';end if;
  update nearby_private.point_profiles set state=case when p_action='approve' then 'approved' else 'paused' end,revision=revision+1,reviewed_by=actor,reviewed_at=clock_timestamp() where id=p.id;
 elsif p_action='withdraw' then
  if p_role<>'outlet' then raise sqlstate 'PT403' using message='forbidden';end if;
  select * into p from nearby_private.point_profiles where operator_id=actor for update;
  if not found then raise sqlstate 'PT404' using message='not_found';end if;
  if p.revision<>rev then raise sqlstate 'PT409' using message='review_conflict';end if;
  update nearby_private.point_profiles set consent=false,state='paused',revision=revision+1 where id=p.id;
 else raise sqlstate 'PT400' using message='invalid_point';end if;
 return public.nearby_pilot_point_manage(p_role);
end $$;
create function public.nearby_pilot_point_directory()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,'kind',p.kind,'businessAddress',p.business_address,'hours',p.public_hours,'areaId',p.area_id,'maxKg',p.max_kg) order by p.label,p.id)
 from (select * from nearby_private.point_profiles p where p.state='approved' and p.consent and nearby_private.current_workforce_verified(p.operator_id,'outlet') and exists(select 1 from nearby_private.workforce_verification v where v.user_id=p.operator_id and v.portal_role='outlet' and v.programme=p.kind) and exists(select 1 from nearby_private.pilot_config where singleton and enabled) order by p.label,p.id limit 200) p),'[]'::jsonb),'bookingEnabled',false,'pilotOnly',true)
$$;
revoke all on function public.nearby_pilot_point_manage(text),public.nearby_pilot_point_action(text,text,jsonb),public.nearby_pilot_point_directory() from public,anon,authenticated;
grant execute on function public.nearby_pilot_point_manage(text),public.nearby_pilot_point_action(text,text,jsonb) to authenticated;
grant execute on function public.nearby_pilot_point_directory() to anon,authenticated;

-- A conservative, read-only walking eligibility preflight: no quote,
-- reservation, payment, entitlement, or change to existing assignments.
-- Area-centre distance is a lower bound, not a road/walking distance.
create function public.nearby_pilot_walking_preflight(p_role text,p_pickup text,p_dropoff text,p_weight numeric,p_size text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); a nearby_private.network_anchors%rowtype; b nearby_private.network_anchors%rowtype; km numeric; count_ready int:=0; permitted boolean;
begin
 select * into a from nearby_private.network_anchors where point_id=p_pickup;
 select * into b from nearby_private.network_anchors where point_id=p_dropoff;
 if a.point_id is null or b.point_id is null or p_weight is null or p_weight not between .01 and 25 or p_size is null or p_size not in ('documents','small','medium') then raise sqlstate 'PT400' using message='invalid_walk';end if;
 km:=nearby_private.network_distance(a.lng,a.lat,b.lng,b.lat);
 permitted:=p_weight<=3 and p_size in ('documents','small') and km>0 and km<=2 and nearby_private.network_area_region(p_pickup)=nearby_private.network_area_region(p_dropoff);
 if permitted then
 select count(*) into count_ready from nearby_private.dispatch_pool_members m
 join nearby_private.network_riders r on r.user_id=m.user_id
 join nearby_private.workforce_verification v on v.user_id=m.user_id and v.portal_role='rider'
 where m.role='rider' and m.area_id=p_pickup and r.area_id=p_pickup and r.available and r.updated_at>=now()-interval '15 minutes'
 and v.programme='walk' and nearby_private.current_workforce_verified(m.user_id,'rider')
 and not exists(select 1 from nearby_private.pilot_assignments pa join public.bookings j on j.id=pa.booking_id where pa.user_id=m.user_id and pa.role='rider' and pa.active and j.status not in ('delivered','cancelled'))
 and not exists(select 1 from nearby_private.interstate_transfers t join public.bookings j on j.id=t.booking_id where t.destination_rider=m.user_id and j.status not in ('delivered','cancelled'));
 end if;
 return jsonb_build_object('distanceKm',km,'distanceSource','area_centres','weightKg',p_weight,'maxKg',3,'maxKm',2,'withinLimits',permitted,'eligibleRiders',count_ready,'capacityReserved',false,'bookingEnabled',false,'pilotOnly',true);
end $$;
revoke all on function public.nearby_pilot_walking_preflight(text,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_walking_preflight(text,text,text,numeric,text) to authenticated;
commit;
