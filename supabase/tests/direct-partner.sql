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
update nearby_private.payment_config set mode='test',payouts_enabled=true where singleton;
create function public.nearby_ci_confirm(p_ref text,p_amount bigint) returns jsonb language sql security definer set search_path='' as $$ select public.nearby_payment_confirm(p_ref,'123456',p_amount,'NGN','test',100) $$;
revoke all on function public.nearby_ci_confirm(text,bigint) from public;
grant execute on function public.nearby_ci_confirm(text,bigint) to authenticated;
set local role authenticated;
do $$
declare a text:='30000000-0000-4000-8000-'; q jsonb; booking uuid; policy jsonb; before_amount bigint; revision bigint; provider uuid; direct_id uuid; batch jsonb; choices jsonb; input jsonb; ret jsonb; old_quote jsonb; item jsonb; result jsonb; v uuid; origin_v uuid; dest_v uuid; pin text; ref text; r jsonb;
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
 perform public.nearby_pilot_marketplace_action('administrator','rate',jsonb_build_object('providerId',provider,'expectedRevision',1,'originArea','abj-wuse','destinationArea','lag-ikeja','maxKg',10,'etaHours',24,'enabled',true,'directOriginArea','abj-jabi','components','{"pickup":50000,"originHub":20000,"linehaul":400000,"destinationHub":20000,"lastMile":50000,"platform":10000}'::jsonb));
 policy:='{"dispatchBase":50000,"dispatchKm":20000,"dispatchKg":1000,"hubHandling":50000,"storageNight":25000,"linehaulBase":100000,"linehaulKm":1000,"linehaulKg":1000,"platformFee":100000,"originNights":1,"destinationNights":1,"riderBps":6000,"ownerBps":2500,"carrierBps":1500,"hubs":{"FCT":"abj-jabi","Lagos State":"lag-ikeja"}}';
 if public.nearby_pilot_journey_settings('administrator')->>'revision'<>'0' then raise exception 'Unexpected active policy';end if;
 revision:=(public.nearby_pilot_journey_publish('administrator',0,policy)->>'revision')::bigint;
 begin revision:=(public.nearby_pilot_journey_publish('administrator',0,policy)->>'revision')::bigint;raise exception 'Stale policy accepted';exception when sqlstate 'PT409' then null;end;
 begin perform public.nearby_pilot_journey_publish('administrator',revision,policy||'{"ownerBps":100}'::jsonb);raise exception 'Invalid allocation accepted';exception when sqlstate 'PT400' then null;end;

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
 if item is null or item->>'routeMode'<>'direct_partner' or item->>'source'<>'manual' or item->'components'->>'linehaul'<>'400000' or item->'components'->>'originStorage'<>'0' or item->'components'->>'destinationStorage'<>'25000' then raise exception 'Partner journey itemization wrong';end if;
 before_amount:=(item->'amount'->>'minor')::bigint;
 if (select sum(value::bigint) from jsonb_each_text(item->'components'))<>before_amount then raise exception 'Quote not balanced';end if;
 begin perform public.nearby_pilot_journey_settings('customer');raise exception 'Customer read policy';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_journey_publish('administrator',revision,policy||'{"platformFee":150000}'::jsonb);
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
 begin perform public.nearby_pilot_advance('rider',booking,'booked');raise exception 'Unpaid pickup accepted';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if public.nearby_pilot_payment_prepare('customer',booking)->>'paid'<>'false' then raise exception 'Unverified payment';end if;
 if has_function_privilege('authenticated','public.nearby_payment_confirm(text,text,bigint,text,text,bigint)','EXECUTE') then raise exception 'Client may confirm payment';end if;
 begin perform public.nearby_ci_confirm('nearby-'||booking::text,before_amount+1);raise exception 'Incorrect amount accepted';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_ci_confirm('nearby-'||booking::text,before_amount);
 perform public.nearby_ci_confirm('nearby-'||booking::text,before_amount);
 if public.nearby_pilot_payment_prepare('customer',booking)->>'paid'<>'true' then raise exception 'Collection not verified';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 perform public.nearby_pilot_advance('rider',booking,'booked');
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 begin perform public.nearby_pilot_partner_progress('transport_partner',booking,'receive',ref);raise exception 'Partner received before rider handoff';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 begin perform public.nearby_pilot_network_action('rider','partner_handoff',booking,'{"tracking":"WRONG"}');raise exception 'Incorrect handoff scan accepted';exception when sqlstate 'PT400' then null;end;
 perform public.nearby_pilot_network_action('rider','partner_handoff',booking,jsonb_build_object('tracking',ref));
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'receive',ref);
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'depart',null);
 perform public.nearby_pilot_partner_progress('transport_partner',booking,'arrive',null);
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
 if r->'network'->'financial'->'storage'->>'originActual'<>'0' or r->'network'->'financial'->'storage'->>'destinationActual'<>'0' or r->'network'->'financial'->'storage'->>'unusedMinor'<>'25000' or r->'network'->'financial'->'storage'->>'customerExtraMinor'<>'0' then raise exception 'Storage reconciliation wrong';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000010',true);
 if (select count(*) from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='pickup' and value->>'state'='eligible')<>1 then raise exception 'Origin rider lost earnings';end if;
 if exists(select 1 from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='lastMile') then raise exception 'Origin saw destination earnings';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000013',true);
 if (select count(*) from jsonb_array_elements(public.nearby_pilot_journey_earnings('rider')) where value->>'component'='lastMile' and value->>'state'='eligible')<>1 then raise exception 'Destination rider earnings missing';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 begin perform public.nearby_pilot_network_action('administrator','settle',booking,'{}');raise exception 'Unreviewed storage settled';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_journey_review('administrator',booking);
 perform public.nearby_pilot_operation_advance('administrator',booking,0);
 begin perform public.nearby_pilot_network_action('administrator','settle',booking,'{}');raise exception 'Storage variance payout accepted';exception when sqlstate 'PT409' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if r->'network'->>'hubReceivedAt' is not null or r->'network'->>'hubReleasedAt' is not null then raise exception 'Fake origin hub custody';end if;
