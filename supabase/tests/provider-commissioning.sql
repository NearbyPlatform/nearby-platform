-- Rollback-only commissioning tests: no real identities, point publications or funds.
begin;
insert into auth.users(id,email) select ('79000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'commission-ci-'||n||'@example.invalid' from generate_series(1,8) n;
select nearby_private.provision_pilot(jsonb_build_object(
 'customer','79000000-0000-4000-8000-000000000001','merchant','79000000-0000-4000-8000-000000000002',
 'rider','79000000-0000-4000-8000-000000000003','owner','79000000-0000-4000-8000-000000000004',
 'outlet','79000000-0000-4000-8000-000000000005','carrier','79000000-0000-4000-8000-000000000006',
 'transport_partner','79000000-0000-4000-8000-000000000007','administrator','79000000-0000-4000-8000-000000000008'));
select nearby_private.provision_connected_operations(jsonb_build_object('owner','79000000-0000-4000-8000-000000000004','carrier','79000000-0000-4000-8000-000000000006','transport_partner','79000000-0000-4000-8000-000000000007','administrator','79000000-0000-4000-8000-000000000008'));
update nearby_private.connected_config set enroll_new=true where singleton;
update nearby_private.network_config set enabled=true where singleton;
insert into nearby_private.dispatch_pool_members(user_id,role,area_id,max_jobs) values('79000000-0000-4000-8000-000000000003','rider','enu-independence',1);
insert into nearby_private.network_riders(user_id,area_id,available) values('79000000-0000-4000-8000-000000000003','enu-independence',true);
set local role authenticated;
do $$
declare result jsonb; point_id uuid; ref uuid:='79000000-0000-4000-8000-000000000099'; rider uuid:='79000000-0000-4000-8000-000000000003'; outlet uuid:='79000000-0000-4000-8000-000000000005'; 
begin
 perform set_config('request.jwt.claim.sub','79000000-0000-4000-8000-000000000001',true);
 begin perform public.nearby_pilot_workforce_review_list('customer');raise exception 'customer accessed workforce';exception when sqlstate 'PT403' then null;end;
 begin perform public.nearby_pilot_walking_preflight('customer','enu-independence','enu-newhaven',2,'small');raise exception 'customer accessed workforce counts';exception when sqlstate 'PT403' then null;end;
 perform set_config('request.jwt.claim.sub',outlet::text,true);
 result:=public.nearby_pilot_point_action('outlet','submit','{"expectedRevision":0,"label":"Synthetic business","kind":"point","businessAddress":"Fictional business road","hours":"Test hours","areaId":"enu-independence","maxKg":5,"slots":12,"consent":true}');
 point_id:=(result->'items'->0->>'id')::uuid;
 if result->'items'->0->>'state'<>'pending' then raise exception 'point not pending';end if;
 if jsonb_array_length(public.nearby_pilot_point_directory()->'items')<>0 then raise exception 'unapproved point published';end if;
 perform set_config('request.jwt.claim.sub','79000000-0000-4000-8000-000000000008',true);
 begin perform public.nearby_pilot_point_action('administrator','approve',jsonb_build_object('expectedRevision',1,'id',point_id,'attested',true));raise exception 'unverified site approved';exception when sqlstate 'PT409' then null;end;
 perform public.nearby_pilot_workforce_review('administrator',outlet,'outlet','approved',ref,30,0,true,'point');
 perform public.nearby_pilot_workforce_review('administrator',rider,'rider','approved',ref,30,0,true,'walk');
 begin perform public.nearby_pilot_workforce_review('administrator',rider,'rider','approved',ref,30,0,true,'walk');raise exception 'stale review accepted';exception when sqlstate 'PT409' then null;end;
 result:=public.nearby_pilot_point_action('administrator','approve',jsonb_build_object('expectedRevision',1,'id',point_id,'attested',true));
 if result->'items'->0->>'state'<>'approved' then raise exception 'point not reviewed';end if;
 result:=public.nearby_pilot_point_directory();
 if jsonb_array_length(result->'items')<>1 or result->>'bookingEnabled'<>'false' or result->'items'->0?'operatorId' or result->'items'->0?'slots' then raise exception 'incorrect public projection';end if;
 result:=public.nearby_pilot_walking_preflight('administrator','enu-independence','enu-newhaven',2,'small');
 if result->>'withinLimits'<>'true' or result->>'eligibleRiders'<>'1' or result->>'bookingEnabled'<>'false' or result->>'capacityReserved'<>'false' then raise exception 'incorrect walking preflight: %',result;end if;
 result:=public.nearby_pilot_walking_preflight('administrator','enu-independence','enu-newhaven',4,'small');
 if result->>'withinLimits'<>'false' or result->>'eligibleRiders'<>'0' then raise exception 'overweight walking parcel';end if;
 perform set_config('request.jwt.claim.sub',outlet::text,true);
 result:=public.nearby_pilot_workforce_review_list('outlet');
 if jsonb_array_length(result->'items')<>1 or result->'items'->0->>'email' is not null then raise exception 'workforce self-scope failed';end if;
 perform public.nearby_pilot_point_action('outlet','withdraw','{"expectedRevision":2}');
 if jsonb_array_length(public.nearby_pilot_point_directory()->'items')<>0 then raise exception 'withdrawal not reflected';end if;
end $$;
reset role;
do $$ begin
 if exists(select 1 from nearby_private.dispatch_candidates('enu-independence',2,'rider') where candidate_id='79000000-0000-4000-8000-000000000003') then raise exception 'walking rider admitted into motor pool';end if;
 if (select count(*) from nearby_private.workforce_review_audit where user_id in('79000000-0000-4000-8000-000000000003','79000000-0000-4000-8000-000000000005'))<>2 then raise exception 'missing audit';end if;
end $$;
rollback;
