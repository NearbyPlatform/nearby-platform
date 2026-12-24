import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoadRouting} from '../apps/api/road-routing.js';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';

const origin='https://pilot.example.invalid',router='https://router.example.invalid',id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const env={NEARBY_HOSTED_ORIGIN:origin,NEARBY_HOSTED_ENABLE:'true',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',NEARBY_ROUTING_ENABLE:'true',NEARBY_ROUTING_OSRM_URL:router};
const stops={pickup:{lng:7.49512,lat:9.06123,address:'synthetic private pickup'},dropoff:{lng:7.52456,lat:9.08912,address:'synthetic private dropoff'}};
const response=value=>new Response(JSON.stringify(value));
const result={code:'Ok',routes:[{distance:5800.9,duration:640.2}],waypoints:[{location:[stops.pickup.lng,stops.pickup.lat]},{location:[stops.dropoff.lng,stops.dropoff.lat]}]};
const expected={provider:'OSRM',distanceMeters:5801,durationSeconds:640,estimated:true,trafficAware:false};
test('routing disabled by default and rejects unsafe configured origins',()=>{
 for(const e of [{},{...env,NEARBY_ROUTING_ENABLE:'false'},...['http://router.example.invalid','https://localhost','https://127.0.0.1','https://x.example.invalid/path','https://u:p@x.example.invalid','https://x.example.invalid?token=secret','https://x.example.invalid:8080'].map(url=>({...env,NEARBY_ROUTING_OSRM_URL:url}))])assert.equal(createRoadRouting(e),null);
});
test('routing sends only declared coordinates and bounded OSRM request, returns advisory road metrics',async()=>{
 const routing=createRoadRouting(env,async(url,opts)=>{
   assert.equal(url,router+'/route/v1/driving/7.49512,9.06123;7.52456,9.08912?overview=false&steps=false&alternatives=false');assert.equal(opts.redirect,'error');assert.deepEqual(opts.headers,{Accept:'application/json'});assert.equal(opts.cache,'no-store');return response(result);
 });
 assert.deepEqual(await routing(stops),expected);
});
test('missing, identical, foreign and non-numeric pins never contact provider',async()=>{
 let calls=0;const routing=createRoadRouting(env,async()=>{calls++;return response(result);});
 for(const s of [null,{pickup:stops.pickup,dropoff:stops.pickup},{...stops,pickup:{lng:180,lat:9}},{...stops,pickup:{lng:'7.5',lat:9}}])await assert.rejects(routing(s),{code:'routing_stops'});
 assert.equal(calls,0);
});
test('provider failures, oversized response, remote snaps and impossible route metrics fail closed',async()=>{
 for(const value of [{code:'NoRoute'}, {...result,routes:[{distance:1,duration:640}]},{...result,routes:[{distance:5801,duration:0}]},{...result,waypoints:[{location:[10,9]},result.waypoints[1]]},'x'.repeat(40000)])await assert.rejects(createRoadRouting(env,async()=>response(value))(stops),{code:'routing_unavailable'});
 await assert.rejects(createRoadRouting(env,async()=>{throw Error('connection failed');})(stops),{code:'routing_unavailable'});
});
test('hosted road endpoint requires same origin, auth, consent and role-scoped shipment; no extra coordinates accepted',async()=>{
 let providerCalls=0,dbCalls=0,visible=true,limited=false,missingMigration=false;
 const handler=createHostedPilotHandler({env,fetcher:async(url,opts)=>{
   if(url.startsWith(router)){providerCalls++;return response(result);}
   dbCalls++;assert.equal(JSON.parse(opts.body).p_role,'rider');assert.equal(opts.headers.Authorization,'Bearer fake.header.signature');
   if(url.endsWith('/nearby_pilot_network'))return response({networkEnabled:true,items:[]});
   assert.ok(url.endsWith('/nearby_pilot_road_attempt'));assert.deepEqual(JSON.parse(opts.body),{p_role:'rider',p_booking_id:id});
   if(missingMigration)return new Response(JSON.stringify({code:'PGRST202'}),{status:404});
   if(!visible)return new Response(JSON.stringify({message:'not_found'}),{status:404});
   if(limited)return new Response(JSON.stringify({message:'routing_capacity'}),{status:429});
   return response(Object.fromEntries(['pickup','dropoff'].map(k=>[k,{lng:stops[k].lng,lat:stops[k].lat}])));
 }});
 const request=(body,headers={},auth=true)=>new Request(origin+'/api/v1/database/dispatch?nearby_route=road-route',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Cookie:'nearby_sb_access=fake.header.signature; nearby_sb_portal=rider'}:{}),...headers},body:JSON.stringify(body)});
 assert.equal((await handler(request({bookingId:id,consent:true},{},false))).status,401);
 assert.equal((await handler(request({bookingId:id,consent:true},{Origin:'https://other.example.invalid'}))).status,403);
 for(const body of [{bookingId:id},{bookingId:id,consent:false},{bookingId:id,consent:true,stops}])assert.equal((await handler(request(body))).status,400);
 assert.equal(dbCalls,0);
 visible=false;assert.equal((await handler(request({bookingId:id,consent:true}))).status,404);assert.equal(providerCalls,0);
 visible=true;const accepted=await handler(request({bookingId:id,consent:true}));assert.equal(accepted.status,200);assert.deepEqual(await accepted.json(),expected);assert.equal(providerCalls,1);
 limited=true;assert.equal((await handler(request({bookingId:id,consent:true}))).status,429);assert.equal(providerCalls,1);
 missingMigration=true;assert.equal((await handler(request({bookingId:id,consent:true}))).status,502);assert.equal(providerCalls,1);
 const snapshot=await handler(new Request(origin+'/api/v1/database/dispatch?nearby_route=network',{headers:{Cookie:'nearby_sb_access=fake.header.signature; nearby_sb_portal=rider'}}));assert.equal((await snapshot.json()).roadRoutingAvailable,true);
 const disabled=createHostedPilotHandler({env:{...env,NEARBY_ROUTING_ENABLE:'false'},fetcher:()=>{throw Error('No upstream should be called');}});
 assert.equal((await disabled(request({bookingId:id,consent:true}))).status,503);
});
