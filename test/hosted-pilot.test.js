import { publicPortalPages } from '../apps/web/portal-routes.js';
import test from 'node:test';
const parcelFixture={"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null};

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHostedPilotHandler } from '../apps/api/hosted-pilot.js';
import { createConnectedPreviewStore } from '../apps/web/logistics-client.js';

const origin = 'https://nearby-pilot.example.invalid', base = origin + '/api/v1/database';
const env = { NEARBY_HOSTED_ORIGIN: origin, NEARBY_HOSTED_ENABLE: 'true', SUPABASE_URL: 'https://nearby-test.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture' };
const token = 'fakeheader.fakepayload.fakesignature';
const json = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
function request(path, { method = 'GET', body, headers = {}, absolute = false } = {}) {
  return new Request(absolute ? path : base + '/' + path, {
    method, headers: { ...(method === 'POST' ? { Origin: origin, 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const never = () => { throw new Error('Unexpected upstream call'); };
const credentials = { role: 'customer', email: 'fixture@example.invalid', password: 'test-only' };

test('hosted pilot fails closed on disabled, missing, unsafe or privileged configuration', async () => {
  for (const e of [{ ...env, NEARBY_HOSTED_ENABLE: 'false' }, { ...env, SUPABASE_URL: 'http://localhost:54321' }, { ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_fixture' }]) {
    const handle = createHostedPilotHandler({ env: e, fetcher: never });
    assert.deepEqual(await (await handle(request('availability'))).json(), { mode: 'database_pilot', ready: false });
    assert.equal((await handle(request('login', { method: 'POST', body: credentials }))).status, 503);
  }
  const handle = createHostedPilotHandler({ env: { ...env, NEARBY_HOSTED_ORIGIN: '' }, fetcher: never });
  assert.equal((await handle(request('availability'))).status, 403);
});

test('approved origin, exact routes, HTTP methods and request validation are mandatory', async () => {
  const h = createHostedPilotHandler({ env, fetcher: never });
  for (const r of [
    request('https://wrong.example.invalid/api/v1/database/availability', { absolute: true }),
    request('availability', { headers: { Host: 'wrong.example.invalid' } }),
    request('login', { method: 'POST', body: credentials, headers: { Origin: 'https://other.example.invalid' } }),
    request('login', { method: 'POST', body: credentials, headers: { Origin: 'null' } }),
    request('login', { method: 'POST', body: credentials, headers: { 'Sec-Fetch-Site': 'same-site' } }),
    new Request(base + '/login', { method: 'POST', body: '{}' }),
    request('session', { headers: { 'Sec-Fetch-Site': 'cross-site' } }),
  ]) assert.equal((await h(r)).status, 403);
  for (const r of [
    request('demo/session'), request('login'), request('availability?mode=demo'),
    request(origin + '/api/v1/demo/session', { absolute: true }),
    request(base + '/dispatch?nearby_route=availability&nearby_route=session', { absolute: true }),
    request(base + '/dispatch?nearby_route=../demo/session', { absolute: true }),
  ]) assert.equal((await h(r)).status, 404);
  const availability = await h(request(base + '/dispatch?nearby_route=availability', { absolute: true }));
  assert.equal(availability.status, 200);
  assert.equal(availability.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await availability.json(), { mode: 'database_pilot', ready: true });
  assert.equal((await h(request('login', { method: 'POST', body: [], headers: { 'Content-Type': 'text/plain' } }))).status, 415);
  assert.equal((await h(request('login', { method: 'POST', body: [] }))).status, 400);
  assert.equal((await h(request('login', { method: 'POST', body: { password: 'x'.repeat(9000) } }))).status, 413);
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(9000)); c.close(); } });
  assert.equal((await h(new Request(base + '/login', { method: 'POST', body: stream, duplex: 'half', headers: { Origin: origin, 'Content-Type': 'application/json' } }))).status, 413);
});

test('file-based dispatcher is inside the cookie scope and rejects route override or duplicate query', async () => {
  const h = createHostedPilotHandler({ env: { ...env, NEARBY_HOSTED_ENABLE: 'false' }, fetcher: never });
  assert.deepEqual(await (await h(request('dispatch?nearby_route=availability'))).json(), { mode: 'database_pilot', ready: false });
  assert.equal((await h(request('dispatch?nearby_route=session'))).status, 503);
  for (const path of ['availability?nearby_route=session', 'dispatch?nearby_route=availability&nearby_route=availability', 'dispatch?nearby_route=availability&mode=demo', 'dispatch?nearby_route=../demo/session', 'dispatch']) {
    assert.equal((await h(request(path))).status, 404);
  }
  assert.equal((await h(request(origin+'/api/nearby?nearby_route=availability',{absolute:true}))).status,404);
});
test('real hosted Web adapter preserves secure cookies, error contract and stateless authorization', async () => {
  const calls = [];
  const transport = async (url, options) => {
    const path = url.slice(env.SUPABASE_URL.length), body = JSON.parse(options.body);
    calls.push({ path, body });
    assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
    if (path.startsWith('/auth/v1/token')) {
      return body.password === 'test-only' ? json({ access_token: token, refresh_token: 'never-retained', expires_in: 3600 }) : json({ message: 'secret upstream detail' }, 400);
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    if (path.endsWith('_access')) return body.p_role === 'customer' ? json({ mode: 'database_pilot', role: 'customer' }) : json({ message: 'forbidden' }, 403);
    if (path.endsWith('_quote_details')) return json({ id: 'quote', offers: [] });
    if (path.endsWith('_list')) return json([]);
    if (path.includes('/logout')) return json(null, 204);
    return json({ message: 'private detail' }, 500);
  };
  const jar = new Map();
  let handler = createHostedPilotHandler({ env, fetcher: transport });
  let last, loginResponse;
  const fetcher = async (url, options) => {
    last = await handler(new Request(url, { ...options, headers: { ...options.headers, ...(options.method === 'POST' ? { Origin: origin } : {}), Cookie: [...jar].map(([k,v]) => k + '=' + v).join('; ') } }));
    if (url.endsWith("nearby_route=login")) loginResponse = last;
    for (const cookie of last.headers.getSetCookie()) {
      const [key,value] = cookie.split(';')[0].split('=');
      if (value) jar.set(key, value); else jar.delete(key);
    }
    return last;
  };
  const store = createConnectedPreviewStore({ base, pilot: true, database: true, hosted:true, fetcher });
  await assert.rejects(store.setRole('rider', credentials), { code: 'forbidden' });
  assert.equal(jar.size, 0);
  await assert.rejects(store.setRole('customer', { ...credentials, password: 'wrong' }), { code: 'invalid_login' });
  await store.setRole('customer', credentials);
  assert.equal(loginResponse.status, 201);
  const cookies = loginResponse.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.every(c => c.includes('Secure') && c.includes('HttpOnly') && c.includes('SameSite=Strict') && c.includes('Path=/api/v1/database')));
  assert.equal(jar.size, 2);

  handler = createHostedPilotHandler({ env, fetcher: transport });
  assert.equal(await store.restore(), 'customer');
  await store.quote({ pickupId: 'abj-wuse', dropoffId: 'abj-garki', parcelType: 'small', parcelDetails:parcelFixture, p_role: 'administrator' });
  assert.deepEqual(calls.at(-1).body, { p_role: 'customer', p_pickup_id: 'abj-wuse', p_dropoff_id: 'abj-garki', p_parcel_type: 'small',p_details:parcelFixture });
  await store.logout();
  assert.equal(jar.size, 0);
  await assert.rejects(store.refresh(), { code: 'session_required' });
});

test('hosted instance budget limits bursts and resets, without exposing upstream message', async () => {
  let t = 0, calls = 0;
  const h = createHostedPilotHandler({ env, now: () => t, limits: { login: 1, api: 1 }, fetcher: async () => { calls++; return json({ message: 'private upstream detail' }, 500); } });
  const login = () => request('login', { method: 'POST', body: credentials });
  const failure = await h(login());
  assert.equal(failure.status, 503);
  assert.ok(!(await failure.text()).includes('private upstream detail'));
  const limited = await h(login());
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal(calls, 1);
  t = 60000;
  assert.equal((await h(login())).status, 503);
  assert.equal(calls, 2);
});

test('session restoration retains a bounded budget independent of saturated status reads', async () => {
  const h=createHostedPilotHandler({env,now:()=>0,limits:{login:1,api:1,mutation:1,session:2},fetcher:async(url,options)=>{
    assert.ok(url.endsWith('/nearby_pilot_access'));
    assert.equal(options.headers.Authorization,'Bearer '+token);
    return json({role:'owner',mode:'database_pilot'});
  }});
  const headers={Cookie:'nearby_sb_access='+token+'; nearby_sb_portal=owner'};
  assert.equal((await h(request('network'))).status,401);
  assert.equal((await h(request('network'))).status,429);
  for(let i=0;i<2;i++){
    const response=await h(request('session',{headers}));
    assert.equal(response.status,200);assert.equal((await response.json()).role,'owner');
  }
  assert.equal((await h(request('session',{headers}))).status,429);
});

test('read bursts cannot starve another token or the separate sync budget; total ceiling remains bounded',async()=>{
 const h=createHostedPilotHandler({env,now:()=>0,limits:{login:1,api:5,mutation:1,session:2,sync:3,perSessionApi:2,perSessionSync:1,anonymousApi:1},fetcher:async()=>json([])});
 const owner={Cookie:'nearby_sb_access='+token+'; nearby_sb_portal=owner'};
 const other={Cookie:'nearby_sb_access=fake.other.signature; nearby_sb_portal=owner'};
 assert.equal((await h(request('network',{headers:owner}))).status,200);
 assert.equal((await h(request('network',{headers:owner}))).status,200);
 assert.equal((await h(request('network',{headers:owner}))).status,429);
 assert.equal((await h(request('network',{headers:other}))).status,200);
 assert.equal((await h(request('network',{headers:other}))).status,200);
 assert.equal((await h(request('network',{headers:other}))).status,429);
 assert.equal((await h(request('sync-stream',{headers:owner}))).status,503); // relay disabled, quota independent
 assert.equal((await h(request('sync-stream',{headers:owner}))).status,429);
 assert.equal((await h(request('sync-stream',{headers:other}))).status,503);
 assert.equal((await h(request('sync-stream',{headers:other}))).status,429);
});
test('static hosting output contains only allowed assets and forces database mode', () => {
  execFileSync(process.execPath, ['scripts/build-hosted.js'], { stdio: 'pipe' });
  const files = readdirSync('dist/hosted').sort();
  assert.deepEqual(files, ['app.js','brand-reference.jpg','capability-samples.js','connected-operations.js','courier.jpg','device-review.js','ecosystem-plan.js','estimate.html','icons.js','index.html','install-icon-192.png','install-icon-512.png','jsQR-LICENSE.txt','jsQR.js','location-preview.js','logistics-client.js','logistics-contract.js','manifest.webmanifest','map-provider.js','merchant.jpg','network-hub.jpg','network.html','join-network.html','points.html','portal','portal-routes.js','preview-data.js','role-workspaces.js','styles.css','track.html','workspaces.html'].sort());
  for(const page of publicPortalPages()){
    const html=readFileSync('dist/hosted'+page.path+'.html','utf8');
    assert.ok(html.includes('<title>'+page.title+'</title>'));
    assert.match(html,/src="\/app.js\?/);
    assert.match(html,/href="\/styles.css\?/);
    assert.match(html,/name="nearby-hosted" content="database"/);
  }
  assert.equal(publicPortalPages().length,30);
  assert.deepEqual(readFileSync('dist/hosted/jsQR.js'),readFileSync('node_modules/jsqr/dist/jsQR.js'));
  assert.match(readFileSync('dist/hosted/jsQR-LICENSE.txt','utf8'),/Apache License/);
  assert.match(readFileSync('dist/hosted/index.html', 'utf8'), /name="nearby-hosted" content="database"/);
  assert.doesNotMatch(readFileSync('apps/web/index.html', 'utf8'), /nearby-hosted/);
});

test('coordination routes bind the authorized portal and reject unsafe or stale actions', async()=>{
  const id='10000000-0000-4000-8000-000000000001';
  const calls=[];
  const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{
    const body=JSON.parse(options.body);calls.push(body);
    assert.equal(options.headers.Authorization,'Bearer '+token);
    if(url.endsWith('_operations'))return json({enabled:true,items:[]});
    if(url.endsWith('_operation_advance'))return body.p_expected_step===1?json({message:'operation_blocked'},409):json({id});
    throw Error('Unexpected RPC');
  }});
  const headers={Cookie:'nearby_sb_access='+token+'; nearby_sb_portal=owner'};
  assert.equal((await h(request('operations'))).status,401);
  assert.deepEqual(await (await h(request('operations',{headers}))).json(),{enabled:true,items:[]});
  assert.deepEqual(calls.at(-1),{p_role:'owner'});
  assert.equal((await h(request('operations/'+id+'/advance',{headers,method:'POST',body:{expectedStep:0,p_role:'administrator'}}))).status,200);
  assert.deepEqual(calls.at(-1),{p_role:'owner',p_booking_id:id,p_expected_step:0});
  for(const expectedStep of [2,-1,'0',null])assert.equal((await h(request('operations/'+id+'/advance',{headers,method:'POST',body:{expectedStep}}))).status,400);
  const blocked=await h(request('operations/'+id+'/advance',{headers,method:'POST',body:{expectedStep:1}}));
  assert.equal(blocked.status,409);assert.equal((await blocked.json()).error.code,'operation_blocked');
  assert.equal((await h(request('operations/'+id+'/advance',{headers}))).status,404);
});

test('network routes use the authenticated role, cap upstream fields, and reject cross-role operations',async()=>{
 const calls=[],id='10000000-0000-4000-8000-000000000001';
 const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{
   const body=JSON.parse(options.body);calls.push(body);
   if(url.endsWith('_network'))return json({enabled:true,items:[],networkEnabled:true,shipments:[]});
   if(url.endsWith('_network_action'))return json({ok:true});
   if(url.endsWith('_quote_network'))return json({id:'quote'});
   throw Error('unexpected');
 }});
 const hdr=role=>({Cookie:'nearby_sb_access='+token+'; nearby_sb_portal='+role});
 assert.equal((await h(request('network'))).status,401);
 assert.equal((await h(request('network',{headers:hdr('owner')}))).status,200);
 assert.deepEqual(calls.at(-1),{p_role:'owner'});
 assert.equal((await h(request('network-action',{headers:hdr('customer'),method:'POST',body:{action:'settle',bookingId:id}}))).status,403);
 assert.equal((await h(request('network-action',{headers:hdr('carrier'),method:'POST',body:{action:'allocate',bookingId:id,p_role:'administrator',data:{}}}))).status,200);
 assert.deepEqual(calls.at(-1),{p_role:'carrier',p_action:'allocate',p_booking_id:id,p_data:{}});
 assert.equal((await h(request('network-action',{headers:hdr('carrier'),method:'POST',body:{action:'allocate',bookingId:'bad'}}))).status,400);
 assert.equal((await h(request('network-action',{headers:hdr('owner'),method:'POST',body:{action:'register_vehicle',bookingId:id}}))).status,400);
 const stops={pickup:{address:'Test A',lng:7.48,lat:9.08},dropoff:{address:'Test B',lng:7.49,lat:9.09}};
 const body={pickupId:'abj-wuse',dropoffId:'abj-wuse',parcelType:'small',parcelDetails:parcelFixture,stops};
 assert.equal((await h(request('quotes',{headers:hdr('customer'),method:'POST',body}))).status,201);
 assert.deepEqual(calls.at(-1).p_stops,stops);
});

test('guest price options expose only reconciled monetary lines, not identity or availability',async()=>{
 const data={pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',weightKg:2.5};
 const v={type:'interstate',distanceKm:500,minMinor:1000000,maxMinor:1500000,managed:true,options:[{amountMinor:1000000,providerId:'private-provider',charges:{pickup:300000,originHub:100000,linehaul:500000,platform:100000,secret:'private'}}]};
 const h=createHostedPilotHandler({env,fetcher:async()=>json(v)});
 const res=await h(request('guest-estimate',{method:'POST',body:data}));
 assert.equal(res.status,200);assert.deepEqual((await res.json()).options,[{amountMinor:1000000,charges:{pickup:300000,originHub:100000,linehaul:500000,platform:100000}}]);
 v.options[0].charges.pickup=1;
 assert.equal((await h(request('guest-estimate',{method:'POST',body:data}))).status,502);
});

test('guest estimate is anonymous, range-only, validated and never books',async()=>{
 const data={pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',weightKg:2.5};let calls=0;
 const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{
   calls++;assert.ok(url.endsWith('_guest_estimate'));assert.equal(options.headers.Authorization,undefined);
   assert.deepEqual(JSON.parse(options.body),{p_pickup_id:'abj-wuse',p_dropoff_id:'lag-ikeja',p_parcel_type:'small',p_weight_kg:2.5});
   return json({type:'interstate',distanceKm:500,minMinor:1000000,maxMinor:1500000,managed:true,providerId:'private-fixture',phone:'not-returned'});
 }});
 const res=await h(request('guest-estimate',{method:'POST',body:data}));
 assert.equal(res.status,200);assert.deepEqual(await res.json(),{type:'interstate',distanceKm:500,minMinor:1000000,maxMinor:1500000,managed:true,pilotOnly:true});
 for(const body of [{...data,weightKg:0},{...data,dropoffId:data.pickupId},{...data,phone:'private'},{...data,weightKg:2.555}]){
   assert.equal((await h(request('guest-estimate',{method:'POST',body}))).status,400);
 }
 assert.equal((await h(request('guest-estimate',{method:'POST',body:data,headers:{Origin:'https://other.example.invalid'}}))).status,403);
 assert.equal(calls,1);
});

test('receiver status exposes only a status and timestamp, share management needs a session',async()=>{
 const link='a'.repeat(64);let calls=0;
 const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{calls++;assert.ok(url.endsWith('_receiver_status'));assert.equal(options.headers.Authorization,undefined);assert.deepEqual(JSON.parse(options.body),{p_token:link});return json({status:'in_transit',updatedAt:'2026-12-26T12:00:00Z',phone:'private',pin:'123456'});}});
 const response=await h(request('receiver-status',{method:'POST',body:{token:link}}));assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'in_transit',updatedAt:'2026-12-26T12:00:00Z',pilotOnly:true});
 assert.equal((await h(request('receiver-status',{method:'POST',body:{token:'bad'}}))).status,404);
 assert.equal((await h(request('receiver-share',{method:'POST',body:{bookingId:'20000000-0000-4000-8000-000000000001',action:'create'}}))).status,401);assert.equal(calls,1);
});

