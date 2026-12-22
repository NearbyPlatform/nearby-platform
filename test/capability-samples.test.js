import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardAreas} from '../apps/web/ecosystem-plan.js';
import {capabilitySamples,createCapabilityStore} from '../apps/web/capability-samples.js';

test('every non-queue area has role-specific fictional sample records and a review outcome',()=>{
  let total=0;
  for(const [role,areas] of Object.entries(dashboardAreas)){
    const expected=areas.filter(a=>!a.previewView).map(a=>a.id).sort();
    assert.deepEqual(Object.keys(capabilitySamples[role]).sort(),expected);
    const store=createCapabilityStore(role);
    for(const id of expected){
      total++;
      const spec=capabilitySamples[role][id];
      assert.ok(spec.kind&&spec.action&&spec.review&&spec.outcome);
      assert.equal(spec.records.length,2);
      for(const r of spec.records)assert.ok(r.title&&r.subtitle&&r.details.length>=3);
      assert.equal(store.list(role,id).filter(r=>r.status==='ready').length,1);
      assert.equal(store.list(role,id).filter(r=>r.status==='reviewed').length,1);
    }
  }
  assert.equal(total,42);
});
for(const [role,areas] of Object.entries(capabilitySamples)){
  test(role+' sample capability review is scoped, one-time and resettable',()=>{
    const store=createCapabilityStore(role),other=role==='customer'?'merchant':'customer';
    for(const id of Object.keys(areas)){
      const list=store.list(role,id),record=list[0];
      assert.throws(()=>store.list(other,id),/unavailable/);
      assert.throws(()=>store.review(other,id,record.id),/unavailable/);
      assert.throws(()=>store.review(role,id,'bad-id'),/not found/);
      assert.throws(()=>store.list(role,'unknown'),/unavailable/);
      const clone=store.get(role,id,record.id);clone.title='changed';assert.notEqual(store.get(role,id,record.id).title,'changed');
      assert.equal(store.review(role,id,record.id).status,'reviewed');
      assert.equal(store.list(role,id).filter(r=>r.status==='reviewed').length,2);
      assert.throws(()=>store.review(role,id,record.id),/already/);
      // A different area or new role session cannot inherit a sample review.
      assert.equal(createCapabilityStore(role).get(role,id,record.id).status,'ready');
      assert.equal(store.reset(role,id)[0].status,'ready');
      assert.equal(store.list(role,id)[1].status,'reviewed');
    }
  });
}
