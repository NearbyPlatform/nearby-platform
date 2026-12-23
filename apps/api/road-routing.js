import {DomainError} from '../../packages/core/logistics.js';

const problem=(status,code,message)=>new DomainError(status,code,message);
const unavailable=()=>problem(503,'routing_unavailable','Road estimates are temporarily unavailable. The map still shows declared pins, not a road route.');
const validPoint=p=>Number.isFinite(p?.lng)&&Number.isFinite(p?.lat)&&p.lng>=2&&p.lng<=15&&p.lat>=4&&p.lat<=14;
const km=(a,b)=>{
  const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlng=(b.lng-a.lng)*rad;
  return 6371*2*Math.asin(Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2));
};
async function boundedJson(response){
  const limit=32_768;
  if(!response.ok||Number(response.headers.get('content-length'))>limit||!response.body)throw unavailable();
  const reader=response.body.getReader();let size=0;const chunks=[];
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw unavailable();}chunks.push(value);}
    return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
  }finally{reader.releaseLock();}
}
// The host is a deployment-controlled, explicitly approved HTTPS origin.
// Never accept a client URL, address, current GPS position or provider choice.
export function createRoadRouting(env={},fetcher=globalThis.fetch){
  if(env.NEARBY_ROUTING_ENABLE!=='true')return null;
  let origin;
  try{
    const url=new URL(env.NEARBY_ROUTING_OSRM_URL);
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname))return null;
    origin=url.origin;
  }catch{return null;}
  return async stops=>{
    const a=stops?.pickup,b=stops?.dropoff;
    if(!validPoint(a)||!validPoint(b)||km(a,b)<0.01)throw problem(400,'routing_stops','Distinct declared pickup and delivery pins are required.');
    // Bound coordinate precision (~1 metre); request distances and durations
    // only. No address, booking reference, user ID, JWT, or mobile GPS is sent.
    const point=p=>p.lng.toFixed(5)+','+p.lat.toFixed(5);
    const url=origin+'/route/v1/driving/'+point(a)+';'+point(b)+'?overview=false&steps=false&alternatives=false';
    try{
      const data=await boundedJson(await fetcher(url,{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000),cache:'no-store'}));
      if(data?.code!=='Ok'||!Array.isArray(data.routes)||data.routes.length!==1||data.waypoints?.length!==2)throw unavailable();
      const route=data.routes[0];
      const near=(w,p)=>Array.isArray(w?.location)&&w.location.length===2&&validPoint({lng:w.location[0],lat:w.location[1]})&&km(p,{lng:w.location[0],lat:w.location[1]})<=1;
      if(!near(data.waypoints[0],a)||!near(data.waypoints[1],b)||!Number.isFinite(route.distance)||route.distance<=0||route.distance>10_000_000||route.distance<Math.max(0,km(a,b)*1000-2000)||!Number.isFinite(route.duration)||route.duration<=0||route.duration>604800)throw unavailable();
      return {provider:'OSRM',distanceMeters:Math.round(route.distance),durationSeconds:Math.round(route.duration),estimated:true,trafficAware:false};
    }catch{throw unavailable();}
  };
}
