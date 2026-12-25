-- Pilot freight estimates and partner review, explicitly separate from real pickups,
-- carrier reservations, customs declarations and collections. No seed rates.
begin;
create table nearby_private.freight_rates(
 id uuid primary key default gen_random_uuid(), provider_id uuid not null references nearby_private.partner_profiles(provider_id),
 mode text not null check(mode in ('domestic_air','international_air','international_road','sea')),
 origin_country text not null check(origin_country~'^[A-Z]{2}$'), destination_country text not null check(destination_country~'^[A-Z]{2}$'),
 origin_city text not null check(length(origin_city) between 2 and 80), destination_city text not null check(length(destination_city) between 2 and 80),
 origin_terminal text not null check(length(origin_terminal) between 2 and 100), destination_terminal text not null check(length(destination_terminal) between 2 and 100),
 max_grams integer not null check(max_grams between 100 and 1000000), divisor integer not null check(divisor between 1000 and 1000000), eta_hours integer not null check(eta_hours between 1 and 2160),
 fees jsonb not null, enabled boolean not null default true, approved_by uuid not null references public.profiles(id),
 created_at timestamptz not null default clock_timestamp(),
 check((mode='domestic_air' and origin_country='NG' and destination_country='NG' and lower(origin_city)<>lower(destination_city)) or (mode<>'domestic_air' and origin_country<>destination_country and (origin_country='NG' or destination_country='NG')))
);
create table nearby_private.freight_quotes(
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles(id), portal_role text not null check(portal_role in ('customer','merchant')),
 rate_id uuid not null references nearby_private.freight_rates(id), operator_id uuid not null references public.profiles(id),
 snapshot jsonb not null, parcel jsonb not null, amount_minor bigint not null check(amount_minor between 100 and 10000000000),
 status text not null default 'quoted' check(status in ('quoted','requested','reviewed','declined','cancelled')),
 created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null default clock_timestamp()+interval '15 minutes',
 updated_at timestamptz not null default clock_timestamp(), partner_note text, unique(id,customer_id)
);
create index freight_customer_idx on nearby_private.freight_quotes(customer_id,portal_role,created_at desc);
create index freight_operator_idx on nearby_private.freight_quotes(operator_id,created_at desc);
create index freight_rate_provider_idx on nearby_private.freight_rates(provider_id);
alter table nearby_private.freight_rates enable row level security;
alter table nearby_private.freight_quotes enable row level security;
revoke all on nearby_private.freight_rates,nearby_private.freight_quotes from public,anon,authenticated;
create function nearby_private.freight_rate_payload(p_id uuid) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object('id',r.id,'providerId',r.provider_id,'company',p.company_name,'mode',r.mode,'originCountry',r.origin_country,'destinationCountry',r.destination_country,
 'originCity',r.origin_city,'destinationCity',r.destination_city,'originTerminal',r.origin_terminal,'destinationTerminal',r.destination_terminal,'maxGrams',r.max_grams,'divisor',r.divisor,'etaHours',r.eta_hours,'fees',r.fees,'enabled',r.enabled,'partnerState',p.state)
 from nearby_private.freight_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id where r.id=p_id
$$;
create function nearby_private.freight_quote_payload(p_id uuid) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object('id',q.id,'status',q.status,'rate',q.snapshot,'parcel',q.parcel,'amountMinor',q.amount_minor,'currency','NGN','expiresAt',q.expires_at,'updatedAt',q.updated_at,'partnerNote',q.partner_note,'pilotOnly',true,'payable',false) from nearby_private.freight_quotes q where q.id=p_id
$$;
create function public.nearby_pilot_freight(p_role text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);rates jsonb;requests jsonb;partners jsonb:='[]';
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role='transport_partner' then if not nearby_private.partner_operator_valid(actor) then raise sqlstate 'PT403' using message='forbidden';end if;
 elsif p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 select coalesce(jsonb_agg(nearby_private.freight_rate_payload(id)),'[]') into rates from (select r.id from nearby_private.freight_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id where p_role='administrator' or (p_role='transport_partner' and p.operator_id=actor) or (p_role in ('customer','merchant') and r.enabled and p.state='approved' and nearby_private.partner_operator_valid(p.operator_id)) order by r.created_at desc limit 200) a;
 select coalesce(jsonb_agg(nearby_private.freight_quote_payload(id)),'[]') into requests from (select q.id from nearby_private.freight_quotes q where q.status<>'quoted' and (p_role='administrator' or (p_role='transport_partner' and q.operator_id=actor) or (q.customer_id=actor and q.portal_role=p_role)) order by q.created_at desc limit 100) a;
 if p_role='administrator' then select coalesce(jsonb_agg(jsonb_build_object('id',provider_id,'name',company_name)),'[]') into partners from nearby_private.partner_profiles where state='approved' and nearby_private.partner_operator_valid(operator_id);end if;
 return jsonb_build_object('rates',rates,'requests',requests,'partners',partners,'pilotOnly',true,'payable',false);
