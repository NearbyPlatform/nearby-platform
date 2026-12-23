import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewStore, modules, roles, money, statusText } from '../apps/web/preview-data.js';
import { MODULES } from '../packages/core/modules.js';
const route={origin:'Lagos',destination:'Abuja',parcelType:'small'};
const store=()=>{
  let n=0,clock=0;
  const s=createPreviewStore({now:()=>clock,id:()=>String(++n).padStart(32,'0')});
  return {s,advanceTime:ms=>clock+=ms};
};
test('UI catalog mirrors all roadmap module IDs and eight roles',()=>{
  assert.deepEqual(modules.map(m=>m.id),MODULES.map(m=>m.id));
  assert.equal(modules.filter(m=>m.status==='coming_soon').length,11);
  assert.equal(roles.length,8);
});
test('frontend mock quote has transparent price and no network dependency',()=>{
  const {s}=store(),q=s.quote(route);
  assert.equal(q.offers.length,3);assert.equal(q.mode,'demo');
  for(const o of q.offers){
    assert.equal(o.source,'demo');
    assert.equal(o.amount.minor,Object.values(o.breakdown).reduce((a,b)=>a+b,0));
  }
  assert.match(money(440000),/4,400/);
  assert.throws(()=>s.quote({...route,destination:'Unknown'}));
});
test('preview booking is idempotent and cannot forge quote or fees',()=>{
  const {s}=store(),q=s.quote(route),id=q.offers[0].providerId;
  const b=s.book(q,id,'request-key');assert.deepEqual(s.book(q,id,'request-key'),b);
  assert.equal(b.paymentStatus,'not_collected');
  assert.throws(()=>s.book(q,q.offers[1].providerId,'request-key'));
  assert.throws(()=>s.book({id:'unknown'},id,'request-new'));
  const mutated={...q,offers:[]};assert.equal(s.book(mutated,id,'request-other').offer.amount.minor,q.offers[0].amount.minor);
});
test('preview presents sequential tracking and a completed state',()=>{
  const {s}=store(),q=s.quote(route),b=s.book(q,q.offers[0].providerId,'request-key');
  for(const expected of ['picked_up','in_transit','delivered'])assert.equal(s.advance(b.id).status,expected);
  assert.equal(s.get(b.id).events.length,4);assert.equal(statusText('delivered'),'Delivered');
  assert.throws(()=>s.advance(b.id));
});
test('preview role change resets local data and denies partner booking',()=>{
  const {s}=store(),q=s.quote(route);s.book(q,q.offers[0].providerId,'request-key');
  s.setRole('rider');assert.equal(s.list().length,0);assert.throws(()=>s.quote(route));
  s.setRole('customer');assert.throws(()=>s.book(q,q.offers[0].providerId,'request-new'));
});
test('expired quotes require a fresh comparison',()=>{
  const {s,advanceTime}=store(),q=s.quote(route);
  advanceTime(15*60*1000);
  assert.throws(()=>s.book(q,q.offers[0].providerId,'request-key'));
});
