begin;
insert into auth.users(id,email)
select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'connected-ci-'||n||'@example.invalid' from generate_series(1,10) n;
select nearby_private.provision_pilot(jsonb_build_object(
 'customer','20000000-0000-4000-8000-000000000001','merchant','20000000-0000-4000-8000-000000000002',
 'rider','20000000-0000-4000-8000-000000000003','owner','20000000-0000-4000-8000-000000000004',
 'outlet','20000000-0000-4000-8000-000000000005','carrier','20000000-0000-4000-8000-000000000006',
 'transport_partner','20000000-0000-4000-8000-000000000007','administrator','20000000-0000-4000-8000-000000000008'));
select nearby_private.provision_connected_operations(jsonb_build_object(
 'owner','20000000-0000-4000-8000-000000000004','carrier','20000000-0000-4000-8000-000000000006',
 'transport_partner','20000000-0000-4000-8000-000000000007','administrator','20000000-0000-4000-8000-000000000008'));
insert into public.profiles(id) values('20000000-0000-4000-8000-000000000009'),('20000000-0000-4000-8000-000000000010');
insert into public.portal_access(user_id,role) values('20000000-0000-4000-8000-000000000009','rider'),('20000000-0000-4000-8000-000000000010','customer');
update nearby_private.connected_config set enroll_new=true where singleton;
update nearby_private.onboarding_config set enabled=true where singleton;
set local role anon;
do $$begin
 if public.nearby_pilot_request_provider_access('rider','walker@example.invalid',true,'walk')->>'accepted'<>'true' then raise exception 'Provider intake failed';end if;
 perform public.nearby_pilot_request_provider_access('rider','walker@example.invalid',true,'independent');
 begin perform public.nearby_pilot_request_provider_access('rider','walker@example.invalid',true,'fleet');raise exception 'Wrong programme accepted';exception when sqlstate 'PT400' then null;end;
end$$;
reset role;
do $$begin
 if (select provider_track from nearby_private.onboarding_requests where email='walker@example.invalid')<>'walk' then raise exception 'Programme overwritten';end if;
 if not nearby_private.dispatch_eligible('20000000-0000-4000-8000-000000000003','rider') then raise exception 'Legacy pilot changed';end if;
end$$;
update nearby_private.workforce_verification_config set enforce=true;
do $$begin
 if nearby_private.dispatch_eligible('20000000-0000-4000-8000-000000000003','rider') then raise exception 'Unverified dispatch eligible';end if;
end$$;
insert into nearby_private.workforce_verification(user_id,portal_role,outcome,verification_reference,reviewed_by,expires_at) values ('20000000-0000-4000-8000-000000000003','rider','approved',gen_random_uuid(),'20000000-0000-4000-8000-000000000008',now()+interval '1 day');
do $$begin
 if not nearby_private.dispatch_eligible('20000000-0000-4000-8000-000000000003','rider') then raise exception 'Approved dispatch ineligible';end if;
end$$;
update nearby_private.workforce_verification set outcome='suspended';
do $$begin
 if nearby_private.dispatch_eligible('20000000-0000-4000-8000-000000000003','rider') then raise exception 'Suspended dispatch eligible';end if;
end$$;
update nearby_private.workforce_verification_config set enforce=false;

set local role anon;
do $$begin
 if has_function_privilege(current_user,'public.nearby_pilot_recipient(text,uuid)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_book_recipient(text,uuid,uuid,text,jsonb)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_parcel_photo(text,uuid)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_quote_details(text,text,text,text,jsonb)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_operations(text)','EXECUTE') or has_function_privilege(current_user,'public.nearby_pilot_operation_advance(text,uuid,integer)','EXECUTE') then raise exception 'Anonymous operations access'; end if;
