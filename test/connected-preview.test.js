import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from '../apps/api/server.js';
import {createPreviewStore} from '../apps/web/preview-data.js';
import {createConnectedPreviewStore} from '../apps/web/logistics-client.js';

test('shared address-level contracts and real connected pilot workflow',async()=>{
  const server=makeServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v1';
  let cookie,dropResponseFor=null;
  const fetcher=async(url,options)=>{
    const res=await fetch(url,{...options,headers:{...options.headers,...(cookie?{Cookie:cookie}:{})}});
    if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
    // Simulate a successful server mutation whose response never reaches the browser.
    if(dropResponseFor&&url.endsWith(dropResponseFor)&&options.method==='POST'){dropResponseFor=null;await res.text();throw new TypeError('connection lost');}
    return res;
  };
  const local=createPreviewStore(),connected=createConnectedPreviewStore({fetcher,base});
  const form={pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small'};
  try{
    await assert.rejects(connected.quote(form),{code:'session_required'});
    await connected.setRole('customer');
    for(const [dropoffId,type,fee] of [['abj-garki','local',0],['fct-gwagwalada','intrastate',90000],['lag-ikeja','interstate',200000]]){
      const route={...form,dropoffId};
      const a=local.quote(route),b=await connected.quote({...route,origin:'forged',type:'fake',amount:0});
      assert.deepEqual(b.route,a.route);assert.deepEqual(b.offers,a.offers);
      assert.equal(b.route.type,type);assert.equal(b.offers[0].breakdown.route,fee);
    }
    await assert.rejects(connected.quote({...form,dropoffId:form.pickupId}),{code:'invalid_route'});
    await assert.rejects(connected.quote({...form,dropoffId:'fake'}),{code:'invalid_route'});
    const q=await connected.quote(form);
    dropResponseFor='/bookings';
    await assert.rejects(connected.book(q,q.offers[0].providerId,'connected-booking-1'),/retry the same action/);
    assert.equal(connected.list().length,0,'do not show unconfirmed success');
    const b=await connected.book(q,q.offers[0].providerId,'connected-booking-1');
    const list=async()=>await (await fetch(base+'/bookings',{headers:{Cookie:cookie}})).json();
    assert.equal((await list()).length,1);
    assert.deepEqual(connected.get(b.id),b);assert.equal(b.paymentStatus,'not_collected');
    await assert.rejects(connected.book(q,q.offers[1].providerId,'connected-booking-1'),{code:'idempotency_conflict'});
    dropResponseFor='/advance';
    await assert.rejects(connected.advance(b.id),/retry the same action/);
    assert.equal(connected.get(b.id).status,'booked');
    assert.equal((await connected.advance(b.id)).status,'picked_up','retry must not skip status');
    assert.equal((await connected.advance(b.id)).status,'in_transit');
    assert.equal((await connected.advance(b.id)).status,'delivered');
    assert.equal((await list())[0].events.length,4);
    await connected.setRole('rider');assert.equal(connected.list().length,0);
    await assert.rejects(connected.quote(form),{code:'forbidden'});
    await connected.setRole('merchant');assert.equal(connected.list().length,0);
    assert.equal((await fetch(base+'/bookings/'+b.id,{headers:{Cookie:cookie}})).status,404);
    await connected.logout();await assert.rejects(connected.quote(form),{code:'session_required'});
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('connected adapter exposes unavailable backend without silently making local data',async()=>{
  const connected=createConnectedPreviewStore({fetcher:async()=>{throw new TypeError('offline');}});
  await assert.rejects(connected.setRole('customer'),/Could not reach the demo API/);
  assert.deepEqual(connected.list(),[]);
});
