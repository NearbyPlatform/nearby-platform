import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';
const origin='https://nearby.example.invalid', token='fake.header.signature', id='11111111-1111-4111-8111-111111111111';
const env={NEARBY_HOSTED_ORIGIN:origin,NEARBY_HOSTED_ENABLE:'true',SUPABASE_URL:'https://nearby.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
const requests=[];
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
const handle=createHostedPilotHandler({env,fetcher:async(url,opt)=>{
 const name=url.split('/').at(-1),body=JSON.parse(opt.body);requests.push({name,body,auth:opt.headers.Authorization});
 if(name==='nearby_pilot_point_directory')return response({items:[{id,label:'Approved business',kind:'point',businessAddress:'Public business location',hours:'9am–5pm',areaId:'abj-wuse',maxKg:3,operatorId:'PRIVATE',slots:50}],bookingEnabled:false});
 return response({items:[],pilotOnly:true,bookingEnabled:false,capacityReserved:false});
}});
function req(path,role=null,body){
 return new Request(origin+'/api/v1/database/dispatch?nearby_route='+path,{method:body===undefined?'GET':'POST',headers:{...(role?{Cookie:'nearby_sb_access='+token+'; nearby_sb_portal='+role}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
test('verified directory exposes only public approved projection and no booking or operator data',async()=>{
 const r=await handle(req('point-directory'));assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{items:[{id,label:'Approved business',kind:'point',businessAddress:'Public business location',hours:'9am–5pm',areaId:'abj-wuse',maxKg:3}],bookingEnabled:false,pilotOnly:true});
 assert.equal(requests.at(-1).auth,undefined);
});
test('commissioning endpoints deny ungranted roles before reaching database',async()=>{
 for(const role of ['customer','merchant','carrier','transport_partner','rider','owner','outlet']){
  const before=requests.length;
  assert.equal((await handle(req('workforce-review',role,{}))).status,403);
  assert.equal((await handle(req('walking-preflight',role,{}))).status,403);
  assert.equal(requests.length,before);
 }
 assert.equal((await handle(req('workforce-review-list'))).status,401);
 assert.equal((await handle(req('point-manage','rider'))).status,403);
});
test('manager reviews require explicit attestation and revision and send only approved fields',async()=>{
 const data={userId:id,role:'rider',outcome:'approved',reference:id,days:30,expectedRevision:0,attested:true,programme:'walk'};
 for(const invalid of [{...data,attested:false},{...data,programme:'fleet'},{...data,identityNumber:'123'},{...data,days:366},{...data,expectedRevision:-1}])assert.equal((await handle(req('workforce-review','administrator',invalid))).status,400);
 assert.equal((await handle(req('workforce-review','administrator',data))).status,200);
 assert.deepEqual(requests.at(-1),{name:'nearby_pilot_workforce_review',auth:'Bearer '+token,body:{p_role:'administrator',p_user:id,p_target_role:'rider',p_outcome:'approved',p_reference:id,p_days:30,p_expected:0,p_attested:true,p_programme:'walk'}});
});
test('point submission and approval are separated; invalid capacity and consent fail',async()=>{
 const data={expectedRevision:0,label:'Verified business',kind:'point',businessAddress:'Public business location',hours:'9am–5pm',areaId:'abj-wuse',maxKg:3,slots:15,consent:true};
 for(const bad of [{...data,consent:false},{...data,slots:501},{...data,slots:1.5},{...data,operatorId:id}])assert.equal((await handle(req('point-action','outlet',{action:'submit',data:bad}))).status,400);
 assert.equal((await handle(req('point-action','administrator',{action:'submit',data}))).status,403);
 assert.equal((await handle(req('point-action','outlet',{action:'submit',data}))).status,200);
 assert.equal(requests.at(-1).body.p_role,'outlet');
 assert.equal((await handle(req('point-action','outlet',{action:'approve',data:{id,expectedRevision:1,attested:true}}))).status,403);
 assert.equal((await handle(req('point-action','administrator',{action:'approve',data:{id,expectedRevision:1,attested:false}}))).status,400);
 assert.equal((await handle(req('point-action','administrator',{action:'approve',data:{id,expectedRevision:1,attested:true}}))).status,200);
});
test('walking readiness check is a manager-only preflight and validates parcel fields',async()=>{
 const data={pickupId:'enu-independence',dropoffId:'enu-newhaven',weightKg:2,parcelType:'small'};
 assert.equal((await handle(req('walking-preflight','administrator',{...data,weightKg:0}))).status,400);
 const r=await handle(req('walking-preflight','administrator',data));assert.equal(r.status,200);
 assert.equal((await r.json()).capacityReserved,false);
 assert.deepEqual(requests.at(-1).body,{p_role:'administrator',p_pickup:data.pickupId,p_dropoff:data.dropoffId,p_weight:2,p_size:'small'});
});
