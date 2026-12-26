import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';
const origin='https://nearby-pilot.example.invalid';
const env={NEARBY_HOSTED_ORIGIN:origin,NEARBY_HOSTED_ENABLE:'true',SUPABASE_URL:'https://nearby-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',NEARBY_CUSTOMER_SIGNUP_ENABLE:'true'};
const token='fake.header.signature';
const reply=(data,status=200)=>new Response(data===null?null:JSON.stringify(data),{status});
const req=(route,body)=>new Request(origin+'/api/v1/database/dispatch?nearby_route='+route,{method:body?'POST':'GET',headers:body?{Origin:origin,'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});
const registration={email:'customer@example.invalid',password:'fixture-only-password',consent:true};
test('customer registration is gated and signup/verification never expose a session',async()=>{
 let enabled=false,autoconfirm=false;
 const calls=[];
 const handle=createHostedPilotHandler({env,fetcher:async(url,opt)=>{
   const path=new URL(url).pathname;calls.push(path);
   if(path.endsWith('customer_signup_status'))return reply({enabled});
   if(path.endsWith('customer_signup_intent')){assert.deepEqual(JSON.parse(opt.body),{p_email:registration.email,p_consent:true});return reply({accepted:true});}
   if(path.endsWith('/signup'))return reply(autoconfirm?{access_token:token}:{user:{id:'fixture'}});
   if(path.endsWith('/verify'))return reply({access_token:token,refresh_token:'never-returned'});
   if(path.endsWith('/logout'))return reply(null,204);
   throw Error('Unexpected upstream');
 }});
 assert.equal((await handle(req('customer-signup',registration))).status,503);
 enabled=true;
 assert.equal((await (await handle(req('availability'))).json()).customerSignup,true);
 assert.equal((await handle(req('customer-signup',{...registration,role:'administrator'}))).status,400);
 let r=await handle(req('customer-signup',registration));assert.equal(r.status,202);assert.deepEqual(await r.json(),{accepted:true});assert.equal(r.headers.getSetCookie().length,0);
 r=await handle(req('customer-verify',{email:registration.email,code:'123456'}));assert.equal(r.status,202);assert.deepEqual(await r.json(),{accepted:true});assert.equal(r.headers.getSetCookie().length,0);
 autoconfirm=true;r=await handle(req('customer-signup',registration));assert.equal(r.status,503);assert.equal(r.headers.getSetCookie().length,0);
 assert.ok(calls.includes('/auth/v1/logout'));
});
test('only a customer forbidden login may invoke activation and database grants are rechecked',async()=>{
 let activated=false;const calls=[];
 const handle=createHostedPilotHandler({env,fetcher:async(url,opt)=>{
   const path=new URL(url).pathname,body=JSON.parse(opt.body);calls.push(path);
   if(path.endsWith('/token'))return reply({access_token:token,expires_in:3600});
   if(path.endsWith('_access'))return activated&&body.p_role==='customer'?reply({role:'customer',mode:'database_pilot'}):reply({message:'forbidden'},403);
   if(path.endsWith('_signup_status'))return reply({enabled:true});
   if(path.endsWith('_activate')){assert.equal(opt.headers.Authorization,'Bearer '+token);activated=true;return reply({role:'customer'});}
   if(path.endsWith('/logout'))return reply(null,204);
   throw Error('Unexpected upstream');
 }});
 const login=role=>req('login',{email:registration.email,password:registration.password,role});
 assert.equal((await handle(login('administrator'))).status,403);assert.equal(activated,false);
 const result=await handle(login('customer'));assert.equal(result.status,201);assert.equal(result.headers.getSetCookie().length,2);assert.equal(calls.filter(x=>x.endsWith('_activate')).length,1);assert.equal(calls.at(-1).endsWith('_access'),true);
});
