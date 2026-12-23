-- Additive persistent development pilot. No Auth accounts, external providers,
-- payments, or operational data created by this migration. Disabled until provisioned.
begin;
create table public.portal_access (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('customer','merchant','rider','owner','outlet','carrier','transport_partner','administrator')),
  active boolean not null default true,
  granted_at timestamptz not null default now(),
  primary key(user_id,role)
);
alter table public.portal_access enable row level security;
revoke all on public.portal_access from public,anon,authenticated;
grant select on public.portal_access to authenticated;
create policy portal_self_read on public.portal_access for select to authenticated using (user_id=(select auth.uid()) and active);

create table nearby_private.pilot_config (
  singleton boolean primary key default true check(singleton),
  organization_id uuid not null references public.organizations(id),
  rider_id uuid not null references public.profiles(id),
  outlet_id uuid not null references public.profiles(id),
  enabled boolean not null default false,
  check(rider_id<>outlet_id)
);
create table nearby_private.pilot_catalog (
  singleton boolean primary key default true check(singleton),
  catalog jsonb not null
);
insert into nearby_private.pilot_catalog(catalog) values ($nearby_catalog${"points":[{"id":"abj-wuse","area":"Wuse 2","city":"Abuja","region":"FCT","country":"Nigeria","label":"Wuse 2, Abuja, FCT, Nigeria","source":"sample"},{"id":"abj-garki","area":"Garki Area 11","city":"Abuja","region":"FCT","country":"Nigeria","label":"Garki Area 11, Abuja, FCT, Nigeria","source":"sample"},{"id":"abj-jabi","area":"Jabi","city":"Abuja","region":"FCT","country":"Nigeria","label":"Jabi, Abuja, FCT, Nigeria","source":"sample"},{"id":"abj-maitama","area":"Maitama","city":"Abuja","region":"FCT","country":"Nigeria","label":"Maitama, Abuja, FCT, Nigeria","source":"sample"},{"id":"fct-gwagwalada","area":"Central area","city":"Gwagwalada","region":"FCT","country":"Nigeria","label":"Central area, Gwagwalada, FCT, Nigeria","source":"sample"},{"id":"lag-ikeja","area":"Ikeja","city":"Lagos","region":"Lagos State","country":"Nigeria","label":"Ikeja, Lagos, Lagos State, Nigeria","source":"sample"},{"id":"lag-yaba","area":"Yaba","city":"Lagos","region":"Lagos State","country":"Nigeria","label":"Yaba, Lagos, Lagos State, Nigeria","source":"sample"},{"id":"lag-lekki","area":"Lekki Phase 1","city":"Lagos","region":"Lagos State","country":"Nigeria","label":"Lekki Phase 1, Lagos, Lagos State, Nigeria","source":"sample"},{"id":"lag-ikorodu","area":"Ikorodu central","city":"Ikorodu","region":"Lagos State","country":"Nigeria","label":"Ikorodu central, Ikorodu, Lagos State, Nigeria","source":"sample"},{"id":"oyo-ibadan","area":"Bodija","city":"Ibadan","region":"Oyo State","country":"Nigeria","label":"Bodija, Ibadan, Oyo State, Nigeria","source":"sample"},{"id":"oyo-ibadan-2","area":"Dugbe","city":"Ibadan","region":"Oyo State","country":"Nigeria","label":"Dugbe, Ibadan, Oyo State, Nigeria","source":"sample"},{"id":"oyo-ogbomoso","area":"Central area","city":"Ogbomoso","region":"Oyo State","country":"Nigeria","label":"Central area, Ogbomoso, Oyo State, Nigeria","source":"sample"},{"id":"kan-nassarawa","area":"Nassarawa","city":"Kano","region":"Kano State","country":"Nigeria","label":"Nassarawa, Kano, Kano State, Nigeria","source":"sample"},{"id":"kan-sabon","area":"Sabon Gari","city":"Kano","region":"Kano State","country":"Nigeria","label":"Sabon Gari, Kano, Kano State, Nigeria","source":"sample"},{"id":"kad-barnawa","area":"Barnawa","city":"Kaduna","region":"Kaduna State","country":"Nigeria","label":"Barnawa, Kaduna, Kaduna State, Nigeria","source":"sample"},{"id":"kad-kawo","area":"Kawo","city":"Kaduna","region":"Kaduna State","country":"Nigeria","label":"Kawo, Kaduna, Kaduna State, Nigeria","source":"sample"},{"id":"riv-gra","area":"GRA","city":"Port Harcourt","region":"Rivers State","country":"Nigeria","label":"GRA, Port Harcourt, Rivers State, Nigeria","source":"sample"},{"id":"riv-diobu","area":"Diobu","city":"Port Harcourt","region":"Rivers State","country":"Nigeria","label":"Diobu, Port Harcourt, Rivers State, Nigeria","source":"sample"},{"id":"enu-independence","area":"Independence Layout","city":"Enugu","region":"Enugu State","country":"Nigeria","label":"Independence Layout, Enugu, Enugu State, Nigeria","source":"sample"},{"id":"enu-newhaven","area":"New Haven","city":"Enugu","region":"Enugu State","country":"Nigeria","label":"New Haven, Enugu, Enugu State, Nigeria","source":"sample"},{"id":"edo-gra","area":"GRA","city":"Benin City","region":"Edo State","country":"Nigeria","label":"GRA, Benin City, Edo State, Nigeria","source":"sample"}],"rates":{"local":{"documents":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"1–3 hours","amount":{"minor":180000,"currency":"NGN"},"breakdown":{"base":180000,"route":0,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 hours","amount":{"minor":290000,"currency":"NGN"},"breakdown":{"base":290000,"route":0,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"Within 1 hour","amount":{"minor":460000,"currency":"NGN"},"breakdown":{"base":460000,"route":0,"parcel":0},"source":"demo","eligible":true}],"small":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"1–3 hours","amount":{"minor":240000,"currency":"NGN"},"breakdown":{"base":180000,"route":0,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 hours","amount":{"minor":350000,"currency":"NGN"},"breakdown":{"base":290000,"route":0,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"Within 1 hour","amount":{"minor":520000,"currency":"NGN"},"breakdown":{"base":460000,"route":0,"parcel":60000},"source":"demo","eligible":true}],"medium":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"1–3 hours","amount":{"minor":300000,"currency":"NGN"},"breakdown":{"base":180000,"route":0,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 hours","amount":{"minor":410000,"currency":"NGN"},"breakdown":{"base":290000,"route":0,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"Within 1 hour","amount":{"minor":580000,"currency":"NGN"},"breakdown":{"base":460000,"route":0,"parcel":120000},"source":"demo","eligible":true}]},"intrastate":{"documents":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"Same day–next day","amount":{"minor":270000,"currency":"NGN"},"breakdown":{"base":180000,"route":90000,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"Same day","amount":{"minor":380000,"currency":"NGN"},"breakdown":{"base":290000,"route":90000,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"2–6 hours","amount":{"minor":550000,"currency":"NGN"},"breakdown":{"base":460000,"route":90000,"parcel":0},"source":"demo","eligible":true}],"small":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"Same day–next day","amount":{"minor":330000,"currency":"NGN"},"breakdown":{"base":180000,"route":90000,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"Same day","amount":{"minor":440000,"currency":"NGN"},"breakdown":{"base":290000,"route":90000,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"2–6 hours","amount":{"minor":610000,"currency":"NGN"},"breakdown":{"base":460000,"route":90000,"parcel":60000},"source":"demo","eligible":true}],"medium":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"Same day–next day","amount":{"minor":390000,"currency":"NGN"},"breakdown":{"base":180000,"route":90000,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"Same day","amount":{"minor":500000,"currency":"NGN"},"breakdown":{"base":290000,"route":90000,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"2–6 hours","amount":{"minor":670000,"currency":"NGN"},"breakdown":{"base":460000,"route":90000,"parcel":120000},"source":"demo","eligible":true}]},"interstate":{"documents":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"2–3 days","amount":{"minor":380000,"currency":"NGN"},"breakdown":{"base":180000,"route":200000,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 days","amount":{"minor":490000,"currency":"NGN"},"breakdown":{"base":290000,"route":200000,"parcel":0},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"1 day","amount":{"minor":660000,"currency":"NGN"},"breakdown":{"base":460000,"route":200000,"parcel":0},"source":"demo","eligible":true}],"small":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"2–3 days","amount":{"minor":440000,"currency":"NGN"},"breakdown":{"base":180000,"route":200000,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 days","amount":{"minor":550000,"currency":"NGN"},"breakdown":{"base":290000,"route":200000,"parcel":60000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"1 day","amount":{"minor":720000,"currency":"NGN"},"breakdown":{"base":460000,"route":200000,"parcel":60000},"source":"demo","eligible":true}],"medium":[{"providerId":"demo-flex","provider":"Nearby Flex","service":"Economy","icon":"truck","estimate":"2–3 days","amount":{"minor":500000,"currency":"NGN"},"breakdown":{"base":180000,"route":200000,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-direct","provider":"Nearby Direct","service":"Standard","icon":"package","estimate":"1–2 days","amount":{"minor":610000,"currency":"NGN"},"breakdown":{"base":290000,"route":200000,"parcel":120000},"source":"demo","eligible":true},{"providerId":"demo-priority","provider":"Nearby Priority","service":"Express","icon":"bolt","estimate":"1 day","amount":{"minor":780000,"currency":"NGN"},"breakdown":{"base":460000,"route":200000,"parcel":120000},"source":"demo","eligible":true}]}}}$nearby_catalog$::jsonb);
create table nearby_private.pilot_provider_map (
  alias text primary key,
  provider_id uuid not null unique references public.providers(id)
);
create table nearby_private.pilot_quote_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  portal_role text not null check(portal_role in ('customer','merchant')),
  route jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check(expires_at>created_at)
);
create index pilot_quotes_customer_idx on nearby_private.pilot_quote_requests(customer_id,created_at desc);
alter table public.quotes add column pilot_request_id uuid references nearby_private.pilot_quote_requests(id),
  add column pilot_offer jsonb;
