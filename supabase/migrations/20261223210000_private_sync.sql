-- Private, payload-free change notifications. Existing authenticated RPCs remain
-- authoritative; no account, grant, payment, shipment or access policy is relaxed.
begin;
create table nearby_private.sync_config(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into nearby_private.sync_config default values;
alter table nearby_private.sync_config enable row level security;
revoke all on nearby_private.sync_config from public,anon,authenticated;
create function nearby_private.sync_topic(p_user uuid,p_role text)
returns text language sql immutable set search_path='' as $$
 select 'nearby-sync:'||p_user::text||':'||p_role
$$;
revoke all on function nearby_private.sync_topic(uuid,text) from public,anon,authenticated;

create function public.nearby_pilot_sync_topic(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role);
begin
 if not exists(select 1 from nearby_private.sync_config where singleton and enabled) then raise sqlstate 'PT503' using message='sync_disabled';end if;
 return jsonb_build_object('topic',nearby_private.sync_topic(actor,p_role));
end $$;
revoke all on function public.nearby_pilot_sync_topic(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_sync_topic(text) to authenticated;

-- Authorization for receipt only. No client INSERT/broadcast permission.
-- Portable schema-test runners may not have the Supabase Realtime schema.
do $$
begin
 if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
  execute $policy$create policy nearby_private_sync_receive on realtime.messages
    as permissive for select to authenticated using (
      extension='broadcast' and exists (
       select 1 from public.portal_access a
       where a.user_id=(select auth.uid()) and a.active
       and (select realtime.topic())='nearby-sync:'||a.user_id::text||':'||a.role
      )
    )$policy$;
  -- Restrictive isolation also prevents an existing generic permissive
  -- policy from authorizing our private topic or allowing clients to publish.
  execute $policy$create policy nearby_private_sync_guard on realtime.messages
    as restrictive for select to anon,authenticated using (
      coalesce((select realtime.topic()),'') not like 'nearby-sync:%'
      or (extension='broadcast' and exists (
       select 1 from public.portal_access a where a.user_id=(select auth.uid()) and a.active
       and (select realtime.topic())='nearby-sync:'||a.user_id::text||':'||a.role
      ))
    )$policy$;
  execute $policy$create policy nearby_private_sync_no_client_write on realtime.messages
    as restrictive for insert to anon,authenticated with check (
      coalesce((select realtime.topic()),'') not like 'nearby-sync:%'
    )$policy$;
 end if;
end $$;

-- A missed notification is harmless; polling recovers. Never transmit booking
-- IDs, PINs, photos, recipient details, positions, money, or the changed columns.
create function nearby_private.sync_emit(p_user uuid,p_role text)
returns void language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from nearby_private.sync_config where singleton and enabled) or p_user is null or not exists(select 1 from public.portal_access where user_id=p_user and role=p_role and active)
 or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return;end if;
 begin
  execute 'select realtime.send($1,$2,$3,$4)' using '{}'::jsonb,'changed',nearby_private.sync_topic(p_user,p_role),true;
 exception when others then
  -- Operational writes must not fail if Realtime is disabled/unavailable.
  raise warning 'Nearby sync notification unavailable';
 end;
end $$;
revoke all on function nearby_private.sync_emit(uuid,text) from public,anon,authenticated;

create function nearby_private.sync_booking(p_id uuid)
returns void language plpgsql set search_path='' as $$
declare participant record;
begin
 for participant in
  select r.customer_id as user_id,r.portal_role as role from public.bookings b join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id where b.id=p_id
  union select a.user_id,a.role from nearby_private.pilot_assignments a where a.booking_id=p_id and a.active
  union select t.user_id,t.role from nearby_private.connected_tasks t where t.booking_id=p_id
 loop perform nearby_private.sync_emit(participant.user_id,participant.role);end loop;
end $$;
revoke all on function nearby_private.sync_booking(uuid) from public,anon,authenticated;

create function nearby_private.sync_booking_change()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='bookings' then
   if new.pilot_request_id is not null then perform nearby_private.sync_booking(new.id);end if;
 else perform nearby_private.sync_booking(new.booking_id);end if;
 return new;
end $$;
revoke all on function nearby_private.sync_booking_change() from public,anon,authenticated;
-- Assignment INSERT occurs after the booking INSERT in the booking RPC; both
-- triggers are needed so the rider and hub receive their initial wake.
create trigger zzzz_nearby_sync_booking after insert or update of status on public.bookings
 for each row execute function nearby_private.sync_booking_change();
create trigger nearby_sync_assignment after insert or update of active,user_id on nearby_private.pilot_assignments
 for each row execute function nearby_private.sync_booking_change();
create trigger nearby_sync_task after update of step on nearby_private.connected_tasks
 for each row when(old.step is distinct from new.step) execute function nearby_private.sync_booking_change();
create trigger nearby_sync_job after update on nearby_private.network_jobs
 for each row when(old is distinct from new) execute function nearby_private.sync_booking_change();

create function nearby_private.sync_capacity_change()
returns trigger language plpgsql set search_path='' as $$
declare cfg nearby_private.connected_config%rowtype;
begin
 select * into cfg from nearby_private.connected_config where singleton;
 if not found then return new;end if;
 if tg_table_name='network_vehicles' then
   perform nearby_private.sync_emit(new.owner_id,'owner');
 else perform nearby_private.sync_emit(new.user_id,'rider');end if;
 perform nearby_private.sync_emit(cfg.carrier_id,'carrier');
 perform nearby_private.sync_emit(cfg.admin_id,'administrator');
 return new;
end $$;
revoke all on function nearby_private.sync_capacity_change() from public,anon,authenticated;
create trigger nearby_sync_vehicle after insert or update on nearby_private.network_vehicles
 for each row execute function nearby_private.sync_capacity_change();
create trigger nearby_sync_rider after insert or update on nearby_private.network_riders
 for each row execute function nearby_private.sync_capacity_change();
create function nearby_private.sync_read_change()
returns trigger language plpgsql set search_path='' as $$
declare r record;
begin
 for r in select distinct user_id,role from changed_reads loop
  perform nearby_private.sync_emit(r.user_id,r.role);
 end loop;return null;
end $$;
revoke all on function nearby_private.sync_read_change() from public,anon,authenticated;
create trigger nearby_sync_read after insert on nearby_private.network_reads
 referencing new table as changed_reads for each statement execute function nearby_private.sync_read_change();
-- Recheck arithmetic immediately before a simulated settlement. No direct
-- client changes to the private ledger are granted.
create function nearby_private.guard_balanced_test_ledger()
returns trigger language plpgsql set search_path='' as $$
declare expected bigint; actual numeric; entries int;
begin
 if old.settled_at is null and new.settled_at is not null then
   select amount_minor into strict expected from public.bookings where id=new.booking_id;
   select coalesce(sum(amount_minor),0),count(*) into actual,entries from nearby_private.network_ledger where booking_id=new.booking_id;
   if entries not in (5,6) or actual<>expected then raise sqlstate 'PT409' using message='ledger_unbalanced';end if;
 end if;return new;
end $$;
revoke all on function nearby_private.guard_balanced_test_ledger() from public,anon,authenticated;
create trigger nearby_guard_test_ledger before update of settled_at on nearby_private.network_jobs
 for each row execute function nearby_private.guard_balanced_test_ledger();
commit;
