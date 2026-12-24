-- Persistent merchant order batches and separately quoted reverse logistics.
-- No payment collection, refund, real parcel, or external booking is activated.
begin;
create table nearby_private.merchant_batches(
 id uuid primary key default gen_random_uuid(), merchant_id uuid not null references public.profiles(id), client_key uuid not null,
 created_at timestamptz not null default clock_timestamp(), booked_at timestamptz,
 unique(merchant_id,client_key)
);
create table nearby_private.merchant_orders(
 id uuid primary key default gen_random_uuid(), merchant_id uuid not null references public.profiles(id),
 batch_id uuid not null references nearby_private.merchant_batches(id), order_ref text not null check(order_ref~'^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$'),
 input jsonb not null, quote_request_id uuid not null unique references nearby_private.pilot_quote_requests(id),
 booking_id uuid unique references public.bookings(id),
 unique(merchant_id,order_ref)
);
create table nearby_private.merchant_batch_context(batch_id uuid primary key references nearby_private.merchant_batches(id),actor uuid not null,transaction_id xid8 not null);
alter table nearby_private.merchant_batch_context enable row level security;
revoke all on nearby_private.merchant_batch_context from public,anon,authenticated;
create index merchant_orders_batch_idx on nearby_private.merchant_orders(batch_id);
create table nearby_private.return_requests(
 id uuid primary key default gen_random_uuid(), original_booking_id uuid not null unique references public.bookings(id),
 sender_id uuid not null references public.profiles(id), sender_role text not null check(sender_role in ('customer','merchant')),
 reason text not null check(length(reason) between 5 and 250),
 state text not null default 'requested' check(state in ('requested','approved','rejected','booked')),
 quote_request_id uuid unique references nearby_private.pilot_quote_requests(id), return_booking_id uuid unique references public.bookings(id),
 created_at timestamptz not null default clock_timestamp(), reviewed_at timestamptz, reviewed_by uuid references public.profiles(id),
 check((state='booked')=(return_booking_id is not null))
);
alter table nearby_private.merchant_batches enable row level security;
alter table nearby_private.merchant_orders enable row level security;
alter table nearby_private.return_requests enable row level security;
revoke all on nearby_private.merchant_batches,nearby_private.merchant_orders,nearby_private.return_requests from public,anon,authenticated;
create function nearby_private.marketplace_quote_payload(p_request uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'route',r.route,'offers',coalesce((select jsonb_agg(q.pilot_offer order by q.amount_minor,q.provider_id) from public.quotes q where q.pilot_request_id=r.id),'[]'),'expiresAt',floor(extract(epoch from r.expires_at)*1000)::bigint,'mode','database_pilot')
 from nearby_private.pilot_quote_requests r where r.id=p_request
$$;
create function nearby_private.merchant_batch_payload(p_batch uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',b.id,'createdAt',b.created_at,'bookedAt',b.booked_at,
 'totalMinor',case when b.booked_at is not null then (select sum(v.amount_minor) from nearby_private.merchant_orders m join public.bookings v on v.id=m.booking_id where m.batch_id=b.id) else null end,
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'orderRef',m.order_ref,'input',m.input,'quote',nearby_private.marketplace_quote_payload(m.quote_request_id),'booking',case when m.booking_id is not null then nearby_private.pilot_booking_payload(m.booking_id,'merchant') else null end) order by m.order_ref) from nearby_private.merchant_orders m where m.batch_id=b.id),'[]'))
 from nearby_private.merchant_batches b where b.id=p_batch
$$;
create function public.nearby_pilot_merchant_batches(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
begin
 if p_role<>'merchant' then raise sqlstate 'PT403' using message='forbidden';end if;
 return coalesce((select jsonb_agg(x.payload order by x.created_at desc) from (select b.created_at,nearby_private.merchant_batch_payload(b.id) payload from nearby_private.merchant_batches b where b.merchant_id=actor order by b.created_at desc limit 30) x),'[]');
end $$;
create function public.nearby_pilot_merchant_batch_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); b nearby_private.merchant_batches%rowtype; m nearby_private.merchant_orders%rowtype;
 item jsonb; q jsonb; ref text; key uuid; chosen text; recorded jsonb;