end $$;
create function public.nearby_pilot_freight_action(p_role text,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);r nearby_private.freight_rates%rowtype;q nearby_private.freight_quotes%rowtype;
 p nearby_private.partner_profiles%rowtype;rid uuid; k text;v numeric;fees jsonb;grams integer; l integer;w integer;h integer;declared bigint;charge_grams integer;linehaul bigint;total bigint;components jsonb;parcel jsonb;result jsonb:='[]';snap jsonb;note text;st text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 then raise sqlstate 'PT400' using message='invalid_freight';end if;
 if p_action in ('publish','pause') then
  perform nearby_private.require_pilot_manager(p_role);
  if p_action='pause' then
   update nearby_private.freight_rates set enabled=false where id=(p_data->>'rateId')::uuid;
   if not found then raise sqlstate 'PT404' using message='not_found';end if;
   return public.nearby_pilot_freight(p_role);
  end if;
  select * into p from nearby_private.partner_profiles where provider_id=(p_data->>'providerId')::uuid and state='approved' for share;
  if not found or not nearby_private.partner_operator_valid(p.operator_id) then raise sqlstate 'PT409' using message='freight_unavailable';end if;
  fees:=p_data->'fees';
  if jsonb_typeof(fees) is distinct from 'object' or (select count(*) from jsonb_object_keys(fees))<>8 then raise sqlstate 'PT400' using message='invalid_freight';end if;
  foreach k in array array['pickup','originHandling','freightBase','perKg','destinationHandling','lastMile','brokerage','platform'] loop
   if jsonb_typeof(fees->k) is distinct from 'number' then raise sqlstate 'PT400' using message='invalid_freight';end if;
   v:=(fees->>k)::numeric;if v<>trunc(v) or v<0 or v>100000000 then raise sqlstate 'PT400' using message='invalid_freight';end if;
  end loop;
  if (fees->>'freightBase')::bigint+(fees->>'perKg')::bigint<100 then raise sqlstate 'PT400' using message='invalid_freight';end if;
  foreach k in array array['maxGrams','divisor','etaHours'] loop
   if jsonb_typeof(p_data->k) is distinct from 'number' or (p_data->>k)::numeric<>trunc((p_data->>k)::numeric) then raise sqlstate 'PT400' using message='invalid_freight';end if;
  end loop;
  foreach k in array array['mode','originCountry','destinationCountry','originCity','destinationCity','originTerminal','destinationTerminal'] loop
   if jsonb_typeof(p_data->k) is distinct from 'string' or (p_data->>k)~'[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_freight';end if;
  end loop;
  if p_data->>'mode'='domestic_air' and (fees->>'brokerage')::bigint<>0 then raise sqlstate 'PT400' using message='invalid_freight';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby:freight:rates',0));
  if (select count(*) from nearby_private.freight_rates where enabled)>=200 then raise sqlstate 'PT409' using message='freight_unavailable';end if;
  insert into nearby_private.freight_rates(provider_id,mode,origin_country,destination_country,origin_city,destination_city,origin_terminal,destination_terminal,max_grams,divisor,eta_hours,fees,approved_by)
   values(p.provider_id,p_data->>'mode',upper(btrim(p_data->>'originCountry')),upper(btrim(p_data->>'destinationCountry')),btrim(p_data->>'originCity'),btrim(p_data->>'destinationCity'),btrim(p_data->>'originTerminal'),btrim(p_data->>'destinationTerminal'),(p_data->>'maxGrams')::integer,(p_data->>'divisor')::integer,(p_data->>'etaHours')::integer,fees,actor);
  return public.nearby_pilot_freight(p_role);
 elsif p_action='quote' then
  if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
  foreach k in array array['grams','lengthCm','widthCm','heightCm','declaredMinor'] loop
   if jsonb_typeof(p_data->k) is distinct from 'number' or (p_data->>k)::numeric<>trunc((p_data->>k)::numeric) then raise sqlstate 'PT400' using message='invalid_freight';end if;
  end loop;
  grams:=(p_data->>'grams')::integer;l:=(p_data->>'lengthCm')::integer;w:=(p_data->>'widthCm')::integer;h:=(p_data->>'heightCm')::integer;declared:=(p_data->>'declaredMinor')::bigint;
  note:=btrim(p_data->>'contents');
  if grams not between 100 and 1000000 or l not between 1 and 300 or w not between 1 and 300 or h not between 1 and 300 or declared not between 0 and 10000000000 or jsonb_typeof(p_data->'contents') is distinct from 'string' or length(note) not between 3 and 200 or note~'[[:cntrl:]]' or p_data->'nonRestricted' is distinct from 'true'::jsonb then raise sqlstate 'PT400' using message='invalid_freight';end if;
  select * into r from nearby_private.freight_rates where id=(p_data->>'rateId')::uuid and enabled;
  if not found then raise sqlstate 'PT409' using message='freight_unavailable';end if;
  perform pg_advisory_xact_lock(hashtextextended('nearby:freight:quote:'||actor::text,0));
  if (select count(*) from nearby_private.freight_quotes where customer_id=actor and created_at>now()-interval '1 hour')>=100 then raise sqlstate 'PT429' using message='freight_limit';end if;
  for rid in select f.id from nearby_private.freight_rates f join nearby_private.partner_profiles pp on pp.provider_id=f.provider_id where f.enabled and pp.state='approved' and nearby_private.partner_operator_valid(pp.operator_id) and f.origin_country=r.origin_country and f.destination_country=r.destination_country and lower(f.origin_city)=lower(r.origin_city) and lower(f.destination_city)=lower(r.destination_city) order by f.id limit 10 loop
   select * into p from nearby_private.partner_profiles where provider_id=(select provider_id from nearby_private.freight_rates where id=rid);
   snap:=nearby_private.freight_rate_payload(rid);fees:=snap->'fees';
   charge_grams:=greatest(grams,ceil(l::numeric*w*h*1000/(snap->>'divisor')::numeric)::integer);
   if charge_grams>(snap->>'maxGrams')::integer then continue;end if;
   linehaul:=(fees->>'freightBase')::bigint+ceil(charge_grams::numeric*(fees->>'perKg')::numeric/1000)::bigint;
   components:=(fees-'freightBase'-'perKg')||jsonb_build_object('freight',linehaul);
   select sum(value::bigint) into total from jsonb_each_text(components);
   if total not between 100 and 10000000000 then continue;end if;
   parcel:=jsonb_build_object('grams',grams,'lengthCm',l,'widthCm',w,'heightCm',h,'declaredMinor',declared,'contents',note,'chargeableGrams',charge_grams,'nonRestricted',true);
   insert into nearby_private.freight_quotes(customer_id,portal_role,rate_id,operator_id,snapshot,parcel,amount_minor) values(actor,p_role,rid,p.operator_id,(snap-'fees')||jsonb_build_object('components',components,'dutiesIncluded',false,'insuranceIncluded',false,'currency','NGN'),parcel,total) returning * into q;
   result:=result||jsonb_build_array(nearby_private.freight_quote_payload(q.id));
  end loop;
  return jsonb_build_object('offers',result,'pilotOnly',true,'payable',false);
 elsif p_action in ('request','cancel','review','decline') then
  select * into q from nearby_private.freight_quotes where id=(p_data->>'quoteId')::uuid for update;
  if not found then raise sqlstate 'PT404' using message='not_found';end if;
  if p_action in ('request','cancel') then
   if q.customer_id<>actor or q.portal_role<>p_role then raise sqlstate 'PT404' using message='not_found';end if;
   st:=case when p_action='request' then 'requested' else 'cancelled' end;
   if q.status=st then return nearby_private.freight_quote_payload(q.id);end if;
   if p_action='request' then
    if q.status<>'quoted' or q.expires_at<=clock_timestamp() or not exists(select 1 from nearby_private.freight_rates f join nearby_private.partner_profiles pp on pp.provider_id=f.provider_id where f.id=q.rate_id and f.enabled and pp.state='approved' and pp.operator_id=q.operator_id and nearby_private.partner_operator_valid(pp.operator_id)) then raise sqlstate 'PT409' using message='freight_unavailable';end if;
   elsif q.status not in ('requested','reviewed') then raise sqlstate 'PT409' using message='freight_unavailable';end if;
  else
   if p_role<>'transport_partner' or q.operator_id<>actor or not nearby_private.partner_operator_valid(actor) then raise sqlstate 'PT404' using message='not_found';end if;
   st:=case when p_action='review' then 'reviewed' else 'declined' end;
   if q.status=st then return nearby_private.freight_quote_payload(q.id);end if;
   note:=btrim(p_data->>'note');
   if q.status<>'requested' or jsonb_typeof(p_data->'note') is distinct from 'string' or length(note) not between 3 and 300 or note~'[[:cntrl:]]' then raise sqlstate 'PT409' using message='freight_unavailable';end if;
   update nearby_private.freight_quotes set partner_note=note where id=q.id;
  end if;
  update nearby_private.freight_quotes set status=st,updated_at=clock_timestamp() where id=q.id;
  perform nearby_private.sync_emit(q.customer_id,q.portal_role);perform nearby_private.sync_emit(q.operator_id,'transport_partner');
  perform nearby_private.sync_emit((select admin_id from nearby_private.connected_config where singleton),'administrator');
  return nearby_private.freight_quote_payload(q.id);
 end if;
 raise sqlstate 'PT400' using message='invalid_freight';
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then raise sqlstate 'PT400' using message='invalid_freight';
end $$;
revoke all on function nearby_private.freight_rate_payload(uuid),nearby_private.freight_quote_payload(uuid),public.nearby_pilot_freight(text),public.nearby_pilot_freight_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_freight(text),public.nearby_pilot_freight_action(text,text,jsonb) to authenticated;
commit;