create unique index pilot_quote_provider_unique on public.quotes(pilot_request_id,provider_id) where pilot_request_id is not null;
alter table public.bookings add column pilot_request_id uuid references nearby_private.pilot_quote_requests(id);
create unique index pilot_one_booking_per_request on public.bookings(pilot_request_id) where pilot_request_id is not null;
create table nearby_private.pilot_assignments (
  booking_id uuid not null references public.bookings(id),
  role text not null check(role in ('rider','outlet')),
  user_id uuid not null references public.profiles(id),
  active boolean not null default true,
  assigned_at timestamptz not null default now(),
  primary key(booking_id,role)
);
create index pilot_assignee_idx on nearby_private.pilot_assignments(user_id,role,booking_id) where active;
alter table public.tracking_events add column actor_id uuid references public.profiles(id),
  add column actor_role text check(actor_role in ('customer','merchant','rider','outlet'));
create unique index pilot_event_once on public.tracking_events(booking_id,status) where actor_role is not null;

alter table nearby_private.pilot_config enable row level security;
alter table nearby_private.pilot_catalog enable row level security;
alter table nearby_private.pilot_provider_map enable row level security;
alter table nearby_private.pilot_quote_requests enable row level security;
alter table nearby_private.pilot_assignments enable row level security;
revoke all on nearby_private.pilot_config,nearby_private.pilot_catalog,nearby_private.pilot_provider_map,
 nearby_private.pilot_quote_requests,nearby_private.pilot_assignments from public,anon,authenticated;

