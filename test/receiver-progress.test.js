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
