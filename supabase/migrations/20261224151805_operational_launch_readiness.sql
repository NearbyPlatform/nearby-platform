-- Shared, read-only dispatch eligibility and manager launch diagnostics.
-- Nothing in this migration activates a provider, payment or tariff.
begin;
create function nearby_private.dispatch_candidates(p_pickup text,p_weight numeric,p_role text)
returns table(candidate_id uuid,active_jobs bigint,distance_km numeric)
language sql stable set search_path='' as $$
 select m.user_id,load.jobs,nearby_private.network_distance(a.lng,a.lat,p.lng,p.lat)
 from nearby_private.dispatch_pool_members m
 join nearby_private.network_anchors a on a.point_id=m.area_id
 join nearby_private.network_anchors p on p.point_id=p_pickup
 left join nearby_private.network_riders rr on rr.user_id=m.user_id
 cross join lateral (select count(*) as jobs from (
  select t.booking_id from nearby_private.connected_tasks t where t.user_id=m.user_id and t.role=m.role
  union all select t.booking_id from nearby_private.pilot_assignments t where t.user_id=m.user_id and t.role=m.role and t.active
 ) jobs join public.bookings b on b.id=jobs.booking_id where b.status<>'delivered') load
 where p_weight between 0.01 and 25 and p_role in ('rider','owner','outlet')
 and m.role=p_role and nearby_private.dispatch_eligible(m.user_id,m.role)
 and nearby_private.network_area_region(m.area_id)=nearby_private.network_area_region(p_pickup) and load.jobs<m.max_jobs
 and (m.role<>'rider' or (rr.available and rr.updated_at>=now()-interval '8 hours' and nearby_private.network_area_region(rr.area_id)=nearby_private.network_area_region(p_pickup)))
 and (m.role<>'owner' or exists(select 1 from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id
   where v.owner_id=m.user_id and v.available and coalesce(vr.state,'legacy') in ('passed','legacy')
   and nearby_private.network_area_region(v.area_id)=nearby_private.network_area_region(p_pickup)
   and v.capacity_kg-nearby_private.network_load(v.id)>=p_weight))
$$;
revoke all on function nearby_private.dispatch_candidates(text,numeric,text) from public,anon,authenticated;

-- Reuse the exact eligibility predicate under the existing booking lock.
create or replace function nearby_private.dispatch_select_assignment()
returns trigger language plpgsql set search_path='' as $$
declare pickup text;weight numeric;chosen uuid;
begin
 if new.role not in ('owner','rider','outlet') then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended('nearby_network_allocation',0));
 if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return new;end if;
 select q.route->'pickup'->>'id',(q.route->'parcelDetails'->>'weightKg')::numeric into pickup,weight
 from public.bookings b join nearby_private.pilot_quote_requests q on q.id=b.pilot_request_id where b.id=new.booking_id;
 select candidate_id into chosen from nearby_private.dispatch_candidates(pickup,weight,new.role)
 order by active_jobs,distance_km,candidate_id limit 1;
 if chosen is null then raise sqlstate 'PT503' using message='assignment_unavailable';end if;
 new.user_id:=chosen;return new;
end $$;

-- No private participant identifiers, staff counts or exact duty data are
-- returned to customers. This is a transient indication, never a reservation.
create function nearby_private.dispatch_availability(p_pickup text,p_weight numeric)
returns text language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from nearby_private.dispatch_pool_config where singleton and enabled) then return 'legacy_pilot';end if;
 if not exists(select 1 from nearby_private.connected_config where singleton and enroll_new)
 or not exists(select 1 from nearby_private.network_config where singleton and enabled)
 or not exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_weight,'rider'))
 or not exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_weight,'owner'))
 or not exists(select 1 from nearby_private.dispatch_candidates(p_pickup,p_weight,'outlet')) then return 'unavailable';end if;
 return 'eligible';
end $$;
revoke all on function nearby_private.dispatch_availability(text,numeric) from public,anon,authenticated;

create or replace function public.nearby_pilot_price_preview(p_role text,p_pickup_id text,p_dropoff_id text,p_parcel_type text,p_weight_kg numeric,p_stops jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); normalized jsonb; result jsonb;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 normalized:=nearby_private.network_validate_stops(p_pickup_id,p_dropoff_id,p_stops);
 result:=nearby_private.calculate_tariff(p_pickup_id,p_dropoff_id,p_parcel_type,p_weight_kg,normalized);
 return result||jsonb_build_object('serviceAvailability',nearby_private.dispatch_availability(p_pickup_id,p_weight_kg),'capacityReserved',false);
