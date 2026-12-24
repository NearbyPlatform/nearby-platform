-- Invitation requests are not accounts or role grants. No passwords collected.
-- Enabled explicitly on the protected Nearby development pilot after acceptance.
begin;
create table nearby_private.onboarding_config(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into nearby_private.onboarding_config default values;
create table nearby_private.onboarding_requests(
 id uuid primary key default gen_random_uuid(),
 email text not null check(length(email) between 5 and 254),
 portal_role text not null check(portal_role in ('customer','merchant','rider','owner','outlet','carrier','transport_partner')),
 created_at timestamptz not null default clock_timestamp(),
 unique(email,portal_role)
);
alter table nearby_private.onboarding_config enable row level security;
alter table nearby_private.onboarding_requests enable row level security;
revoke all on nearby_private.onboarding_config,nearby_private.onboarding_requests from public,anon,authenticated;

-- This is an intentionally narrow, write-only intake RPC, callable using the
-- publishable key. No existing-account lookup, grants, IDs or email delivery.
create function public.nearby_pilot_request_access(p_role text,p_email text,p_consent boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare address text:=lower(btrim(p_email)); current_time_utc timestamptz:=clock_timestamp();
begin
 if p_consent is distinct from true or p_role is null or p_role not in ('customer','merchant','rider','owner','outlet','carrier','transport_partner')
 or address is null or length(address) not between 5 and 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 or address ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='invalid_onboarding';end if;
 if not exists(select 1 from nearby_private.onboarding_config where singleton and enabled)
 or not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then
  raise sqlstate 'PT503' using message='onboarding_disabled';end if;
 -- Serialize intake, expunge expired entries, and cap daily and total requests.
 perform pg_advisory_xact_lock(hashtextextended('nearby:onboarding:v1',0));
 delete from nearby_private.onboarding_requests where created_at<=current_time_utc-interval '30 days';
 if exists(select 1 from nearby_private.onboarding_requests where email=address and portal_role=p_role) then
  return jsonb_build_object('accepted',true);
 end if;
 if (select count(*) from nearby_private.onboarding_requests where created_at>current_time_utc-interval '24 hours')>=40
 or (select count(*) from nearby_private.onboarding_requests)>=500 then
  raise sqlstate 'PT429' using message='onboarding_capacity';end if;
 insert into nearby_private.onboarding_requests(email,portal_role,created_at) values(address,p_role,current_time_utc);
 return jsonb_build_object('accepted',true);
end $$;
revoke all on function public.nearby_pilot_request_access(text,text,boolean) from public,anon,authenticated;
grant execute on function public.nearby_pilot_request_access(text,text,boolean) to anon,authenticated;

-- Only the designated pilot administrator can view the active request queue.
-- Provisioning remains a separate owner-controlled Auth/grant process.
create function public.nearby_pilot_onboarding_list(p_role text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); result jsonb;
begin
 if p_role<>'administrator' or not exists(select 1 from nearby_private.connected_config where singleton and admin_id=actor) then
  raise sqlstate 'PT403' using message='forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:onboarding:v1',0));
 delete from nearby_private.onboarding_requests where created_at<=clock_timestamp()-interval '30 days';
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'email',email,'role',portal_role,'createdAt',created_at) order by created_at desc),'[]'::jsonb)
 into result from nearby_private.onboarding_requests;
 return result;
end $$;
revoke all on function public.nearby_pilot_onboarding_list(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_onboarding_list(text) to authenticated;
commit;
