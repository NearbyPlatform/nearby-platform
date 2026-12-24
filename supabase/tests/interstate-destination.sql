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
declare a text:='30000000-0000-4000-8000-'; q jsonb; booking uuid; result jsonb; v uuid; origin_v uuid; dest_v uuid; pin text; ref text; r jsonb;
 details jsonb:='{"weightKg":2,"description":"Synthetic sealed carton","handling":"standard","instructions":""}';
 roster jsonb:='[]'; n int; role_name text; area text;
begin
 for n in 10..15 loop
  role_name:=(array['rider','owner','outlet'])[(n-10)%3+1];area:=case when n<13 then 'abj-wuse' else 'lag-ikeja' end;
  roster:=roster||jsonb_build_array(jsonb_build_object('userId',a||lpad(n::text,12,'0'),'role',role_name,'areaId',area,'maxJobs',case when n<13 then 3 else 1 end));
 end loop;
 perform set_config('request.jwt.claim.sub',a||'000000000008',true);
 perform public.nearby_pilot_dispatch_update('administrator',0,true,roster);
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
 result:=public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'destination-ready');
 booking:=(result->>'id')::uuid;ref:=result->>'tracking';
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
 perform public.nearby_pilot_operation_advance('transport_partner',booking,0);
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
 perform public.nearby_pilot_operation_advance('transport_partner',booking,1);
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
 if has_table_privilege(current_user,'nearby_private.interstate_transfers','SELECT') then raise exception 'Direct private transfer access';end if;
end $$;
reset role;
rollback;
