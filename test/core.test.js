import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, DEMO_ROLES, can } from '../packages/core/modules.js';
import { createLogisticsStore, demoOffers, QUOTE_TTL_MS, validateLedgerBatch, money } from '../packages/core/logistics.js';
const route = { origin:'Lagos',destination:'Abuja',parcelType:'small' };
const key = 'request-0001';
test('12 uniquely named modules; only Logistics is preview', () => {
  assert.equal(MODULES.length,12);
  assert.equal(new Set(MODULES.map(m=>m.id)).size,12);
  assert.deepEqual(MODULES.filter(m=>m.status==='internal_preview').map(m=>m.id),['logistics']);
});
test('admin and partners do not inherit customer booking access', () => {
  assert.equal(Object.keys(DEMO_ROLES).length,8);
  assert.equal(can('customer','booking:create'),true);
  assert.equal(can('merchant','booking:create'),true);
  for(const role of ['administrator','rider','owner','outlet','carrier','transport_partner','__proto__']) assert.equal(can(role,'booking:create'),false);
  assert.equal(can('customer','admin:view'),false);
});
test('quote rates are labelled demo, exact minor units and transparent', () => {
  for(const offer of demoOffers(route)){
    assert.equal(offer.source,'demo'); assert.equal(offer.amount.currency,'NGN');
    assert.equal(offer.amount.minor,Object.values(offer.breakdown).reduce((a,b)=>a+b,0));
  }
  assert.throws(()=>demoOffers({...route,parcelType:'unknown'}),{code:'invalid_route'});
  assert.throws(()=>money(1.2),{code:'invalid_money'});
  assert.throws(()=>money(-1),{code:'invalid_money'});
});
test('idempotency returns original booking and rejects conflicts', () => {
  const store=createLogisticsStore(), q=store.quote('a',route);
  const request={quoteId:q.id,providerId:q.offers[0].providerId};
  const b=store.book('a',request,key);
  assert.deepEqual(store.book('a',request,key),b);
  assert.equal(store.list('a').length,1);
  assert.throws(()=>store.book('a',{...request,providerId:q.offers[1].providerId},key),{code:'idempotency_conflict'});
  assert.equal(b.paymentStatus,'not_collected');
});
test('expired quotes and invalid providers cannot be booked', () => {
  let now=0; const store=createLogisticsStore({now:()=>now}); const q=store.quote('a',route);
  assert.throws(()=>store.book('a',{quoteId:q.id,providerId:'invented'},key),{code:'invalid_provider'});
  now=QUOTE_TTL_MS;
  assert.throws(()=>store.book('a',{quoteId:q.id,providerId:q.offers[0].providerId},key),{code:'quote_expired'});
});
test('bookings, quotes and tracking isolate demo session owners', () => {
  const store=createLogisticsStore(), q=store.quote('a',route);
  const request={quoteId:q.id,providerId:q.offers[0].providerId};
  assert.throws(()=>store.book('b',request,key),{code:'not_found'});
  const b=store.book('a',request,key);
  assert.deepEqual(store.list('b'),[]);
  assert.throws(()=>store.get('b',b.id),{code:'not_found'});
  assert.throws(()=>store.advance('b',b.id),{code:'not_found'});
  assert.equal('owner' in b,false);
});
test('tracking advances sequentially and terminal bookings cannot repeat', () => {
  const store=createLogisticsStore(), q=store.quote('a',route);
  const b=store.book('a',{quoteId:q.id,providerId:q.offers[0].providerId},key);
  for(const state of ['picked_up','in_transit','delivered']) assert.equal(store.advance('a',b.id).status,state);
  assert.equal(store.get('a',b.id).events.length,4);
  assert.throws(()=>store.advance('a',b.id),{code:'terminal_status'});
});
test('double-entry validator rejects imbalance, noninteger and zero amounts', () => {
  const lines=[{account:'cash',side:'debit',minor:100,currency:'NGN'},{account:'partner-payable',side:'credit',minor:100,currency:'NGN'}];
  assert.deepEqual(validateLedgerBatch(lines),{balanced:true,totalMinor:'100',currency:'NGN'});
  assert.throws(()=>validateLedgerBatch([lines[0],{...lines[1],minor:99}]),{code:'unbalanced_ledger'});
  assert.throws(()=>validateLedgerBatch([lines[0],{...lines[1],minor:1.2}]),{code:'invalid_money'});
  assert.throws(()=>validateLedgerBatch([{...lines[0],minor:0},lines[1]]),{code:'invalid_ledger'});
});
