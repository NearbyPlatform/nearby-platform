-- All eight roles use one connected synthetic journey; transaction rolls back.
begin;
insert into auth.users(id,email) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'managed-ci-'||n||'@example.invalid' from generate_series(1,12) n;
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

-- Alternative pre-approved organization members, different from the designated accounts.
insert into public.profiles(id) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(10,12) n;
insert into public.portal_access(user_id,role) values
 ('30000000-0000-4000-8000-000000000010','rider'),('30000000-0000-4000-8000-000000000011','owner'),('30000000-0000-4000-8000-000000000012','outlet');
insert into public.memberships(organization_id,user_id,role) select c.organization_id,p.user_id,p.role from nearby_private.connected_config c cross join public.portal_access p where p.user_id in ('30000000-0000-4000-8000-000000000010','30000000-0000-4000-8000-000000000011','30000000-0000-4000-8000-000000000012');
set local role authenticated;
do $$
declare rules jsonb; band jsonb:='{"maxKm":3000,"baseMinor":100000,"perKmMinor":10000,"perKgMinor":5000,"standardMinor":20000,"expressMinor":40000}';
 roster jsonb:='[{"userId":"30000000-0000-4000-8000-000000000010","role":"rider","areaId":"abj-wuse","maxJobs":1},{"userId":"30000000-0000-4000-8000-000000000011","role":"owner","areaId":"abj-wuse","maxJobs":1},{"userId":"30000000-0000-4000-8000-000000000012","role":"outlet","areaId":"abj-wuse","maxJobs":1}]';
 q jsonb; q2 jsonb; preview jsonb; result jsonb; expected bigint; v uuid; booking uuid;
 details jsonb:='{"weightKg":2,"description":"Synthetic sealed carton","handling":"standard","instructions":""}';
