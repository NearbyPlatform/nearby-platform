import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';
const origin='https://nearby-pilot.example.invalid';
const env={NEARBY_HOSTED_ORIGIN:origin,NEARBY_HOSTED_ENABLE:'true',SUPABASE_URL:'https://nearby-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
const token='fake.header.signature';
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
const path=route=>origin+'/api/v1/database/dispatch?nearby_route='+route;
const req=(route,body,headers={})=>new Request(path(route),{method:body?'POST':'GET',headers:{...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
test('signup is write-only invitation intake, not account creation, and requires consent and eligible role',async()=>{
 let calls=0;
 const handle=createHostedPilotHandler({env,fetcher:async(url,options)=>{
  calls++;assert.ok(url.endsWith('/nearby_pilot_request_access'));assert.equal(options.headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(options.body),{p_role:'rider',p_email:'tester@example.invalid',p_consent:true});
  return response({accepted:true,internal:'must not leak'});
 }});
 const valid={role:'rider',email:'tester@example.invalid',consent:true};
 for(const bad of [{...valid,role:'administrator'},{...valid,role:'unknown'},{...valid,consent:false},{...valid,email:'bad'},{...valid,password:'wrong'},{...valid,grant:true}])assert.equal((await handle(req('onboarding-request',bad))).status,400);
 assert.equal((await handle(req('onboarding-request',valid,{Origin:'https://other.example.invalid'}))).status,403);
 assert.equal(calls,0);
 const accepted=await handle(req('onboarding-request',valid));
 assert.equal(accepted.status,202);assert.deepEqual(await accepted.json(),{accepted:true});assert.equal(accepted.headers.getSetCookie().length,0);assert.equal(calls,1);
});
test('onboarding queue requires the administrator cookie and database grant',async()=>{
 let calls=0;
 const handle=createHostedPilotHandler({env,fetcher:async(url,options)=>{
   calls++;assert.ok(url.endsWith('/nearby_pilot_onboarding_list'));assert.equal(options.headers.Authorization,'Bearer '+token);
   assert.deepEqual(JSON.parse(options.body),{p_role:'administrator'});
   return response({message:'forbidden'},403);
 }});
 assert.equal((await handle(req('onboarding'))).status,401);
 assert.equal((await handle(req('onboarding',null,{Cookie:'nearby_sb_access='+token+'; nearby_sb_portal=customer'}))).status,403);
 assert.equal(calls,0);
 assert.equal((await handle(req('onboarding',null,{Cookie:'nearby_sb_access='+token+'; nearby_sb_portal=administrator'}))).status,403);
 assert.equal(calls,1);
});
test('provider invitation records an approved programme choice without granting accounts',async()=>{
 let calls=0;
 const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{
  calls++;assert.ok(url.endsWith('_request_provider_access'));assert.equal(options.headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(options.body),{p_role:'rider',p_email:'walker@example.invalid',p_consent:true,p_track:'walk'});return response({accepted:true,secret:'private'});
 }});
 const data={role:'rider',email:'walker@example.invalid',consent:true,providerTrack:'walk'};
 for(const bad of [{...data,providerTrack:'fleet'},{...data,role:'administrator'},{...data,providerTrack:'unverified'},{...data,consent:false},{...data,identityNumber:'123'}])assert.equal((await h(req('onboarding-request',bad))).status,400);
 const result=await h(req('onboarding-request',data));assert.equal(result.status,202);assert.deepEqual(await result.json(),{accepted:true});assert.equal(result.headers.getSetCookie().length,0);assert.equal(calls,1);
});
