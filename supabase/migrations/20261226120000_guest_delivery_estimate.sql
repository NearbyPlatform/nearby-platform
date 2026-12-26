-- Public price discovery is read-only and exposes only a range of pilot fares.
-- No booking, identifier, contact, provider roster, availability detail, precise
-- collection point or tariff internals cross this boundary.
begin;
create function public.nearby_pilot_guest_estimate(p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb; low bigint; high bigint;
begin
 if not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then raise sqlstate 'PT503' using message='pilot_disabled';end if;
 if p_pickup_id is null or p_dropoff_id is null or length(p_pickup_id)>100 or length(p_dropoff_id)>100
 or p_pickup_id=p_dropoff_id or p_parcel_type is null or p_parcel_type not in ('documents','small','medium')
 or p_weight_kg is null or p_weight_kg not between 0.01 and 25 or p_weight_kg<>round(p_weight_kg,2)
 then raise sqlstate 'PT400' using message='invalid_route';end if;
 v:=nearby_private.marketplace_preview(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,null);
 select min((x->'amount'->>'minor')::bigint),max((x->'amount'->>'minor')::bigint) into low,high from jsonb_array_elements(v->'offers') x;
 if low is null or high is null then raise sqlstate 'PT503' using message='provider_unavailable';end if;
 return jsonb_build_object('type',v->>'type','distanceKm',(v->>'distanceKm')::numeric,'minMinor',low,'maxMinor',high,'managed',coalesce((v->>'journeyRevision')::bigint,0)>0 or coalesce((v->>'managed')::boolean,false),'pilotOnly',true);
end $$;
revoke all on function public.nearby_pilot_guest_estimate(text,text,text,numeric) from public,anon,authenticated;
grant execute on function public.nearby_pilot_guest_estimate(text,text,text,numeric) to anon,authenticated;
commit;