test('batch and freight contacts are required, normalized, scoped, and never forwarded with extra fields',async()=>{
 const id='10000000-0000-4000-8000-000000000001',calls=[];
 const h=createHostedPilotHandler({env,fetcher:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return json({ok:true});}});
 const post=(role,route,action,data)=>h(request(route,{method:'POST',headers:{Cookie:'nearby_sb_access='+token+'; nearby_sb_portal='+role},body:{action,data}}));
 const recipient={name:'Synthetic Receiver',phone:'08000000000',address:'Synthetic destination',extra:'discard'};
 const clean={name:'Synthetic Receiver',phone:'+2348000000000',address:'Synthetic destination',alternatePhone:'',instructions:''};
 assert.equal((await post('merchant','merchant-batch-action','book',{batchId:id,choices:{[id]:id}})).status,400);
 assert.equal((await post('merchant','merchant-batch-action','book',{batchId:id,choices:{[id]:id},recipients:{bad:recipient}})).status,400);
 assert.equal((await post('customer','merchant-batch-action','book',{batchId:id,choices:{[id]:id},recipients:{[id]:recipient}})).status,403);
 assert.equal((await post('merchant','merchant-batch-action','book',{batchId:id,choices:{[id]:id},recipients:{[id]:recipient},unexpected:'discard'})).status,200);
 assert.deepEqual(calls.at(-1).body,{p_role:'merchant',p_action:'book',p_data:{batchId:id,choices:{[id]:id},recipients:{[id]:clean}}});
 assert.equal((await post('customer','freight-action','request',{quoteId:id})).status,400);
 assert.equal((await post('customer','freight-action','request',{quoteId:id,recipient,unexpected:'discard'})).status,200);
 assert.deepEqual(calls.at(-1).body,{p_role:'customer',p_action:'request',p_data:{quoteId:id,recipient:clean}});
 assert.equal((await post('administrator','freight-action','recipient',{quoteId:id})).status,403);
 assert.equal((await post('transport_partner','freight-action','recipient',{quoteId:id})).status,200);
 assert.equal(calls.length,3);
});
