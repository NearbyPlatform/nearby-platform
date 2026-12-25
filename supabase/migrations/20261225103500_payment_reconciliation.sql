-- Provider-confirmed collections and deterministic settlement queue. Disabled by default.
begin;
create table nearby_private.payment_config(singleton boolean primary key default true check(singleton), mode text not null default 'disabled' check(mode in ('disabled','test','live')), payouts_enabled boolean not null default false);
insert into nearby_private.payment_config default values;
create table nearby_private.payment_intents(booking_id uuid primary key references public.bookings(id), reference text unique not null, amount_minor bigint not null check(amount_minor>0), mode text not null check(mode in ('test','live')), authorization_url text, provider_id text unique, fee_minor bigint check(fee_minor>=0), paid_at timestamptz, check((paid_at is null)=(provider_id is null)));
create table nearby_private.payment_recipients(actor_id uuid references public.profiles(id), role text not null check(role in ('rider','owner','carrier','outlet','transport_partner')), mode text not null check(mode in ('test','live')), recipient_code text not null check(recipient_code~'^RCP_[A-Za-z0-9_]{5,80}$'), active boolean not null default false, primary key(actor_id,role,mode));
create table nearby_private.payment_payouts(id uuid primary key default gen_random_uuid(), booking_id uuid not null references nearby_private.payment_intents(booking_id), actor_id uuid not null references public.profiles(id), role text not null, amount_minor bigint not null check(amount_minor>0), reference text unique not null, recipient_code text, state text not null default 'queued' check(state in ('queued','submitted','success','failed','reversed','review')), last_attempt timestamptz, provider_id text unique, unique(booking_id,actor_id,role));
alter table nearby_private.payment_config enable row level security;
alter table nearby_private.payment_intents enable row level security;
alter table nearby_private.payment_recipients enable row level security;
alter table nearby_private.payment_payouts enable row level security;
revoke all on nearby_private.payment_config,nearby_private.payment_intents,nearby_private.payment_recipients,nearby_private.payment_payouts from public,anon,authenticated;
create function nearby_private.payment_enroll() returns trigger language plpgsql security definer set search_path='' as $$
declare m text; o jsonb;
begin
 select mode into m from nearby_private.payment_config where singleton;
 if m='disabled' then return new; end if;
 select pilot_offer into o from public.quotes where id=new.quote_id;
 if o->'journey' is null or new.amount_minor<=0 or (m='live' and nearby_private.booking_mode(new.id)<>'direct_delivery' and o->>'source' is distinct from 'manual') then raise sqlstate 'PT409' using message='payment_unavailable';end if;
 insert into nearby_private.payment_intents(booking_id,reference,amount_minor,mode) values(new.id,'nearby-'||new.id::text,new.amount_minor,m);
 return new;
end $$;
create trigger zzz_payment_enroll after insert on public.bookings for each row execute function nearby_private.payment_enroll();
create function nearby_private.payment_pickup_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='booked' and new.status not in ('booked','cancelled','exception') and exists(select 1 from nearby_private.payment_intents where booking_id=new.id and paid_at is null) then raise sqlstate 'PT409' using message='payment_required';end if;
 return new;
