-- All eight roles use one connected synthetic journey; transaction rolls back.
begin;
insert into auth.users(id,email) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'managed-ci-'||n||'@example.invalid' from generate_series(1,15) n;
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
insert into public.profiles(id) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(10,15) n;
insert into public.portal_access(user_id,role) values
 ('30000000-0000-4000-8000-000000000010','rider'),('30000000-0000-4000-8000-000000000011','owner'),('30000000-0000-4000-8000-000000000012','outlet'),('30000000-0000-4000-8000-000000000013','rider'),('30000000-0000-4000-8000-000000000014','owner'),('30000000-0000-4000-8000-000000000015','outlet');
insert into public.memberships(organization_id,user_id,role) select c.organization_id,p.user_id,p.role from nearby_private.connected_config c cross join public.portal_access p where p.user_id in ('30000000-0000-4000-8000-000000000010','30000000-0000-4000-8000-000000000011','30000000-0000-4000-8000-000000000012','30000000-0000-4000-8000-000000000013','30000000-0000-4000-8000-000000000014','30000000-0000-4000-8000-000000000015');
set local role authenticated;
do $$
declare a text:='30000000-0000-4000-8000-'; q jsonb; booking uuid; policy jsonb; before_amount bigint; provider uuid; direct_id uuid; batch jsonb; choices jsonb; input jsonb; ret jsonb; old_quote jsonb; item jsonb; result jsonb; v uuid; origin_v uuid; dest_v uuid; pin text; ref text; r jsonb;
 details jsonb:='{"weightKg":2,"description":"Synthetic sealed carton","handling":"standard","instructions":""}';
 roster jsonb:='[]'; n int; role_name text; area text;
