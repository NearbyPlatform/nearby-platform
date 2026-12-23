import test from 'node:test';
import assert from 'node:assert/strict';
import {operationView,operationTitle} from '../apps/web/connected-operations.js';
test('all eight operation desks use distinct names and server-authorized actions',()=>{
 const roles=['customer','merchant','rider','owner','outlet','carrier','transport_partner','administrator'];
 assert.equal(new Set(roles.map(operationTitle)).size,8);
 for(const role of roles){
   const task=['rider','outlet'].includes(role)?null:{step:0,maxStep:1,actionAllowed:true};
   const v=operationView(role,{status:'booked',ownTask:task,handoffAllowed:true,tasks:[]});
   assert.ok(v.title&&v.action&&v.ready&&!v.done);
   assert.equal(operationView(role,{status:'booked',ownTask:task?{...task,actionAllowed:false}:null,handoffAllowed:false}).ready,false);
 }
 const trip={status:'in_transit',ownTask:{step:1,maxStep:2,actionAllowed:true},tasks:[{step:1,maxStep:2},{step:1,maxStep:1}]};
 assert.equal(operationView('transport_partner',trip).action,'Confirm linehaul arrival');
 assert.equal(operationView('transport_partner',trip).completedSteps,4);
 assert.equal(operationView('transport_partner',trip).totalSteps,6);
});
