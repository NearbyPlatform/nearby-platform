-- Public monetary projection, no provider identity or availability exposed.
begin;
create or replace function public.nearby_pilot_guest_estimate(p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb; low bigint; high bigint; opts jsonb;
begin
 if not exists(select 1 from nearby_private.pilot_config where singleton and enabled) then raise sqlstate 'PT503' using message='pilot_disabled';end if;
 if p_pickup_id is null or p_dropoff_id is null or length(p_pickup_id)>100 or length(p_dropoff_id)>100
 or p_pickup_id=p_dropoff_id or p_parcel_type is null or p_parcel_type not in ('documents','small','medium')
 or p_weight_kg is null or p_weight_kg not between 0.01 and 25 or p_weight_kg<>round(p_weight_kg,2)
 then raise sqlstate 'PT400' using message='invalid_route';end if;
 v:=nearby_private.marketplace_preview(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,null);
 select min((x->'amount'->>'minor')::bigint),max((x->'amount'->>'minor')::bigint) into low,high from jsonb_array_elements(v->'offers') x;
 if low is null or high is null then raise sqlstate 'PT503' using message='provider_unavailable';end if;
 select jsonb_agg(jsonb_build_object('amountMinor',q.amount,'charges',q.charges) order by q.amount,q.charges::text)
 into opts
 from (select distinct (x->'amount'->>'minor')::bigint amount,
  (select jsonb_object_agg(key,value) from jsonb_each(coalesce(x->'components',x->'breakdown'))
   where key in ('base','route','parcel','pickup','originHub','originStorage','linehaul','destinationHub','destinationStorage','lastMile','platform')) charges
  from jsonb_array_elements(v->'offers') x
  order by 1,2 limit 20) q;
 return jsonb_build_object('type',v->>'type','distanceKm',(v->>'distanceKm')::numeric,'minMinor',low,'maxMinor',high,'managed',coalesce((v->>'journeyRevision')::bigint,0)>0 or coalesce((v->>'managed')::boolean,false),'pilotOnly',true,'options',opts);
end $$;
revoke all on function public.nearby_pilot_guest_estimate(text,text,text,numeric) from public,anon,authenticated;
grant execute on function public.nearby_pilot_guest_estimate(text,text,text,numeric) to anon,authenticated;
commit;