end$$;
do $$declare v jsonb; begin
 v:=public.nearby_pilot_guest_estimate('abj-wuse','lag-ikeja','small',2.5);
 if v->>'type'<>'interstate' or (v->>'minMinor')::bigint<=0 or (v->>'maxMinor')::bigint<(v->>'minMinor')::bigint
 or (select count(*) from jsonb_object_keys(v))<>7 or v?'offers' or v?'serviceAvailability' then raise exception 'Guest estimate invalid or private metadata leaked';end if;
 if jsonb_array_length(v->'options')<1 or exists(select 1 from jsonb_array_elements(v->'options') o where
   (select count(*) from jsonb_object_keys(o))<>2 or not(o?'amountMinor' and o?'charges') or
   (select sum(value::bigint) from jsonb_each_text(o->'charges'))<>(o->>'amountMinor')::bigint
   or (o->>'amountMinor')::bigint not between (v->>'minMinor')::bigint and (v->>'maxMinor')::bigint
   or exists(select 1 from jsonb_object_keys(o->'charges') k where k not in ('base','route','parcel','pickup','originHub','originStorage','linehaul','destinationHub','destinationStorage','lastMile','platform')))
 then raise exception 'Guest price options leaked metadata or failed reconciliation';end if;
 v:=public.nearby_pilot_guest_estimate('abj-wuse','abj-garki','small',1);
 if v->>'type'<>'local' then raise exception 'Local guest classification';end if;
 begin perform public.nearby_pilot_guest_estimate('abj-wuse','abj-wuse','small',1);raise exception 'Same area accepted';exception when sqlstate 'PT400' then null;end;
 begin perform public.nearby_pilot_guest_estimate('abj-wuse','lag-ikeja','small',99);raise exception 'Invalid guest weight accepted';exception when sqlstate 'PT400' then null;end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $$declare q jsonb; b jsonb; contact jsonb:='{"name":"Test Receiver","phone":"+2348000000000","alternatePhone":"","address":"Fictional depot","instructions":""}'; begin
 if has_table_privilege(current_user,'nearby_private.booking_recipients','SELECT') then raise exception 'Private recipient read'; end if;
 if has_table_privilege(current_user,'nearby_private.connected_tasks','SELECT') or has_table_privilege(current_user,'nearby_private.connected_events','INSERT') then raise exception 'Private coordination access'; end if;
 q:=public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":"data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAsICAoIBwsKCQoNDAsNERwSEQ8PESIZGhQcKSQrKigkJyctMkA3LTA9MCcnOEw5PUNFSElIKzZPVU5GVEBHSEX/2wBDAQwNDREPESESEiFFLicuRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUX/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDUooor5Q+pP//Z"}'::jsonb);
 begin perform public.nearby_pilot_book_recipient('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'connected-local','{}');raise exception 'Invalid contact accepted';exception when sqlstate 'PT400' then null;end;
 b:=public.nearby_pilot_book_recipient('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'connected-local',contact);
 if b::text like '%Test Receiver%' or public.nearby_pilot_recipient('customer',(b->>'id')::uuid)->'recipient' is distinct from contact then raise exception 'Private recipient projection';end if;
 begin perform public.nearby_pilot_book_recipient('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'connected-local',contact||'{"name":"Changed Receiver"}'::jsonb);raise exception 'Changed recipient replay accepted';exception when sqlstate 'PT409' then null;end;
 if b<>public.nearby_pilot_book('customer',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'connected-local') then raise exception 'Booking retry'; end if;
 if b->'route'->'parcelDetails'->>'weightKg'<>'1.25' or b->'route'->'parcelDetails'->>'hasPhoto'<>'true' or b::text like '%data:image/%' then raise exception 'Parcel metadata or bulk photo leak'; end if;
 if public.nearby_pilot_parcel_photo('customer',(b->>'id')::uuid)->>'photo' is null then raise exception 'Sender photo missing'; end if;
 begin perform public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small','{}');raise exception 'Missing parcel allowed'; exception when sqlstate 'PT400' then null; end;
 begin perform public.nearby_pilot_quote_details('customer','abj-wuse','abj-garki','small','{"weightKg":80,"description":"test","handling":"standard","instructions":""}');raise exception 'Invalid weight allowed'; exception when sqlstate 'PT400' then null; end;
 if has_function_privilege(current_user,'public.nearby_pilot_quote(text,text,text,text)','EXECUTE') then raise exception 'Legacy quote bypass'; end if;
 perform set_config('nearby.test.local',b->>'id',true);
 declare link jsonb; begin
 link:=public.nearby_pilot_receiver_share('customer',(b->>'id')::uuid,'create');
 if link->>'token' !~ '^[0-9a-f]{64}$' then raise exception 'Bad share token';end if;
 perform set_config('nearby.test.receiver_link',link->>'token',true);
 if public.nearby_pilot_receiver_status(link->>'token')->>'status'<>'booked' then raise exception 'Receiver status missing';end if;
 end;

 if jsonb_array_length(public.nearby_pilot_operations('customer')->'items'->0->'tasks')<>4 then raise exception 'Local tasks'; end if;
 perform public.nearby_pilot_operation_advance('customer',(b->>'id')::uuid,0);
 begin perform public.nearby_pilot_operations('administrator'); raise exception 'Role escalation'; exception when sqlstate 'PT403' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
do $$declare q jsonb; b jsonb; begin
 if jsonb_array_length(public.nearby_pilot_operations('merchant')->'items')<>0 then raise exception 'Merchant isolation'; end if;
 q:=public.nearby_pilot_quote_details('merchant','abj-wuse','lag-ikeja','small','{"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null}'::jsonb);
 b:=public.nearby_pilot_book('merchant',(q->>'id')::uuid,(q->'offers'->0->>'providerId')::uuid,'connected-interstate');
 perform set_config('nearby.test.interstate',b->>'id',true);
 if jsonb_array_length(public.nearby_pilot_operations('merchant')->'items'->0->'tasks')<>5 then raise exception 'Interstate tasks'; end if;
 perform public.nearby_pilot_operation_advance('merchant',(b->>'id')::uuid,0);
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',true);
do $$begin
 begin perform public.nearby_pilot_recipient('rider',current_setting('nearby.test.local')::uuid);raise exception 'Unassigned recipient leak';exception when sqlstate 'PT404' then null;end;
 if jsonb_array_length(public.nearby_pilot_operations('rider')->'items')<>0 then raise exception 'Unassigned rider data leak'; end if;
 begin perform public.nearby_pilot_parcel_photo('rider',current_setting('nearby.test.local')::uuid);raise exception 'Unassigned photo leak'; exception when sqlstate 'PT404' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000010',true);
do $$begin
 begin perform public.nearby_pilot_recipient('customer',current_setting('nearby.test.local')::uuid);raise exception 'Unrelated recipient leak';exception when sqlstate 'PT404' then null;end;
 begin perform public.nearby_pilot_receiver_share('customer',current_setting('nearby.test.local')::uuid,'create');raise exception 'Unrelated sender link creation';exception when sqlstate 'PT404' then null;end;

 if jsonb_array_length(public.nearby_pilot_operations('customer')->'items')<>0 then raise exception 'Other customer data leak'; end if;
 begin perform public.nearby_pilot_parcel_photo('customer',current_setting('nearby.test.local')::uuid);raise exception 'Other sender photo leak'; exception when sqlstate 'PT404' then null; end;
 begin perform public.nearby_pilot_operation_advance('customer',current_setting('nearby.test.local')::uuid,0); raise exception 'Other customer advanced'; exception when sqlstate 'PT404' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
do $$begin
 if jsonb_array_length(public.nearby_pilot_operations('rider')->'items')<>2 then raise exception 'Assigned rider missing'; end if;
 if public.nearby_pilot_recipient('rider',current_setting('nearby.test.local')::uuid)->'recipient'->>'name'<>'Test Receiver' then raise exception 'Authorized recipient missing';end if;
 if public.nearby_pilot_parcel_photo('rider',current_setting('nearby.test.local')::uuid)->>'photo' is null then raise exception 'Assigned rider photo missing'; end if;
 begin perform public.nearby_pilot_advance('rider',current_setting('nearby.test.local')::uuid,'booked'); raise exception 'Premature collection'; exception when sqlstate 'PT409' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000007',true);
do $$begin
 if jsonb_array_length(public.nearby_pilot_operations('transport_partner')->'items')<>1 then raise exception 'Linehaul scope'; end if;
 begin perform public.nearby_pilot_operation_advance('transport_partner',current_setting('nearby.test.interstate')::uuid,0); raise exception 'Premature manifest'; exception when sqlstate 'PT409' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',true);
do $$declare id uuid; b jsonb; begin
 foreach id in array array[current_setting('nearby.test.local')::uuid,current_setting('nearby.test.interstate')::uuid] loop
  b:=public.nearby_pilot_operation_advance('owner',id,0);
  if (b->'ownTask'->>'step')::int<>1 or b<>public.nearby_pilot_operation_advance('owner',id,0) or b?'offer' then raise exception 'Owner step or retry'; end if;
 end loop;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000006',true);
do $$declare id uuid; begin
 foreach id in array array[current_setting('nearby.test.local')::uuid,current_setting('nearby.test.interstate')::uuid] loop
  perform public.nearby_pilot_operation_advance('carrier',id,0);
 end loop;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000007',true);
select public.nearby_pilot_operation_advance('transport_partner',current_setting('nearby.test.interstate')::uuid,0)->'ownTask';
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
do $$declare id uuid; begin
 foreach id in array array[current_setting('nearby.test.local')::uuid,current_setting('nearby.test.interstate')::uuid] loop
  if public.nearby_pilot_advance('rider',id,'booked')->>'status'<>'picked_up' then raise exception 'Rider collection failed'; end if;
 end loop;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000005',true);
do $$declare id uuid; begin
 foreach id in array array[current_setting('nearby.test.local')::uuid,current_setting('nearby.test.interstate')::uuid] loop
  if public.nearby_pilot_advance('outlet',id,'picked_up')->>'status'<>'in_transit' then raise exception 'Hub receipt failed'; end if;
 end loop;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
do $$begin
 if public.nearby_pilot_advance('rider',current_setting('nearby.test.local')::uuid,'in_transit')->>'status'<>'delivered' then raise exception 'Local delivery failed'; end if;
 begin perform public.nearby_pilot_advance('rider',current_setting('nearby.test.interstate')::uuid,'in_transit'); raise exception 'Premature interstate delivery'; exception when sqlstate 'PT409' then null; end;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000008',true);
do $$begin
 begin perform public.nearby_pilot_operation_advance('administrator',current_setting('nearby.test.interstate')::uuid,0); raise exception 'Premature review'; exception when sqlstate 'PT409' then null; end;
 perform public.nearby_pilot_operation_advance('administrator',current_setting('nearby.test.local')::uuid,0);
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000007',true);
do $$begin
 if (public.nearby_pilot_operation_advance('transport_partner',current_setting('nearby.test.interstate')::uuid,1)->'ownTask'->>'step')::int<>2 then raise exception 'Arrival failed'; end if;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
select public.nearby_pilot_advance('rider',current_setting('nearby.test.interstate')::uuid,'in_transit')->>'status';
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000008',true);
select public.nearby_pilot_operation_advance('administrator',current_setting('nearby.test.interstate')::uuid,0)->'ownTask';
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $$declare b jsonb; begin
 b:=public.nearby_pilot_operations('customer')->'items'->0;
 if b->>'id'<>current_setting('nearby.test.local') or b->>'status'<>'delivered' or jsonb_array_length(b->'events')<>4 then raise exception 'Customer coordinated journey'; end if;
end$$;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
do $$declare b jsonb; begin
 b:=public.nearby_pilot_operations('merchant')->'items'->0;
 if b->>'id'<>current_setting('nearby.test.interstate') or b->>'status'<>'delivered' or jsonb_array_length(b->'events')<>6 then raise exception 'Merchant coordinated journey'; end if;
end$$;
reset role;
do $$begin
 if (select count(*) from nearby_private.connected_events)<>10 or (select count(*) from public.tracking_events)<>8 then raise exception 'Event persistence or duplicates'; end if;
end$$;
update public.memberships set active=false where user_id='20000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',true);
do $$begin
 if jsonb_array_length(public.nearby_pilot_operations('owner')->'items')<>0 then raise exception 'Revoked membership read'; end if;
 begin perform public.nearby_pilot_operation_advance('owner',current_setting('nearby.test.local')::uuid,0); raise exception 'Revoked membership write'; exception when sqlstate 'PT403' then null; end;
end$$;
reset role;
set local role anon;
do $$declare v jsonb; begin
 if has_table_privilege(current_user,(select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='nearby_private' and c.relname='receiver_tracking_links'),'SELECT') or has_function_privilege(current_user,'public.nearby_pilot_receiver_share(text,uuid,text)','EXECUTE') then raise exception 'Public share management access';end if;
 v:=public.nearby_pilot_receiver_status(current_setting('nearby.test.receiver_link'));
 if (select count(*) from jsonb_object_keys(v))<>4 or jsonb_typeof(v->'checkpoints')<>'array' or v?'recipient' or v?'pin' or v?'location' then raise exception 'Receiver status over-disclosure';end if;
 begin perform public.nearby_pilot_receiver_status(repeat('0',64));raise exception 'Unknown token accepted';exception when sqlstate 'PT404' then null;end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $$declare v jsonb; begin
 v:=public.nearby_pilot_receiver_share('customer',current_setting('nearby.test.local')::uuid,'create');
 begin perform public.nearby_pilot_receiver_status(current_setting('nearby.test.receiver_link'));raise exception 'Rotated token accepted';exception when sqlstate 'PT404' then null;end;
 if public.nearby_pilot_receiver_status(v->>'token')->>'status'<>'delivered' then raise exception 'New token missing';end if;
 perform set_config('nearby.test.receiver_link',v->>'token',true);
end$$;
reset role;
update nearby_private.receiver_tracking_links set expires_at=now()-interval '1 second' where booking_id=current_setting('nearby.test.local')::uuid;
set local role anon;
do $$begin
 begin perform public.nearby_pilot_receiver_status(current_setting('nearby.test.receiver_link'));raise exception 'Expired token accepted';exception when sqlstate 'PT404' then null;end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $$declare v jsonb; begin
 v:=public.nearby_pilot_receiver_share('customer',current_setting('nearby.test.local')::uuid,'create');
 perform public.nearby_pilot_receiver_share('customer',current_setting('nearby.test.local')::uuid,'revoke');
 begin perform public.nearby_pilot_receiver_status(v->>'token');raise exception 'Revoked token accepted';exception when sqlstate 'PT404' then null;end;
end$$;
reset role;
rollback;