begin
 if p_role<>'merchant' then raise sqlstate 'PT403' using message='forbidden';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>16000 then raise sqlstate 'PT400' using message='invalid_batch';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:merchant:'||actor::text,0));
 if p_action='create' then
  if coalesce(p_data->>'clientKey','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' or jsonb_typeof(p_data->'orders') is distinct from 'array' or jsonb_array_length(p_data->'orders') not between 1 and 10 then raise sqlstate 'PT400' using message='invalid_batch';end if;
  key:=(p_data->>'clientKey')::uuid;
  select * into b from nearby_private.merchant_batches where merchant_id=actor and client_key=key;
  if found then
   if (select jsonb_agg(m2.input order by m2.order_ref) from nearby_private.merchant_orders m2 where m2.batch_id=b.id)
    is distinct from (select jsonb_agg(x order by x->>'orderRef') from jsonb_array_elements(p_data->'orders') x) then raise sqlstate 'PT409' using message='batch_conflict';end if;
   return nearby_private.merchant_batch_payload(b.id);
  end if;
  if (select count(*) from nearby_private.merchant_batches where merchant_id=actor and created_at>now()-interval '24 hours')>=20 then raise sqlstate 'PT429' using message='quote_capacity';end if;
  insert into nearby_private.merchant_batches(merchant_id,client_key) values(actor,key) returning * into b;
  for item in select value from jsonb_array_elements(p_data->'orders') loop
   ref:=item->>'orderRef';
   if jsonb_typeof(item) is distinct from 'object' or (select count(*) from jsonb_object_keys(item))<>5 or ref is null or ref !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$'
   or jsonb_typeof(item->'parcelDetails') is distinct from 'object' or item->'parcelDetails'?'photo' then raise sqlstate 'PT400' using message='invalid_batch';end if;
   if exists(select 1 from nearby_private.merchant_orders where merchant_id=actor and order_ref=ref) then raise sqlstate 'PT409' using message='batch_conflict';end if;
   q:=public.nearby_pilot_quote_details('merchant',item->>'pickupId',item->>'dropoffId',item->>'parcelType',item->'parcelDetails');
   insert into nearby_private.merchant_orders(merchant_id,batch_id,order_ref,input,quote_request_id) values(actor,b.id,ref,item,(q->>'id')::uuid);
  end loop;
  return nearby_private.merchant_batch_payload(b.id);
 end if;
 select * into b from nearby_private.merchant_batches where id::text=p_data->>'batchId' and merchant_id=actor for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p_action='refresh' then
  if b.booked_at is not null then raise sqlstate 'PT409' using message='batch_conflict';end if;
  for m in select * from nearby_private.merchant_orders where batch_id=b.id order by order_ref loop
   q:=public.nearby_pilot_quote_details('merchant',m.input->>'pickupId',m.input->>'dropoffId',m.input->>'parcelType',m.input->'parcelDetails');
   update nearby_private.merchant_orders set quote_request_id=(q->>'id')::uuid where merchant_orders.id=m.id;
   -- Prevent old batch quotes from becoming unauthorized standalone bookings.
   update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('merchantBatchObsolete',true) where id=m.quote_request_id and customer_id=actor;
  end loop;
 elsif p_action='book' then
  if jsonb_typeof(p_data->'choices') is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data->'choices'))<>(select count(*) from nearby_private.merchant_orders where batch_id=b.id) then raise sqlstate 'PT400' using message='invalid_batch';end if;
  insert into nearby_private.merchant_batch_context(batch_id,actor,transaction_id) values(b.id,actor,pg_current_xact_id());
  for m in select * from nearby_private.merchant_orders where batch_id=b.id order by order_ref loop
   chosen:=p_data->'choices'->>m.id::text;
   if not exists(select 1 from public.quotes where pilot_request_id=m.quote_request_id and provider_id::text=chosen and customer_id=actor) then raise sqlstate 'PT400' using message='invalid_batch';end if;
   if b.booked_at is not null then
    if not exists(select 1 from public.bookings where bookings.id=m.booking_id and provider_id::text=chosen) then raise sqlstate 'PT409' using message='batch_conflict';end if;
   else
    -- The ordinary booking RPC retains all quote, capacity and custody gates.
    recorded:=public.nearby_pilot_book('merchant',m.quote_request_id,chosen::uuid,'batch-'||m.id::text);
    update nearby_private.merchant_orders set booking_id=(recorded->>'id')::uuid where merchant_orders.id=m.id;
   end if;
  end loop;
  delete from nearby_private.merchant_batch_context where batch_id=b.id;
  if b.booked_at is null then update nearby_private.merchant_batches set booked_at=clock_timestamp() where merchant_batches.id=b.id;end if;
 else raise sqlstate 'PT400' using message='invalid_batch';end if;
 return nearby_private.merchant_batch_payload(b.id);
