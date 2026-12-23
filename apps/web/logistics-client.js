// Opt-in same-origin API adapter. The offline preview never silently takes over
// after a network failure, and the API is authoritative for quotes and bookings.
export function createConnectedPreviewStore({fetcher=globalThis.fetch, base='/api/v1',pilot=false}={}) {
  let role='customer', bookings=[];
  async function request(path,{method='GET',data,key}={}) {
    const headers={Accept:'application/json'};
    if(data!==undefined)headers['Content-Type']='application/json';
    if(key)headers['Idempotency-Key']=key;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetcher(base+path,{method,headers,credentials:'same-origin',cache:'no-store',body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal});
      let result;
      try {result=await response.json();} catch {throw new Error('The demo API returned an invalid response. Try again.');}
      if(!response.ok){
        const error=new Error(result?.error?.message||'The demo API could not complete the request.');
        error.code=result?.error?.code;
        throw error;
      }
      return result;
    } catch(error) {
      if(error.name==='AbortError'||error instanceof TypeError)throw new Error('Could not reach the demo API. Your request may have been received; retry the same action.');
      throw error;
    } finally {clearTimeout(timer);}
  }
  function saveBooking(record) {
    const index=bookings.findIndex(b=>b.id===record.id);
    if(index===-1)bookings.unshift(record);else bookings[index]=record;
    return structuredClone(record);
  }
  return {
    get role(){return role;},
    async setRole(value,accessCode) {
      const session=await request(pilot?'/login':'/demo/session',{method:'POST',data:pilot?{role:value,accessCode}:{role:value}});
      role=session.role;bookings=[];
      if(pilot&&['customer','merchant'].includes(role))bookings=await request('/bookings');
      return role;
    },
    async logout(){await request(pilot?'/logout':'/demo/logout',{method:'POST',data:{}});bookings=[];},
    quote:form=>request('/quotes',{method:'POST',data:form}),
    async book(q,providerId,key){return saveBooking(await request('/bookings',{method:'POST',data:{quoteId:q.id,providerId},key}));},
    async advance(id){const record=bookings.find(b=>b.id===id);if(!record)throw new Error('Shipment not found in this session.');return saveBooking(await request('/demo/bookings/'+encodeURIComponent(id)+'/advance',{method:'POST',data:{expectedStatus:record.status}}));},
    async refresh(){bookings=await request('/bookings');return structuredClone(bookings);},
    assigned:()=>request('/shipments'),
    handoff:(id,expectedStatus)=>request('/shipments/'+encodeURIComponent(id)+'/advance',{method:'POST',data:{expectedStatus}}),
    list:()=>structuredClone(bookings),
    get:id=>structuredClone(bookings.find(b=>b.id===id)??null)
  };
}
