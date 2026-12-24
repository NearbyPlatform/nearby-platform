-- All eight roles use one connected synthetic journey; transaction rolls back.
begin;
insert into auth.users(id,email) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'network-ci-'||n||'@example.invalid' from generate_series(1,9) n;
select nearby_private.provision_pilot(jsonb_build_object(
 'customer','30000000-0000-4000-8000-000000000001','merchant','30000000-0000-4000-8000-000000000002',
 'rider','30000000-0000-4000-8000-000000000003','owner','30000000-0000-4000-8000-000000000004',
 'outlet','30000000-0000-4000-8000-000000000005','carrier','30000000-0000-4000-8000-000000000006',
 'transport_partner','30000000-0000-4000-8000-000000000007','administrator','30000000-0000-4000-8000-000000000008'));
select nearby_private.provision_connected_operations(jsonb_build_object('owner','30000000-0000-4000-8000-000000000004','carrier','30000000-0000-4000-8000-000000000006','transport_partner','30000000-0000-4000-8000-000000000007','administrator','30000000-0000-4000-8000-000000000008'));
insert into public.profiles(id) values('30000000-0000-4000-8000-000000000009');
insert into public.portal_access(user_id,role) values('30000000-0000-4000-8000-000000000009','customer');
update nearby_private.connected_config set enroll_new=true where singleton;
update nearby_private.network_config set enabled=true where singleton;
update nearby_private.sync_config set enabled=true where singleton;
update nearby_private.readiness_config set enabled=true where singleton;
-- Keep the real provider disabled; this rolled-back fixture tests only quota reservations.
update nearby_private.road_budget set enabled=true,daily_limit=3,hourly_user_limit=2 where singleton;
set local role anon;
do $$begin
 if has_function_privilege(current_user,'public.nearby_pilot_onboarding_list(text)','EXECUTE') then raise exception 'Anonymous review permission';end if;
 begin perform email from nearby_private.onboarding_requests;raise exception 'Anonymous intake data access';exception when insufficient_privilege then null;end;
 begin insert into nearby_private.onboarding_requests(email,portal_role) values('fixture@example.invalid','customer');raise exception 'Anonymous direct intake bypass';exception when insufficient_privilege then null;end;
 begin perform public.nearby_pilot_request_access('customer','fixture@example.invalid',true);raise exception 'Disabled intake accepted';exception when sqlstate 'PT503' then null;end;
 if has_function_privilege(current_user,'public.nearby_pilot_road_attempt(text,uuid)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_sync_topic(text)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_network(text)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_network_action(text,text,uuid,jsonb)','EXECUTE') then raise exception 'Anonymous network access';end if;
end$$;
reset role;
update nearby_private.onboarding_config set enabled=true where singleton;
set local role anon;
do $$begin
 if public.nearby_pilot_request_access('rider','TESTER@example.invalid',true)<> '{"accepted":true}'::jsonb then raise exception 'Intake request failed';end if;
 if public.nearby_pilot_request_access('rider','tester@example.invalid',true)<> '{"accepted":true}'::jsonb then raise exception 'Duplicate invitation request not accepted';end if;
 begin perform public.nearby_pilot_request_access('administrator','admin@example.invalid',true);raise exception 'Public administrator enrollment';exception when sqlstate 'PT400' then null;end;
 begin perform public.nearby_pilot_request_access('customer','fixture@example.invalid',false);raise exception 'Consent bypass';exception when sqlstate 'PT400' then null;end;
end$$;
reset role;
set local role authenticated;
do $$begin
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 begin perform public.nearby_pilot_onboarding_list('customer');raise exception 'Customer queue access';exception when sqlstate 'PT403' then null;end;
 begin perform public.nearby_pilot_onboarding_list('administrator');raise exception 'Forged administrator queue access';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 if jsonb_array_length(public.nearby_pilot_onboarding_list('administrator'))<>1 then raise exception 'Duplicate or missing intake record';end if;
 if public.nearby_pilot_onboarding_list('administrator')->0->>'email'<>'tester@example.invalid' then raise exception 'Intake email normalization failed';end if;