end $$;
-- Standalone calls cannot use superseded batch quotes, and a selected current
-- batch quote must use the deterministic key AND a protected transaction
-- context created by the batch RPC. No ordinary booking call can bypass it.
create function nearby_private.merchant_return_booking_guard()
returns trigger language plpgsql set search_path='' as $$
declare m nearby_private.merchant_orders%rowtype; t nearby_private.return_requests%rowtype; r jsonb;
begin
 if new.pilot_request_id is null then return new;end if;
 select route into r from nearby_private.pilot_quote_requests where id=new.pilot_request_id;
 if r->>'merchantBatchObsolete'='true' then raise sqlstate 'PT409' using message='batch_conflict';end if;
 select * into m from nearby_private.merchant_orders where quote_request_id=new.pilot_request_id;
 if found and (new.customer_id<>m.merchant_id or new.idempotency_key<>('batch-'||m.id::text) or m.booking_id is not null or not exists(select 1 from nearby_private.merchant_batch_context c where c.batch_id=m.batch_id and c.actor=new.customer_id and c.transaction_id=pg_current_xact_id())) then raise sqlstate 'PT409' using message='batch_conflict';end if;
 if r?'returnId' then
  select * into t from nearby_private.return_requests where id::text=r->>'returnId' for update;
  if not found or t.sender_id<>new.customer_id or t.state<>'approved' or t.quote_request_id is distinct from new.pilot_request_id then raise sqlstate 'PT409' using message='return_conflict';end if;
 end if;
 return new;
end $$;
create trigger merchant_return_booking_guard before insert on public.bookings for each row execute function nearby_private.merchant_return_booking_guard();
create function nearby_private.merchant_return_booking_link()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.pilot_request_id is null then return new;end if;
 update nearby_private.merchant_orders set booking_id=new.id where quote_request_id=new.pilot_request_id and booking_id is null;
 update nearby_private.return_requests set return_booking_id=new.id,state='booked' where quote_request_id=new.pilot_request_id and state='approved';
 return new;
end $$;
create trigger zzz_merchant_return_booking_link after insert on public.bookings for each row execute function nearby_private.merchant_return_booking_link();

create function nearby_private.return_payload(p_id uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'originalBookingId',r.original_booking_id,'originalTracking',b.tracking_reference,'reason',r.reason,'state',r.state,'createdAt',r.created_at,
 'returnBookingId',r.return_booking_id,'returnTracking',v.tracking_reference)
 from nearby_private.return_requests r join public.bookings b on b.id=r.original_booking_id left join public.bookings v on v.id=r.return_booking_id where r.id=p_id
