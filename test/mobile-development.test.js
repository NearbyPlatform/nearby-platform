import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {DEMO_ROLES} from '../packages/core/modules.js';
import {makeMobileDevelopmentServer,projectMobileWorkspace} from '../apps/mobile/dev-server.js';

const roles=Object.keys(DEMO_ROLES);
async function fixture(t){
 const codes=Object.fromEntries(roles.map(r=>[r,randomBytes(24).toString('base64url')]));let now=100000;
 const {server,listen}=makeMobileDevelopmentServer({codes,clock:()=>now,ttlMs:10000});listen(0);await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const request=(path,{method='GET',body,token,headers={}}={})=>fetch(url+path,{method,headers:{'X-Nearby-Development':'native-fixture-v1',...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});
 const login=role=>request('/login',{method:'POST',body:{role,code:codes[role]}});
 return {codes,request,login,advance:ms=>now+=ms,server};
}
test('all eight synthetic native roles sign in, see a different scoped workspace and sign out',async t=>{
 const f=await fixture(t);assert.equal(f.server.address().address,'127.0.0.1');const headings=new Set();
 for(const role of roles){
   const response=await f.login(role);assert.equal(response.status,201);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.has('set-cookie'),false);
   const s=await response.json();assert.equal(s.role,role);const w=await (await f.request('/workspace',{token:s.token})).json();assert.equal(w.role,role);assert.equal(w.items.length,3);assert.ok(w.items.every(x=>x.id.startsWith('fixture-'+role+'-')));assert.equal(w.active,2);
   assert.equal(w.lanes.reduce((a,l)=>a+l.count,0),3);headings.add(w.heading);
   assert.equal((await f.request('/logout',{method:'POST',token:s.token})).status,200);assert.equal((await f.request('/workspace',{token:s.token})).status,401);
 }
 assert.equal(headings.size,8);
});
test('native fixture refuses cross-role codes, browser traffic, arbitrary routes, cookies and unapproved headers',async t=>{
 const f=await fixture(t);
 assert.equal((await f.request('/login',{method:'POST',body:{role:'administrator',code:f.codes.customer}})).status,401);
 const s=await (await f.login('customer')).json();
 for(const headers of [{Origin:'https://other.example.invalid'},{Cookie:'test=1'},{'Sec-Fetch-Site':'same-origin'},{'X-Nearby-Development':'wrong'}])assert.equal((await f.request('/workspace',{token:s.token,headers})).status,403);
 assert.equal((await f.request('/workspace?role=administrator',{token:s.token})).status,404);
 assert.equal((await f.request('/admin',{token:s.token})).status,404);assert.equal((await f.request('/workspace',{token:'garbage'})).status,401);
});
test('expiration invalidates the bearer token and throttles repeated login attempts',async t=>{
 const f=await fixture(t),s=await (await f.login('rider')).json();f.advance(10001);
 assert.equal((await f.request('/workspace',{token:s.token})).status,401);
 for(let i=0;i<19;i++)assert.equal((await f.request('/login',{method:'POST',body:{role:'rider',code:'x'.repeat(24)}})).status,401);
 assert.equal((await f.login('rider')).status,429);f.advance(60001);assert.equal((await f.login('rider')).status,201);
});
test('native projection excludes parcel contents, addresses, proofs, PINs, recipient and financial information',()=>{
 const result=projectMobileWorkspace('customer',[{id:'shipment',tracking:'DEV-A',status:'booked',route:{origin:'Test area',destination:'Other area',stops:{pickup:{address:'PRIVATE STREET'}},parcelDetails:{weightKg:2,description:'PRIVATE CONTENT'}},network:{pin:'123456',financial:{amountMinor:4500},proofPhoto:'private-photo'},recipient:'PRIVATE RECIPIENT'}]);
 assert.equal(result.items[0].weightKg,2);for(const secret of ['PRIVATE STREET','PRIVATE CONTENT','123456','4500','private-photo','PRIVATE RECIPIENT'])assert.ok(!JSON.stringify(result).includes(secret));
});
