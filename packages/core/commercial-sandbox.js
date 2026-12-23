import {createHash} from 'node:crypto';

const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const money=value=>Number.isSafeInteger(value)&&value>0&&value<=1_000_000_000_000;
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const reference=(...parts)=>'nb_sbx_'+createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,40);

// A sandbox-only, pure aggregate. Persist with an atomic compare-and-swap
// before submitting external commands; provider evidence must be normalized
// by a trusted server-side verifier. Never hydrate this state from a client.
export function createCommercialSandbox({bookingId,amountMinor,allocations}){
  check(validId(bookingId)&&money(amountMinor),'Invalid booking amount/reference');
  check(Array.isArray(allocations)&&allocations.length>0&&allocations.length<=16,'Invalid allocations');
  let total=0;const recipients=new Set();
  const payouts=allocations.map(({beneficiaryId,amountMinor:amount})=>{
    check(validId(beneficiaryId)&&money(amount)&&!recipients.has(beneficiaryId),'Invalid or duplicate beneficiary');
    recipients.add(beneficiaryId);total+=amount;
    return {beneficiaryId,amountMinor:amount,reference:reference(bookingId,'payout',beneficiaryId),status:'held'};
  });
  check(total===amountMinor,'Settlement allocations do not balance');
  return {mode:'sandbox',bookingId,currency:'NGN',amountMinor,version:0,collection:{reference:reference(bookingId,'collection'),status:'pending'},deliveryVerified:false,reviewApproved:false,disputeOpen:false,payouts,events:[]};
}
export function commercialGate(state){
  return state?.mode==='sandbox'&&state.collection.status==='confirmed'&&state.deliveryVerified===true&&state.reviewApproved===true&&state.disputeOpen===false;
}
function changed(state,mutate){
  check(state?.mode==='sandbox','Only sandbox aggregates are supported');
  const next=structuredClone(state);mutate(next);next.version++;return next;
}
// These decisions MUST be sourced from independently authorized operational
// records. They are not a public API or a client-controlled payment endpoint.
export function recordCommercialReview(state,{deliveryVerified,reviewApproved,disputeOpen}){
  check([deliveryVerified,reviewApproved,disputeOpen].every(x=>typeof x==='boolean'),'Invalid review evidence');
  check(!reviewApproved||deliveryVerified,'Review requires verified delivery');
  return changed(state,next=>Object.assign(next,{deliveryVerified,reviewApproved,disputeOpen}));
}
// Prepare transfer intents without transferring anything. Repeated requests
// preserve reference, beneficiary and integer amount, even after timeout.
// An unknown result must be reconciled with the same key, not a fresh transfer.
export function prepareSandboxPayouts(state){
  check(commercialGate(state),'Settlement blocked: collection, delivery, review or dispute');
  if(!state.payouts.some(p=>p.status==='held'))return state;
  return changed(state,next=>{for(const p of next.payouts)if(p.status==='held')p.status='pending';});
}
export function sandboxCommands(state){
  check(state?.mode==='sandbox','Only sandbox aggregates are supported');
  const collection=state.collection.status==='pending'?[{kind:'collection',mode:'sandbox',reference:state.collection.reference,idempotencyKey:state.collection.reference,currency:'NGN',amountMinor:state.amountMinor}]:[];
  const payouts=commercialGate(state)?state.payouts.filter(p=>p.status==='pending').map(p=>({kind:'payout',mode:'sandbox',reference:p.reference,idempotencyKey:p.reference,currency:'NGN',amountMinor:p.amountMinor,beneficiaryId:p.beneficiaryId})):[];
  return [...collection,...payouts];
}
// Verification belongs to the actual provider adapter. A raw webhook, browser
// redirect or callback cannot confirm money. This function awaits an injected
// trusted verifier; tests use a local synthetic provider, never live credentials.
export async function reconcileSandboxEvent(state,raw,verify){
  check(state?.mode==='sandbox'&&typeof verify==='function','Sandbox verifier required');
  const event=await verify(raw);
  check(event?.mode==='sandbox'&&validId(event.eventId)&&['collection','payout'].includes(event.kind)&&['pending','confirmed','failed'].includes(event.status)&&event.currency==='NGN'&&money(event.amountMinor)&&validId(event.reference),'Unverified or invalid provider evidence');
  const normalized={eventId:event.eventId,kind:event.kind,status:event.status,reference:event.reference,currency:event.currency,amountMinor:event.amountMinor,beneficiaryId:event.beneficiaryId??null};
  const fingerprint=createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  const previous=state.events.find(e=>e.eventId===event.eventId);
  if(previous){check(previous.fingerprint===fingerprint,'Provider event ID conflict');return state;}
  const target=event.kind==='collection'?state.collection:state.payouts.find(p=>p.reference===event.reference);
  check(target&&target.reference===event.reference&&event.amountMinor===(event.kind==='collection'?state.amountMinor:target.amountMinor),'Provider reference or amount mismatch');
  check(event.kind==='collection'?normalized.beneficiaryId===null:target.beneficiaryId===normalized.beneficiaryId,'Provider beneficiary mismatch');
  check(target.status!=='held','Transfer was not prepared');
  check(state.events.length<1000,'Provider event capacity; manual reconciliation required');
  return changed(state,next=>{
    const current=event.kind==='collection'?next.collection:next.payouts.find(p=>p.reference===event.reference);
    // A pending/failed observation arriving after authoritative success cannot
    // downgrade the ledger. A later verified success after failure is recorded:
    // the provider may have reconciled an ambiguous outcome.
    if(current.status!=='confirmed'&&(event.status==='confirmed'||current.status!=='failed'))current.status=event.status;
    next.events.push({eventId:event.eventId,fingerprint,kind:event.kind,reference:event.reference,status:event.status});
  });
}