$$;
create function public.nearby_pilot_returns(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
begin
 if p_role='administrator' then perform nearby_private.require_pilot_manager(p_role);elsif p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 return coalesce((select jsonb_agg(x.payload order by x.created_at desc) from (select r.created_at,nearby_private.return_payload(r.id) payload from nearby_private.return_requests r where p_role='administrator' or (r.sender_id=actor and r.sender_role=p_role) order by r.created_at desc limit 50) x),'[]');
end $$;
create function public.nearby_pilot_return_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); r nearby_private.return_requests%rowtype; original public.bookings%rowtype; route jsonb; q jsonb; details jsonb; stops jsonb; reason text; next_state text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 then raise sqlstate 'PT400' using message='invalid_return';end if;
 if p_action='request' then
  if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
  select b.* into original from public.bookings b join nearby_private.pilot_quote_requests req on req.id=b.pilot_request_id where b.id::text=p_data->>'bookingId' and req.customer_id=actor and req.portal_role=p_role for update of b;
  if not found then raise sqlstate 'PT404' using message='not_found';end if;
  if original.status<>'delivered' then raise sqlstate 'PT409' using message='return_conflict';end if;
  reason:=btrim(p_data->>'reason');
  if jsonb_typeof(p_data->'reason') is distinct from 'string' or length(reason) not between 5 and 250 then raise sqlstate 'PT400' using message='invalid_return';end if;
  insert into nearby_private.return_requests(original_booking_id,sender_id,sender_role,reason) values(original.id,actor,p_role,reason)
  on conflict(original_booking_id) do nothing;
  select * into strict r from nearby_private.return_requests where original_booking_id=original.id;
  perform nearby_private.sync_emit(c.admin_id,'administrator') from nearby_private.connected_config c where c.singleton;
  return nearby_private.return_payload(r.id);
 end if;
 if p_action='review' then perform nearby_private.require_pilot_manager(p_role);
 elsif p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 select * into r from nearby_private.return_requests where id::text=p_data->>'returnId' and (p_role='administrator' or (sender_id=actor and sender_role=p_role)) for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p_action='review' then
  next_state:=p_data->>'state';
  if next_state not in ('approved','rejected') or next_state is null or r.state<>'requested' then raise sqlstate 'PT409' using message='return_conflict';end if;
  update nearby_private.return_requests set state=next_state,reviewed_at=clock_timestamp(),reviewed_by=actor where id=r.id;
  perform nearby_private.sync_emit(r.sender_id,r.sender_role);
  return nearby_private.return_payload(r.id);
 elsif p_action='quote' then
  if r.state<>'approved' then raise sqlstate 'PT409' using message='return_conflict';end if;
  select original_req.route into strict route from public.bookings b join nearby_private.pilot_quote_requests original_req on original_req.id=b.pilot_request_id where b.id=r.original_booking_id;
  details:=jsonb_build_object('weightKg',route->'parcelDetails'->'weightKg','description',route->'parcelDetails'->'description','handling',route->'parcelDetails'->'handling','instructions','Return shipment; confirm contents and packaging before pickup.');
  if route->'stops' is not null then stops:=jsonb_build_object('pickup',route->'stops'->'dropoff','dropoff',route->'stops'->'pickup');end if;
  q:=public.nearby_pilot_quote_network(p_role,route->'dropoff'->>'id',route->'pickup'->>'id',route->>'parcelType',details,stops);
  update nearby_private.pilot_quote_requests req set route=req.route||jsonb_build_object('returnId',r.id) where req.id=(q->>'id')::uuid and customer_id=actor;
  update nearby_private.return_requests set quote_request_id=(q->>'id')::uuid where id=r.id;
  return jsonb_set(q,'{route,returnId}',to_jsonb(r.id));
 end if;
 raise sqlstate 'PT400' using message='invalid_return';
end $$;
revoke all on function nearby_private.marketplace_quote_payload(uuid),nearby_private.merchant_batch_payload(uuid),nearby_private.merchant_return_booking_guard(),nearby_private.merchant_return_booking_link(),nearby_private.return_payload(uuid) from public,anon,authenticated;
revoke all on function public.nearby_pilot_merchant_batches(text),public.nearby_pilot_merchant_batch_action(text,text,jsonb),public.nearby_pilot_returns(text),public.nearby_pilot_return_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_merchant_batches(text),public.nearby_pilot_merchant_batch_action(text,text,jsonb),public.nearby_pilot_returns(text),public.nearby_pilot_return_action(text,text,jsonb) to authenticated;
commit;
