import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeServer } from '../apps/api/server.js';
async function withServer(fn) {
  const server=makeServer();
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  async function call(path,{cookie,body,method=body===undefined?'GET':'POST',headers={}}={}){
    const res=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0],headers:res.headers};
  }
  try{await fn(call,base);}finally{await new Promise(resolve=>server.close(resolve));}
}
const path='/api/v1';
const input={origin:'Lagos',destination:'Ibadan',parcelType:'small'};
test('health and public registry are explicitly demo; static shell has CSP',()=>withServer(async(call,base)=>{
  const health=await call(path+'/health'); assert.equal(health.body.mode,'demo');
  assert.equal((await call(path+'/modules')).body.length,12);
  const page=await fetch(base); assert.equal(page.status,200);
  const shell = await page.text();
  assert.match(shell,/Glass V3\.1 · Demo/);
  const release = await fetch(base+'/glass-v31.html');
  assert.equal(release.status,200); assert.equal(await release.text(),shell);
  assert.equal(await (await fetch(base+'/glass-v3.html')).text(),shell);
  assert.equal((await fetch(base+'/device-review.js')).status,200);
  assert.match(page.headers.get('content-security-policy'),/script-src 'self'/);
  assert.equal((await fetch(base+'/app.js')).status,200);
  assert.equal((await fetch(base+'/map-provider.js')).status,200);
  assert.match(page.headers.get('content-security-policy'),/worker-src 'self' blob:/);
  assert.match(page.headers.get('content-security-policy'),/https:\/\/tiles\.openfreemap\.org/);
}));
test('demo session, quote, booking, retry, tracking, tenant denial and logout',()=>withServer(async(call)=>{
  assert.equal((await call(path+'/quotes',{body:input})).status,401);
  const a=await call(path+'/demo/session',{body:{role:'customer'}});
  assert.equal(a.status,201); assert.match(a.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  const q=await call(path+'/quotes',{cookie:a.cookie,body:input});
  assert.equal(q.status,201);
  const request={cookie:a.cookie,body:{quoteId:q.body.id,providerId:q.body.offers[0].providerId},headers:{'Idempotency-Key':'test-request-1'}};
  const b=await call(path+'/bookings',request); assert.equal(b.status,201);
  assert.equal((await call(path+'/bookings',request)).body.id,b.body.id);
  const other=await call(path+'/demo/session',{body:{role:'customer'}});
  assert.equal((await call(path+'/bookings/'+b.body.id,{cookie:other.cookie})).status,404);
  assert.equal((await call(path+'/demo/bookings/'+b.body.id+'/advance',{cookie:other.cookie,body:{}})).status,404);
  assert.equal((await call(path+'/demo/bookings/'+b.body.id+'/advance',{cookie:a.cookie,body:{}})).body.status,'picked_up');
  assert.equal((await call(path+'/admin/summary',{cookie:a.cookie})).status,403);
  await call(path+'/demo/logout',{cookie:a.cookie,body:{}});
  assert.equal((await call(path+'/bookings',{cookie:a.cookie})).status,401);
}));
test('admin and partner role boundaries and safe errors',()=>withServer(async(call)=>{
  const admin=await call(path+'/demo/session',{body:{role:'administrator'}});
  assert.equal((await call(path+'/admin/summary',{cookie:admin.cookie})).body.paymentsCollectedMinor,0);
  assert.equal((await call(path+'/quotes',{cookie:admin.cookie,body:input})).status,403);
  const rider=await call(path+'/demo/session',{body:{role:'rider'}});
  assert.equal((await call(path+'/partner/overview',{cookie:rider.cookie})).body.status,'concept_only');
  assert.equal((await call(path+'/bookings',{cookie:rider.cookie})).status,403);
  assert.equal((await call(path+'/demo/session',{body:{role:'__proto__'}})).status,400);
  assert.equal((await call(path+'/demo/session',{body:{role:'customer'},headers:{Origin:'https://other.example'}})).status,403);
  assert.equal((await call(path+'/demo/session',{body:{role:'customer'},headers:{'Content-Type':'text/plain'}})).status,415);
  assert.equal((await call(path+'/demo/session',{body:{role:'customer',padding:'x'.repeat(9000)}})).status,413);
}));

test('independent public portal pages use canonical titles and root assets',()=>withServer(async(_call,base)=>{
 const {publicPortalPages,parsePortalPath,portalPath}=await import('../apps/web/portal-routes.js');
 for(const page of publicPortalPages()){
   const res=await fetch(base+page.path+'?mode=database');
   assert.equal(res.status,200,page.path);
   const html=await res.text();
   assert.ok(html.includes('<title>'+page.title+'</title>'));
   assert.match(html,/src="\/app.js\?/);
 }
 assert.equal(parsePortalPath('/portal/dispatch-rider/dashboard').role,'rider');
 assert.equal(portalPath('rider','dashboard'),'/portal/dispatch-rider/dashboard');
 assert.equal(parsePortalPath('/portal/unknown/dashboard'),null);
 assert.equal((await fetch(base+'/portal/unknown/dashboard')).status,404);
 assert.equal((await fetch(base+'/network-hub.jpg')).status,200);
}));
