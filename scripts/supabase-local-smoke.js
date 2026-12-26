// Opt-in integration exercise against a fresh, disposable LOCAL Supabase stack.
// Creates synthetic Auth users and pilot records; never targets hosted projects.
import {readFileSync} from 'node:fs';
const parcelFixture={"weightKg":1.25,"description":"Sealed carton of shirts","handling":"keep_dry","instructions":"Do not stack","photo":null};

import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {DEMO_ROLES} from '../packages/core/modules.js';
import {makeServer} from '../apps/api/server.js';
import {createHostedPilotHandler} from '../apps/api/hosted-pilot.js';
import {validateSupabaseConfig} from '../apps/api/supabase-pilot.js';
import {createConnectedPreviewStore} from '../apps/web/logistics-client.js';
import {runMultiDeviceBrowser} from './multidevice-browser.js';

if(process.env.NEARBY_DISPOSABLE_LOCAL!=='1')throw new Error('Set NEARBY_DISPOSABLE_LOCAL=1 only for a fresh disposable local stack.');
const statusFile=process.argv[2];
const status=statusFile?parseEnv(readFileSync(statusFile,'utf8')):{};
const url=process.env.SUPABASE_URL||status.API_URL;
const publishableKey=process.env.SUPABASE_PUBLISHABLE_KEY||status.PUBLISHABLE_KEY||status.ANON_KEY;
const localAdminKey=process.env.SUPABASE_LOCAL_SECRET_KEY||status.SERVICE_ROLE_KEY||status.SECRET_KEY;
const databaseUrl=process.env.SUPABASE_LOCAL_DB_URL||status.DB_URL;
const loopback=u=>['localhost','127.0.0.1','[::1]'].includes(new URL(u).hostname);
if(!url||!databaseUrl||!localAdminKey||!loopback(url)||!loopback(databaseUrl)||!['postgresql:','postgres:'].includes(new URL(databaseUrl).protocol))throw new Error('Only local Supabase API and PostgreSQL URLs are permitted.');
const config=validateSupabaseConfig({url,publishableKey});
const db=new URL(databaseUrl);
const pgEnv={...process.env,PGHOST:db.hostname.replace(/^\[|\]$/g,''),PGPORT:db.port||'5432',PGUSER:decodeURIComponent(db.username),PGPASSWORD:decodeURIComponent(db.password),PGDATABASE:decodeURIComponent(db.pathname.slice(1)),PGSSLMODE:'disable'};
const sql=(args)=>execFileSync('psql',['-X','-v','ON_ERROR_STOP=1',...args],{env:pgEnv,encoding:'utf8',stdio:['ignore','pipe','pipe']});
assert.equal(sql(['-Atc','select count(*) from nearby_private.pilot_config']).trim(),'0','Use a fresh disposable project; never replace existing pilot records.');
// SQL layer verification against genuine Supabase roles and auth.uid().
sql(['-f','supabase/tests/foundation.sql']);sql(['-f','supabase/tests/persistent-logistics.sql']);sql(['-f','supabase/tests/connected-operations.sql']);sql(['-f','supabase/tests/network-operations.sql']);
const accounts={},ids={};
for(const role of Object.keys(DEMO_ROLES)){
  const email='nearby-'+role.replaceAll('_','-')+'-'+randomBytes(8).toString('hex')+'@example.com';
  const password=randomBytes(24).toString('base64url')+'A1!';
  const result=await fetch(config.url+'/auth/v1/admin/users',{method:'POST',
    headers:{apikey:localAdminKey,'Content-Type':'application/json',...(localAdminKey.startsWith('eyJ')?{Authorization:'Bearer '+localAdminKey}:{})},
    body:JSON.stringify({email,password,email_confirm:true}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!result.ok)throw new Error('Local Auth user creation failed for '+role+' (HTTP '+result.status+').');
  const user=await result.json();assert.match(user.id,/^[a-f0-9-]{36}$/i);
  ids[role]=user.id;accounts[role]={email,password};
}
sql(['-f','supabase/tests/customer-registration.sql']);
sql(['-v','accounts_json='+JSON.stringify(ids),'-f','supabase/provision/development-pilot.sql']);
let server,base;
async function start(){
  server=makeServer({supabaseConfig:config,customerSignup:true});server.listen(0,'127.0.0.1');await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port+'/api/v1/database';
}
async function close(){if(server)await new Promise(resolve=>server.close(resolve));server=null;}
function client(){
  const jar=new Map();
  const fetcher=async(url,options={})=>{
    const response=await fetch(url,{...options,headers:{...options.headers,Cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}});
    for(const cookie of response.headers.getSetCookie()){const [key,value]=cookie.split(';')[0].split('=');if(value)jar.set(key,value);else jar.delete(key);}
    return response;
  };
  return createConnectedPreviewStore({base,pilot:true,database:true,fetcher});
}
try{
  await start();
  for(const role of Object.keys(accounts)){
    const tester=client();await tester.setRole(role,accounts[role]);assert.equal(tester.role,role);await tester.logout();
  }
  // Actual Auth JWT + registration grant, using a confirmed disposable
  // identity rather than claiming that production email delivery is configured.
  const newEmail='nearby-new-'+randomBytes(8).toString('hex')+'@example.com',newPassword=randomBytes(24).toString('base64url')+'A1!';
  sql(['-c','update nearby_private.customer_signup_config set enabled=true']);
  const intent=await fetch(config.url+'/rest/v1/rpc/nearby_pilot_customer_signup_intent',{method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_email:newEmail,p_consent:true})});
  assert.equal(intent.status,200);assert.equal((await intent.json()).accepted,true);
  const created=await fetch(config.url+'/auth/v1/admin/users',{method:'POST',headers:{apikey:localAdminKey,'Content-Type':'application/json',...(localAdminKey.startsWith('eyJ')?{Authorization:'Bearer '+localAdminKey}:{})},body:JSON.stringify({email:newEmail,password:newPassword,email_confirm:true})});
  assert.equal(created.ok,true);const newIdentity={email:newEmail,password:newPassword};
  const activated=client();await activated.setRole('customer',newIdentity);assert.equal(activated.role,'customer');assert.deepEqual(await activated.refresh(),[]);
  await activated.logout();await assert.rejects(client().setRole('rider',newIdentity),{code:'forbidden'});
  sql(['-c','update nearby_private.customer_signup_config set enabled=false']);
  const customer=client(),rider=client(),hub=client(),merchant=client(),wrong=client();
  await assert.rejects(wrong.setRole('administrator',accounts.customer),{code:'forbidden'});
  await Promise.all([customer.setRole('customer',accounts.customer),rider.setRole('rider',accounts.rider),hub.setRole('outlet',accounts.outlet),merchant.setRole('merchant',accounts.merchant)]);
  const guest=await client().guestEstimate({pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',weightKg:2});
  assert.equal(guest.type,'interstate');assert.ok(guest.minMinor>0&&guest.maxMinor>=guest.minMinor);
  const authenticatedPreview=await customer.pricePreview({pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',weightKg:2});
  assert.equal(guest.minMinor,Math.min(...authenticatedPreview.offers.map(o=>o.amount.minor)));
  assert.equal(guest.maxMinor,Math.max(...authenticatedPreview.offers.map(o=>o.amount.minor)));
  const q=await customer.quote({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small',parcelDetails:parcelFixture});
  assert.equal(q.route.type,'local');assert.equal(q.offers[0].amount.minor,240000);
  const recipient={name:'Synthetic Receiver',phone:'+2348000000000',alternatePhone:'',address:'Synthetic test destination',instructions:''};
  const [first,second]=await Promise.all([customer.book(q,q.offers[0].providerId,'local-supabase-book-1',recipient),customer.book(q,q.offers[0].providerId,'local-supabase-book-1',recipient)]);
  assert.equal(first.id,second.id);
  assert.deepEqual(await customer.recipient(first.id),{recipient});
  const share=await customer.receiverShare(first.id,'create');
  assert.match(share.token,/^[0-9a-f]{64}$/);assert.equal((await client().receiverStatus(share.token)).status,'booked');
  await assert.rejects(merchant.receiverShare(first.id,'create'),{code:'not_found'});

  assert.deepEqual(await rider.recipient(first.id),{recipient});
  await assert.rejects(merchant.recipient(first.id),{code:'not_found'});
  await assert.rejects(customer.book(q,q.offers[0].providerId,'local-supabase-book-1',{...recipient,name:'Different fixture'}),{code:'idempotency_conflict'});
  assert.equal((await merchant.refresh()).length,0);
  assert.equal((await rider.assigned())[0].id,first.id);assert.equal((await hub.assigned())[0].id,first.id);
  await assert.rejects(hub.handoff(first.id,'booked'),{code:'forbidden'});
  assert.equal((await rider.handoff(first.id,'booked')).status,'picked_up');
  assert.equal((await hub.handoff(first.id,'picked_up')).status,'in_transit');
  assert.equal((await rider.handoff(first.id,'in_transit')).status,'delivered');
  assert.equal((await customer.refresh())[0].events.length,4);
  await assert.rejects(rider.recipient(first.id),{code:'not_found'});
  assert.equal((await client().receiverStatus(share.token)).status,'delivered');
  await customer.receiverShare(first.id,'revoke');await assert.rejects(client().receiverStatus(share.token),{code:'not_found'});

  console.log('Actual local Supabase Auth/RPC: eight portal accounts, distinct customer/rider/hub sessions, duplicate booking and handoff tests passed.');
  await close();await start();
  const fresh=client();await fresh.setRole('customer',accounts.customer);
  assert.equal(fresh.get(first.id).status,'delivered');
  assert.equal(fresh.get(first.id).events.length,4);
  assert.equal(await fresh.restore(),'customer');await fresh.logout();
  console.log('Persistent shipment survived API restart and re-login. No hosted project used.');
  // Run the actual hosted Web Request adapter against the same real local stack.
  // Only the test transport maps the synthetic HTTPS origin to loopback; the
  // production handler itself rejects loopback upstream configuration.
  const origin='https://nearby-test.example.invalid', upstream='https://local-test.supabase.co';
  const hostedBase=origin+'/api/v1/database';
  const startHosted=()=>createHostedPilotHandler({
    env:{NEARBY_HOSTED_ENABLE:'true',NEARBY_REALTIME_ENABLE:process.env.NEARBY_REALTIME_TEST==='1'?'true':'false',NEARBY_HOSTED_ORIGIN:origin,SUPABASE_URL:upstream,SUPABASE_PUBLISHABLE_KEY:publishableKey},
    socketFactory:target=>{const local=new URL(config.url);local.protocol='ws:';const incoming=new URL(target);local.pathname=incoming.pathname;local.search=incoming.search;return new WebSocket(local.toString());},
    fetcher:(target,options)=>{
      assert.ok(target.startsWith(upstream+'/'));
      return fetch(config.url+target.slice(upstream.length),options);
    }
  });
  let handler=startHosted();
  function hostedClient(){
    const jar=new Map();
    const fetcher=async(target,options={})=>{
      const response=await handler(new Request(target,{...options,headers:{...options.headers,
        ...(options.method==='POST'?{Origin:origin}:{}),Cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}}));
      for(const cookie of response.headers.getSetCookie()){
        assert.ok(cookie.includes('Secure')&&cookie.includes('HttpOnly')&&cookie.includes('SameSite=Strict'));
        const [key,value]=cookie.split(';')[0].split('=');if(value)jar.set(key,value);else jar.delete(key);
      }
      return response;
    };
    return createConnectedPreviewStore({base:hostedBase,pilot:true,database:true,hosted:true,fetcher});
  }
  const hostedCustomer=hostedClient(), hostedRider=hostedClient(), hostedHub=hostedClient();
  await Promise.all([hostedCustomer.setRole('customer',accounts.customer),hostedRider.setRole('rider',accounts.rider),hostedHub.setRole('outlet',accounts.outlet)]);
  assert.equal(hostedCustomer.get(first.id).status,'delivered');
  await assert.rejects(hostedClient().setRole('administrator',accounts.customer),{code:'forbidden'});
  const interstate=await hostedCustomer.quote({pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',parcelDetails:parcelFixture});
  const hostedBooking=await hostedCustomer.book(interstate,interstate.offers[0].providerId,'hosted-supabase-book-1',recipient);
  handler=startHosted();
  assert.equal(await hostedRider.restore(),'rider');
  assert.ok((await hostedHub.assigned()).some(x=>x.id===hostedBooking.id));
  await assert.rejects(hostedHub.handoff(hostedBooking.id,'booked'),{code:'forbidden'});
  await hostedRider.handoff(hostedBooking.id,'booked');await hostedHub.handoff(hostedBooking.id,'picked_up');await hostedRider.handoff(hostedBooking.id,'in_transit');
  assert.equal((await hostedCustomer.refresh()).find(x=>x.id===hostedBooking.id).status,'delivered');
  console.log('Hosted Web adapter with actual local Supabase: isolated cookies, wrong-role denial, interstate booking, cross-instance handoff and customer refresh passed.');
  // Enable only this disposable stack; exercise the new operational network.
  sql(['-Atc',"select nearby_private.provision_connected_operations('"+JSON.stringify(Object.fromEntries(['owner','carrier','transport_partner','administrator'].map(r=>[r,ids[r]])))+"'::jsonb); update nearby_private.connected_config set enroll_new=true; update nearby_private.network_config set enabled=true;"]);
  const network={};
  for(const role of Object.keys(accounts)){network[role]=hostedClient();await network[role].setRole(role,accounts[role]);}
  const {customer:sender,merchant:unrelated,rider:driver,owner:fleet,outlet:gate,carrier:dispatcher,transport_partner:line,administrator:admin}=network;
  const act=(r,action,id,data={})=>r.networkAction(action,id,data);
  const record=async(r,id)=>(await r.operations()).items.find(x=>x.id===id);
  await act(driver,'rider_availability',null,{areaId:'abj-wuse',available:true});
  await act(fleet,'register_vehicle',null,{label:'Local integration test van',kind:'van',areaId:'abj-wuse',capacityKg:2});
  const qt=await sender.quote({pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small',parcelDetails:parcelFixture,stops:{pickup:{address:'Synthetic test pickup',lng:7.487,lat:9.081},dropoff:{address:'Synthetic test destination',lng:3.352,lat:6.602}}});
  const booked=await sender.book(qt,qt.offers[0].providerId,'network-hosted-integration',recipient);
  const id=booked.id;const senderRecord=await record(sender,id),pin=senderRecord.network.pin;
  assert.match(pin,/^[0-9]{6}$/);assert.equal(await record(unrelated,id),undefined);assert.equal((await record(driver,id)).network.pin,null);
  await sender.advanceOperation(id,0);await dispatcher.advanceOperation(id,0);await act(dispatcher,'allocate',id);
  await fleet.advanceOperation(id,0);await line.advanceOperation(id,0);await driver.handoff(id,'booked');
  await act(driver,'location',id,{lng:7.487,lat:9.081,source:'test_pin'});
  assert.equal((await sender.syncSnapshot()).operations.items.find(r=>r.id===id).network.location.source,'test_pin');
  await assert.rejects(gate.handoff(id,'picked_up'),{code:'network_gate'});
  await act(gate,'hub_receive',id,{tracking:booked.tracking});await act(gate,'hub_release',id);await line.advanceOperation(id,1);
  assert.equal((await act(driver,'deliver',id,{pin:pin==='000000'?'111111':'000000'})).accepted,false);
  assert.equal((await act(driver,'deliver',id,{pin})).accepted,true);
  await admin.advanceOperation(id,0);await act(admin,'settle',id);
  const finished=await record(admin,id);assert.equal(finished.status,'delivered');assert.ok(finished.network.settledAt);assert.equal(finished.network.financial.collected,false);
  assert.equal(finished.network.financial.shares.reduce((sum,x)=>sum+x.amountMinor,0),finished.network.financial.amountMinor);
  assert.equal(finished.network.location,null);assert.equal((await fleet.operations()).fleet[0].reservedKg,0);
  const alerts=(await sender.operations()).notifications;await act(sender,'read_notifications',null,{ids:alerts.map(n=>n.id)});
  assert.ok((await sender.operations()).notifications.every(n=>n.read));
  for(const r of Object.values(network))await r.logout();
  console.log('Enhanced actual Supabase + hosted adapter: all eight accounts, scoped sync, vehicle reservation, exact declared pins, custody scan/release, location, private PIN, notifications and reconciled simulated ledger passed.');
  if(process.env.NEARBY_REALTIME_TEST==='1'){
    // Start the private broadcast path only in this disposable project.
    sql(['-Atc','update nearby_private.sync_config set enabled=true where singleton;']);
    const auth=await fetch(config.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify(accounts.customer)}).then(r=>r.json());
    assert.ok(auth.access_token,'Local test Auth token missing');
    const wsEndpoint=new URL(config.url);wsEndpoint.protocol='ws:';wsEndpoint.pathname='/realtime/v1/websocket';wsEndpoint.searchParams.set('apikey',publishableKey);wsEndpoint.searchParams.set('vsn','1.0.0');
    // A real unauthorized private-channel join must fail on the Realtime service.
    await new Promise((resolve,reject)=>{
      const ws=new WebSocket(wsEndpoint.toString());const timer=setTimeout(()=>{ws.close();reject(Error('Unauthorized channel join did not respond'));},10000);
      const stop=err=>{clearTimeout(timer);ws.close();err?reject(err):resolve();};
      const topic='realtime:nearby-sync:'+ids.merchant+':merchant';
      ws.addEventListener('open',()=>ws.send(JSON.stringify({topic,event:'phx_join',payload:{config:{private:true,broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[]},access_token:auth.access_token},ref:'1',join_ref:'1'})));
      ws.addEventListener('message',e=>{let msg;try{msg=JSON.parse(e.data);}catch{return;}if(msg.topic===topic&&msg.event==='phx_reply'&&msg.ref==='1'){stop(msg.payload?.status==='error'?null:Error('Unauthorized realtime channel joined'));}});
      ws.addEventListener('error',()=>stop(Error('Realtime service unavailable')));
    });
    console.log('Actual Realtime authorization: another account’s private channel cannot be joined.');
    // Assert a real commit reaches the server relay, not just a socket join.
    const signalHandler=startHosted();
    const signIn=await signalHandler(new Request(hostedBase+'/dispatch?nearby_route=login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({role:'carrier',...accounts.carrier})}));
    assert.equal(signIn.status,201);
    const cookie=signIn.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
    const response=await signalHandler(new Request(hostedBase+'/dispatch?nearby_route=sync-stream',{headers:{Cookie:cookie,Accept:'text/event-stream'}}));
    assert.equal(response.status,200,'Actual relay refused an authorized role');
    const reader=response.body.getReader(),decode=new TextDecoder();
    try{
      const frame=await reader.read();assert.equal(decode.decode(frame.value),'event: ready\ndata: {}\n\n');
      const duty=hostedClient();await duty.setRole('rider',accounts.rider);
      await duty.networkAction('rider_availability',null,{areaId:'abj-wuse',available:true});
      const changed=await reader.read();assert.equal(decode.decode(changed.value),'event: changed\ndata: {}\n\n');
      await duty.logout();
      console.log('Actual database commit delivered a private payload-free wake through the server relay.');
    }finally{await reader.cancel();}
  }
  if(process.env.NEARBY_MULTIDEVICE==='1')await runMultiDeviceBrowser({accounts,handler:startHosted(),origin,realtime:process.env.NEARBY_REALTIME_TEST==='1'});
}finally{await close();}
