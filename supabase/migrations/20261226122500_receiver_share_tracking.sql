-- Sender-controlled expiring status-only receiver links. Raw tokens are never
-- persisted. Sharing does not expose contact data, location, PIN or pricing.
begin;
create table nearby_private.receiver_tracking_links(
 booking_id uuid primary key references public.bookings(id) on delete cascade,
 token_hash bytea unique not null check(octet_length(token_hash)=32),
 expires_at timestamptz not null
);
alter table nearby_private.receiver_tracking_links enable row level security;
revoke all on nearby_private.receiver_tracking_links from public,anon,authenticated;
create function public.nearby_pilot_receiver_share(p_role text,p_booking_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); token text; expiry timestamptz;
begin
 if p_role not in ('customer','merchant') or not exists(
 select 1 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id
 where b.id=p_booking_id and b.customer_id=actor and q.customer_id=actor and q.portal_role=p_role
 ) then raise sqlstate 'PT404' using message='not_found';end if;
 if p_action='revoke' then delete from nearby_private.receiver_tracking_links where booking_id=p_booking_id;return jsonb_build_object('revoked',true);end if;
 if p_action is distinct from 'create' then raise sqlstate 'PT400' using message='invalid_tracking_link';end if;
 token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');expiry:=clock_timestamp()+interval '7 days';
 insert into nearby_private.receiver_tracking_links(booking_id,token_hash,expires_at) values(p_booking_id,sha256(convert_to(token,'UTF8')),expiry)
 on conflict(booking_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
 return jsonb_build_object('token',token,'expiresAt',expiry);
end $$;
revoke all on function public.nearby_pilot_receiver_share(text,uuid,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_receiver_share(text,uuid,text) to authenticated;
create function public.nearby_pilot_receiver_status(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise sqlstate 'PT404' using message='not_found';end if;
 if not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then raise sqlstate 'PT503' using message='pilot_disabled';end if;
 select jsonb_build_object('status',b.status,'updatedAt',coalesce((select max(e.occurred_at) from public.tracking_events e where e.booking_id=b.id),b.created_at),'pilotOnly',true)
 into v from nearby_private.receiver_tracking_links l join public.bookings b on b.id=l.booking_id
 where l.token_hash=sha256(convert_to(p_token,'UTF8')) and l.expires_at>now();
 if v is null then raise sqlstate 'PT404' using message='not_found';end if;
 return v;
end $$;
revoke all on function public.nearby_pilot_receiver_status(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_receiver_status(text) to anon,authenticated;
commit;
