-- Bounded private parcel evidence. Existing bookings remain readable.
begin;
alter table nearby_private.pilot_quote_requests add column parcel_photo text;

-- The original quote helper keeps the existing rate and concurrency rules.
-- Only the new validated entry point is exposed to authenticated callers.
create function public.nearby_pilot_quote_details(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_details jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); q jsonb; details jsonb; weight numeric; description text; handling text; instructions text; photo text; raw bytea;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden'; end if;
 if jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_details->'weightKg') is distinct from 'number'
    or jsonb_typeof(p_details->'description') is distinct from 'string'
    or jsonb_typeof(p_details->'handling') is distinct from 'string'
    or jsonb_typeof(p_details->'instructions') is distinct from 'string' then
   raise sqlstate 'PT400' using message='invalid_parcel';
 end if;
 weight:=(p_details->>'weightKg')::numeric; description:=btrim(p_details->>'description'); handling:=p_details->>'handling'; instructions:=btrim(p_details->>'instructions');
 if weight<0.01 or weight>25 or weight<>round(weight,2) or length(description) not between 3 and 250
    or handling not in ('standard','fragile','keep_upright','keep_dry') or length(instructions)>250 then
   raise sqlstate 'PT400' using message='invalid_parcel';
 end if;
 if p_details?'photo' and jsonb_typeof(p_details->'photo')<>'null' then
   if jsonb_typeof(p_details->'photo')<>'string' then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end if;
   photo:=p_details->>'photo';
   if length(photo)>120000 or photo !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$' then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end if;
   begin
     raw:=decode(substring(photo from 24),'base64');
     if octet_length(raw)<4 or substring(raw from 1 for 3)<>decode('ffd8ff','hex') or substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') then
       raise sqlstate 'PT400' using message='invalid_parcel_photo';
     end if;
   exception when others then raise sqlstate 'PT400' using message='invalid_parcel_photo'; end;
 end if;
 details:=jsonb_build_object('weightKg',weight,'description',description,'handling',handling,'instructions',instructions,'hasPhoto',photo is not null);
 q:=public.nearby_pilot_quote(p_role,p_pickup_id,p_dropoff_id,p_parcel_type);
 update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('parcelDetails',details),parcel_photo=photo
 where id=(q->>'id')::uuid and customer_id=actor;
 return jsonb_set(q,'{route,parcelDetails}',details,true);
end $$;
revoke all on function public.nearby_pilot_quote_details(text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nearby_pilot_quote_details(text,text,text,text,jsonb) to authenticated;
revoke execute on function public.nearby_pilot_quote(text,text,text,text) from authenticated;

-- Photos are never embedded in bulk quote/booking/operations results. Require
-- an active portal grant AND ownership or the assigned shipment participant.
create function public.nearby_pilot_parcel_photo(p_role text,p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); photo text;
begin
 if p_role in ('owner','carrier','transport_partner') and not exists(
   select 1 from nearby_private.connected_config c join public.memberships m on m.organization_id=c.organization_id
   where m.user_id=actor and m.role=p_role and m.active) then
   raise sqlstate 'PT404' using message='not_found';
 end if;
 select r.parcel_photo into photo from public.bookings b join nearby_private.pilot_quote_requests r on r.id=b.pilot_request_id
 where b.id=p_booking_id and (
   (p_role in ('customer','merchant') and r.customer_id=actor and r.portal_role=p_role)
   or (p_role in ('rider','outlet') and exists(select 1 from nearby_private.pilot_assignments a where a.booking_id=b.id and a.role=p_role and a.user_id=actor and a.active))
   or (p_role in ('owner','carrier','transport_partner','administrator') and exists(select 1 from nearby_private.connected_tasks t where t.booking_id=b.id and t.role=p_role and t.user_id=actor))
 );
 if not found then raise sqlstate 'PT404' using message='not_found'; end if;
 return jsonb_build_object('photo',photo);
end $$;
revoke all on function public.nearby_pilot_parcel_photo(text,uuid) from public,anon,authenticated;
grant execute on function public.nearby_pilot_parcel_photo(text,uuid) to authenticated;
commit;
