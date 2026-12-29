import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,statSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {openCommercialJournal} from '../packages/core/commercial-journal.js';

const fixture=(id='synthetic-a')=>({bookingId:id,amountMinor:10000,allocations:[{beneficiaryId:'rider',amountMinor:4000},{beneficiaryId:'carrier',amountMinor:6000}]});
const review={deliveryVerified:true,reviewApproved:true,disputeOpen:false};
const secret='synthetic-journal-fixture-only';
const sign=event=>({event,signature:createHmac('sha256',secret).update(JSON.stringify(event)).digest('hex')});
const verify=async raw=>{const actual=Buffer.from(raw.signature||'','hex'),expected=Buffer.from(sign(raw.event).signature,'hex');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('Invalid signature');return raw.event;};
const evidence=(claim,eventId,status='confirmed',patch={})=>sign({mode:'sandbox',kind:claim.command.kind,eventId,reference:claim.command.reference,currency:'NGN',amountMinor:claim.command.amountMinor,beneficiaryId:claim.command.beneficiaryId,status,...patch});
function context(t){
 const dir=mkdtempSync(join(tmpdir(),'nearby-sandbox-'));let now=10000;const sessions=new Set();
 const open=()=>{const db=openCommercialJournal(join(dir,'journal.sqlite'),{clock:()=>now});sessions.add(db);return db;};
 const close=db=>{db.close();sessions.delete(db);};
 t.after(()=>{for(const db of sessions)db.close();rmSync(dir,{recursive:true,force:true});});
 return {open,close,dir,filename:join(dir,'journal.sqlite'),advance:ms=>now+=ms};
}
test('durable outbox survives restart, preserves terms and holds exactly one collection command',t=>{
 const c=context(t),a=c.open(),seed=a.create(fixture());assert.equal(a.create(fixture()).collection.reference,seed.collection.reference);
 assert.throws(()=>a.create({...fixture(),amountMinor:10001,allocations:[{beneficiaryId:'rider',amountMinor:10001}]}),/Conflicting/);
 assert.equal(a.outbox(seed.bookingId).length,1);c.close(a);
 const b=c.open(),claim=b.claim();assert.equal(claim.action,'submit');assert.equal(claim.command.reference,seed.collection.reference);assert.equal(b.claim(),null);
 assert.equal(b.get(seed.bookingId).version,0);
});
test('two independent connections cannot claim one command; expiry converts submission into reconciliation',t=>{
 const c=context(t),a=c.open(),b=c.open();a.create(fixture());
 const first=a.claim({leaseMs:1000});assert.equal(first.action,'submit');assert.equal(b.claim(),null);
 c.advance(1001);const second=b.claim();assert.equal(second.action,'reconcile');assert.equal(second.command.idempotencyKey,first.command.idempotencyKey);assert.notEqual(first.leaseToken,second.leaseToken);
 assert.throws(()=>a.defer(first),/Stale/);assert.equal(b.defer(second,{delayMs:1000}),true);assert.equal(a.claim(),null);
 c.advance(1000);assert.equal(a.claim().action,'reconcile');
});
test('lost acknowledgement is reconciled without issuing another collection and persists confirmed state',async t=>{
 const c=context(t),a=c.open(),state=a.create(fixture()),external=new Map();
 const claim=a.claim({leaseMs:1000});external.set(claim.command.idempotencyKey,evidence(claim,'collection-1'));c.close(a);c.advance(1001);
 const b=c.open(),pending=b.claim();assert.equal(pending.action,'reconcile');const final=await b.reconcile(state.bookingId,external.get(pending.command.idempotencyKey),verify);
 assert.equal(final.collection.status,'confirmed');assert.equal(b.claim(),null);assert.equal(b.outbox(state.bookingId)[0].stage,'terminal');
 assert.equal((await b.reconcile(state.bookingId,external.get(pending.command.idempotencyKey),verify)).version,final.version);c.close(b);
 const restarted=c.open();assert.equal(restarted.get(state.bookingId).collection.status,'confirmed');assert.equal(restarted.claim(),null);
});
test('verified event ID collision across bookings rolls back aggregate and outbox atomically',async t=>{
 const c=context(t),db=c.open(),a=db.create(fixture('a')),b=db.create(fixture('b'));
 const first=db.claim(),second=db.claim();assert.notEqual(first.bookingId,second.bookingId);
 await db.reconcile(first.bookingId,evidence(first,'shared-event'),verify);
 const baseline=db.get(second.bookingId);
 await assert.rejects(db.reconcile(second.bookingId,evidence(second,'shared-event'),verify),/Global provider event ID conflict/);
 assert.deepEqual(db.get(second.bookingId),baseline);
 assert.equal(db.outbox(second.bookingId)[0].stage,'leased');
 assert.ok([a.bookingId,b.bookingId].includes(first.bookingId));
});
test('concurrent verified evidence and review uses fresh compare-and-swap state and verifies each event once',async t=>{
 const c=context(t),a=c.open(),b=c.open(),s=a.create(fixture()),claim=a.claim();let calls=0;
 const one=a.reconcile(s.bookingId,evidence(claim,'event-pending','pending'),async raw=>{calls++;return verify(raw)});
 const two=b.reconcile(s.bookingId,evidence(claim,'event-success'),async raw=>{calls++;return verify(raw)});
 b.review(s.bookingId,review);
 await Promise.all([one,two]);const result=a.get(s.bookingId);
 assert.equal(result.collection.status,'confirmed');assert.equal(result.reviewApproved,true);assert.equal(result.events.length,2);assert.equal(result.version,3);assert.equal(calls,2);
});
test('settlement gates, dispute freeze and in-flight reconciliation preserve balanced exact payouts',async t=>{
 const c=context(t),a=c.open(),b=c.open(),s=a.create(fixture()),claim=a.claim();
 assert.throws(()=>a.preparePayouts(s.bookingId),/Settlement blocked/);
 await a.reconcile(s.bookingId,evidence(claim,'payment'),verify);a.review(s.bookingId,review);a.preparePayouts(s.bookingId);
 const transfer=a.claim({leaseMs:1000});assert.equal(transfer.command.kind,'payout');
 b.review(s.bookingId,{...review,disputeOpen:true});assert.equal(b.claim(),null);
 c.advance(1001);const reconcile=b.claim();assert.equal(reconcile.action,'reconcile');assert.equal(reconcile.command.reference,transfer.command.reference);
 await b.reconcile(s.bookingId,evidence(reconcile,'payout-1'),verify);
 assert.equal(b.claim(),null);assert.ok(b.outbox(s.bookingId).some(x=>x.stage==='blocked'));
 b.review(s.bookingId,review);const remaining=b.claim();assert.equal(remaining.action,'submit');assert.notEqual(remaining.command.reference,transfer.command.reference);
 await b.reconcile(s.bookingId,evidence(remaining,'payout-2'),verify);assert.equal(b.claim(),null);
 const done=b.get(s.bookingId);assert.equal(done.payouts.filter(x=>x.status==='confirmed').reduce((n,p)=>n+p.amountMinor,0),done.amountMinor);
 assert.ok(b.outbox(s.bookingId).every(x=>x.stage==='terminal'));
});
test('invalid signature and amount are rejected without state mutation; verified failure does not resubmit',async t=>{
 const c=context(t),a=c.open(),s=a.create(fixture()),claim=a.claim();
 await assert.rejects(a.reconcile(s.bookingId,{event:{},signature:'bad'},verify),/Invalid signature/);
 await assert.rejects(a.reconcile(s.bookingId,evidence(claim,'wrong','confirmed',{amountMinor:123}),verify),/amount mismatch/);
 assert.deepEqual(a.get(s.bookingId),s);await a.reconcile(s.bookingId,evidence(claim,'failed','failed'),verify);assert.equal(a.claim(),null);assert.throws(()=>a.preparePayouts(s.bookingId),/Settlement blocked/);
});

