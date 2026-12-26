import test from 'node:test';
const parcelFixture={"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null};

import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {makeServer} from '../apps/api/server.js';
import {validateSupabaseConfig} from '../apps/api/supabase-pilot.js';
import {createConnectedPreviewStore} from '../apps/web/logistics-client.js';
import {pilotCatalog} from '../scripts/pilot-catalog.js';

const config={url:'https://nearby-test.supabase.co',publishableKey:'sb_publishable_test_fixture_only'};
const quoteId='10000000-0000-4000-8000-000000000001',providerId='10000000-0000-4000-8000-000000000002',bookingId='10000000-0000-4000-8000-000000000003';
const token='fixtureHeader.fixturePayload.fixtureSignature'; // Deliberately not a real credential.
test('checked-in SQL pilot catalog exactly matches shared domain fixtures',()=>{
  const sql=readFileSync(new URL('../supabase/migrations/20261223050000_persistent_logistics.sql',import.meta.url),'utf8');
  assert.deepEqual(JSON.parse(sql.match(/\$nearby_catalog\$([\s\S]*?)\$nearby_catalog\$/)[1]),pilotCatalog());
});
test('Supabase transport rejects privileged keys and unsafe URLs',()=>{
  assert.deepEqual(validateSupabaseConfig(config),config);
  assert.equal(validateSupabaseConfig({url:'http://127.0.0.1:54321',publishableKey:config.publishableKey}).url,'http://127.0.0.1:54321');
  for(const url of ['http://example.com','https://example.com','https://nearby-test.supabase.co.evil.test','https://nearby-test.supabase.co/path','https://user:pass@nearby-test.supabase.co'])assert.throws(()=>validateSupabaseConfig({...config,url}));
  for(const publishableKey of ['sb_secret_test','x','head.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.sign'])assert.throws(()=>validateSupabaseConfig({...config,publishableKey}));
});
test('database adapter is opt-in, uses Auth user JWT, server grants and whitelisted RPC fields',async()=>{
  const calls=[];let revoked=false;
  const response=(body,status=200)=>new Response(body===null?null:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
  const transport=async(url,options)=>{
    const path=url.slice(config.url.length),body=JSON.parse(options.body);
    calls.push({path,body,bearer:options.headers.Authorization});
    assert.equal(options.headers.apikey,config.publishableKey);
    assert.equal(options.redirect,'error');
    if(path==='/auth/v1/token?grant_type=password'){
      if(body.password!=='synthetic-test-password')return response({error:'invalid_grant'},400);
      return response({access_token:token,refresh_token:'not-retained-test-token',expires_in:3600,user:{id:'test'}});
    }
    assert.equal(options.headers.Authorization,'Bearer '+token);
    if(path==='/auth/v1/logout?scope=local')return response(null,204);
    if(path.endsWith('_access'))return revoked||!['customer','administrator'].includes(body.p_role)?response({code:'PT403',message:'forbidden'},403):response({role:body.p_role,mode:'database_pilot'});
    if(path.endsWith('_list'))return revoked?response({code:'PT403',message:'forbidden'},403):response([]);
    if(path.endsWith('_launch_readiness'))return response({pilotOnly:true,tariffRevision:0,poolEnabled:false,regions:[]});
    if(path.endsWith('_tariff_settings'))return response({revision:0,rules:null});
    if(path.endsWith('_tariff_publish'))return response({revision:1,rules:body.p_rules});
    if(path.endsWith('_dispatch_settings'))return response({revision:0,enabled:false,members:[],eligible:[]});
    if(path.endsWith('_dispatch_update'))return response({revision:1,enabled:body.p_enabled,members:body.p_members});
    if(path.endsWith('_price_preview'))return response({type:'local',distanceKm:5,offers:[],managed:false});
    if(path.endsWith('_quote_details'))return response({id:quoteId,offers:[{providerId}],mode:'database_pilot'});
    if(path.endsWith('_book_recipient'))return response({id:bookingId,status:'booked',mode:'database_pilot'});
    if(path.endsWith('_recipient'))return response({recipient:body.p_booking_id===bookingId?{name:'Test Receiver',phone:'+2348000000000',alternatePhone:'',address:'Fictional depot',instructions:''}:null});
    if(path.endsWith('_network_action'))return response({ok:true});
    return response({message:'unhandled'},500);
  };
  const server=makeServer({supabaseConfig:config,supabaseFetch:transport,secureCookies:true});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v1/database';
  const jar=new Map();let lastCookies=[];
  const fetcher=async(url,options={})=>{
    const r=await fetch(url,{...options,headers:{...options.headers,Cookie:[...jar].map(([key,v])=>key+'='+v).join('; ')}});
    lastCookies=r.headers.getSetCookie();
    for(const cookie of lastCookies){const [key,value]=cookie.split(';')[0].split('=');if(value)jar.set(key,value);else jar.delete(key);}
    return r;
  };
  const store=createConnectedPreviewStore({base,pilot:true,database:true,fetcher});
  try{
    assert.equal((await (await fetch(base+'/availability')).json()).ready,true);
    assert.equal(await store.restore(),null);
    await assert.rejects(store.setRole('customer',{email:'invited@example.invalid',password:'incorrect'}),{code:'invalid_login'});
    await assert.rejects(store.setRole('rider',{email:'invited@example.invalid',password:'synthetic-test-password'}),{code:'forbidden'});
    assert.equal(jar.size,0);
    const login=await fetcher(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'customer',email:'invited@example.invalid',password:'synthetic-test-password'})});
    const payload=await login.json();assert.deepEqual(payload,{role:'customer',mode:'database_pilot',expiresIn:3600});
    assert.equal(lastCookies.length,2);assert.ok(lastCookies.every(c=>c.includes('HttpOnly')&&c.includes('SameSite=Strict')&&c.includes('Secure')&&c.includes('Path=/api/v1/database')));
    assert.equal(await store.restore(),'customer');
    assert.equal((await store.pricePreview({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small',weightKg:1.25,p_role:'administrator',amount:1})).type,'local');
    assert.deepEqual(calls.at(-1).body,{p_role:'customer',p_pickup_id:'abj-wuse',p_dropoff_id:'abj-garki',p_parcel_type:'small',p_weight_kg:1.25,p_stops:null});
    await assert.rejects(store.tariffSettings(),{code:'forbidden'});
    await assert.rejects(store.launchReadiness(),{code:'forbidden'});
    await assert.rejects(store.dispatchSettings(),{code:'forbidden'});
    await assert.rejects(store.publishTariff(0,{}),{code:'forbidden'});
    await assert.rejects(store.updateDispatch(0,true,[]),{code:'forbidden'});
    const quote=await store.quote({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small',parcelDetails:parcelFixture,p_role:'administrator',amount:1});
    assert.deepEqual(calls.at(-1).body,{p_role:'customer',p_pickup_id:'abj-wuse',p_dropoff_id:'abj-garki',p_parcel_type:'small',p_details:parcelFixture});
    await assert.rejects(store.book(quote,providerId,'booking-test-1'),{code:'invalid_recipient'});
    const recipient={name:'Test Receiver',phone:'+2348000000000',alternatePhone:'',address:'Fictional depot',instructions:''};
    assert.equal((await store.book(quote,providerId,'booking-test-1',{...recipient,phone:'08000000000'})).id,bookingId);
    assert.deepEqual(calls.at(-1).body,{p_role:'customer',p_request_id:quoteId,p_provider_id:providerId,p_idempotency_key:'booking-test-1',p_recipient:recipient});
    assert.deepEqual(await store.recipient(bookingId),{recipient});
    const support={caseId:quoteId,category:'delivery_delay',description:'Synthetic issue'};
    assert.deepEqual(await store.networkAction('support_open',bookingId,support),{ok:true});
    assert.deepEqual(calls.at(-1).body,{p_role:'customer',p_action:'support_open',p_booking_id:bookingId,p_data:support});
    const count=calls.filter(c=>c.path.endsWith('_network_action')).length;
    await assert.rejects(store.networkAction('support_update',bookingId,{...support,status:'resolved'}),{code:'forbidden'});
    await assert.rejects(store.networkAction('vehicle_readiness',null,{vehicleId:providerId,state:'passed'}),{code:'forbidden'});
    await assert.rejects(store.networkAction('support_open',null,support),{code:'invalid_network'});
    assert.equal(calls.filter(c=>c.path.endsWith('_network_action')).length,count,'Rejected actions never reach the database RPC');
    revoked=true;await assert.rejects(store.refresh(),{code:'forbidden'});
    assert.equal(await store.restore(),null);assert.equal(jar.size,0);
    revoked=false;await store.setRole('customer',{email:'invited@example.invalid',password:'synthetic-test-password'});
    await store.logout();assert.equal(jar.size,0);assert.equal(calls.at(-1).path,'/auth/v1/logout?scope=local');
    await assert.rejects(store.refresh(),{code:'session_required'});
    await store.setRole('administrator',{email:'fixture-admin@example.invalid',password:'synthetic-test-password'});
    assert.equal((await store.launchReadiness()).poolEnabled,false);
    assert.deepEqual(calls.at(-1).body,{p_role:'administrator'});
    assert.equal((await store.tariffSettings()).revision,0);
    assert.deepEqual(calls.at(-1).body,{p_role:'administrator'});
    const rules={local:[{maxKm:3000,baseMinor:100000,perKmMinor:10000,perKgMinor:5000,standardMinor:20000,expressMinor:40000}]};
    assert.equal((await store.publishTariff(0,rules)).revision,1);
    assert.deepEqual(calls.at(-1).body,{p_role:'administrator',p_expected_revision:0,p_rules:rules});
    assert.equal((await store.dispatchSettings()).enabled,false);
    assert.equal((await store.updateDispatch(0,false,[])).revision,1);
    assert.deepEqual(calls.at(-1).body,{p_role:'administrator',p_expected_revision:0,p_enabled:false,p_members:[]});
    await assert.rejects(store.pricePreview({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small',weightKg:2}),{code:'forbidden'});
    await store.logout();
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('default server will not accept real sign-in credentials or fall back to demo',async()=>{
  const server=makeServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+server.address().port+'/api/v1/database';
    assert.equal((await (await fetch(base+'/availability')).json()).ready,false);
    const store=createConnectedPreviewStore({base,pilot:true,database:true});
    await assert.rejects(store.setRole('customer',{email:'example@example.invalid',password:'fixture'}),{code:'pilot_disabled'});
  }finally{await new Promise(resolve=>server.close(resolve));}
});