end$$;
do $$
declare q jsonb; b jsonb; id1 uuid; id2 uuid; tracking1 text; tracking2 text; pin1 text; pin2 text; rec jsonb; r jsonb; v uuid; expected bigint; real_total bigint;
 details jsonb:='{"weightKg":1.25,"description":"Synthetic sealed carton","handling":"standard","instructions":""}'::jsonb;
 stops jsonb:='{"pickup":{"address":"Test Depot A","lat":9.080,"lng":7.487},"dropoff":{"address":"Test Depot B","lat":9.085,"lng":7.492}}'::jsonb;
begin
 if has_table_privilege(current_user,'nearby_private.road_budget','SELECT') or has_table_privilege(current_user,'nearby_private.road_user_budget','UPDATE') or has_table_privilege(current_user,'nearby_private.network_jobs','SELECT') or has_function_privilege(current_user,'nearby_private.network_job_data(uuid,text)','EXECUTE') then raise exception 'Private network leak';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 if public.nearby_pilot_sync_topic('customer')->>'topic'<>'nearby-sync:30000000-0000-4000-8000-000000000001:customer' then raise exception 'Unexpected sync topic';end if;
 begin perform public.nearby_pilot_sync_topic('administrator');raise exception 'Cross-role sync grant';exception when sqlstate 'PT403' then null;end;

 q:=public.nearby_pilot_quote_network('customer','abj-wuse','abj-wuse','small',details,stops);
 if q->'route'->>'type'<>'local' or q->'route'->'stops'->'pickup'->>'address'<>'Test Depot A' then raise exception 'Same-area declared pins';end if;
 begin perform public.nearby_pilot_quote_network('customer','abj-wuse','abj-wuse','small',details,jsonb_set(stops,'{dropoff,lat}','6'));raise exception 'Wrong-area pin';exception when sqlstate 'PT400' then null;end;
 begin perform public.nearby_pilot_quote_details('customer','abj-wuse','abj-wuse','small',details);raise exception 'Identical legacy areas';exception when sqlstate 'PT400' then null;end;
 b:=public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'network-local');
 id1:=(b->>'id')::uuid;tracking1:=b->>'tracking';expected:=(b->'offer'->'amount'->>'minor')::bigint;
 r:=public.nearby_pilot_road_attempt('customer',id1);
 if r<> '{"pickup":{"lat":9.080,"lng":7.487},"dropoff":{"lat":9.085,"lng":7.492}}'::jsonb then raise exception 'Road budget leaked non-pin data';end if;
 perform public.nearby_pilot_road_attempt('customer',id1);
 begin perform public.nearby_pilot_road_attempt('customer',id1);raise exception 'Per-user limit bypass';exception when sqlstate 'PT429' then null;end;
 begin perform public.nearby_pilot_road_attempt('administrator',id1);raise exception 'Cross-role road access';exception when sqlstate 'PT403' then null;end;
 rec:=public.nearby_pilot_network('customer')->'items'->0;pin1:=rec->'network'->>'pin';
 if pin1 !~ '^[0-9]{6}$' or rec->'network'->>'allocated'<>'false' or jsonb_array_length(public.nearby_pilot_network('customer')->'notifications')<>1 then raise exception 'New network job';end if;
 perform public.nearby_pilot_operation_advance('customer',id1,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
 q:=public.nearby_pilot_quote_details('merchant','abj-wuse','lag-ikeja','small',details);
 b:=public.nearby_pilot_book('merchant',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'network-interstate');
 id2:=(b->>'id')::uuid;tracking2:=b->>'tracking';pin2:=public.nearby_pilot_network('merchant')->'items'->0->'network'->>'pin';
 perform public.nearby_pilot_operation_advance('merchant',id2,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000009',true);
 begin perform public.nearby_pilot_road_attempt('customer',id1);raise exception 'Other customer road access';exception when sqlstate 'PT404' then null;end;
 if jsonb_array_length(public.nearby_pilot_network('customer')->'items')<>0 or jsonb_array_length(public.nearby_pilot_network('customer')->'notifications')<>0 then raise exception 'Other customer network leakage';end if;
 begin perform public.nearby_pilot_network_action('customer','proof_photo',id1,'{}');raise exception 'Other customer proof';exception when sqlstate 'PT404' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 perform public.nearby_pilot_road_attempt('rider',id1);
 begin perform public.nearby_pilot_road_attempt('rider',id1);raise exception 'Global daily limit bypass';exception when sqlstate 'PT429' then null;end;
 begin perform public.nearby_pilot_road_attempt('rider',id2);raise exception 'Missing pins accepted';exception when sqlstate 'PT400' then null;end;
 if exists(select 1 from jsonb_array_elements(public.nearby_pilot_network('rider')->'items') x where x->'network'->>'pin' is not null) then raise exception 'Rider PIN leak';end if;
 perform public.nearby_pilot_network_action('rider','rider_availability',null,'{"available":true,"areaId":"abj-wuse"}');
 begin perform public.nearby_pilot_advance('rider',id1,'booked');raise exception 'Collection before allocation';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
 begin perform public.nearby_pilot_operation_advance('owner',id1,0);raise exception 'Owner ready before allocation';exception when sqlstate 'PT409' then null;end;
 r:=public.nearby_pilot_network_action('owner','register_vehicle',null,'{"label":"CI test bike","kind":"bike","areaId":"abj-wuse","capacityKg":2}');
 v:=(r->>'id')::uuid;
 if r<>public.nearby_pilot_network_action('owner','register_vehicle',null,'{"label":"CI test bike","kind":"bike","areaId":"abj-wuse","capacityKg":2}') then raise exception 'Registration retry not idempotent';end if;
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',v,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));
 perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',v,'available',true));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000006',true);
 perform public.nearby_pilot_operation_advance('carrier',id1,0);perform public.nearby_pilot_operation_advance('carrier',id2,0);
 r:=public.nearby_pilot_network_action('carrier','allocate',id1,'{}');
 if r->>'vehicleId'<>v::text or r<>public.nearby_pilot_network_action('carrier','allocate',id1,'{}') then raise exception 'Allocation retry';end if;
 begin perform public.nearby_pilot_network_action('carrier','allocate',id2,'{}');raise exception 'Overbooking vehicle';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
 if public.nearby_pilot_network('owner')->'fleet'->0->>'reservedKg'<>'1.25' then raise exception 'Capacity reservation';end if;
 begin perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',v,'state','hold'));raise exception 'Active reservation was placed on hold';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',v,'available',false));raise exception 'Active vehicle offlined';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_operation_advance('owner',id1,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 perform public.nearby_pilot_advance('rider',id1,'booked');
 perform public.nearby_pilot_network_action('rider','location',id1,'{"lng":7.487,"lat":9.081,"source":"test_pin"}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 if public.nearby_pilot_network('customer')->'items'->0->'network'->'location'->>'source'<>'test_pin' then raise exception 'Shared location';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000005',true);
 begin perform public.nearby_pilot_advance('outlet',id1,'picked_up');raise exception 'Unscanned receipt';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_network_action('outlet','hub_receive',id1,'{"tracking":"WRONG"}');raise exception 'Invalid scan';exception when sqlstate 'PT400' then null;end;
 perform public.nearby_pilot_network_action('outlet','hub_receive',id1,jsonb_build_object('tracking',tracking1));
 perform public.nearby_pilot_network_action('outlet','hub_release',id1,'{}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 begin perform public.nearby_pilot_advance('rider',id1,'in_transit');raise exception 'Delivery without PIN';exception when sqlstate 'PT409' then null;end;
 r:=public.nearby_pilot_network_action('rider','deliver',id1,jsonb_build_object('pin',case when pin1='000000' then '111111' else '000000' end));
 if r->>'accepted'<>'false' or r->>'remaining'<>'4' then raise exception 'Invalid PIN not counted';end if;
 r:=public.nearby_pilot_network_action('rider','deliver',id1,jsonb_build_object('pin',pin1));
 if r->>'accepted'<>'true' then raise exception 'Verified delivery failed';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 begin perform public.nearby_pilot_network_action('administrator','settle',id1,'{}');raise exception 'Settlement before review';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_operation_advance('administrator',id1,0);perform public.nearby_pilot_network_action('administrator','settle',id1,'{}');
 select x into rec from jsonb_array_elements(public.nearby_pilot_network('administrator')->'items') x where x->>'id'=id1::text;
 select sum((x->>'amountMinor')::bigint) into real_total from jsonb_array_elements(rec->'network'->'financial'->'shares') x;
 if real_total<>expected or rec->'network'->'financial'->>'collected'<>'false' or rec->'network'->>'settledAt' is null or rec->'network'->>'location' is not null then raise exception 'Ledger reconciliation or location retention';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000006',true);
 perform public.nearby_pilot_network_action('carrier','allocate',id2,'{}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
 perform public.nearby_pilot_operation_advance('owner',id2,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000007',true);
 if jsonb_array_length(public.nearby_pilot_network('transport_partner')->'items')<>1 then raise exception 'Interstate scope';end if;
 perform public.nearby_pilot_operation_advance('transport_partner',id2,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 perform public.nearby_pilot_advance('rider',id2,'booked');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000005',true);
 perform public.nearby_pilot_network_action('outlet','hub_receive',id2,jsonb_build_object('tracking',tracking2));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000007',true);
 begin perform public.nearby_pilot_operation_advance('transport_partner',id2,1);raise exception 'Linehaul arrival before release';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000005',true);
 perform public.nearby_pilot_network_action('outlet','hub_release',id2,'{}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000007',true);
 perform public.nearby_pilot_operation_advance('transport_partner',id2,1);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 perform public.nearby_pilot_network_action('rider','deliver',id2,jsonb_build_object('pin',pin2));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 perform public.nearby_pilot_operation_advance('administrator',id2,0);
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
 perform public.nearby_pilot_network_action('merchant','support_open',id2,'{"caseId":"30000000-0000-4000-8000-000000000098","category":"payment_question","description":"Synthetic disputed settlement"}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 begin perform public.nearby_pilot_network_action('administrator','settle',id2,'{}');raise exception 'Disputed test settlement was recorded';exception when sqlstate 'PT409' then if sqlerrm<>'settlement_disputed' then raise;end if;end;
 perform public.nearby_pilot_network_action('administrator','support_update',id2,'{"caseId":"30000000-0000-4000-8000-000000000098","status":"in_review","response":"Reviewing synthetic payment question"}');
 perform public.nearby_pilot_network_action('administrator','support_update',id2,'{"caseId":"30000000-0000-4000-8000-000000000098","status":"resolved","response":"Synthetic dispute resolved"}');
 perform public.nearby_pilot_network_action('administrator','settle',id2,'{}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
 select jsonb_build_object('ids',jsonb_agg(x->'id')) into r from jsonb_array_elements(public.nearby_pilot_network('merchant')->'notifications') x;
 perform public.nearby_pilot_network_action('merchant','read_notifications',null,r);
 if exists(select 1 from jsonb_array_elements(public.nearby_pilot_network('merchant')->'notifications') x where x->>'read'<>'true') then raise exception 'Read receipt persistence';end if;
end $$;
reset role;
do $$declare bid uuid;
 begin
 select booking_id into bid from nearby_private.network_jobs limit 1;
 begin
  update nearby_private.network_jobs set settled_at=null where booking_id=bid;
  update nearby_private.network_ledger set amount_minor=amount_minor+1 where booking_id=bid and role='platform';
  update nearby_private.network_jobs set settled_at=clock_timestamp() where booking_id=bid;
  raise exception 'Unbalanced test ledger was settled';
 exception when sqlstate 'PT409' then
  if sqlerrm<>'ledger_unbalanced' then raise;end if;
 end;
 if (select count(*) from nearby_private.network_jobs where settled_at is not null)<>2 then raise exception 'Settlement persistence';end if;
 if exists(select 1 from nearby_private.network_jobs n where n.proof_verified_at is null or n.hub_released_at is null) then raise exception 'Proof or custody incomplete';end if;
 if exists(select 1 from nearby_private.network_vehicles v where nearby_private.network_load(v.id)<>0) then raise exception 'Capacity not released';end if;
end$$;
-- The opt-in release preserves the connected journey above and denies raw table/base RPC access.
update nearby_private.readiness_config set enabled=true where singleton;
-- Keep the real provider disabled; this rolled-back fixture tests only quota reservations.
update nearby_private.road_budget set enabled=true,daily_limit=3,hourly_user_limit=2 where singleton;
set local role authenticated;
do $$
declare bid uuid; cid uuid:='30000000-0000-4000-8000-000000000099'; vehicle uuid; result jsonb; rec jsonb;
begin
 if has_table_privilege(current_user,'nearby_private.support_cases','SELECT') or has_table_privilege(current_user,'nearby_private.vehicle_readiness','UPDATE')
 or has_function_privilege(current_user,'nearby_private.network_action_base(text,text,uuid,jsonb)','EXECUTE') or has_function_privilege(current_user,'nearby_private.network_base(text)','EXECUTE') then raise exception 'Readiness direct access';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
 result:=public.nearby_pilot_network_action('owner','register_vehicle',null,'{"label":"CI readiness van","kind":"van","areaId":"abj-wuse","capacityKg":20}');
 vehicle:=(result->>'id')::uuid;
 select x into rec from jsonb_array_elements(public.nearby_pilot_network('owner')->'fleet') x where x->>'id'=vehicle::text;
 if rec->>'readiness'<>'pending' or rec->>'available'<>'false' then raise exception 'New vehicle not gated';end if;
 begin perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',vehicle,'available',true));raise exception 'Uninspected vehicle online';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','passed'));raise exception 'Incomplete check passed';exception when sqlstate 'PT400' then null;end;
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));
 perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',vehicle,'available',true));
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','hold'));
 begin perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',vehicle,'available',true));raise exception 'Held vehicle online';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));raise exception 'Maintenance bypass';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','pending'));
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',vehicle,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));
 perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',vehicle,'available',true));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 bid:=(public.nearby_pilot_network('customer')->'items'->0->>'id')::uuid;
 result:=public.nearby_pilot_network_action('customer','support_open',bid,jsonb_build_object('caseId',cid,'category','parcel_condition','description','Synthetic issue for review'));
 if result<>public.nearby_pilot_network_action('customer','support_open',bid,jsonb_build_object('caseId',cid,'category','parcel_condition','description','Synthetic issue for review')) then raise exception 'Support retry duplicated';end if;
 if jsonb_array_length(public.nearby_pilot_network('customer')->'supportCases')<>1 then raise exception 'Reporter cannot read own case';end if;
 begin perform public.nearby_pilot_network_action('customer','support_update',bid,jsonb_build_object('caseId',cid,'status','resolved','response','Synthetic resolution'));raise exception 'Unauthorized support update';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
 if jsonb_array_length(public.nearby_pilot_network('rider')->'supportCases')<>0 then raise exception 'Case leaked to assigned rider';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000009',true);
 if jsonb_array_length(public.nearby_pilot_network('customer')->'supportCases')<>0 then raise exception 'Case leaked to other sender';end if;
 begin perform public.nearby_pilot_network_action('customer','support_open',bid,jsonb_build_object('caseId',cid,'category','other','description','Unauthorized booking'));raise exception 'Unauthorized case creation';exception when sqlstate 'PT404' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 if jsonb_array_length(public.nearby_pilot_network('administrator')->'supportCases')<>2 then raise exception 'Admin missing case';end if;
 begin perform public.nearby_pilot_network_action('administrator','support_update',bid,jsonb_build_object('caseId',cid,'status','resolved','response','Synthetic resolution'));raise exception 'Resolution without review';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_network_action('administrator','support_update',bid,jsonb_build_object('caseId',cid,'status','in_review','response','Reviewing synthetic case'));
 perform public.nearby_pilot_network_action('administrator','support_update',bid,jsonb_build_object('caseId',cid,'status','resolved','response','Synthetic resolution'));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 if public.nearby_pilot_network('customer')->'supportCases'->0->>'status'<>'resolved' then raise exception 'Case resolution not persisted';end if;
end $$;
reset role;
set local role anon;
do $$begin
 if has_function_privilege(current_user,'public.nearby_pilot_network(text)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_network_action(text,text,uuid,jsonb)','EXECUTE') or has_table_privilege(current_user,(select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='nearby_private' and c.relname='support_cases'),'SELECT') then raise exception 'Anonymous readiness access';end if;
end$$;
reset role;
reset role;
do $$begin
 if (select used from nearby_private.road_budget where singleton)<>3 or
 (select sum(used) from nearby_private.road_user_budget)<>3 then raise exception 'Denied or invalid attempt consumed budget';end if;
end$$;
rollback;

