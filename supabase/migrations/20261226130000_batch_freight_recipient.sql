-- Receiver contact is submitted only at batch confirmation or freight review request.
-- No payment, shipment, reservation or third-party message is initiated by this migration.
begin;
create function nearby_private.canonical_delivery_contact(p_contact jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare k text; v jsonb;
begin
 if jsonb_typeof(p_contact) is distinct from 'object' then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 foreach k in array array['name','phone','alternatePhone','address','instructions'] loop
  if jsonb_typeof(p_contact->k) is distinct from 'string' or p_contact->>k ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 end loop;
 v:=jsonb_build_object('name',btrim(p_contact->>'name'),'phone',p_contact->>'phone','alternatePhone',p_contact->>'alternatePhone','address',btrim(p_contact->>'address'),'instructions',btrim(p_contact->>'instructions'));
 if length(v->>'name') not between 2 and 100 or v->>'phone' !~ '^\+[1-9][0-9]{6,14}$'
 or (v->>'alternatePhone'<>'' and v->>'alternatePhone' !~ '^\+[1-9][0-9]{6,14}$')
 or length(v->>'address') not between 3 and 160 or length(v->>'instructions')>200 then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 return v;
end $$;
revoke all on function nearby_private.canonical_delivery_contact(jsonb) from public,anon,authenticated;

-- Keep the established locking, quote validation, dispatch and atomic rollback
-- behavior in the existing implementation, but make its unguarded entry private.
alter function public.nearby_pilot_merchant_batch_action(text,text,jsonb) set schema nearby_private;
revoke all on function nearby_private.nearby_pilot_merchant_batch_action(text,text,jsonb) from public,anon,authenticated;
create function public.nearby_pilot_merchant_batch_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); v_batch_id uuid; contacts jsonb; item record; contact jsonb; saved jsonb; result jsonb;
begin
 if p_role<>'merchant' then raise sqlstate 'PT403' using message='forbidden';end if;
 if p_action is distinct from 'book' then return nearby_private.nearby_pilot_merchant_batch_action(p_role,p_action,p_data);end if;
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>24000 then raise sqlstate 'PT400' using message='invalid_batch';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:merchant:'||actor::text,0));
 select id into v_batch_id from nearby_private.merchant_batches where id::text=p_data->>'batchId' and merchant_id=actor for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 contacts:=p_data->'recipients';
 if jsonb_typeof(contacts) is distinct from 'object' or (select count(*) from jsonb_object_keys(contacts))<>(select count(*) from nearby_private.merchant_orders where merchant_orders.batch_id=v_batch_id) then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 for item in select m.id,m.booking_id from nearby_private.merchant_orders m where m.batch_id=v_batch_id loop
  contact:=nearby_private.canonical_delivery_contact(contacts->item.id::text);
  if item.booking_id is not null then
   select r.contact into saved from nearby_private.booking_recipients r where r.booking_id=item.booking_id;
   if found and saved is distinct from contact then raise sqlstate 'PT409' using message='idempotency_conflict';end if;
  end if;
 end loop;
 result:=nearby_private.nearby_pilot_merchant_batch_action(p_role,p_action,p_data-'recipients');
 for item in select m.id,m.booking_id from nearby_private.merchant_orders m where m.batch_id=v_batch_id loop
  contact:=nearby_private.canonical_delivery_contact(contacts->item.id::text);
  insert into nearby_private.booking_recipients(booking_id,contact) values(item.booking_id,contact) on conflict(booking_id) do nothing;
  select r.contact into strict saved from nearby_private.booking_recipients r where r.booking_id=item.booking_id;
  if saved is distinct from contact then raise sqlstate 'PT409' using message='idempotency_conflict';end if;
 end loop;
 return result;
end $$;
revoke all on function public.nearby_pilot_merchant_batch_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_merchant_batch_action(text,text,jsonb) to authenticated;

create table nearby_private.freight_recipients(
 quote_id uuid primary key references nearby_private.freight_quotes(id) on delete cascade,
 contact jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table nearby_private.freight_recipients enable row level security;
revoke all on nearby_private.freight_recipients from public,anon,authenticated;
alter function public.nearby_pilot_freight_action(text,text,jsonb) set schema nearby_private;
revoke all on function nearby_private.nearby_pilot_freight_action(text,text,jsonb) from public,anon,authenticated;
create function public.nearby_pilot_freight_action(p_role text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); q nearby_private.freight_quotes%rowtype; contact jsonb; saved jsonb; result jsonb;
begin
 if p_action not in ('request','recipient') or p_action is null then return nearby_private.nearby_pilot_freight_action(p_role,p_action,p_data);end if;
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 then raise sqlstate 'PT400' using message='invalid_freight';end if;
 select * into q from nearby_private.freight_quotes where id::text=p_data->>'quoteId' for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p_action='recipient' then
  if not ((p_role in ('customer','merchant') and q.customer_id=actor and q.portal_role=p_role and q.status<>'quoted') or
    (p_role='transport_partner' and q.operator_id=actor and q.status in ('requested','reviewed') and nearby_private.partner_operator_valid(actor))) then raise sqlstate 'PT404' using message='not_found';end if;
  select r.contact into saved from nearby_private.freight_recipients r where r.quote_id=q.id;
  return jsonb_build_object('recipient',saved);
 end if;
 if p_role not in ('customer','merchant') or q.customer_id<>actor or q.portal_role<>p_role then raise sqlstate 'PT404' using message='not_found';end if;
 contact:=nearby_private.canonical_delivery_contact(p_data->'recipient');
 select r.contact into saved from nearby_private.freight_recipients r where r.quote_id=q.id;
 if found and saved is distinct from contact then raise sqlstate 'PT409' using message='idempotency_conflict';end if;
 result:=nearby_private.nearby_pilot_freight_action(p_role,p_action,p_data-'recipient');
 insert into nearby_private.freight_recipients(quote_id,contact) values(q.id,contact) on conflict(quote_id) do nothing;
 return result;
end $$;
revoke all on function public.nearby_pilot_freight_action(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_freight_action(text,text,jsonb) to authenticated;
commit;
