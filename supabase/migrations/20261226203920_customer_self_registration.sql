-- Customer-only self-registration. Keep disabled until email verification,
-- SMTP, abuse controls and approved operational onboarding are configured.
begin;
create table nearby_private.customer_signup_config(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into nearby_private.customer_signup_config default values;
create table nearby_private.customer_signup_intents(email text primary key,created_at timestamptz not null default clock_timestamp());
alter table nearby_private.customer_signup_config enable row level security;
alter table nearby_private.customer_signup_intents enable row level security;
revoke all on nearby_private.customer_signup_config,nearby_private.customer_signup_intents from public,anon,authenticated;
create function public.nearby_pilot_customer_signup_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',exists(select 1 from nearby_private.customer_signup_config where singleton and enabled) and exists(select 1 from nearby_private.pilot_config where singleton and enabled))
$$;
revoke all on function public.nearby_pilot_customer_signup_status() from public,anon,authenticated;
grant execute on function public.nearby_pilot_customer_signup_status() to anon,authenticated;
create function public.nearby_pilot_customer_signup_intent(p_email text,p_consent boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare address text:=lower(btrim(p_email)); at_time timestamptz:=clock_timestamp();
begin
 if (public.nearby_pilot_customer_signup_status()->>'enabled')::boolean is not true then raise sqlstate 'PT503' using message='customer_signup_disabled'; end if;
 if p_consent is distinct from true or address is null or length(address) not between 5 and 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or address ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_onboarding';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:customer-signup:v1',0));
 delete from nearby_private.customer_signup_intents where created_at<=at_time-interval '30 days';
 if exists(select 1 from nearby_private.customer_signup_intents where email=address) then return jsonb_build_object('accepted',true);end if;
 if (select count(*) from nearby_private.customer_signup_intents where created_at>at_time-interval '24 hours')>=40 or (select count(*) from nearby_private.customer_signup_intents)>=500 then raise sqlstate 'PT429' using message='onboarding_capacity';end if;
 insert into nearby_private.customer_signup_intents(email,created_at) values(address,at_time);
 return jsonb_build_object('accepted',true);
end $$;
revoke all on function public.nearby_pilot_customer_signup_intent(text,boolean) from public,anon,authenticated;
grant execute on function public.nearby_pilot_customer_signup_intent(text,boolean) to anon,authenticated;
create function public.nearby_pilot_customer_activate() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); address text; joined timestamptz;
begin
 if actor is null then raise sqlstate 'PT401' using message='session_required';end if;
 if (public.nearby_pilot_customer_signup_status()->>'enabled')::boolean is not true then raise sqlstate 'PT503' using message='customer_signup_disabled';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:customer-signup:v1',0));
 -- Existing, revoked and workforce identities are never modified by this RPC.
 if exists(select 1 from public.portal_access where user_id=actor) or exists(select 1 from public.memberships where user_id=actor) or exists(select 1 from public.profiles where id=actor) then raise sqlstate 'PT403' using message='forbidden';end if;
 select lower(btrim(email)),created_at into address,joined from auth.users where id=actor and email_confirmed_at is not null and is_anonymous is false;
 if not found or not exists(select 1 from nearby_private.customer_signup_intents where email=address and created_at<=joined and created_at>clock_timestamp()-interval '30 days') then raise sqlstate 'PT403' using message='forbidden';end if;
 insert into public.profiles(id) values(actor);
 insert into public.portal_access(user_id,role) values(actor,'customer');
 delete from nearby_private.customer_signup_intents where email=address;
 return public.nearby_pilot_access('customer');
end $$;
revoke all on function public.nearby_pilot_customer_activate() from public,anon,authenticated;
grant execute on function public.nearby_pilot_customer_activate() to authenticated;
commit;