end $$;

create or replace function nearby_private.reprice_pilot_quote(p_role text,p_quote jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); r jsonb; v jsonb; o jsonb; metadata jsonb; request_id uuid:=(p_quote->>'id')::uuid;
begin
 select route into strict r from nearby_private.pilot_quote_requests where id=request_id and customer_id=actor and portal_role=p_role;
 v:=nearby_private.calculate_tariff(r->'pickup'->>'id',r->'dropoff'->>'id',r->>'parcelType',(r->'parcelDetails'->>'weightKg')::numeric,r->'stops');
 metadata:=(v-'offers')||jsonb_build_object('serviceAvailability',nearby_private.dispatch_availability(r->'pickup'->>'id',(r->'parcelDetails'->>'weightKg')::numeric),'capacityReserved',false);
 -- Preserve the existing catalogue when no manager has published rates.
 if (v->>'managed')::boolean then
  for o in select value from jsonb_array_elements(v->'offers') loop
   update public.quotes set amount_minor=(o->'amount'->>'minor')::bigint,pricing_components=o->'breakdown',pilot_offer=o
   where pilot_request_id=request_id and provider_id=(o->>'providerId')::uuid and customer_id=actor;
   if not found then raise sqlstate 'PT409' using message='tariff_conflict';end if;
  end loop;
  p_quote:=jsonb_set(p_quote,'{offers}',v->'offers');
 end if;
 update nearby_private.pilot_quote_requests set route=route||jsonb_build_object('pricing',metadata) where id=request_id and customer_id=actor;
 return jsonb_set(p_quote,'{route,pricing}',metadata);
end $$;

-- Manager-only aggregated diagnostics. Coverage tests a representative
-- 5 kg parcel, with no actual quote, booking, financial action or provider call.
create function public.nearby_pilot_launch_readiness(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); regions jsonb; cfg nearby_private.dispatch_pool_config%rowtype; rev bigint; configured int;
begin
 select * into strict cfg from nearby_private.dispatch_pool_config where singleton;
 select coalesce(max(revision),0) into rev from nearby_private.tariff_versions;
 select count(*) into configured from nearby_private.dispatch_pool_members;
 with areas as (
   select nearby_private.network_area_region(point_id) as region,min(point_id) as anchor,count(*) as area_count
   from nearby_private.network_anchors group by 1
 ), checks as (
 select a.region,a.area_count,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'rider')) as riders,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'owner')) as owners,
  (select count(*) from nearby_private.dispatch_candidates(a.anchor,5,'outlet')) as hubs
 from areas a where a.region is not null
 )
 select coalesce(jsonb_agg(jsonb_build_object('region',region,'areas',area_count,'riders',riders,'owners',owners,'hubs',hubs,
 'eligible',riders>0 and owners>0 and hubs>0) order by region),'[]') into regions from checks;
 return jsonb_build_object(
 'pilotOnly',true,'checkedAt',statement_timestamp(),'benchmarkKg',5,
 'tariffRevision',rev,'poolEnabled',cfg.enabled,'rosterRevision',cfg.revision,'rosterMembers',configured,
 'networkEnabled',exists(select 1 from nearby_private.network_config where singleton and enabled),
 'connectedEnabled',exists(select 1 from nearby_private.connected_config where singleton and enroll_new),
 'syncEnabled',exists(select 1 from nearby_private.sync_config where singleton and enabled),
 'readinessEnabled',exists(select 1 from nearby_private.readiness_config where singleton and enabled),
 'roadBudgetEnabled',exists(select 1 from nearby_private.road_budget where singleton and enabled),
 'paymentLive',false,'destinationHubWorkflow',false,
 'onDutyRiders',(select count(*) from nearby_private.network_riders r where r.available and r.updated_at>=now()-interval '8 hours' and nearby_private.dispatch_eligible(r.user_id,'rider')),
 'availableVehicles',(select count(*) from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id where v.available and coalesce(vr.state,'legacy') in ('passed','legacy') and nearby_private.dispatch_eligible(v.owner_id,'owner')),
 'regions',regions
 );
end $$;
revoke all on function public.nearby_pilot_launch_readiness(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_launch_readiness(text) to authenticated;
commit;
