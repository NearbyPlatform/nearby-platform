begin;
-- Walking reviewers are excluded from the existing vehicle-based pooled assignment.
create or replace function nearby_private.dispatch_candidates(p_pickup text,p_weight numeric,p_role text)
returns table(candidate_id uuid,active_jobs bigint,distance_km numeric)
language sql stable set search_path='' as $$
 select m.user_id,load.jobs,nearby_private.network_distance(a.lng,a.lat,p.lng,p.lat)
 from nearby_private.dispatch_pool_members m
 join nearby_private.network_anchors a on a.point_id=m.area_id
 join nearby_private.network_anchors p on p.point_id=p_pickup
 left join nearby_private.network_riders rr on rr.user_id=m.user_id
 cross join lateral (select count(*) as jobs from (
  select t.booking_id from nearby_private.connected_tasks t where t.user_id=m.user_id and t.role=m.role
  union select t.booking_id from nearby_private.pilot_assignments t where t.user_id=m.user_id and t.role=m.role and t.active
  union select t.booking_id from nearby_private.interstate_transfers t where
   (m.role='rider' and t.destination_rider=m.user_id) or
   (m.role='outlet' and t.destination_outlet=m.user_id) or
   (m.role='owner' and t.destination_owner=m.user_id)
 ) jobs join public.bookings b on b.id=jobs.booking_id where b.status<>'delivered') load
 where p_weight between 0.01 and 25 and p_role in ('rider','owner','outlet')
 and m.role=p_role and (p_role<>'rider' or not exists(select 1 from nearby_private.workforce_verification v where v.user_id=m.user_id and v.portal_role='rider' and v.programme='walk'))
 and nearby_private.dispatch_eligible(m.user_id,m.role)
 and nearby_private.network_area_region(m.area_id)=nearby_private.network_area_region(p_pickup) and load.jobs<m.max_jobs
 and (m.role<>'rider' or (rr.available and rr.updated_at>=now()-interval '8 hours' and nearby_private.network_area_region(rr.area_id)=nearby_private.network_area_region(p_pickup)))
 and (m.role<>'owner' or exists(select 1 from nearby_private.network_vehicles v left join nearby_private.vehicle_readiness vr on vr.vehicle_id=v.id
   where v.owner_id=m.user_id and v.available and coalesce(vr.state,'legacy') in ('passed','legacy')
   and nearby_private.network_area_region(v.area_id)=nearby_private.network_area_region(p_pickup)
   and v.capacity_kg-nearby_private.network_load(v.id)>=p_weight))
$$;
commit;
