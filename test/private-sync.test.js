import test from 'node:test';
import assert from 'node:assert/strict';
import {privateSyncStream} from '../apps/api/private-sync.js';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';
import {createOperationSync,createLiveSignal,dispatchRecommendation,fleetCapacity,hubLookup,ledgerReconciliation,ledgerCsv} from '../apps/web/connected-operations.js';
import {coordinateProjection,sampleAnchor} from '../apps/web/map-provider.js';
import {getSamplePoint} from '../apps/web/location-preview.js';

const topic='nearby-sync:20000000-0000-4000-8000-000000000001:customer';
class FakeSocket extends EventTarget{
 sent=[];closed=false;
 send(s){this.sent.push(JSON.parse(s));}
 close(){this.closed=true;}
 message(m){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(m)}));}
}
test('private server-side stream never forwards credentials, payloads or another channel',async()=>{
 const socket=new FakeSocket(),controller=new AbortController(),frames=[];
 const stream=privateSyncStream({url:'https://nearby-test.supabase.co',publishableKey:'sb_publishable_fixture',token:'server.jwt.only',topic,signal:controller.signal,socketFactory:url=>{assert.equal(new URL(url).hostname,'nearby-test.supabase.co');assert.equal(new URL(url).protocol,'wss:');assert.ok(!url.includes('server.jwt.only'));return socket;}});
 const reader=stream.getReader();socket.dispatchEvent(new Event('open'));assert.equal(socket.sent[0].payload.access_token,'server.jwt.only');assert.equal(socket.sent[0].payload.config.private,true);
 socket.message({topic:'realtime:other',event:'phx_reply',ref:'1',payload:{status:'ok'}});
 socket.message({topic:'realtime:'+topic,event:'phx_reply',ref:'1',payload:{status:'ok'}});
 frames.push(new TextDecoder().decode((await reader.read()).value));
 socket.message({topic:'realtime:other',event:'broadcast',payload:{event:'changed',pin:'BAD'}});
 socket.message({topic:'realtime:'+topic,event:'broadcast',payload:{event:'changed',payload:{pin:'SECRET',role:'SECRET'}}});
 socket.message({topic:'realtime:'+topic,event:'broadcast',payload:{event:'changed'}});
 frames.push(new TextDecoder().decode((await reader.read()).value));controller.abort();
 assert.deepEqual(frames,['event: ready\ndata: {}\n\n','event: changed\ndata: {}\n\n']);assert.equal((await reader.read()).done,true);assert.ok(socket.closed);
});
test('private server-side stream refuses failed join and cleans up on abort',async()=>{
 const socket=new FakeSocket();const reader=privateSyncStream({url:'https://nearby-test.supabase.co',publishableKey:'sb_publishable_fixture',token:'fixture',topic,socketFactory:()=>socket}).getReader();
 socket.dispatchEvent(new Event('open'));socket.message({topic:'realtime:'+topic,event:'phx_reply',ref:'1',payload:{status:'error'}});
 assert.equal((await reader.read()).done,true);assert.equal(socket.closed,true);
});
test('hosted relay requires enabled approved origin, authenticated grant and SSE accept',async()=>{
 const origin='https://nearby.example.invalid',env={NEARBY_HOSTED_ORIGIN:origin,NEARBY_HOSTED_ENABLE:'true',SUPABASE_URL:'https://nearby-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'},cookie='nearby_sb_access=one.two.three; nearby_sb_portal=customer';
 const request=(headers={})=>new Request(origin+'/api/v1/database/dispatch?nearby_route=sync-stream',{headers:{Accept:'text/event-stream',...headers}});
 const never=()=>{throw Error('Unexpected upstream call');};
 assert.equal((await createHostedPilotHandler({env,fetcher:never})(request({Cookie:cookie}))).status,503);
 const enabled={...env,NEARBY_REALTIME_ENABLE:'true'},socket=new FakeSocket();
 const handler=createHostedPilotHandler({env:enabled,fetcher:async(url,opts)=>{
   assert.ok(url.endsWith('/nearby_pilot_sync_topic'));assert.deepEqual(JSON.parse(opts.body),{p_role:'customer'});assert.equal(opts.headers.Authorization,'Bearer one.two.three');
   return new Response(JSON.stringify({topic}));
 },socketFactory:()=>socket});
 assert.equal((await handler(request())).status,401);
 assert.equal((await handler(request({Cookie:cookie,Origin:'https://other.example.invalid'}))).status,403);
 assert.equal((await handler(request({Cookie:cookie,Accept:'application/json'}))).status,406);
 const response=await handler(request({Cookie:cookie}));
 assert.equal(response.status,200);assert.ok(response.headers.get('content-type').includes('text/event-stream'));assert.equal(response.headers.get('cache-control'),'no-store');
 socket.dispatchEvent(new Event('open'));socket.message({topic:'realtime:'+topic,event:'phx_reply',ref:'1',payload:{status:'ok'}});
 const reader=response.body.getReader();assert.equal(new TextDecoder().decode((await reader.read()).value),'event: ready\ndata: {}\n\n');await reader.cancel();assert.ok(socket.closed);
});
test('live client only trusts ready, coalesces reconnects and closes when inactive',()=>{
 const sockets=[],timers=new Map(),states=[],hints=[];let id=0;
 const live=createLiveSignal({url:'/sync-stream',connect:()=>{const e=new FakeSocket();sockets.push(e);return e;},onState:x=>states.push(x),onSignal:()=>hints.push(1),schedule:(f,ms)=>{timers.set(++id,{f,ms});return id;},cancel:key=>timers.delete(key)});
 live.start();sockets[0].dispatchEvent(new Event('open'));sockets[0].dispatchEvent(new Event('changed'));assert.equal(hints.length,0);
 sockets[0].dispatchEvent(new Event('ready'));sockets[0].dispatchEvent(new Event('changed'));assert.deepEqual(states,[true]);assert.equal(hints.length,2);
 sockets[0].dispatchEvent(new Event('error'));assert.equal(sockets[0].closed,true);assert.deepEqual(states,[true,false]);assert.equal([...timers.values()][0].ms,600);
 const [key,{f}]=timers.entries().next().value;timers.delete(key);f();assert.equal(sockets.length,2);live.stop();assert.ok(sockets[1].closed);assert.equal(timers.size,0);sockets[1].dispatchEvent(new Event('ready'));assert.equal(hints.length,2);
});
test('wake during a pending synchronization schedules a follow-up without stale overlap',async()=>{
 let timer,wait;const reads=[];const sync=createOperationSync({read:()=>new Promise(r=>reads.push(r)),apply:()=>{},schedule:(f,ms)=>{timer=f;wait=ms;return 1;},cancel:()=>{timer=null;}});
 sync.start();assert.equal(wait,12000);timer();assert.equal(reads.length,1);sync.hint();sync.hint();assert.equal(reads.length,1);reads[0]({});await Promise.resolve();await Promise.resolve();assert.equal(wait,400);timer();assert.equal(reads.length,2);sync.stop();reads[1]({});await Promise.resolve();
});
test('dispatch advisory ranks only eligible vehicles by area, capacity and tie break',()=>{
 const r={route:{pickup:getSamplePoint('abj-wuse'),parcelDetails:{weightKg:1.25}}};
 const fleet=[{id:'a',label:'large',areaId:'abj-wuse',capacityKg:10,reservedKg:0,available:true},{id:'b',label:'tight',areaId:'abj-wuse',capacityKg:2,reservedKg:0,available:true},{id:'c',label:'overloaded',areaId:'abj-wuse',capacityKg:2,reservedKg:1,available:true},{id:'d',label:'wrong state',areaId:'lag-ikeja',capacityKg:20,reservedKg:0,available:true},{id:'e',label:'offline',areaId:'abj-wuse',capacityKg:5,reservedKg:0,available:false}];
 const presence={areaId:'abj-wuse',available:true},model=dispatchRecommendation(r,fleet,presence,getSamplePoint,sampleAnchor);
 assert.equal(model.choice.id,'b');assert.deepEqual(model.eligible.map(v=>v.id),['b','a']);assert.deepEqual(model.candidates.slice(2).map(v=>v.reason),['Insufficient capacity','Outside pickup region','Offline']);
 assert.equal(dispatchRecommendation(r,fleet,{...presence,available:false},getSamplePoint,sampleAnchor).choice,null);
 assert.equal(dispatchRecommendation(r,fleet,{...presence,areaId:'lag-ikeja'},getSamplePoint,sampleAnchor).choice,null);
 assert.deepEqual(fleetCapacity(fleet),{total:5,online:4,capacity:39,reserved:1,available:33,utilization:3});
});
test('hub lookup uses exact assigned tracking; ledger reconciliation and CSV stay scoped',()=>{
 const rows=[{id:'a',tracking:'PILOT-ABC',network:{settledAt:'today',financial:{amountMinor:300,shares:[{role:'rider',amountMinor:100},{role:'platform',amountMinor:200}]}}},{id:'b',tracking:'PILOT-DEF',network:{financial:{amountMinor:300,shares:[{role:'rider',amountMinor:100}]}}}];
 assert.equal(hubLookup(rows,' pilot-abc ').id,'a');assert.equal(hubLookup(rows,'PILOT-GHI'),null);
 assert.equal(ledgerReconciliation(rows).balanced,1);assert.equal(ledgerReconciliation(rows).exceptions,1);
 const csv=ledgerCsv(rows,'rider');assert.ok(csv.includes('"100"'));assert.ok(!csv.includes('"300"'));assert.ok(csv.includes('"Simulated settled"'));
});
test('coordinate-only diagram preserves direction and avoids degenerate projection',()=>{
 const a={coordinates:[7.5,9],number:'A'},b={coordinates:[3.3,6.6],number:'B'};
 const [x,y]=coordinateProjection([a,b]);assert.ok(x.x>y.x&&x.y<y.y);assert.ok([x,y].every(p=>p.x>=0&&p.x<=600&&p.y>=0&&p.y<=220));
 assert.deepEqual(coordinateProjection([a,a]).map(p=>[p.x,p.y]),[[300,110],[300,110]]);
});
