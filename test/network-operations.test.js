import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import {createOperationSync,operationView,trackingQrMatrix,networkMoneySummary} from '../apps/web/connected-operations.js';
test('auto-sync is single-flight, discards invalidated replies, backs off and cancels after logout',async()=>{
 const timers=new Map();let next=0,delay=0,active=true,requests=[],applied=[],errors=0;
 const sync=createOperationSync({read:()=>new Promise((resolve,reject)=>requests.push({resolve,reject})),apply:r=>applied.push(r),onError:()=>errors++,canRun:()=>active,interval:10,maxDelay:40,schedule:(fn,ms)=>{delay=ms;const id=++next;timers.set(id,fn);return id;},cancel:id=>timers.delete(id)});
 const run=()=>{const [id,fn]=timers.entries().next().value;timers.delete(id);fn();};
 sync.start();assert.equal(delay,10);active=false;run();assert.equal(requests.length,0);active=true;run();assert.equal(requests.length,1);
 sync.wake();assert.equal(timers.size,0);sync.invalidate();run();assert.equal(requests.length,1);
 requests[0].resolve('obsolete');await Promise.resolve();await Promise.resolve();assert.deepEqual(applied,[]);
 run();requests[1].resolve('new');await Promise.resolve();await Promise.resolve();assert.deepEqual(applied,['new']);
 run();requests[2].reject(Error('offline'));await Promise.resolve();await Promise.resolve();assert.equal(errors,1);assert.equal(delay,20);
 run();sync.stop();requests[3].resolve('logged out');await Promise.resolve();await Promise.resolve();assert.deepEqual(applied,['new']);assert.equal(timers.size,0);
});
test('enhanced operation readiness honors assigned vehicle and custody release in addition to server gates',()=>{
 const owner={status:'booked',ownTask:{step:0,maxStep:1,actionAllowed:true},network:{allocated:false}};
 assert.equal(operationView('owner',owner).ready,false);owner.network.allocated=true;assert.equal(operationView('owner',owner).ready,true);
 const rider={status:'in_transit',handoffAllowed:true,network:{hubReleasedAt:null}};
 assert.equal(operationView('rider',rider).ready,false);rider.network.hubReleasedAt='2026-12-23';assert.equal(operationView('rider',rider).ready,true);
 const line={status:'in_transit',ownTask:{step:1,maxStep:2,actionAllowed:true},network:{hubReleasedAt:null}};
 assert.equal(operationView('transport_partner',line).ready,false);line.network.hubReleasedAt='2026-12-23';assert.equal(operationView('transport_partner',line).ready,true);
});
test('QR labels are deterministic local 29x29 symbols and reject non-alphanumeric data',()=>{
 const ref='PILOT-0123456789ABCDEF0123456789ABCDEF',m=trackingQrMatrix(ref);
 assert.equal(m.length,29);assert.ok(m.every(r=>r.length===29&&r.every(v=>typeof v==='boolean')));
 assert.deepEqual(m,trackingQrMatrix(ref));assert.notDeepEqual(m,trackingQrMatrix(ref+'A'));
 for(const [cx,cy] of [[3,3],[25,3],[3,25]]){assert.equal(m[cy][cx],true);assert.equal(m[cy+2][cx],false);assert.equal(m[cy+3][cx],true);}
 assert.throws(()=>trackingQrMatrix('lowercase'));assert.throws(()=>trackingQrMatrix('A'.repeat(78)));assert.throws(()=>trackingQrMatrix(''));
});
test('ledger summaries never display another role’s share as a balance or fabricate payment',()=>{
 const records=[{id:'1',tracking:'PILOT-1',network:{settledAt:null,financial:{amountMinor:100000,shares:[{role:'rider',amountMinor:25000}]}}},{id:'2',tracking:'PILOT-2',network:{settledAt:'today',financial:{amountMinor:200000,shares:[{role:'rider',amountMinor:50000}]}}},{id:'3'}];
 assert.deepEqual(networkMoneySummary(records,'rider').rows.map(r=>r.amount),[25000,50000]);
 assert.equal(networkMoneySummary(records,'rider').settled,50000);assert.equal(networkMoneySummary(records,'customer').pending,100000);
 assert.equal(networkMoneySummary(records,'owner').pending,0);assert.equal(networkMoneySummary(records,'owner').settled,0);
});

test('independent portable QR decoder reads actual Nearby references with rotation and inverse contrast',()=>{
 const ref='PILOT-0123456789ABCDEF0123456789ABCDEF',matrix=trackingQrMatrix(ref),size=296,unit=8;
 for(const [rotation,invert] of [[0,false],[1,false],[2,false],[3,true]]){
  const pixels=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   let a=Math.floor(x/unit)-4,b=Math.floor(y/unit)-4;
   for(let r=0;r<rotation;r++)[a,b]=[b,28-a];
   const dark=!!matrix[b]?.[a],v=(dark!==invert)?0:255,i=(y*size+x)*4;
   pixels[i]=pixels[i+1]=pixels[i+2]=v;pixels[i+3]=255;
  }
  assert.equal(jsQR(pixels,size,size,{inversionAttempts:'attemptBoth'})?.data,ref);
 }
 const empty=new Uint8ClampedArray(size*size*4).fill(255);
 assert.equal(jsQR(empty,size,size),null);
});
