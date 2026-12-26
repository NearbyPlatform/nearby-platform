begin;
insert into auth.users(id,email)
select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'nearby-reg-'||n||'@example.invalid' from generate_series(1,8) n;
select nearby_private.provision_pilot(jsonb_build_object(
 'customer','20000000-0000-4000-8000-000000000001','merchant','20000000-0000-4000-8000-000000000002',
 'rider','20000000-0000-4000-8000-000000000003','owner','20000000-0000-4000-8000-000000000004',
 'outlet','20000000-0000-4000-8000-000000000005','carrier','20000000-0000-4000-8000-000000000006',
 'transport_partner','20000000-0000-4000-8000-000000000007','administrator','20000000-0000-4000-8000-000000000008'));
set local role anon;
do $$begin
 if public.nearby_pilot_customer_signup_status()->>'enabled'<>'false' or has_function_privilege(current_user,'public.nearby_pilot_customer_activate()','EXECUTE') or has_schema_privilege(current_user,'nearby_private','USAGE') then raise exception 'Unsafe defaults';end if;
 begin perform public.nearby_pilot_customer_signup_intent('new@example.invalid',true);raise exception 'Disabled signup accepted';exception when sqlstate 'PT503' then null;end;
end$$;
reset role;
update nearby_private.customer_signup_config set enabled=true;
set local role anon;
select public.nearby_pilot_customer_signup_intent('new@example.invalid',true);
select public.nearby_pilot_customer_signup_intent('unconfirmed@example.invalid',true);
select public.nearby_pilot_customer_signup_intent('nearby-reg-3@example.invalid',true);
reset role;
insert into auth.users(id,email,created_at,email_confirmed_at) values
 ('20000000-0000-4000-8000-000000000009','new@example.invalid',clock_timestamp(),clock_timestamp()),
 ('20000000-0000-4000-8000-000000000010','unconfirmed@example.invalid',clock_timestamp(),null),
 ('20000000-0000-4000-8000-000000000011','no-intent@example.invalid',clock_timestamp(),clock_timestamp());
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',true);
do $$begin
 if public.nearby_pilot_customer_activate()->>'role'<>'customer' then raise exception 'Verified customer activation failed';end if;
 if public.nearby_pilot_access('customer')->>'role'<>'customer' then raise exception 'Customer access missing';end if;
 begin perform public.nearby_pilot_access('administrator');raise exception 'Admin escalation';exception when sqlstate 'PT403' then null;end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000010',true);
do $$begin begin perform public.nearby_pilot_customer_activate();raise exception 'Unverified activation';exception when sqlstate 'PT403' then null;end;end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000011',true);
do $$begin begin perform public.nearby_pilot_customer_activate();raise exception 'No intent activation';exception when sqlstate 'PT403' then null;end;end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
do $$begin begin perform public.nearby_pilot_customer_activate();raise exception 'Workforce activation';exception when sqlstate 'PT403' then null;end;end$$;
reset role;
update public.portal_access set active=false where user_id='20000000-0000-4000-8000-000000000009';
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',true);
do $$begin begin perform public.nearby_pilot_customer_activate();raise exception 'Revoked account reactivated';exception when sqlstate 'PT403' then null;end;end$$;
reset role;
rollback;