begin
 rules:=jsonb_build_object('local',jsonb_build_array(band),'intrastate',jsonb_build_array(band),'interstate',jsonb_build_array(band));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 begin perform public.nearby_pilot_tariff_publish('customer',0,rules);raise exception 'Customer published tariff';exception when sqlstate 'PT403' then null;end;
 begin perform public.nearby_pilot_launch_readiness('customer');raise exception 'Customer read launch diagnostics';exception when sqlstate 'PT403' then null;end;
 if public.nearby_pilot_price_preview('customer','abj-wuse','abj-garki','small',2,null)->>'serviceAvailability'<>'legacy_pilot' then raise exception 'Legacy availability';end if;
 begin perform public.nearby_pilot_dispatch_settings('customer');raise exception 'Customer reads roster';exception when sqlstate 'PT403' then null;end;
 if has_table_privilege(current_user,'nearby_private.tariff_versions','SELECT') or has_table_privilege(current_user,'nearby_private.dispatch_pool_members','SELECT') then raise exception 'Direct tariff or roster access';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 result:=public.nearby_pilot_launch_readiness('administrator');
 if result->>'poolEnabled'<>'false' or result->>'tariffRevision'<>'0' or result->>'paymentLive'<>'false' or jsonb_array_length(result->'regions')<2 then raise exception 'Initial launch diagnostics: %',result;end if;
 if result->'commercial'->>'paymentMode'<>'disabled' or result->'commercial'->>'commercialReady'<>'false' or result->'commercial'->>'approvedPartners'<>'0' or result->'commercial'->>'journeyTariffRevision'<>'0' then raise exception 'Incorrect commissioning facts';end if;
 if public.nearby_pilot_tariff_settings('administrator')->>'revision'<>'0' then raise exception 'Unexpected tariff';end if;
 result:=public.nearby_pilot_tariff_publish('administrator',0,rules);
 if result->>'revision'<>'1' then raise exception 'Tariff publish';end if;
 begin perform public.nearby_pilot_tariff_publish('administrator',0,rules);raise exception 'Stale publish accepted';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_tariff_publish('administrator',1,'{}');raise exception 'Invalid rules accepted';exception when sqlstate 'PT400' then null;end;
 result:=public.nearby_pilot_dispatch_update('administrator',0,true,roster);
 if result->>'enabled'<>'true' or jsonb_array_length(result->'members')<>3 then raise exception 'Roster update';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 if public.nearby_pilot_price_preview('customer','abj-wuse','abj-garki','small',2,null)->>'serviceAvailability'<>'unavailable' then raise exception 'Offline availability';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 begin perform public.nearby_pilot_dispatch_update('administrator',0,false,'[]');raise exception 'Stale roster accepted';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000010',true);
 perform public.nearby_pilot_network_action('rider','rider_availability',null,'{"available":true,"areaId":"abj-wuse"}');
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000011',true);
 result:=public.nearby_pilot_network_action('owner','register_vehicle',null,'{"label":"Pool van","kind":"van","areaId":"abj-wuse","capacityKg":4}');
 v:=(result->>'id')::uuid;
 perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',v,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));
 perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',v,'available',true));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 result:=public.nearby_pilot_launch_readiness('administrator');
 if not exists(select 1 from jsonb_array_elements(result->'regions') x where x->>'region'='FCT' and x->>'riders'='1' and x->>'hubs'='1' and x->>'owners'='0' and x->>'eligible'='false') then raise exception '5 kg readiness benchmark did not respect vehicle capacity: %',result;end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 preview:=public.nearby_pilot_price_preview('customer','abj-wuse','abj-garki','small',2,null);
 if preview->>'serviceAvailability'<>'eligible' or preview->>'capacityReserved'<>'false' then raise exception 'Ready team availability';end if;
 expected:=110000+ceil((preview->>'distanceKm')::numeric*10000)::bigint;
 if preview->>'type'<>'local' or (preview->'offers'->0->'amount'->>'minor')::bigint<>expected then raise exception 'Local formula: %',preview;end if;
 if public.nearby_pilot_price_preview('customer','abj-wuse','fct-gwagwalada','small',2,null)->>'type'<>'intrastate' then raise exception 'Intrastate detection';end if;
 if public.nearby_pilot_price_preview('customer','abj-wuse','lag-ikeja','small',2,null)->>'type'<>'interstate' then raise exception 'Interstate detection';end if;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small',details);
 if q->'route'->'pricing'->>'serviceAvailability'<>'eligible' then raise exception 'Quote availability snapshot';end if;
 if q->'offers'<>preview->'offers' then raise exception 'Preview differs from quote';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 perform public.nearby_pilot_tariff_publish('administrator',1,jsonb_set(rules,'{local,0,baseMinor}','200000'));
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
 result:=public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'managed-fixture');
 booking:=(result->>'id')::uuid;
 if (result->'offer'->'amount'->>'minor')::bigint<>expected then raise exception 'Frozen quote changed';end if;
 q2:=public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small',details);
 if q2->'route'->'pricing'->>'serviceAvailability'<>'unavailable' then raise exception 'Exhausted capacity not reflected';end if;
 if (q2->'offers'->0->'amount'->>'minor')::bigint<>expected+100000 then raise exception 'New tariff not used';end if;
 begin perform public.nearby_pilot_book('customer',(q2->>'id')::uuid,(q2->'offers'->0->>'providerId')::uuid,'managed-capacity');raise exception 'Roster capacity exceeded';exception when sqlstate 'PT503' then null;end;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000010',true);
 if jsonb_array_length(public.nearby_pilot_list('rider'))<>1 then raise exception 'Alternate rider assignment';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000012',true);
 if jsonb_array_length(public.nearby_pilot_list('outlet'))<>1 then raise exception 'Alternate hub assignment';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000006',true);
 result:=public.nearby_pilot_network('carrier')->'items'->0;
 if result->'dispatchPresence'->>'available'<>'true' or not (result->'ownerFleetIds' ? v::text) then raise exception 'Carrier scoped recommendation';end if;
 perform public.nearby_pilot_operation_advance('carrier',booking,0);
 if public.nearby_pilot_network_action('carrier','allocate',booking,'{}')->>'vehicleId'<>v::text then raise exception 'Alternative fleet not allocated';end if;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000011',true);
 if public.nearby_pilot_network('owner')->'fleet'->0->>'reservedKg'<>'2' then raise exception 'Fleet reserve not visible';end if;
end $$;
reset role;
rollback;
