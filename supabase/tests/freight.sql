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
set local role authenticated;
do $$
declare a text:='30000000-0000-4000-8000-'; p uuid; r uuid; r2 uuid; q uuid; x jsonb; data jsonb; request jsonb;
begin
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if jsonb_array_length(public.nearby_pilot_freight('customer')->'rates')<>0 then raise exception 'Seeded false freight rates';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 x:=public.nearby_pilot_marketplace_action('transport_partner','apply','{"companyName":"Synthetic freight partner"}');
 p:=(x->'partners'->0->>'providerId')::uuid;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_marketplace_action('administrator','review',jsonb_build_object('providerId',p,'expectedRevision',0,'state','approved'));
 data:=jsonb_build_object('providerId',p,'mode','international_air','originCountry','NG','destinationCountry','GB','originCity','Abuja','destinationCity','London','originTerminal','Synthetic Abuja terminal','destinationTerminal','Synthetic London terminal','maxGrams',50000,'divisor',5000,'etaHours',72,'fees','{"pickup":50000,"originHandling":50000,"freightBase":100000,"perKg":200000,"destinationHandling":50000,"lastMile":50000,"brokerage":100000,"platform":50000}'::jsonb);
 x:=public.nearby_pilot_freight_action('administrator','publish',data);
 r:=(x->'rates'->0->>'id')::uuid;
 x:=public.nearby_pilot_freight_action('administrator','publish',data||'{"mode":"sea","divisor":1000000,"etaHours":720}'::jsonb);
 select (v->>'id')::uuid into r2 from jsonb_array_elements(x->'rates') v where v->>'mode'='sea';
 if r is null or r2 is null then raise exception 'Rate missing';end if;
 if public.nearby_pilot_launch_readiness('administrator')->'commercial'->>'freightRates'<>'2' or public.nearby_pilot_launch_readiness('administrator')->'commercial'->>'approvedPartners'<>'1' then raise exception 'Commissioning freight facts stale';end if;
 begin perform public.nearby_pilot_freight_action('administrator','publish',data||'{"mode":"domestic_air"}'::jsonb);raise exception 'Invalid international domestic classification';exception when sqlstate 'PT400' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 begin perform public.nearby_pilot_freight_action('customer','publish',data);raise exception 'Customer published tariff';exception when sqlstate 'PT403' then null;end;
 request:=jsonb_build_object('rateId',r,'grams',2000,'lengthCm',50,'widthCm',40,'heightCm',30,'declaredMinor',1000000,'contents','Synthetic apparel','nonRestricted',true);
 x:=public.nearby_pilot_freight_action('customer','quote',request);
 if jsonb_array_length(x->'offers')<>2 then raise exception 'Multimodal comparison failed: %',x;end if;
 select v into x from jsonb_array_elements(x->'offers') v where v->'rate'->>'mode'='international_air';
 q:=(x->>'id')::uuid;
 if (x->'parcel'->>'chargeableGrams')::integer<>12000 or (x->>'amountMinor')::bigint<>2850000 or x->>'payable'<>'false' then raise exception 'Incorrect freight price: %',x;end if;
 if (select sum(value::bigint) from jsonb_each_text(x->'rate'->'components'))<>(x->>'amountMinor')::bigint then raise exception 'Unbalanced components';end if;
 begin perform public.nearby_pilot_freight_action('customer','quote',request||'{"nonRestricted":false}');raise exception 'Restricted declaration bypass';exception when sqlstate 'PT400' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 if jsonb_array_length(public.nearby_pilot_freight('transport_partner')->'requests')<>0 then raise exception 'Unsubmitted quote leaked';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000002',true);
 begin perform public.nearby_pilot_freight_action('merchant','request',jsonb_build_object('quoteId',q));raise exception 'Other customer submitted quote';exception when sqlstate 'PT404' then null;end;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 begin perform public.nearby_pilot_freight_action('customer','request',jsonb_build_object('quoteId',q));raise exception 'Missing contact accepted';exception when sqlstate 'PT400' then null;end;
 x:=public.nearby_pilot_freight_action('customer','request',jsonb_build_object('quoteId',q,'recipient','{"name":"Synthetic Receiver","phone":"+2348000000000","alternatePhone":"","address":"Synthetic destination","instructions":""}'::jsonb));
 if x->>'status'<>'requested' then raise exception 'Request failed';end if;
 perform public.nearby_pilot_freight_action('customer','request',jsonb_build_object('quoteId',q,'recipient','{"name":"Synthetic Receiver","phone":"+2348000000000","alternatePhone":"","address":"Synthetic destination","instructions":""}'::jsonb));
 if x::text like '%Synthetic Receiver%' or public.nearby_pilot_freight_action('customer','recipient',jsonb_build_object('quoteId',q))->'recipient'->>'name'<>'Synthetic Receiver' then raise exception 'Freight contact missing or leaked';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 if jsonb_array_length(public.nearby_pilot_freight('transport_partner')->'requests')<>1 then raise exception 'Partner request unavailable';end if;
 if public.nearby_pilot_freight_action('transport_partner','recipient',jsonb_build_object('quoteId',q))->'recipient'->>'name'<>'Synthetic Receiver' then raise exception 'Assigned contact missing';end if;
 x:=public.nearby_pilot_freight_action('transport_partner','review',jsonb_build_object('quoteId',q,'note','Synthetic review; carrier capacity not confirmed.'));
 if x->>'status'<>'reviewed' then raise exception 'Review failed';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 if public.nearby_pilot_freight('customer')->'requests'->0->>'status'<>'reviewed' then raise exception 'Sender review missing';end if;
 x:=public.nearby_pilot_freight_action('customer','cancel',jsonb_build_object('quoteId',q));
 if x->>'status'<>'cancelled' then raise exception 'Cancel failed';end if;
 perform set_config('request.jwt.claim.sub',a||'000000000007',true);
 begin perform public.nearby_pilot_freight_action('transport_partner','recipient',jsonb_build_object('quoteId',q));raise exception 'Cancelled contact leaked';exception when sqlstate 'PT404' then null;end;

 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_freight_action('administrator','pause',jsonb_build_object('rateId',r));
 perform set_config('request.jwt.claim.sub',a||'000000000001',true);
 begin perform public.nearby_pilot_freight_action('customer','quote',request);raise exception 'Paused rate quoted';exception when sqlstate 'PT409' then null;end;
end $$;
reset role;
do $$ begin if has_function_privilege('anon','public.nearby_pilot_freight(text)','execute') or has_table_privilege('authenticated','nearby_private.freight_quotes','select') then raise exception 'Freight privilege leak';end if;end $$;
rollback;