test('journal file is private and refuses an existing world-readable database',t=>{
 const c=context(t);c.open();assert.equal(statSync(c.filename).mode&0o077,0);
 const unsafe=join(c.dir,'unsafe.sqlite');writeFileSync(unsafe,'',{mode:0o644});assert.throws(()=>openCommercialJournal(unsafe),/private regular file/);
});
test('independent worker threads concurrently contend for one durable claim',async t=>{
 const c=context(t),db=c.open();db.create(fixture());
 const moduleUrl=new URL('../packages/core/commercial-journal.js',import.meta.url).href;
 // Dynamic import in the isolated worker; both connections share the file.
 const source=`import {parentPort,workerData} from 'node:worker_threads';
 const {openCommercialJournal}=await import(workerData.moduleUrl);
 const db=openCommercialJournal(workerData.filename,{clock:()=>10000});
 parentPort.postMessage('ready');
 parentPort.once('message',()=>{try{parentPort.postMessage(db.claim());}finally{db.close();}});`;
 const workers=Array.from({length:4},()=>new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)),{workerData:{moduleUrl,filename:c.filename}}));
 t.after(()=>Promise.all(workers.map(w=>w.terminate())));
 const receive=w=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);});
 await Promise.all(workers.map(receive));const results=workers.map(receive);for(const w of workers)w.postMessage('claim');
 const claims=await Promise.all(results);assert.equal(claims.filter(Boolean).length,1);assert.equal(claims.find(Boolean).action,'submit');
});