-- Private helper, called only inside explicitly authorized RPCs.
create function nearby_private.require_pilot_role(p_role text)
returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise sqlstate 'PT401' using message='session_required'; end if;
  if not exists(select 1 from public.portal_access a where a.user_id=actor and a.role=p_role and a.active) then
    raise sqlstate 'PT403' using message='forbidden';
  end if;
  if not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then
    raise sqlstate 'PT503' using message='pilot_disabled';
  end if;
  return actor;
end $$;
revoke all on function nearby_private.require_pilot_role(text) from public,anon,authenticated;

create function public.nearby_pilot_access(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform nearby_private.require_pilot_role(p_role);
  return jsonb_build_object('role',p_role,'mode','database_pilot');
end $$;
revoke all on function public.nearby_pilot_access(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_access(text) to authenticated;

create function public.nearby_pilot_quote(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=nearby_private.require_pilot_role(p_role);
  catalog_data jsonb; pickup jsonb; dropoff jsonb; route_type text; route_label text; route_value jsonb;
  request_id uuid; origin uuid; destination uuid; expiry timestamptz:=now()+interval '15 minutes';
  offer jsonb; mapped_offer jsonb; mapped_id uuid; offers jsonb:='[]'::jsonb; configured_org uuid;
begin
  if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden'; end if;
  if p_parcel_type is null or p_parcel_type not in ('documents','small','medium') or p_pickup_id is null or p_dropoff_id is null or p_pickup_id=p_dropoff_id then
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
revoke all on function public.nearby_pilot_quote(text,text,text,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_quote(text,text,text,text) to authenticated;

create function nearby_private.pilot_booking_payload(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',b.id,'tracking',b.tracking_reference,'route',r.route,'status',b.status,
    'mode','database_pilot','events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'at',e.occurred_at,'source',e.source) order by e.occurred_at,e.id) from public.tracking_events e where e.booking_id=b.id),'[]'::jsonb))
    ||case when p_role in ('customer','merchant') then jsonb_build_object('offer',q.pilot_offer,'paymentStatus','not_collected','createdAt',b.created_at)
      else jsonb_build_object('actionAllowed',case b.status when 'booked' then p_role='rider' when 'picked_up' then p_role='outlet' when 'in_transit' then p_role='rider' else false end) end
  from public.bookings b join public.quotes q on q.id=b.quote_id
    join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_id
$$;
revoke all on function nearby_private.pilot_booking_payload(uuid,text) from public,anon,authenticated;

create function public.nearby_pilot_book(p_role text,p_request_id uuid,p_provider_id uuid,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=nearby_private.require_pilot_role(p_role);
  previous public.bookings%rowtype; requested nearby_private.pilot_quote_requests%rowtype; selected public.quotes%rowtype;
  config nearby_private.pilot_config%rowtype; booking_id uuid;
begin
  if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[a-zA-Z0-9_-]{8,100}$' or p_request_id is null or p_provider_id is null then
    raise sqlstate 'PT400' using message='invalid_booking';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby_book:'||actor::text,0));
  select * into requested from nearby_private.pilot_quote_requests where id=p_request_id and customer_id=actor and portal_role=p_role for update;
  if not found then raise sqlstate 'PT404' using message='not_found'; end if;
  select * into previous from public.bookings where customer_id=actor and idempotency_key=p_idempotency_key;
  if found then
    if previous.pilot_request_id is distinct from p_request_id or previous.provider_id<>p_provider_id then raise sqlstate 'PT409' using message='idempotency_conflict'; end if;
    return nearby_private.pilot_booking_payload(previous.id,p_role);
  end if;
  if exists(select 1 from public.bookings where pilot_request_id=p_request_id) then raise sqlstate 'PT409' using message='already_booked'; end if;
  if requested.expires_at<=now() then raise sqlstate 'PT409' using message='quote_expired'; end if;
  select * into config from nearby_private.pilot_config where singleton and enabled;
  if not found then raise sqlstate 'PT503' using message='pilot_disabled'; end if;
  select q.* into selected from public.quotes q join public.providers p on p.id=q.provider_id
    where q.pilot_request_id=p_request_id and q.provider_id=p_provider_id and q.customer_id=actor and q.expires_at>now()
      and p.organization_id=config.organization_id and p.status='verified' and p.module_id='logistics';
  if not found then raise sqlstate 'PT400' using message='invalid_provider'; end if;
  if not exists(select 1 from public.portal_access where user_id=config.rider_id and role='rider' and active)
     or not exists(select 1 from public.portal_access where user_id=config.outlet_id and role='outlet' and active) then
    raise sqlstate 'PT503' using message='assignment_unavailable';
  end if;
  insert into public.bookings(customer_id,provider_id,quote_id,idempotency_key,tracking_reference,amount_minor,currency,pilot_request_id)
    values(actor,selected.provider_id,selected.id,p_idempotency_key,'PILOT-'||upper(replace(gen_random_uuid()::text,'-','')),selected.amount_minor,selected.currency,p_request_id) returning id into booking_id;
  insert into nearby_private.pilot_assignments(booking_id,role,user_id) values(booking_id,'rider',config.rider_id),(booking_id,'outlet',config.outlet_id);
  insert into public.tracking_events(booking_id,status,source,occurred_at,actor_id,actor_role)
    values(booking_id,'booked','operator',clock_timestamp(),actor,p_role);
  return nearby_private.pilot_booking_payload(booking_id,p_role);
end $$;
revoke all on function public.nearby_pilot_book(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_book(text,uuid,uuid,text) to authenticated;

create function public.nearby_pilot_list(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); result jsonb;
begin
  if p_role in ('customer','merchant') then
    select coalesce(jsonb_agg(nearby_private.pilot_booking_payload(b.id,p_role) order by b.created_at desc,b.id),'[]'::jsonb) into result
      from public.bookings b join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.customer_id=actor and r.portal_role=p_role;
  elsif p_role in ('rider','outlet') then
    select coalesce(jsonb_agg(nearby_private.pilot_booking_payload(b.id,p_role) order by b.created_at desc,b.id),'[]'::jsonb) into result
      from public.bookings b join nearby_private.pilot_assignments a on a.booking_id=b.id where a.user_id=actor and a.role=p_role and a.active;
  else raise sqlstate 'PT403' using message='forbidden'; end if;
  return result;
end $$;
revoke all on function public.nearby_pilot_list(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_list(text) to authenticated;

create function public.nearby_pilot_advance(p_role text,p_booking_id uuid,p_expected_status text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); current_status text; next_status text; required_role text;
begin
  if p_role not in ('rider','outlet') then raise sqlstate 'PT403' using message='forbidden'; end if;
  select b.status into current_status from public.bookings b join nearby_private.pilot_assignments a on a.booking_id=b.id
    where b.id=p_booking_id and b.pilot_request_id is not null and a.user_id=actor and a.role=p_role and a.active for update of b;
  if not found then raise sqlstate 'PT404' using message='not_found'; end if;
  required_role:=case p_expected_status when 'booked' then 'rider' when 'picked_up' then 'outlet' when 'in_transit' then 'rider' end;
  next_status:=case p_expected_status when 'booked' then 'picked_up' when 'picked_up' then 'in_transit' when 'in_transit' then 'delivered' end;
  if required_role is null then raise sqlstate 'PT400' using message='invalid_status'; end if;
  if p_role<>required_role then raise sqlstate 'PT403' using message='forbidden'; end if;
  if current_status=next_status then return nearby_private.pilot_booking_payload(p_booking_id,p_role); end if;
  if current_status<>p_expected_status then raise sqlstate 'PT409' using message='tracking_conflict'; end if;
  update public.bookings set status=next_status where id=p_booking_id;
  insert into public.tracking_events(booking_id,status,source,occurred_at,actor_id,actor_role)
    values(p_booking_id,next_status,'operator',clock_timestamp(),actor,p_role);
  return nearby_private.pilot_booking_payload(p_booking_id,p_role);
end $$;
revoke all on function public.nearby_pilot_advance(text,uuid,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_advance(text,uuid,text) to authenticated;

-- Preserve baseline reads for non-pilot data, but revoke direct pilot reads
-- when the corresponding portal is disabled. RPC checks alone are insufficient.
create function nearby_private.can_read_pilot_request(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from nearby_private.pilot_quote_requests r join public.portal_access a
      on a.user_id=r.customer_id and a.role=r.portal_role and a.active
    where r.id=p_id and r.customer_id=(select auth.uid())
      and exists(select 1 from nearby_private.pilot_config where singleton and enabled)
  )
$$;
revoke all on function nearby_private.can_read_pilot_request(uuid) from public,anon,authenticated;
grant execute on function nearby_private.can_read_pilot_request(uuid) to authenticated;
drop policy quotes_customer_read on public.quotes;
create policy quotes_customer_read on public.quotes for select to authenticated using (
  customer_id=(select auth.uid()) and (pilot_request_id is null or nearby_private.can_read_pilot_request(pilot_request_id))
);
drop policy bookings_customer_read on public.bookings;
create policy bookings_customer_read on public.bookings for select to authenticated using (
  customer_id=(select auth.uid()) and (pilot_request_id is null or nearby_private.can_read_pilot_request(pilot_request_id))
);

-- Explicit development-only provisioning. Called by a database administrator,
-- never an exposed RPC. Existing invited Auth users are required.
create function nearby_private.provision_pilot(p_accounts jsonb)
returns uuid language plpgsql set search_path='' as $$
declare org uuid; item record; actor uuid; provider uuid; offer jsonb; alias text;
begin
  if exists(select 1 from nearby_private.pilot_config) then raise exception 'Pilot already provisioned; inspect existing records instead of replacing them'; end if;
  if jsonb_typeof(p_accounts) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_accounts))<>8
    or not (p_accounts ?& array['customer','merchant','rider','owner','outlet','carrier','transport_partner','administrator'])
    or (select count(distinct value::uuid) from jsonb_each_text(p_accounts))<>8 then
    raise exception 'Eight distinct invited Auth user UUIDs are required';
  end if;
  insert into public.organizations(name,verification_status) values ('Nearby development pilot (synthetic only)','verified') returning id into org;
  for item in select key,value from jsonb_each_text(p_accounts) loop
    actor:=item.value::uuid;
    if not exists(select 1 from auth.users where id=actor) then raise exception 'Provisioning requires existing Auth identities'; end if;
    insert into public.profiles(id) values(actor) on conflict(id) do nothing;
    insert into public.portal_access(user_id,role) values(actor,item.key);
    if item.key not in ('customer','administrator') then
      insert into public.memberships(organization_id,user_id,role) values(org,actor,item.key);
    end if;
  end loop;
  for offer in select value from jsonb_array_elements((select catalog->'rates'->'local'->'documents' from nearby_private.pilot_catalog where singleton)) loop
    alias:=offer->>'providerId';
    insert into public.providers(organization_id,display_name,module_id,status) values(org,offer->>'provider','logistics','verified') returning id into provider;
    insert into nearby_private.pilot_provider_map(alias,provider_id) values(alias,provider);
  end loop;
  insert into nearby_private.pilot_config(organization_id,rider_id,outlet_id,enabled)
    values(org,(p_accounts->>'rider')::uuid,(p_accounts->>'outlet')::uuid,true);
  return org;
end $$;
revoke all on function nearby_private.provision_pilot(jsonb) from public,anon,authenticated;
commit;
