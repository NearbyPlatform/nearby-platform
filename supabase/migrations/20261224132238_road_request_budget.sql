-- Shared, fail-closed provider budget. No addresses, coordinates or shipment
-- references are retained in quota rows. Disabled until provider approval.
begin;
create table nearby_private.road_budget(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 day_utc date not null default (clock_timestamp() at time zone 'UTC')::date,
 used integer not null default 0 check(used>=0),
 daily_limit integer not null default 120 check(daily_limit between 1 and 10000),
 hourly_user_limit integer not null default 10 check(hourly_user_limit between 1 and 100)
);
insert into nearby_private.road_budget default values;
create table nearby_private.road_user_budget(
 user_id uuid primary key references auth.users(id) on delete cascade,
 hour_start timestamptz not null,
 used integer not null check(used>0)
);
alter table nearby_private.road_budget enable row level security;
alter table nearby_private.road_user_budget enable row level security;
revoke all on nearby_private.road_budget,nearby_private.road_user_budget from public,anon,authenticated;

-- The authenticated RPC checks current role and shipment ownership, then
-- atomically reserves a provider attempt before returning only the two pins.
-- Requests that reach a provider count even if that provider fails/times out.
create function public.nearby_pilot_road_attempt(p_role text,p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
 cfg nearby_private.road_budget%rowtype;
 stops jsonb; pins jsonb; key text; pin jsonb; lng numeric; lat numeric;
 day_now date; hour_now timestamptz; consumed integer;
begin
 if nearby_private.network_visible(p_booking_id,p_role,actor) is not true then
  raise sqlstate 'PT404' using message='not_found';
 end if;
 select r.route->'stops' into stops from public.bookings b
 join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_booking_id;
 pins:='{}'::jsonb;
 foreach key in array array['pickup','dropoff'] loop
  pin:=stops->key;
  if jsonb_typeof(pin->'lng') is distinct from 'number' or jsonb_typeof(pin->'lat') is distinct from 'number' then
   raise sqlstate 'PT400' using message='routing_stops';
  end if;
  lng:=(pin->>'lng')::numeric;lat:=(pin->>'lat')::numeric;
  if lng not between 2 and 15 or lat not between 4 and 14 then raise sqlstate 'PT400' using message='routing_stops';end if;
  pins:=pins||jsonb_build_object(key,jsonb_build_object('lng',lng,'lat',lat));
 end loop;
 if nearby_private.network_distance((pins->'pickup'->>'lng')::numeric,(pins->'pickup'->>'lat')::numeric,
  (pins->'dropoff'->>'lng')::numeric,(pins->'dropoff'->>'lat')::numeric)<0.05 then
  raise sqlstate 'PT400' using message='routing_stops';
 end if;
 -- A singleton lock serializes all accepted attempts across server instances.
 select * into cfg from nearby_private.road_budget where singleton for update;
 if not found or not cfg.enabled then raise sqlstate 'PT503' using message='routing_disabled';end if;
 day_now:=(clock_timestamp() at time zone 'UTC')::date;
 hour_now:=date_trunc('hour',clock_timestamp(),'UTC');
 if cfg.day_utc=day_now and cfg.used>=cfg.daily_limit then raise sqlstate 'PT429' using message='routing_capacity';end if;
 insert into nearby_private.road_user_budget as u(user_id,hour_start,used) values(actor,hour_now,1)
 on conflict(user_id) do update set hour_start=excluded.hour_start,
 used=case when u.hour_start=excluded.hour_start then u.used+1 else 1 end
 where u.hour_start<>excluded.hour_start or u.used<cfg.hourly_user_limit
 returning used into consumed;
 if consumed is null then raise sqlstate 'PT429' using message='routing_capacity';end if;
 update nearby_private.road_budget set day_utc=day_now,used=case when cfg.day_utc=day_now then cfg.used+1 else 1 end where singleton;
 return pins;
end $$;
revoke all on function public.nearby_pilot_road_attempt(text,uuid) from public,anon,authenticated;
grant execute on function public.nearby_pilot_road_attempt(text,uuid) to authenticated;
commit;
