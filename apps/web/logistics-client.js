// Opt-in same-origin API adapter. The offline preview never silently takes over
// after a network failure, and the API is authoritative for quotes and bookings.
export function createConnectedPreviewStore({fetcher=globalThis.fetch, base='/api/v1',pilot=false,database=false,hosted=false}={}) {
  let role='customer', bookings=[],networkSupported=null;
  async function request(path,{method='GET',data,key}={}) {
    const headers={Accept:'application/json'};
    if(data!==undefined)headers['Content-Type']='application/json';
    if(key)headers['Idempotency-Key']=key;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),database?28000:12000);
    try {
      const endpoint=hosted?base+'/dispatch?nearby_route='+encodeURIComponent(path.slice(1)):base+path;
      const response=await fetcher(endpoint,{method,headers,credentials:'same-origin',cache:'no-store',body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal});
      let result;
      try {result=await response.json();} catch {throw new Error(database?'The database API returned an invalid response. Try again.':'The demo API returned an invalid response. Try again.');}
      if(!response.ok){
        const error=new Error(result?.error?.message||(database?'The database API could not complete the request.':'The demo API could not complete the request.'));
        error.code=result?.error?.code;error.retryAfter=Number(response.headers?.get?.('retry-after'))||null;
        throw error;
      }
      return result;
    } catch(error) {
      if(error.name==='AbortError'||error instanceof TypeError)throw new Error(database?'Could not reach the database API. Your request may have been received; retry the same action.':'Could not reach the demo API. Your request may have been received; retry the same action.');
      throw error;
    } finally {clearTimeout(timer);}
  }
  function saveBooking(record) {
    const index=bookings.findIndex(b=>b.id===record.id);
    if(index===-1)bookings.unshift(record);else bookings[index]=record;
    return structuredClone(record);
  }
  async function readOperations(){
    if(database&&networkSupported!==false){
      try{const result=await request('/network');networkSupported=true;return result;}
      catch(error){if(!['network_unavailable','not_found'].includes(error.code))throw error;networkSupported=false;}
    }
    return request('/operations');
  }
  return {
    get role(){return role;},
    receiverStatus:token=>request('/receiver-status',{method:'POST',data:{token}}),
    receiverShare:(bookingId,action)=>request('/receiver-share',{method:'POST',data:{bookingId,action}}),
    guestEstimate:data=>request('/guest-estimate',{method:'POST',data}),
    pricePreview:data=>request('/price-preview',{method:'POST',data}),
    journeySettings:()=>request('/journey-settings'),
    publishJourney:(expectedRevision,rules)=>request('/journey-publish',{method:'POST',data:{expectedRevision,rules}}),
    journeyEarnings:()=>request('/journey-earnings'),
    journeyReview:bookingId=>request('/journey-review',{method:'POST',data:{bookingId}}),
    tariffSettings:()=>request('/tariff-settings'),
    launchReadiness:()=>request('/launch-readiness'),
    pointDirectory:()=>request('/point-directory'),
    pointManage:()=>request('/point-manage'),
    pointAction:(action,data)=>request('/point-action',{method:'POST',data:{action,data}}),
    workforceReviewList:()=>request('/workforce-review-list'),
    workforceReview:data=>request('/workforce-review',{method:'POST',data}),
    walkingPreflight:data=>request('/walking-preflight',{method:'POST',data}),
    freight:()=>request('/freight'),
    freightAction:(action,data)=>request('/freight-action',{method:'POST',data:{action,data}}),
    marketplace:()=>request('/marketplace'),
    marketplaceAction:(action,data)=>request('/marketplace-action',{method:'POST',data:{action,data}}),
    paymentStart:bookingId=>request('/payment-start',{method:'POST',data:{bookingId}}),
    paymentVerify:bookingId=>request('/payment-verify',{method:'POST',data:{bookingId}}),
    partnerProgress:(bookingId,action,reference=null)=>request('/partner-progress',{method:'POST',data:{bookingId,action,reference}}),
    merchantBatches:()=>request('/merchant-batches'),
    merchantBatchAction:(action,data)=>request('/merchant-batch-action',{method:'POST',data:{action,data}}),
    returns:()=>request('/returns'),
    returnAction:(action,data)=>request('/return-action',{method:'POST',data:{action,data}}),
    publishTariff:(expectedRevision,rules)=>request('/tariff-publish',{method:'POST',data:{expectedRevision,rules}}),
    dispatchSettings:()=>request('/dispatch-settings'),
    updateDispatch:(expectedRevision,enabled,members)=>request('/dispatch-update',{method:'POST',data:{expectedRevision,enabled,members}}),
    customerSignup:(email,password,consent)=>request('/customer-signup',{method:'POST',data:{email,password,consent}}),
    customerVerify:(email,code)=>request('/customer-verify',{method:'POST',data:{email,code}}),
    requestAccess:(role,email,consent,providerTrack)=>request('/onboarding-request',{method:'POST',data:{role,email,consent,...(providerTrack?{providerTrack}:{})}}),
    onboardingRequests:()=>request('/onboarding'),
    async setRole(value,accessCode) {
      const session=await request(pilot?'/login':'/demo/session',{method:'POST',data:database?{role:value,email:accessCode?.email,password:accessCode?.password}:pilot?{role:value,accessCode}:{role:value}});
      role=session.role;bookings=[];networkSupported=null;
      if(pilot&&['customer','merchant'].includes(role))bookings=await request('/bookings');
      return role;
    },
    async restore(){
      if(!database)return null;
      const session=await request('/session');if(!session.role)return null;
      role=session.role;bookings=[];networkSupported=null;
      if(['customer','merchant'].includes(role))bookings=await request('/bookings');
      return role;
    },
    async logout(){await request(pilot?'/logout':'/demo/logout',{method:'POST',data:{}});bookings=[];},
    quote:form=>request('/quotes',{method:'POST',data:form}),
    async book(q,providerId,key,recipient){return saveBooking(await request('/bookings',{method:'POST',data:{quoteId:q.id,providerId,...(database?{recipient}:{})},key}));},
    async advance(id){const record=bookings.find(b=>b.id===id);if(!record)throw new Error('Shipment not found in this session.');return saveBooking(await request('/demo/bookings/'+encodeURIComponent(id)+'/advance',{method:'POST',data:{expectedStatus:record.status}}));},
    async refresh(){bookings=await request('/bookings');return structuredClone(bookings);},
    recipient:id=>request('/recipient/'+encodeURIComponent(id)),
    parcelPhoto:id=>request('/parcel-photo/'+encodeURIComponent(id)),
    operations:()=>readOperations(),
    roadRoute:bookingId=>request('/road-route',{method:'POST',data:{bookingId,consent:true}}),
    networkAction:(action,bookingId=null,data={})=>request('/network-action',{method:'POST',data:{action,bookingId,data}}),
    async syncSnapshot(){
      // Read-only until the caller accepts the generation. A stale in-flight
      // response must not overwrite a newer mutation or another session.
      const result=await readOperations();
      const shipments=Array.isArray(result.shipments)?result.shipments:['customer','merchant'].includes(role)?await request('/bookings'):['rider','outlet'].includes(role)?await request('/shipments'):[];
      return {operations:result,shipments};
    },
    acceptShipments(records){if(['customer','merchant'].includes(role))bookings=structuredClone(records);},
    advanceOperation:(id,expectedStep)=>request('/operations/'+encodeURIComponent(id)+'/advance',{method:'POST',data:{expectedStep}}),
    assigned:()=>request('/shipments'),
    handoff:(id,expectedStatus)=>request('/shipments/'+encodeURIComponent(id)+'/advance',{method:'POST',data:{expectedStatus}}),
    list:()=>structuredClone(bookings),
    get:id=>structuredClone(bookings.find(b=>b.id===id)??null)
  };
}
