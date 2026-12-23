import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {createCommercialSandbox,commercialGate,recordCommercialReview,prepareSandboxPayouts,sandboxCommands,reconcileSandboxEvent} from '../packages/core/commercial-sandbox.js';

const aggregate=()=>createCommercialSandbox({bookingId:'synthetic-booking-1',amountMinor:100_000,allocations:[{beneficiaryId:'rider',amountMinor:25_000},{beneficiaryId:'carrier',amountMinor:75_000}]});
const secret='local-only-fixture-not-provider-secret';
const sign=event=>({event,signature:createHmac('sha256',secret).update(JSON.stringify(event)).digest('hex')});
const verify=async raw=>{
  const supplied=Buffer.from(raw.signature||'','hex'), expected=Buffer.from(sign(raw.event).signature,'hex');
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw Error('Invalid signature');
  return raw.event;
};
const event=(cmd,eventId,status='confirmed',changes={})=>({mode:'sandbox',kind:cmd.kind,eventId,reference:cmd.reference,currency:cmd.currency,amountMinor:cmd.amountMinor,beneficiaryId:cmd.beneficiaryId,status,...changes});
const apply=(state,e)=>reconcileSandboxEvent(state,sign(e),verify);
const review=(s,disputeOpen=false)=>recordCommercialReview(s,{deliveryVerified:true,reviewApproved:true,disputeOpen});
async function eligible(){const s=aggregate();return review(await apply(s,event(sandboxCommands(s)[0],'c1')));}
test('integer minor units, unique beneficiaries and balanced amount are enforced',()=>{
 const s=aggregate();assert.equal(s.amountMinor,100000);assert.equal(s.payouts.reduce((a,p)=>a+p.amountMinor,0),s.amountMinor);
 for(const allocations of [[{beneficiaryId:'a',amountMinor:99999}],[{beneficiaryId:'a',amountMinor:0.1}],[{beneficiaryId:'a',amountMinor:50000},{beneficiaryId:'a',amountMinor:50000}]])assert.throws(()=>createCommercialSandbox({bookingId:'book',amountMinor:100000,allocations}));
});
test('unpaid, unverified, unreviewed and disputed deliveries cannot prepare payouts',async()=>{
 let s=aggregate();assert.throws(()=>prepareSandboxPayouts(s));assert.throws(()=>prepareSandboxPayouts(review(s)));
 s=await apply(s,event(sandboxCommands(s)[0],'c1'));assert.equal(commercialGate(s),false);assert.throws(()=>prepareSandboxPayouts(s));assert.throws(()=>recordCommercialReview(s,{deliveryVerified:false,reviewApproved:true,disputeOpen:false}));
 assert.throws(()=>prepareSandboxPayouts(review(s,true)));assert.equal(commercialGate(review(s)),true);
});
test('raw webhook forgery, live modes, wrong currency, amount and reference are rejected',async()=>{
 const s=aggregate(),c=sandboxCommands(s)[0],e=event(c,'c1');
 await assert.rejects(reconcileSandboxEvent(s,{event:e,signature:'00'},verify),/Invalid signature/);
 for(const change of [{mode:'live'},{currency:'USD'},{amountMinor:999},{reference:'wrong'},{beneficiaryId:'wrong'}])await assert.rejects(apply(s,{...e,...change}));
 assert.equal(s.collection.status,'pending');
});
test('duplicate events are no-ops, contradictory reused IDs are rejected, success cannot regress',async()=>{
 const s=aggregate(),c=sandboxCommands(s)[0],e=event(c,'c1'),confirmed=await apply(s,e);
 assert.equal(await apply(confirmed,e),confirmed);
 await assert.rejects(apply(confirmed,{...e,status:'failed'}),/event ID conflict/);
 const late=await apply(confirmed,event(c,'c2','failed'));assert.equal(late.collection.status,'confirmed');assert.equal(sandboxCommands(late).length,0);
});
test('payment-to-payout simulator balances, holds on dispute, retries with stable references and reconciles both payouts',async()=>{
 let s=await eligible();assert.equal(sandboxCommands(s).length,0);
 s=prepareSandboxPayouts(s);const commands=sandboxCommands(s);assert.equal(commands.length,2);assert.deepEqual(sandboxCommands(prepareSandboxPayouts(s)),commands);
 assert.equal(commands.reduce((a,p)=>a+p.amountMinor,0),100000);assert.equal(new Set(commands.map(c=>c.idempotencyKey)).size,2);
 const serialized=JSON.parse(JSON.stringify(s));assert.deepEqual(sandboxCommands(serialized),commands);
 assert.equal(sandboxCommands(review(s,true)).length,0);
 await assert.rejects(apply(s,event(commands[0],'p1','confirmed',{beneficiaryId:'other'})),/beneficiary/);
 s=await apply(s,event(commands[0],'p1','confirmed'));assert.deepEqual(sandboxCommands(s),[commands[1]]);
 s=await apply(s,event(commands[1],'p2','confirmed'));assert.equal(sandboxCommands(s).length,0);assert.ok(s.payouts.every(p=>p.status==='confirmed'));assert.equal(s.payouts.reduce((a,p)=>a+p.amountMinor,0),s.amountMinor);
});
test('failed collection or transfer cannot create a second automatic payment; subsequent verified success reconciles',async()=>{
 let s=aggregate(),c=sandboxCommands(s)[0];s=await apply(s,event(c,'c1','failed'));assert.equal(sandboxCommands(s).length,0);assert.throws(()=>prepareSandboxPayouts(review(s)));
 s=prepareSandboxPayouts(review(await apply(s,event(c,'c2'))));const [p,q]=sandboxCommands(s);s=await apply(s,event(p,'p1','failed'));assert.deepEqual(sandboxCommands(s),[q]);s=await apply(s,event(p,'p2'));assert.equal(s.payouts[0].status,'confirmed');
});
