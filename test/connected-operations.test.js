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

import {departmentSpec,departmentLane,departmentModel} from '../apps/web/connected-operations.js';
const portalRoles=['customer','merchant','rider','owner','outlet','carrier','transport_partner','administrator'];
const route={origin:'Abuja',destination:'Lagos',type:'interstate',parcelDetails:{weightKg:1.25,description:'Carton'}};
const record=(status,step,maxStep=1,actionAllowed=false)=>({status,route,ownTask:{step,maxStep,actionAllowed},tasks:[],handoffAllowed:false});
test('eight roles partition actual lifecycle records into purpose-specific lanes',()=>{
 assert.equal(new Set(portalRoles.map(r=>departmentSpec(r).layout)).size,8);
 assert.deepEqual([departmentLane('customer',record('booked',0)),departmentLane('customer',record('booked',1)),departmentLane('customer',record('picked_up',1)),departmentLane('customer',record('delivered',1))],['prepare','handover','moving','delivered']);
 assert.deepEqual([departmentLane('merchant',record('booked',0)),departmentLane('merchant',record('booked',1)),departmentLane('merchant',record('in_transit',1))],['prepare','handover','shipped']);
 assert.deepEqual(['booked','picked_up','in_transit','delivered'].map(status=>departmentLane('rider',{status})),['collect','hub','delivery','complete']);
 assert.deepEqual(['booked','picked_up','in_transit','delivered'].map(status=>departmentLane('outlet',{status})),['expected','receive','received','received']);
 assert.deepEqual([departmentLane('owner',record('booked',0)),departmentLane('owner',record('booked',1)),departmentLane('owner',record('delivered',1))],['requested','confirmed','complete']);
 assert.deepEqual([departmentLane('carrier',record('booked',0)),departmentLane('carrier',record('booked',1)),departmentLane('carrier',record('delivered',1))],['accept','coordinate','complete']);
 assert.deepEqual([0,1,2].map(step=>departmentLane('transport_partner',record('in_transit',step,2))),['manifest','arrival','complete']);
 assert.deepEqual([departmentLane('administrator',record('in_transit',0)),departmentLane('administrator',record('delivered',0)),departmentLane('administrator',record('delivered',1))],['inflight','review','closed']);
 for(const role of portalRoles){
   const m=departmentModel(role,[record('booked',0),record('in_transit',1),record('delivered',1)]);
   assert.equal(Object.values(m.counts).reduce((s,n)=>s+n,0),3,role+' classifies every record exactly once');
   assert.equal(Object.values(departmentModel(role,[]).counts).reduce((s,n)=>s+n,0),0);
 }
});
test('department metrics count only assigned records, never invent weights or ready actions',()=>{
 const a={...record('booked',0,1,false),id:'waiting'};
 const b={...record('booked',0,1,true),id:'ready'};
 const c={...record('delivered',1),id:'completed'};
 const d={...record('booked',0,1,false),id:'unknown',route:{origin:'Abuja',destination:'Lagos'}};
 const m=departmentModel('owner',[a,c,d,b]);
 assert.deepEqual(m.views.map(v=>v.record.id),['ready','waiting','unknown','completed']);
 assert.equal(m.next.record.id,'ready');assert.equal(m.ready,1);assert.equal(m.waiting,2);assert.equal(m.done,1);
 assert.equal(m.active,3);assert.equal(m.weightKg,2.5);assert.equal(m.declaredCount,2);assert.equal(m.unknownWeight,1);
 const t=departmentModel('transport_partner',[record('booked',0,2),record('in_transit',2,2),{...record('booked',0,2),route:{...route,destination:'Kano'}}]);
 assert.deepEqual(t.routes.map(x=>[x.origin,x.destination,x.total,x.completed]),[['Abuja','Lagos',2,1],['Abuja','Kano',1,0]]);
});

test('destination custody UI never advertises last-mile delivery before release',()=>{
 const base={status:'in_transit',handoffAllowed:true,tasks:[],network:{hubReleasedAt:'2026-12-24',transfer:{arrivedAt:null,receivedAt:null,releasedAt:null}}};
 assert.equal(operationView('rider',base).ready,false);
 const arrived={...base,handoffAllowed:false,network:{...base.network,transfer:{...base.network.transfer,arrivedAt:'2026-12-24'}}};
 assert.equal(departmentLane('outlet',arrived),'receive');
 assert.equal(operationView('outlet',arrived).ready,true);
 assert.equal(operationView('outlet',arrived).done,false);
 const received={...arrived,network:{...arrived.network,transfer:{...arrived.network.transfer,receivedAt:'2026-12-24'}}};
 assert.equal(departmentLane('outlet',received),'received');
 assert.equal(operationView('outlet',received).done,true);
 const released={...received,handoffAllowed:true,network:{...received.network,transfer:{...received.network.transfer,releasedAt:'2026-12-24'}}};
 assert.equal(operationView('rider',released).ready,true);
});

test('direct delivery bypasses hub custody only after an explicit departure',()=>{
 const r={status:'picked_up',handoffAllowed:false,tasks:[],network:{routeMode:'direct_delivery'}};
 assert.equal(departmentLane('rider',r),'delivery');
 assert.equal(operationView('rider',r).ready,true);
 const moving={...r,status:'in_transit',handoffAllowed:true};
 assert.equal(operationView('rider',moving).ready,false);
 assert.equal(operationView('rider',{...moving,network:{...r.network,directDepartedAt:'2026-12-24'}}).ready,true);
});