end $$;
create trigger payment_pickup_guard before update of status on public.bookings for each row execute function nearby_private.payment_pickup_guard();
create function public.nearby_pilot_payment_prepare(p_role text,p_booking_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_role(p_role); i nearby_private.payment_intents%rowtype; mail text;
begin
 if p_role not in ('customer','merchant') then raise sqlstate 'PT403' using message='forbidden';end if;
 select p.* into i from nearby_private.payment_intents p join public.bookings b on b.id=p.booking_id where b.id=p_booking_id and b.customer_id=actor and nearby_private.network_visible(b.id,p_role,actor) and b.status not in ('cancelled','exception');
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 select email into mail from auth.users where id=actor;
 if mail is null or not exists(select 1 from nearby_private.payment_config where mode=i.mode) then raise sqlstate 'PT503' using message='payment_unavailable';end if;
 return jsonb_build_object('reference',i.reference,'amountMinor',i.amount_minor,'currency','NGN','mode',i.mode,'email',mail,'paid',i.paid_at is not null,'authorizationUrl',i.authorization_url);
end $$;
create function public.nearby_payment_checkout(p_reference text,p_url text) returns jsonb language plpgsql security definer set search_path='' as $$
declare i nearby_private.payment_intents%rowtype;
begin
 if p_url !~ '^https://checkout\.paystack\.com/[A-Za-z0-9_-]+$' or length(p_url)>250 then raise sqlstate 'PT400' using message='payment_invalid';end if;
 update nearby_private.payment_intents set authorization_url=coalesce(authorization_url,p_url) where reference=p_reference returning * into i;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 return jsonb_build_object('authorizationUrl',i.authorization_url,'paid',i.paid_at is not null);
end $$;
create function public.nearby_payment_confirm(p_reference text,p_provider_id text,p_amount bigint,p_currency text,p_mode text,p_fee bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare i nearby_private.payment_intents%rowtype;
begin
 select * into i from nearby_private.payment_intents where reference=p_reference for update;
 if not found then raise sqlstate 'PT404' using message='not_found';end if;
 if p_provider_id is null or p_provider_id !~ '^[0-9]{1,30}$' or p_amount is distinct from i.amount_minor or p_currency is distinct from 'NGN' or p_mode is distinct from i.mode or p_fee is null or p_fee<0 or p_fee>=i.amount_minor or (i.paid_at is not null and (i.provider_id is distinct from p_provider_id or i.fee_minor is distinct from p_fee)) then raise sqlstate 'PT409' using message='payment_invalid';end if;
 if i.paid_at is null then
  update nearby_private.payment_intents set paid_at=clock_timestamp(),provider_id=p_provider_id,fee_minor=p_fee where booking_id=i.booking_id;
  perform nearby_private.sync_booking(i.booking_id);
 end if;
 return jsonb_build_object('paid',true,'mode',i.mode);
end $$;
-- Queue only after verified delivery and manager settlement approval. Variance,
-- unresolved cases, or insufficient net collection are held for reconciliation.
create function nearby_private.payment_queue() returns trigger language plpgsql security definer set search_path='' as $$
declare i nearby_private.payment_intents%rowtype; s jsonb; total bigint;
begin
 if old.settled_at is not null or new.settled_at is null then return new;end if;
 select * into i from nearby_private.payment_intents where booking_id=new.booking_id for update;
 if not found then return new;end if;
 s:=nearby_private.journey_storage(new.booking_id);
 select coalesce(sum(amount_minor),0) into total from nearby_private.journey_entitlements where booking_id=new.booking_id and role<>'platform';
 if i.paid_at is null or new.proof_verified_at is null or not exists(select 1 from public.bookings where id=new.booking_id and status='delivered') or s->>'reviewRequired'='true' or total>i.amount_minor-i.fee_minor or exists(select 1 from nearby_private.support_cases where booking_id=new.booking_id and status<>'resolved') or exists(select 1 from nearby_private.journey_entitlements e where e.booking_id=new.booking_id and not coalesce(nearby_private.journey_stage_ready(e.booking_id,e.milestone),false)) then raise sqlstate 'PT409' using message='payment_settlement_hold';end if;
 insert into nearby_private.payment_payouts(booking_id,actor_id,role,amount_minor,reference)
 select new.booking_id,actor_id,role,sum(amount_minor),'nearby-payout-'||gen_random_uuid()::text from nearby_private.journey_entitlements where booking_id=new.booking_id and role<>'platform' group by actor_id,role having sum(amount_minor)>0 on conflict(booking_id,actor_id,role) do nothing;
 return new;
end $$;
create trigger payment_queue after update of settled_at on nearby_private.network_jobs for each row execute function nearby_private.payment_queue();
-- One job per call. A claim is persisted before contacting the provider; subsequent
-- runs only verify the same reference. Unknown outcomes are never blindly resent.
create function public.nearby_payment_claim(p_mode text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p nearby_private.payment_payouts%rowtype; rec text; was_queued boolean;
begin
 if not exists(select 1 from nearby_private.payment_config where mode=p_mode and payouts_enabled) then return null;end if;
 select x.* into p from nearby_private.payment_payouts x join nearby_private.payment_intents i on i.booking_id=x.booking_id join nearby_private.payment_recipients r on r.actor_id=x.actor_id and r.role=x.role and r.mode=i.mode
 where i.mode=p_mode and i.paid_at is not null and r.active and x.state in ('queued','submitted') and (x.last_attempt is null or x.last_attempt<clock_timestamp()-interval '5 minutes')
 and not exists(select 1 from nearby_private.support_cases s where s.booking_id=x.booking_id and s.status<>'resolved')
 and (x.recipient_code is null or x.recipient_code=r.recipient_code)
 order by x.last_attempt nulls first,x.id for update of x skip locked limit 1;
 if not found then return null;end if;
 select recipient_code into rec from nearby_private.payment_recipients where actor_id=p.actor_id and role=p.role and mode=p_mode and active;
 was_queued:=p.state='queued';
 update nearby_private.payment_payouts set state='submitted',last_attempt=clock_timestamp(),recipient_code=rec where id=p.id;
 return jsonb_build_object('reference',p.reference,'amountMinor',p.amount_minor,'recipient',rec,'initialize',was_queued);
end $$;
create function public.nearby_payment_transfer_result(p_reference text,p_provider_id text,p_amount bigint,p_recipient text,p_mode text,p_state text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p nearby_private.payment_payouts%rowtype;
begin
 select x.* into p from nearby_private.payment_payouts x join nearby_private.payment_intents i on i.booking_id=x.booking_id where x.reference=p_reference and i.mode=p_mode for update of x;
 if not found or p.state not in ('submitted','success','failed','reversed','review') or p_provider_id is null or p_provider_id !~ '^[0-9]{1,30}$' or p_amount is distinct from p.amount_minor or p_recipient is distinct from p.recipient_code or p_state not in ('submitted','success','failed','reversed','review') or (p.provider_id is not null and p.provider_id<>p_provider_id) then raise sqlstate 'PT409' using message='payment_invalid';end if;
 if p.state='reversed' or (p.state='success' and p_state<>'reversed') or (p.state in ('failed','review') and p_state<>'reversed') then return jsonb_build_object('state',p.state);end if;
 update nearby_private.payment_payouts set state=p_state,provider_id=p_provider_id where id=p.id;
 perform nearby_private.sync_booking(p.booking_id);
 return jsonb_build_object('state',p_state);
end $$;
alter function nearby_private.journey_financial(uuid,text) rename to journey_financial_before_payments;
create function nearby_private.journey_financial(p_booking uuid,p_role text) returns jsonb language sql stable set search_path='' as $$
 select nearby_private.journey_financial_before_payments(p_booking,p_role) || coalesce((select jsonb_build_object('collected',i.paid_at is not null,'payment',jsonb_build_object('mode',i.mode,'paid',i.paid_at is not null,'amountMinor',case when p_role in ('customer','merchant','administrator') then i.amount_minor else null end,'settlements',case when p_role='administrator' then (select coalesce(jsonb_agg(jsonb_build_object('role',p.role,'amountMinor',p.amount_minor,'state',p.state)),'[]'::jsonb) from nearby_private.payment_payouts p where p.booking_id=i.booking_id) else null end)) from nearby_private.payment_intents i where i.booking_id=p_booking),'{}'::jsonb)
$$;
create or replace function nearby_private.network_job_data(p_id uuid,p_role text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('allocated',n.vehicle_id is not null,'vehicle',case when v.id is null then null else jsonb_build_object('label',v.label,'kind',v.kind,'capacityKg',v.capacity_kg) end,
 'transfer',(select jsonb_build_object('destinationArea',t.destination_area,'destinationVehicle',case when p_role in ('rider','outlet','carrier','administrator') then (select jsonb_build_object('label',dv.label,'kind',dv.kind,'capacityKg',dv.capacity_kg) from nearby_private.network_vehicles dv where dv.id=t.destination_vehicle) else null end,'arrivedAt',t.arrived_at,'receivedAt',t.received_at,'releasedAt',t.released_at)
 from nearby_private.interstate_transfers t where t.booking_id=p_id),
 'routeMode',nearby_private.booking_mode(p_id),'directDepartedAt',n.direct_departed_at,
 'partnerTrip',(select jsonb_build_object('companyName',p.company_name,'reference',t.external_reference,'acceptedAt',t.accepted_at,'riderHandoffAt',t.rider_handoff_at,'directReceivedAt',t.direct_received_at,'departedAt',t.departed_at,'arrivedAt',t.arrived_at,'source','partner_reported') from nearby_private.partner_trips t join nearby_private.partner_profiles p on p.provider_id=t.provider_id where t.booking_id=p_id),
 'allocatedAt',n.allocated_at,'hubReceivedAt',n.hub_received_at,'hubReleasedAt',n.hub_released_at,
 'proofVerifiedAt',n.proof_verified_at,'hasProofPhoto',n.proof_photo is not null,'settledAt',n.settled_at,
 'pin',case when p_role in ('customer','merchant') and b.status<>'delivered' then n.pin_code else null end,
 'pinLockedUntil',case when p_role='rider' then n.locked_until else null end,
 'location',case when b.status in ('picked_up','in_transit') and n.rider_location_at>=now()-interval '5 minutes'
   then jsonb_build_object('lng',n.rider_lng,'lat',n.rider_lat,'at',n.rider_location_at,'source',n.location_source) else null end,
 'financial',coalesce(nearby_private.journey_financial(p_id,p_role),jsonb_build_object('allocationPending',(coalesce(nearby_private.booking_mode(p_id)='direct_delivery',false) or exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)),'amountMinor',case when p_role in ('customer','merchant','administrator') then b.amount_minor else null end,
 'currency',b.currency,'collected',false,'shares',coalesce((select jsonb_agg(jsonb_build_object('role',l.role,'amountMinor',l.amount_minor) order by l.role)
 from nearby_private.network_ledger l where l.booking_id=p_id and (p_role='administrator' or (l.role=p_role and coalesce(nearby_private.booking_mode(p_id),'')<>'direct_delivery' and not exists(select 1 from nearby_private.interstate_transfers t where t.booking_id=p_id)))),'[]'::jsonb))))
 from nearby_private.network_jobs n join public.bookings b on b.id=n.booking_id left join nearby_private.network_vehicles v on v.id=n.vehicle_id where n.booking_id=p_id
$$;
revoke all on function nearby_private.payment_enroll(),nearby_private.payment_pickup_guard(),nearby_private.payment_queue(),nearby_private.journey_financial(uuid,text) from public,anon,authenticated;
revoke all on function public.nearby_pilot_payment_prepare(text,uuid) from public,anon,authenticated;
grant execute on function public.nearby_pilot_payment_prepare(text,uuid) to authenticated;
revoke all on function public.nearby_payment_checkout(text,text),public.nearby_payment_confirm(text,text,bigint,text,text,bigint),public.nearby_payment_claim(text),public.nearby_payment_transfer_result(text,text,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.nearby_payment_checkout(text,text),public.nearby_payment_confirm(text,text,bigint,text,text,bigint),public.nearby_payment_claim(text),public.nearby_payment_transfer_result(text,text,bigint,text,text,text) to service_role;
commit;
