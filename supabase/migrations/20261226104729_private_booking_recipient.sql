-- Private delivery contact, atomic with booking. Existing legacy bookings remain readable.
begin;
create table nearby_private.booking_recipients (
 booking_id uuid primary key references public.bookings(id) on delete cascade,
 contact jsonb not null,
 created_at timestamptz not null default now()
);
alter table nearby_private.booking_recipients enable row level security;
revoke all on nearby_private.booking_recipients from public,anon,authenticated;

create function public.nearby_pilot_book_recipient(p_role text,p_request_id uuid,p_provider_id uuid,p_idempotency_key text,p_recipient jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); b jsonb; canonical jsonb; saved jsonb; k text; delivery_address text;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 if jsonb_typeof(p_recipient) is distinct from 'object' then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 foreach k in array array['name','phone','alternatePhone','address','instructions'] loop
  if jsonb_typeof(p_recipient->k) is distinct from 'string' or p_recipient->>k ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 end loop;
 canonical:=jsonb_build_object('name',btrim(p_recipient->>'name'),'phone',p_recipient->>'phone','alternatePhone',p_recipient->>'alternatePhone','address',btrim(p_recipient->>'address'),'instructions',btrim(p_recipient->>'instructions'));
 if length(canonical->>'name') not between 2 and 100 or canonical->>'phone' !~ '^\+[1-9][0-9]{6,14}$'
  or (canonical->>'alternatePhone'<>'' and canonical->>'alternatePhone' !~ '^\+[1-9][0-9]{6,14}$')
  or length(canonical->>'address') not between 3 and 160 or length(canonical->>'instructions')>200
 then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 -- Use the existing authorization, dispatch, tariff and idempotency rules.
 b:=public.nearby_pilot_book(p_role,p_request_id,p_provider_id,p_idempotency_key);
 delivery_address:=b->'route'->'stops'->'dropoff'->>'address';
 if delivery_address is not null and btrim(delivery_address)<>canonical->>'address' then raise sqlstate 'PT400' using message='invalid_recipient';end if;
 insert into nearby_private.booking_recipients(booking_id,contact) values((b->>'id')::uuid,canonical) on conflict (booking_id) do nothing;
 select contact into strict saved from nearby_private.booking_recipients where booking_id=(b->>'id')::uuid;
 if saved is distinct from canonical then raise sqlstate 'PT409' using message='idempotency_conflict';end if;
 return b;
end $$;
revoke all on function public.nearby_pilot_book_recipient(text,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_book_recipient(text,uuid,uuid,text,jsonb) to authenticated;

-- Never attach private contact to bulk operations, manifests, tracking or realtime.
-- Only sender and active delivery-side custody roles may fetch it.
create function public.nearby_pilot_recipient(p_role text,p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); result jsonb;
begin
 if not exists(select 1 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id
  where b.id=p_booking_id and
  ((p_role in ('customer','merchant') and q.customer_id=actor and q.portal_role=p_role)
   or (p_role in ('rider','outlet') and b.status<>'delivered'
    and exists(select 1 from nearby_private.pilot_assignments a where a.booking_id=b.id and a.role=p_role and a.user_id=actor and a.active)
    and not exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=b.id
      and ((p_role='rider' and t.destination_rider<>actor) or (p_role='outlet' and t.destination_outlet<>actor))))))
 then raise sqlstate 'PT404' using message='not_found';end if;
 select contact into result from nearby_private.booking_recipients where booking_id=p_booking_id;
 return jsonb_build_object('recipient',result);
end $$;
revoke all on function public.nearby_pilot_recipient(text,uuid) from public,anon,authenticated;
grant execute on function public.nearby_pilot_recipient(text,uuid) to authenticated;
commit;
