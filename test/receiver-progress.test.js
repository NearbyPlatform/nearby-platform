import test from 'node:test';
import assert from 'node:assert/strict';
import {receiverProgress} from '../apps/web/logistics-contract.js';
test('receiver timeline displays only broad milestones and a truthful next expected step',()=>{
 for(const [index,status] of ['booked','picked_up','in_transit','delivered'].entries()){
   const p=receiverProgress(status);
   assert.equal(p.stages.filter(s=>s.state==='current').length,1);
   assert.equal(p.stages[index].id,status);
   assert.equal(p.stages.filter(s=>s.state==='pending').length,3-index);
   assert.ok(p.next.length>10);assert.equal(p.location,undefined);assert.equal(p.eta,undefined);
 }
});
test('exceptions or cancellations do not falsely predict delivery or show completed milestones',()=>{
 for(const s of ['cancelled','exception'])assert.deepEqual(receiverProgress(s).stages,[]);
 assert.equal(receiverProgress('unknown'),null);
});

import {publicCheckpoints,providerProgrammes,validProviderTrack} from '../apps/web/logistics-contract.js';
test('recorded checkpoint projection strips private fields, rejects unknown and duplicate events',()=>{
 const at='2026-12-27T10:00:00Z';
 assert.deepEqual(publicCheckpoints([{kind:'origin_received',at,address:'private',gps:[1,2]}]),[{kind:'origin_received',at}]);
 assert.equal(publicCheckpoints([{kind:'gps',at}]),null);
 assert.equal(publicCheckpoints([{kind:'origin_received',at:'bad'}]),null);
 assert.equal(publicCheckpoints([{kind:'origin_received',at},{kind:'origin_received',at}]),null);
 assert.equal(publicCheckpoints(undefined),undefined);
});
test('programme preferences cannot map to administrator or unrelated roles',()=>{
 for(const p of providerProgrammes){assert.equal(validProviderTrack(p.role,p.id),true);assert.equal(validProviderTrack('administrator',p.id),false);}
 assert.equal(validProviderTrack('rider','fleet'),false);assert.equal(validProviderTrack('outlet','walk'),false);
});