begin
 for n in 10..15 loop
  role_name:=(array['rider','owner','outlet'])[(n-10)%3+1];area:=case when n<13 then 'abj-wuse' else 'lag-ikeja' end;
  roster:=roster||jsonb_build_array(jsonb_build_object('userId',a||lpad(n::text,12,'0'),'role',role_name,'areaId',area,'maxJobs',case when n<13 then 3 else 1 end));
 end loop;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_dispatch_update('administrator',0,true,roster);
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 r:=public.nearby_pilot_marketplace_action('transport_partner','apply','{"companyName":"Synthetic partner only"}');
 provider:=(r->'partners'->0->>'providerId')::uuid;
 if r->'partners'->0->>'state'<>'pending' then raise exception 'Partner application not pending';end if;
 begin perform public.nearby_pilot_marketplace_action('transport_partner','review',jsonb_build_object('providerId',provider,'expectedRevision',0,'state','approved'));raise exception 'Partner self approved';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_marketplace_action('administrator','review',jsonb_build_object('providerId',provider,'expectedRevision',0,'state','approved'));
 perform public.nearby_pilot_marketplace_action('administrator','rate',jsonb_build_object('providerId',provider,'expectedRevision',1,'originArea','abj-wuse','destinationArea','lag-ikeja','maxKg',10,'etaHours',24,'enabled',true,'components','{"pickup":50000,"originHub":20000,"linehaul":400000,"destinationHub":20000,"lastMile":50000,"platform":10000}'::jsonb));
 policy:='{"dispatchBase":50000,"dispatchKm":20000,"dispatchKg":1000,"hubHandling":50000,"storageNight":25000,"linehaulBase":100000,"linehaulKm":1000,"linehaulKg":1000,"platformFee":100000,"originNights":1,"destinationNights":1,"riderBps":6000,"ownerBps":2500,"carrierBps":1500,"hubs":{"FCT":"abj-jabi","Lagos State":"lag-ikeja"}}';
 if public.nearby_pilot_journey_settings('administrator')->>'revision'<>'0' then raise exception 'Unexpected active policy';end if;
 perform public.nearby_pilot_journey_publish('administrator',0,policy);
 begin perform public.nearby_pilot_journey_publish('administrator',0,policy);raise exception 'Stale policy accepted';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_journey_publish('administrator',1,policy||'{"ownerBps":100}'::jsonb);raise exception 'Invalid allocation accepted';exception when sqlstate 'PT400' then null;end;

 for n in 10..14 by 3 loop
  area:=case when n=10 then 'abj-wuse' else 'lag-ikeja' end;
  perform set_config('request.jwt.claim.sub',a||lpad(n::text,12,'0'),true);
  if n=10 then perform public.nearby_pilot_network_action('rider','rider_availability',null,jsonb_build_object('areaId',area,'available',true));end if;
  perform set_config('request.jwt.claim.sub',a||lpad((n+1)::text,12,'0'),true);
  result:=public.nearby_pilot_network_action('owner','register_vehicle',null,jsonb_build_object('label','Synthetic van','kind','van','areaId',area,'capacityKg',10));
  v:=(result->>'id')::uuid;
  perform public.nearby_pilot_network_action('owner','vehicle_readiness',null,jsonb_build_object('vehicleId',v,'state','passed','brakes',true,'tyres',true,'lights',true,'loadSecurity',true));
  perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',v,'available',true));
  if n=10 then origin_v:=v;else dest_v:=v;end if;
 end loop;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if public.nearby_pilot_price_preview('customer','abj-wuse','lag-ikeja','small',2,null)->>'serviceAvailability'<>'unavailable' then raise exception 'Missing destination duty not detected';end if;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','lag-ikeja','small',details);
 begin perform public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'destination-offline');raise exception 'Missing destination team booked';exception when sqlstate 'PT503' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 perform public.nearby_pilot_network_action('rider','rider_availability',null,'{"available":true,"areaId":"lag-ikeja"}');
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if public.nearby_pilot_price_preview('customer','abj-wuse','lag-ikeja','small',2,null)->>'serviceAvailability'<>'eligible' then raise exception 'Destination availability missing';end if;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','lag-ikeja','small',details);
 select value into item from jsonb_array_elements(q->'offers') where value->>'providerId'=provider::text;
 if item is null or item->>'source'<>'manual' or item->'components'->>'linehaul'<>'400000' or item->'components'->>'originStorage'<>'25000' or item->'components'->>'destinationStorage'<>'25000' then raise exception 'Partner journey itemization wrong';end if;
 before_amount:=(item->'amount'->>'minor')::bigint;
 if (select sum(value::bigint) from jsonb_each_text(item->'components'))<>before_amount then raise exception 'Quote not balanced';end if;
 begin perform public.nearby_pilot_journey_settings('customer');raise exception 'Customer read policy';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_journey_publish('administrator',1,policy||'{"platformFee":150000}'::jsonb);
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 result:=public.nearby_pilot_book('customer',(q->>'id')::uuid,provider,'destination-ready');
 booking:=(result->>'id')::uuid;ref:=result->>'tracking';
 if (result->'offer'->'amount'->>'minor')::bigint<>before_amount then raise exception 'Booking price was not frozen';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 if (select sum((value->>'quotedMinor')::bigint) from jsonb_array_elements(public.nearby_pilot_journey_earnings('administrator')) where value->>'tracking'=ref)<>before_amount then raise exception 'Ledger not balanced';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 r:=public.nearby_pilot_network('customer')->'items'->0;pin:=r->'network'->>'pin';
 if r->'network'->'transfer'->>'destinationArea'<>'lag-ikeja' or pin is null then raise exception 'Transfer projection missing';end if;
 if public.nearby_pilot_price_preview('customer','abj-wuse','lag-ikeja','small',2,null)->>'serviceAvailability'<>'unavailable' then raise exception 'Destination roster reservation ignored';end if;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','lag-ikeja','small',details);
 begin perform public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'destination-overbook');raise exception 'Destination overbooked';exception when sqlstate 'PT503' then null;end;
 perform public.nearby_pilot_operation_advance('customer',booking,0);
 perform set_config('request.jwt.claim.sub',a||'000000000014',true);
 if public.nearby_pilot_network('owner')->'fleet'->0->>'reservedKg'<>'2' then raise exception 'Destination vehicle reservation missing';end if;
 begin perform public.nearby_pilot_network_action('owner','vehicle_availability',null,jsonb_build_object('vehicleId',dest_v,'available',false));raise exception 'Reserved destination vehicle disabled';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000015',true);
 if jsonb_array_length(public.nearby_pilot_list('outlet'))<>0 then raise exception 'Premature destination visibility';end if;
 begin perform public.nearby_pilot_network_action('outlet','hub_receive',booking,jsonb_build_object('tracking',ref));raise exception 'Premature destination receipt';exception when sqlstate 'PT404' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000006',true);
 perform public.nearby_pilot_operation_advance('carrier',booking,0);
 if public.nearby_pilot_network_action('carrier','allocate',booking,'{}')->>'vehicleId'<>origin_v::text then raise exception 'Origin allocation missing';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000011',true);
 perform public.nearby_pilot_operation_advance('owner',booking,0);
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 begin perform public.nearby_pilot_operation_advance('transport_partner',booking,0);raise exception 'Unreferenced partner accepted';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'accept','TEST-ABC1');
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'accept','TEST-ABC1');
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 perform public.nearby_pilot_advance('rider',booking,'booked');
 perform set_config('request.jwt.claim.sub',a||'000000000012',true);
 perform public.nearby_pilot_network_action('outlet','hub_receive',booking,jsonb_build_object('tracking',ref));
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 begin perform public.nearby_pilot_operation_advance('transport_partner',booking,1);raise exception 'Linehaul bypassed origin release';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000012',true);
 perform public.nearby_pilot_network_action('outlet','hub_release',booking,'{}');
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 if jsonb_array_length(public.nearby_pilot_list('rider'))<>0 then raise exception 'Origin rider retained active assignment';end if;
 begin perform public.nearby_pilot_network_action('rider','deliver',booking,jsonb_build_object('pin',pin));raise exception 'Origin rider delivered';exception when sqlstate 'PT404' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 begin perform public.nearby_pilot_partner_progress('transport_partner',booking,'arrive',null);raise exception 'Arrival before departure';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'depart',null);
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'arrive',null);
 perform set_config('request.jwt.claim.sub',a||'000000000012',true);
 if jsonb_array_length(public.nearby_pilot_list('outlet'))<>0 then raise exception 'Origin outlet retained active assignment';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000015',true);
 if jsonb_array_length(public.nearby_pilot_list('outlet'))<>1 then raise exception 'Destination outlet not activated';end if;
 begin perform public.nearby_pilot_network_action('outlet','hub_release',booking,'{}');raise exception 'Destination release bypassed receipt';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_network_action('outlet','hub_receive',booking,'{"tracking":"WRONG"}');raise exception 'Wrong scan accepted';exception when sqlstate 'PT400' then null;end;
 perform public.nearby_pilot_network_action('outlet','hub_receive',booking,jsonb_build_object('tracking',ref));
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 if jsonb_array_length(public.nearby_pilot_list('rider'))<>0 then raise exception 'Destination rider prematurely activated';end if;
 perform public.nearby_pilot_network_action('rider','rider_availability',null,'{"available":false,"areaId":"lag-ikeja"}');
 perform set_config('request.jwt.claim.sub',a||'000000000015',true);
 begin perform public.nearby_pilot_network_action('outlet','hub_release',booking,'{}');raise exception 'Off-duty destination rider accepted';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 perform public.nearby_pilot_network_action('rider','rider_availability',null,'{"available":true,"areaId":"lag-ikeja"}');
 perform set_config('request.jwt.claim.sub',a||'000000000015',true);
 perform public.nearby_pilot_network_action('outlet','hub_release',booking,'{}');
 perform public.nearby_pilot_network_action('outlet','hub_release',booking,'{}');
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 if public.nearby_pilot_network_action('rider','deliver',booking,jsonb_build_object('pin',pin))->>'accepted'<>'true' then raise exception 'Last-mile delivery failed';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000014',true);
 if public.nearby_pilot_network('owner')->'fleet'->0->>'reservedKg'<>'0' then raise exception 'Destination reservation not released';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 r:=public.nearby_pilot_network('customer')->'items'->0;
 if r->>'status'<>'delivered' or r->'network'->'transfer'->>'releasedAt' is null or r->'network'->'transfer'->>'receivedAt' is null then raise exception 'Final transfer state missing';end if;
 if r->'network'->'financial'->'storage'->>'originActual'<>'0' or r->'network'->'financial'->'storage'->>'destinationActual'<>'0' or r->'network'->'financial'->'storage'->>'unusedMinor'<>'50000' or r->'network'->'financial'->'storage'->>'customerExtraMinor'<>'0' then raise exception 'Storage reconciliation wrong';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 if (select count(*) from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='pickup' and value->>'state'='eligible')<>1 then raise exception 'Origin rider lost earnings';end if;
 if exists(select 1 from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='lastMile') then raise exception 'Origin saw destination earnings';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 if (select count(*) from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='lastMile' and value->>'state'='eligible')<>1 then raise exception 'Destination rider earnings missing';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 begin perform public.nearby_pilot_network_action('administrator','settle',booking,'{}');raise exception 'Unreviewed storage settled';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_journey_review('administrator',booking);
 perform public.nearby_pilot_operation_advance('administrator',booking,0);
 perform public.nearby_pilot_network_action('administrator','settle',booking,'{}');
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 -- Pause the partner: previously valid quotes cannot book and new offers disappear.
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','lag-ikeja','small',details);
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_marketplace_action('administrator','review',jsonb_build_object('providerId',provider,'expectedRevision',2,'state','paused'));
 perform public.nearby_pilot_marketplace_action('administrator','hybrid','{"expectedRevision":0,"directEnabled":true,"maxKm":50,"maxKg":10}');
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 begin perform public.nearby_pilot_book('customer',(q->>'id')::uuid,provider,'paused-partner');raise exception 'Paused partner booked';exception when sqlstate 'PT400' then null;end;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small',details);
 if q->'offers'->0->'components'->>'originStorage'<>'0' or q->'offers'->0->'components'->>'linehaul'<>'0' or q->'offers'->0->'components'->>'lastMile'<>'0' then raise exception 'Direct route charged unused leg';end if;
 if q->'route'->'pricing'->>'routeMode'<>'direct_delivery' then raise exception 'Direct route not selected';end if;
 result:=public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'direct-local');
 direct_id:=(result->>'id')::uuid;
 select value into r from jsonb_array_elements(public.nearby_pilot_network('customer')->'items') where value->>'id'=direct_id::text;
 pin:=r->'network'->>'pin';
 perform public.nearby_pilot_operation_advance('customer',direct_id,0);
 perform set_config('request.jwt.claim.sub',a||'000000000006',true);
 perform public.nearby_pilot_operation_advance('carrier',direct_id,0);
 perform public.nearby_pilot_network_action('carrier','allocate',direct_id,'{}');
 perform set_config('request.jwt.claim.sub',a||'000000000011',true);
 perform public.nearby_pilot_operation_advance('owner',direct_id,0);
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 perform public.nearby_pilot_advance('rider',direct_id,'booked');
 begin perform public.nearby_pilot_network_action('rider','deliver',direct_id,jsonb_build_object('pin',pin));raise exception 'Direct delivery bypassed departure';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_network_action('rider','direct_depart',direct_id,'{}');
 if public.nearby_pilot_network_action('rider','deliver',direct_id,jsonb_build_object('pin',pin))->>'accepted'<>'true' then raise exception 'Direct delivery failed';end if;
 -- Atomic bulk booking, idempotency and direct-call guard.
 perform set_config('request.jwt.claim.sub',a||'000000000002',true);
 input:=jsonb_build_object('clientKey',gen_random_uuid(),'orders',jsonb_build_array(
 jsonb_build_object('orderRef','CI-ORDER-1','pickupId','abj-wuse','dropoffId','abj-garki','parcelType','small','parcelDetails',details),
 jsonb_build_object('orderRef','CI-ORDER-2','pickupId','abj-wuse','dropoffId','abj-garki','parcelType','small','parcelDetails',details)));
 batch:=public.nearby_pilot_merchant_batch_action('merchant','create',input);
 item:=batch->'items'->0;
 begin perform public.nearby_pilot_book('merchant',(item->'quote'->>'id')::uuid,(item->'quote'->'offers'->0->>'providerId')::uuid,'batch-'||(item->>'id'));raise exception 'Standalone batch quote booked';exception when sqlstate 'PT409' then null;end;
 select jsonb_object_agg(value->>'id',value->'quote'->'offers'->0->>'providerId') into choices from jsonb_array_elements(batch->'items');
 select jsonb_object_agg(value->>'id','{"name":"Synthetic Receiver","phone":"+2348000000000","alternatePhone":"","address":"Synthetic destination","instructions":""}'::jsonb) into input from jsonb_array_elements(batch->'items');
 begin perform public.nearby_pilot_merchant_batch_action('merchant','book',jsonb_build_object('batchId',batch->>'id','choices',choices));raise exception 'Missing recipients accepted';exception when sqlstate 'PT400' then null;end;
 begin perform public.nearby_pilot_merchant_batch_action('merchant','book',jsonb_build_object('batchId',batch->>'id','choices',choices||jsonb_build_object(batch->'items'->1->>'id','invalid'),'recipients',input));raise exception 'Invalid batch accepted';exception when sqlstate 'PT400' then null;end;
 if public.nearby_pilot_merchant_batches('merchant')->0->'items'->0->'booking' is distinct from 'null'::jsonb then raise exception 'Failed batch partially booked';end if;
 batch:=public.nearby_pilot_merchant_batch_action('merchant','book',jsonb_build_object('batchId',batch->>'id','choices',choices,'recipients',input));
 if batch->>'bookedAt' is null or jsonb_array_length(batch->'items')<>2 or batch->'items'->0->'booking'->>'id' is null then raise exception 'Batch booking missing';end if;
 if public.nearby_pilot_merchant_batch_action('merchant','book',jsonb_build_object('batchId',batch->>'id','choices',choices,'recipients',input)) is distinct from batch then raise exception 'Batch retry changed';end if;
 if batch::text like '%Synthetic Receiver%' or public.nearby_pilot_recipient('merchant',(batch->'items'->0->'booking'->>'id')::uuid)->'recipient'->>'name'<>'Synthetic Receiver' then raise exception 'Batch contact missing or leaked';end if;
 begin perform public.nearby_pilot_merchant_batch_action('merchant','book',jsonb_build_object('batchId',batch->>'id','choices',choices,'recipients',jsonb_set(input,array[batch->'items'->0->>'id','name'],'"Changed Receiver"')));raise exception 'Changed batch contact accepted';exception when sqlstate 'PT409' then null;end;

 -- Return requests are scoped and cannot be booked before approval.
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 ret:=public.nearby_pilot_return_action('customer','request',jsonb_build_object('bookingId',direct_id,'reason','Synthetic return request'));
 begin perform public.nearby_pilot_return_action('customer','quote',jsonb_build_object('returnId',ret->>'id'));raise exception 'Unapproved return quote';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_return_action('administrator','review',jsonb_build_object('returnId',ret->>'id','state','approved'));
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 old_quote:=public.nearby_pilot_return_action('customer','quote',jsonb_build_object('returnId',ret->>'id'));
 q:=public.nearby_pilot_return_action('customer','quote',jsonb_build_object('returnId',ret->>'id'));
 if q->'route'->'pickup'->>'id'<>'abj-garki' or q->'route'->'dropoff'->>'id'<>'abj-wuse' then raise exception 'Return route not reversed';end if;
 begin perform public.nearby_pilot_book('customer',(old_quote->>'id')::uuid,(old_quote->'offers'->0->>'providerId')::uuid,'stale-return');raise exception 'Superseded return quote booked';exception when sqlstate 'PT409' then null;end;
 result:=public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'confirmed-return');
 if public.nearby_pilot_returns('customer')->0->>'returnBookingId' is distinct from result->>'id' then raise exception 'Return booking not linked';end if;
 if has_table_privilege(current_user,'nearby_private.merchant_orders','SELECT') or has_table_privilege(current_user,'nearby_private.partner_rates','SELECT') then raise exception 'Private marketplace access';end if;
 if has_table_privilege(current_user,'nearby_private.interstate_transfers','SELECT') then raise exception 'Direct private transfer access';end if;
end $$;
reset role;
-- Simulate recorded historical timestamps only in this rolled-back test database:
-- two Lagos midnights crossed, one planned. No customer surcharge.
do $$ declare id uuid; s jsonb;begin
 select booking_id into strict id from nearby_private.partner_trips;
 update nearby_private.network_jobs set hub_received_at='2026-01-01 22:00:00+01',hub_released_at='2026-01-03 01:00:00+01' where booking_id=id;
 s:=nearby_private.journey_storage(id);
 if s->>'originActual'<>'2' or s->>'overstayMinor'<>'25000' or s->>'customerExtraMinor'<>'0' then raise exception 'Actual overnight calculation wrong';end if;
end $$;
rollback;
