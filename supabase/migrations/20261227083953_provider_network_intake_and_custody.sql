begin;
-- Explicit programme choice is an invitation preference, never a grant.
alter table nearby_private.onboarding_requests add column provider_track text;
alter table nearby_private.onboarding_requests add constraint provider_track_role check(
 provider_track is null or
 (portal_role='rider' and provider_track in ('walk','independent')) or
 (portal_role='owner' and provider_track='fleet') or
 (portal_role='outlet' and provider_track in ('point','distribution','terminal')) or
 (portal_role='transport_partner' and provider_track='transport'));
create function public.nearby_pilot_request_provider_access(p_role text,p_email text,p_consent boolean,p_track text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_track is null or p_role is null or not (
 (p_role='rider' and p_track in ('walk','independent')) or
 (p_role='owner' and p_track='fleet') or
 (p_role='outlet' and p_track in ('point','distribution','terminal')) or
 (p_role='transport_partner' and p_track='transport')) then
 raise sqlstate 'PT400' using message='invalid_onboarding';end if;
 perform public.nearby_pilot_request_access(p_role,p_email,p_consent);
 -- First preference wins; an anonymous caller cannot replace an existing choice.
 update nearby_private.onboarding_requests set provider_track=p_track
 where email=lower(btrim(p_email)) and portal_role=p_role and provider_track is null;
 return jsonb_build_object('accepted',true);
end $$;
revoke all on function public.nearby_pilot_request_provider_access(text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_request_provider_access(text,text,boolean,text) to anon,authenticated;
create or replace function public.nearby_pilot_onboarding_list(p_role text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); result jsonb;
begin
 if p_role<>'administrator' or not exists(select 1 from nearby_private.connected_config where singleton and admin_id=actor) then
 raise sqlstate 'PT403' using message='forbidden';end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby:onboarding:v1',0));
 delete from nearby_private.onboarding_requests where created_at<=clock_timestamp()-interval '30 days';
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'email',email,'role',portal_role,'createdAt',created_at,'providerTrack',provider_track) order by created_at desc),'[]'::jsonb)
 into result from nearby_private.onboarding_requests;
 return result;
end $$;
-- Outcome-only review records. No identity numbers, document images or biometric data.
-- Existing development assignments remain unchanged until an explicitly approved gate activation.
create table nearby_private.workforce_verification_config(singleton boolean primary key default true check(singleton), enforce boolean not null default false);
insert into nearby_private.workforce_verification_config default values;
create table nearby_private.workforce_verification(
 user_id uuid not null references public.profiles(id), portal_role text not null check(portal_role in ('rider','owner','outlet')),
 outcome text not null check(outcome in ('approved','rejected','suspended')),
 verification_reference uuid not null, reviewed_by uuid not null references public.profiles(id),
 reviewed_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null,
 primary key(user_id,portal_role),check(expires_at>reviewed_at and expires_at<=reviewed_at+interval '366 days'));
alter table nearby_private.workforce_verification_config enable row level security;
alter table nearby_private.workforce_verification enable row level security;
revoke all on nearby_private.workforce_verification_config,nearby_private.workforce_verification from public,anon,authenticated;
create or replace function nearby_private.dispatch_eligible(p_user uuid,p_role text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.portal_access a join public.memberships m on m.user_id=a.user_id and m.role=a.role and m.active
 join nearby_private.connected_config c on c.organization_id=m.organization_id where a.user_id=p_user and a.role=p_role and a.active and p_role in ('rider','owner','outlet'))
 and (exists(select 1 from nearby_private.workforce_verification_config where singleton and not enforce)
 or exists(select 1 from nearby_private.workforce_verification v where v.user_id=p_user and v.portal_role=p_role and v.outcome='approved' and v.expires_at>now()))
$$;
-- Only recorded custody timestamps, not inferred milestones or private GPS.
create or replace function public.nearby_pilot_receiver_status(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise sqlstate 'PT404' using message='not_found';end if;
 if not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then raise sqlstate 'PT503' using message='pilot_disabled';end if;
 select jsonb_build_object('status',b.status,'updatedAt',coalesce((select max(e.occurred_at) from public.tracking_events e where e.booking_id=b.id),b.created_at),'pilotOnly',true,
 'checkpoints',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'at',e.at) order by e.at,e.kind) from (
  select 'origin_received'::text kind,n.hub_received_at at
  union all select 'origin_released',n.hub_released_at
  union all select 'partner_received',p.direct_received_at
  union all select 'destination_arrived',t.arrived_at
  union all select 'destination_received',t.received_at
  union all select 'destination_released',t.released_at
  union all select 'delivery_verified',n.proof_verified_at
 ) e where e.at is not null),'[]'::jsonb))
 into v from nearby_private.receiver_tracking_links l join public.bookings b on b.id=l.booking_id
 left join nearby_private.network_jobs n on n.booking_id=b.id
 left join nearby_private.interstate_transfers t on t.booking_id=b.id
 left join nearby_private.partner_trips p on p.booking_id=b.id
 where l.token_hash=sha256(convert_to(p_token,'UTF8')) and l.expires_at>now();
 if v is null then raise sqlstate 'PT404' using message='not_found';end if;
 return v;
end $$;
commit;