end $$;
reset role;
-- Simulate an actual overnight in this disposable fixture, then verify queue
-- generation, unique provider reference, and service-only claiming.
update nearby_private.interstate_transfers t set received_at=t.released_at-interval '1 day',arrived_at=t.released_at-interval '1 day' where booking_id in (select booking_id from nearby_private.payment_intents);
insert into nearby_private.payment_recipients(actor_id,role,mode,recipient_code,active)
 select distinct actor_id,role,'test','RCP_fixture_'||replace(actor_id::text,'-',''),true from nearby_private.journey_entitlements where role<>'platform' and booking_id in (select booking_id from nearby_private.payment_intents);
do $$
declare b uuid; p jsonb; ref text; n bigint;
begin
 select booking_id into strict b from nearby_private.payment_intents;
 perform set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
 perform public.nearby_pilot_network_action('administrator','settle',b,'{}');
 select count(*) into n from nearby_private.payment_payouts where booking_id=b;
 if n<5 then raise exception 'Payout queue incomplete';end if;
 perform public.nearby_pilot_network_action('administrator','settle',b,'{}');
 if (select count(*) from nearby_private.payment_payouts where booking_id=b)<>n then raise exception 'Duplicate payout queue';end if;
 if has_function_privilege('authenticated','public.nearby_payment_claim(text)','EXECUTE') then raise exception 'Customer can claim payouts';end if;
 p:=public.nearby_payment_claim('test');ref:=p->>'reference';
 if p->>'initialize'<>'true' or ref is null then raise exception 'No payout claim';end if;
 if public.nearby_payment_transfer_result(ref,'9182',(p->>'amountMinor')::bigint,p->>'recipient','test','success')->>'state'<>'success' then raise exception 'Verify transfer failed';end if;
 if public.nearby_payment_transfer_result(ref,'9182',(p->>'amountMinor')::bigint,p->>'recipient','test','success')->>'state'<>'success' then raise exception 'Idempotent transfer failed';end if;
end $$;
rollback;
