-- Manager-visible commissioning facts; never authorizes commercial operations.
begin;
alter function public.nearby_pilot_launch_readiness(text) set schema nearby_private;
revoke all on function nearby_private.nearby_pilot_launch_readiness(text) from public,anon,authenticated;
create function public.nearby_pilot_launch_readiness(p_role text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=nearby_private.require_pilot_manager(p_role); result jsonb; c nearby_private.payment_config%rowtype;
begin
 result:=nearby_private.nearby_pilot_launch_readiness(p_role);
 select * into strict c from nearby_private.payment_config where singleton;
 return result||jsonb_build_object('commercial',jsonb_build_object(
  'journeyTariffRevision',(select coalesce(max(revision),0) from nearby_private.journey_price_versions),
  'approvedPartners',(select count(*) from nearby_private.partner_profiles p where p.state='approved' and nearby_private.partner_operator_valid(p.operator_id)),
  'roadPartnerRates',(select count(*) from nearby_private.partner_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id where r.enabled and p.state='approved' and nearby_private.partner_operator_valid(p.operator_id)),
  'freightRates',(select count(*) from nearby_private.freight_rates r join nearby_private.partner_profiles p on p.provider_id=r.provider_id where r.enabled and p.state='approved' and nearby_private.partner_operator_valid(p.operator_id)),
  'paymentMode',c.mode,'payoutsEnabled',c.payouts_enabled,
  'activeLiveRecipients',(select count(*) from nearby_private.payment_recipients r where r.active and r.mode='live'),
  'activeTestRecipients',(select count(*) from nearby_private.payment_recipients r where r.active and r.mode='test'),
  'confirmedTestCollections',(select count(*) from nearby_private.payment_intents i where i.mode='test' and i.paid_at is not null),
  'unresolvedPayouts',(select count(*) from nearby_private.payment_payouts p where p.state in ('failed','reversed','review')),
  'commercialReady',false,
  'requiresFieldAcceptance',true,'requiresProviderAcceptance',true,'requiresCommercialApproval',true
 ));
end $$;
revoke all on function public.nearby_pilot_launch_readiness(text) from public,anon,authenticated;
grant execute on function public.nearby_pilot_launch_readiness(text) to authenticated;
commit;
