-- Run after both migrations against a disposable local DB. All fixtures roll back.
begin;
insert into auth.users(id,email)
select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'nearby-ci-'||n||'@example.invalid' from generate_series(1,10) n;
select nearby_private.provision_pilot(jsonb_build_object(
 'customer','10000000-0000-4000-8000-000000000001','merchant','10000000-0000-4000-8000-000000000002',
 'rider','10000000-0000-4000-8000-000000000003','owner','10000000-0000-4000-8000-000000000004',
 'outlet','10000000-0000-4000-8000-000000000005','carrier','10000000-0000-4000-8000-000000000006',
 'transport_partner','10000000-0000-4000-8000-000000000007','administrator','10000000-0000-4000-8000-000000000008'));
insert into public.profiles(id) values ('10000000-0000-4000-8000-000000000009'),('10000000-0000-4000-8000-000000000010');
insert into public.portal_access(user_id,role) values ('10000000-0000-4000-8000-000000000009','rider'),('10000000-0000-4000-8000-000000000010','customer');

set local role anon;
do $$begin
  if has_function_privilege(current_user,'public.nearby_pilot_book(text,uuid,uuid,text)','EXECUTE')
    or has_table_privilege(current_user,'public.portal_access','SELECT') then raise exception 'Anonymous access'; end if;
end$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$declare
  q jsonb; b jsonb; retry jsonb; request_id uuid; provider_id uuid;
begin
  if public.nearby_pilot_access('customer')->>'role'<>'customer' then raise exception 'Portal access missing'; end if;
  if (select count(*) from public.portal_access)<>1 or has_table_privilege(current_user,'public.portal_access','INSERT')
    or has_table_privilege(current_user,'public.bookings','UPDATE') or has_table_privilege(current_user,'nearby_private.pilot_assignments','SELECT')
    or has_function_privilege(current_user,'nearby_private.provision_pilot(jsonb)','EXECUTE') then raise exception 'Privilege leak'; end if;
  begin perform public.nearby_pilot_access('administrator'); raise exception 'Role escalation'; exception when sqlstate 'PT403' then null; end;
  begin perform public.nearby_pilot_quote_details('customer','abj-wuse','abj-wuse','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null}'::jsonb); raise exception 'Invalid route accepted'; exception when sqlstate 'PT400' then null; end;
  q:=public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null}'::jsonb);
  if q->'route'->>'type'<>'local' or jsonb_array_length(q->'offers')<>3 or (q->'offers'->0->'amount'->>'minor')::integer<>240000 then raise exception 'Local pricing mismatch: %',q; end if;
  if public.nearby_pilot_quote_details('customer','abj-wuse','fct-gwagwalada','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null}'::jsonb)->'route'->>'type'<>'intrastate' then raise exception 'Intrastate classification'; end if;
  if public.nearby_pilot_quote_details('customer','abj-wuse','lag-ikeja','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null}'::jsonb)->'route'->>'type'<>'interstate' then raise exception 'Interstate classification'; end if;
  request_id:=(q->>'id')::uuid; provider_id:=(q->'offers'->0->>'providerId')::uuid;
  b:=public.nearby_pilot_book('customer',request_id,provider_id,'ci-booking-one');
  retry:=public.nearby_pilot_book('customer',request_id,provider_id,'ci-booking-one');
  if b->>'id' is null or b<>retry or b->>'status'<>'booked' or jsonb_array_length(b->'events')<>1 or b->>'paymentStatus'<>'not_collected' then raise exception 'Booking or retry mismatch %',b; end if;
  begin perform public.nearby_pilot_book('customer',request_id,provider_id,'ci-booking-two'); raise exception 'Duplicate booking'; exception when sqlstate 'PT409' then null; end;
  begin perform public.nearby_pilot_advance('customer',(b->>'id')::uuid,'booked'); raise exception 'Customer can advance'; exception when sqlstate 'PT403' then null; end;
  if jsonb_array_length(public.nearby_pilot_list('customer'))<>1 or (select count(*) from public.bookings)<>1 then raise exception 'Customer persistence'; end if;
  perform set_config('nearby.test.booking',b->>'id',true);
  perform set_config('nearby.test.request',request_id::text,true);
  perform set_config('nearby.test.provider',provider_id::text,true);
end $$;

-- Unassigned role holder cannot read or mutate the assigned shipment.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
do $$begin
  if jsonb_array_length(public.nearby_pilot_list('rider'))<>0 or (select count(*) from public.bookings)<>0 then raise exception 'Unassigned rider data leak'; end if;
  begin perform public.nearby_pilot_advance('rider',current_setting('nearby.test.booking')::uuid,'booked'); raise exception 'Unassigned rider advanced'; exception when sqlstate 'PT404' then null; end;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000010',true);
do $$begin
  if jsonb_array_length(public.nearby_pilot_list('customer'))<>0 or (select count(*) from public.bookings)<>0 then raise exception 'Other customer data leak'; end if;
  begin perform public.nearby_pilot_book('customer',current_setting('nearby.test.request')::uuid,current_setting('nearby.test.provider')::uuid,'another-booking'); raise exception 'Stolen quote booked'; exception when sqlstate 'PT404' then null; end;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$begin
  if jsonb_array_length(public.nearby_pilot_list('merchant'))<>0 then raise exception 'Other merchant data leak'; end if;
end$$;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$declare b jsonb; id uuid:=current_setting('nearby.test.booking')::uuid; begin
  b:=public.nearby_pilot_list('rider')->0;
  if b->>'id'<>id::text or not (b->>'actionAllowed')::boolean or b ? 'offer' then raise exception 'Assigned rider projection'; end if;
  begin perform public.nearby_pilot_advance('rider',id,'in_transit'); raise exception 'Out-of-order advance'; exception when sqlstate 'PT409' then null; end;
  b:=public.nearby_pilot_advance('rider',id,'booked');
  if b->>'status'<>'picked_up' or b<>public.nearby_pilot_advance('rider',id,'booked') then raise exception 'Rider retry mismatch'; end if;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
do $$declare id uuid:=current_setting('nearby.test.booking')::uuid; begin
  begin perform public.nearby_pilot_advance('outlet',id,'booked'); raise exception 'Hub can collect'; exception when sqlstate 'PT403' then null; end;
  if public.nearby_pilot_advance('outlet',id,'picked_up')->>'status'<>'in_transit' then raise exception 'Hub receipt failed'; end if;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$begin
  if public.nearby_pilot_advance('rider',current_setting('nearby.test.booking')::uuid,'in_transit')->>'status'<>'delivered' then raise exception 'Rider delivery failed'; end if;
end$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$declare b jsonb; begin
  b:=public.nearby_pilot_list('customer')->0;
  if b->>'status'<>'delivered' or jsonb_array_length(b->'events')<>4 or (select count(*) from public.tracking_events)<>4 then raise exception 'Shared tracking persistence'; end if;
end$$;
reset role;
update public.portal_access set active=false where user_id='10000000-0000-4000-8000-000000000003' and role='rider';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$begin
  begin perform public.nearby_pilot_list('rider'); raise exception 'Revoked portal still works'; exception when sqlstate 'PT403' then null; end;
end$$;
reset role;
update public.portal_access set active=false where user_id='10000000-0000-4000-8000-000000000001' and role='customer';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$begin
  if (select count(*) from public.bookings)<>0 or (select count(*) from public.quotes)<>0 or (select count(*) from public.tracking_events)<>0 then raise exception 'Revoked customer direct data read'; end if;
end$$;
reset role;
rollback;
