import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {makeServer} from '../apps/api/server.js';
import {DEMO_ROLES} from '../packages/core/modules.js';
import {createConnectedPreviewStore} from '../apps/web/logistics-client.js';

test('eight separate tester portals, independent sessions, and one shared three-person shipment',async()=>{
  const accounts=Object.fromEntries(Object.keys(DEMO_ROLES).map(role=>[role,randomBytes(24).toString('base64url')]));
  const server=makeServer({pilotAccounts:accounts});server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v1/pilot';
  function client(){
    let cookie;
    const fetcher=async(url,options)=>{
      const r=await fetch(url,{...options,headers:{...options.headers,...(cookie?{Cookie:cookie}:{})}});
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
      return r;
    };
    return {adapter:createConnectedPreviewStore({base,pilot:true,fetcher}),fetcher};
  }
  const customer=client(),rider=client(),hub=client(),merchant=client(),unauthorized=client();
  try{
    await assert.rejects(unauthorized.adapter.setRole('rider',accounts.customer),{code:'invalid_login'});
    await assert.rejects(unauthorized.adapter.assigned(),{code:'pilot_login_required'});
    // Every workspace authenticates only with its own private test code.
    for(const role of Object.keys(accounts)){
      const tester=client();
      await tester.adapter.setRole(role,accounts[role]);assert.equal(tester.adapter.role,role);
      if(!['customer','merchant'].includes(role))await assert.rejects(tester.adapter.quote({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small'}),{code:'forbidden'});
      await tester.adapter.logout();
    }
    await customer.adapter.setRole('customer',accounts.customer);
    await rider.adapter.setRole('rider',accounts.rider);
    await hub.adapter.setRole('outlet',accounts.outlet);
    await merchant.adapter.setRole('merchant',accounts.merchant);
    const q=await customer.adapter.quote({pickupId:'abj-wuse',dropoffId:'abj-garki',parcelType:'small'});
    const b=await customer.adapter.book(q,q.offers[0].providerId,'role-pilot-booking-1');
    assert.equal((await rider.adapter.assigned())[0].tracking,b.tracking);
    assert.equal((await hub.adapter.assigned())[0].id,b.id);
    assert.equal((await merchant.adapter.refresh()).length,0);
    await assert.rejects(customer.adapter.assigned(),{code:'forbidden'});
    await assert.rejects(hub.adapter.handoff(b.id,'booked'),{code:'forbidden'});
    await assert.rejects(rider.adapter.handoff(b.id,'in_transit'),{code:'tracking_conflict'});
    assert.equal((await rider.adapter.handoff(b.id,'booked')).status,'picked_up');
    assert.equal((await customer.adapter.refresh())[0].status,'picked_up');
    assert.equal((await hub.adapter.assigned())[0].actionAllowed,true);
    assert.equal((await hub.adapter.handoff(b.id,'picked_up')).status,'in_transit');
    assert.equal((await rider.adapter.assigned())[0].actionAllowed,true);
    assert.equal((await rider.adapter.handoff(b.id,'in_transit')).status,'delivered');
    assert.equal((await rider.adapter.handoff(b.id,'in_transit')).status,'delivered','retry confirms original state');
    assert.equal((await customer.adapter.refresh())[0].events.length,4);
    const fresh=client();await fresh.adapter.setRole('customer',accounts.customer);
    assert.equal(fresh.adapter.get(b.id).status,'delivered','separate sign-in sees same record');
    await customer.adapter.logout();
    await assert.rejects(customer.adapter.refresh(),{code:'pilot_login_required'});
    assert.equal((await hub.adapter.assigned())[0].status,'delivered','independent session survives customer logout');
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('role pilot is disabled unless explicitly provisioned',async()=>{
  const server=makeServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/pilot/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'customer',accessCode:'x'.repeat(32)})});
    assert.equal(res.status,503);assert.equal((await res.json()).error.code,'pilot_disabled');
  }finally{await new Promise(resolve=>server.close(resolve));}
});
