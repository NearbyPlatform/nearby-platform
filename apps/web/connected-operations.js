// Presentation only. Database grants and transition rules remain authoritative.
const operationLabels={
  customer:['Sender desk','Confirm parcel ready','Confirm the parcel is packed and ready for collection.'],
  merchant:['Fulfilment desk','Confirm order ready','Confirm the order is packed and ready for collection.'],
  rider:['Dispatch board','Confirm collection','Collect and deliver only after the required handoffs.'],
  owner:['Fleet readiness','Confirm vehicle ready','Confirm vehicle capacity and readiness for this test shipment.'],
  outlet:['Hub custody desk','Confirm hub receipt','Record receipt of the assigned parcel.'],
  carrier:['Carrier assignment','Accept shipment','Accept this shipment into the carrier’s test operation.'],
  transport_partner:['Linehaul manifests','Confirm manifest','Confirm the interstate manifest. After hub receipt, confirm arrival.'],
  administrator:['Operations oversight','Review completed shipment','Review the recorded journey after delivery.']
};
const taskNames={customer:'Sender readiness',merchant:'Order readiness',owner:'Vehicle readiness',carrier:'Carrier accepted',transport_partner:'Interstate linehaul',administrator:'Admin review'};
export function operationView(role,record){
  const [title,action,description]=operationLabels[role]||operationLabels.customer;
  const task=record?.ownTask;
  const handoff={booked:'Confirm collection',picked_up:'Confirm hub receipt',in_transit:'Confirm delivery'}[record?.status];
  const n=record?.network;
  let ready=task?task.actionAllowed===true:record?.handoffAllowed===true;
  if(role==='rider'&&record?.status==='picked_up'&&['direct_delivery','direct_partner'].includes(n?.routeMode))ready=true;
  if(role==='outlet'&&n?.transfer?.arrivedAt&&!n.transfer.receivedAt)ready=true;
  if(role==='rider'&&record?.status==='in_transit'&&n?.transfer&&!n.transfer.releasedAt)ready=false;
  if(n&&((role==='owner'&&!n.allocated)||(role==='transport_partner'&&task?.step===1&&!n.hubReleasedAt&&!n.partnerTrip?.directReceivedAt)||(role==='rider'&&record.status==='in_transit'&&!(n.routeMode==='direct_delivery'?n.directDepartedAt:n.routeMode==='direct_partner'?n.partnerTrip?.directReceivedAt:n.hubReleasedAt))))ready=false;
  const done=task?task.step===task.maxStep:record?.status==='delivered'||(role==='outlet'&&record?.status==='in_transit'&&(!n?.transfer?.arrivedAt||!!n.transfer.receivedAt));
  const tasks=Array.isArray(record?.tasks)?record.tasks:[];
  const complete=tasks.filter(t=>t.step===t.maxStep).length;
  const custody={booked:0,picked_up:1,in_transit:2,delivered:3}[record?.status]??0;
  const completedSteps=tasks.reduce((n,t)=>n+t.step,0)+custody;
  const totalSteps=tasks.reduce((n,t)=>n+t.maxStep,0)+3;
  return {title,action:task?(role==='transport_partner'&&task.step===1?'Confirm linehaul arrival':action):handoff,
    description,ready,done,complete,completedSteps,totalSteps,
    taskNames,waiting:role==='administrator'?'Waiting for confirmed delivery.':role==='transport_partner'?'Waiting for fleet/carrier readiness or hub receipt.':'Waiting for the preceding participant.'};
}
export function operationTitle(role){return operationLabels[role]?.[0]||'Connected operations';}

// Workflow vocabulary is driven by the portal's real responsibilities, not a
// shared generic status label. All classifications are derived from authorized
// shipment records; no counts or capability claims are fabricated.
const departmentDefinitions={
 customer:{layout:'sender',icon:'package',heading:'Send with confidence',mission:'Book a parcel, prepare it for collection and follow each handover.',lanes:[['prepare','Prepare parcel','package'],['handover','Ready for pickup','clock'],['moving','On the move','track'],['delivered','Delivered','check']],handoff:['You prepare','Rider collects','Hub records','Delivery confirmed'],shortcuts:[['Send a parcel','send','package'],['Track shipments','activity','track']]},
 merchant:{layout:'fulfilment',icon:'market',heading:'Fulfil orders, not just shipments',mission:'Pack seller orders, confirm readiness and monitor their delivery.',lanes:[['prepare','To pack','box'],['handover','Ready for pickup','package'],['shipped','Shipped','truck']],handoff:['Merchant packs','Rider collects','Courier coordinates','Customer receives'],shortcuts:[['Create shipment','send','package'],['Shipment history','activity','track']]},
 rider:{layout:'dispatch',icon:'bike',heading:'Your next collection or delivery',mission:'Work through assigned stops in the authorized sequence.',lanes:[['collect','To collect','pin'],['hub','Hub handover','warehouse'],['delivery','To deliver','bike'],['complete','Delivered','check']],handoff:['Sender & fleet ready','Collect parcel','Hub receives','Deliver parcel'],shortcuts:[['All assigned jobs','role-queue','bike'],['Delivery history','role-history','clock']]},
 owner:{layout:'fleet',icon:'truck',heading:'Vehicle readiness and capacity',mission:'Review the declared requirements before confirming availability for an assignment.',lanes:[['requested','Readiness requests','clock'],['confirmed','Readiness confirmed','check'],['complete','Journey complete','track']],handoff:['Shipment request','Vehicle ready','Rider collects','Journey closes'],shortcuts:[['Readiness work queue','role-queue','truck'],['Completed assignments','role-history','clock']]},
 outlet:{layout:'custody',icon:'warehouse',heading:'Intake and custody control',mission:'Check parcels expected at the hub, verify the record and record receipt.',lanes:[['expected','Expected','clock'],['receive','Awaiting receipt','package'],['received','Receipt recorded','check']],handoff:['Rider collects','Hub receives','Linehaul if needed','Rider delivers'],shortcuts:[['Open intake queue','role-queue','warehouse'],['Receipt history','role-history','clock']]},
 carrier:{layout:'coordination',icon:'truck',heading:'Dispatch coordination',mission:'Accept eligible assigned shipments and follow participant readiness and custody milestones.',lanes:[['accept','To accept','clock'],['coordinate','Active coordination','truck'],['complete','Delivered','check']],handoff:['Sender prepares','Courier accepts','Fleet & route ready','Delivery confirmed'],shortcuts:[['Dispatch queue','role-queue','truck'],['Completed dispatches','role-history','clock']]},
 transport_partner:{layout:'linehaul',icon:'truck',heading:'Interstate linehaul control',mission:'Prepare assigned manifests and confirm destination arrival after hub receipt.',lanes:[['manifest','Manifest pending','box'],['arrival','Arrival pending','pin'],['complete','Arrival confirmed','check']],handoff:['Fleet & courier ready','Confirm manifest','Hub receives','Confirm arrival'],shortcuts:[['Route & manifest queue','role-queue','truck'],['Arrival history','role-history','clock']]},
 administrator:{layout:'oversight',icon:'shield',heading:'Assigned network oversight',mission:'Monitor assigned shipment states and review the complete handover record after delivery.',lanes:[['inflight','In journey','track'],['review','Review due','shield'],['closed','Reviewed','check']],handoff:['Booking recorded','Participant handovers','Delivery confirmed','Review audit'],shortcuts:[['Operations queue','role-queue','shield'],['Reviewed shipments','role-history','clock']]}
};
export function departmentSpec(role){return departmentDefinitions[role]||departmentDefinitions.customer;}
export function departmentLane(role,record){
 const status=record?.status,task=record?.ownTask,done=!!task&&task.step===task.maxStep;
 switch(role){
 case 'customer':return status==='delivered'?'delivered':status!=='booked'?'moving':done?'handover':'prepare';
 case 'merchant':return status!=='booked'?'shipped':done?'handover':'prepare';
 case 'rider':return ({booked:'collect',picked_up:record?.network?.routeMode==='direct_delivery'?'delivery':'hub',in_transit:'delivery',delivered:'complete'})[status]||'collect';
 case 'owner':return status==='delivered'?'complete':done?'confirmed':'requested';
 case 'outlet':return status==='booked'?'expected':status==='picked_up'||(record?.network?.transfer?.arrivedAt&&!record.network.transfer.receivedAt)?'receive':'received';
 case 'carrier':return status==='delivered'?'complete':done?'coordinate':'accept';
 case 'transport_partner':return done?'complete':task?.step===1?'arrival':'manifest';
 case 'administrator':return status!=='delivered'?'inflight':done?'closed':'review';
 default:return 'prepare';
 }
}
export function departmentModel(role,records){
 const spec=departmentSpec(role);
 const views=(Array.isArray(records)?records:[]).map(record=>({record,info:operationView(role,record),lane:departmentLane(role,record)}));
 const counts=Object.fromEntries(spec.lanes.map(([id])=>[id,views.filter(v=>v.lane===id).length]));
 const ready=views.filter(v=>v.info.ready&&!v.info.done);
 const waiting=views.filter(v=>!v.info.ready&&!v.info.done);
 // Keep server order for equal priority; never infer dispatch priority from distance.
 const ordered=[...ready,...waiting,...views.filter(v=>v.info.done)];
 const active=views.filter(v=>v.record.status!=='delivered');
 const known=active.filter(v=>Number.isFinite(v.record.route?.parcelDetails?.weightKg));
 const weightKg=Math.round(known.reduce((s,v)=>s+v.record.route.parcelDetails.weightKg,0)*100)/100;
 const routes=new Map();
 for(const {record} of views){
   const r=record.route||{};const origin=r.origin||r.pickup?.city||'Unknown';const destination=r.destination||r.dropoff?.city||'Unknown';
   const key=JSON.stringify([origin,destination]),group=routes.get(key)||{origin,destination,total:0,completed:0};
   group.total++;if(departmentLane(role,record)==='complete')group.completed++;routes.set(key,group);
 }
 return {spec,views:ordered,counts,ready:ready.length,waiting:waiting.length,done:views.filter(v=>v.info.done).length,active:active.length,weightKg,declaredCount:known.length,unknownWeight:active.length-known.length,routes:[...routes.values()],next:ready[0]||null};
}

// Single-flight, visibility-aware auto synchronization. Generations discard
// stale replies after logout, a manual mutation or a workspace change.
export function createOperationSync({read,apply,onError=()=>{},canRun=()=>true,interval=12000,maxDelay=60000,schedule=setTimeout,cancel=clearTimeout}){
 let started=false,timer=null,flight=false,generation=0,failures=0,notified=false;
 const delay=()=>typeof interval==='function'?interval():interval;
 const clear=()=>{if(timer!==null)cancel(timer);timer=null;};
 function arm(wait=delay()){
   clear();if(!started)return;
   timer=schedule(()=>{timer=null;void tick();},wait);
 }
 async function tick(){
   if(!started)return;
   if(flight||!canRun()){arm();return;}
   flight=true;notified=false;const g=generation;
   try{const result=await read();if(started&&g===generation){failures=0;apply(result);}}
   catch(e){if(started&&g===generation){failures++;onError(e);}}
   finally{flight=false;if(started)arm(notified&&!failures?400:Math.min(maxDelay,delay()*2**Math.min(failures,3)));}
 }
 return {
   start(){if(started)return;started=true;failures=0;notified=false;arm();},
   stop(){started=false;notified=false;generation++;clear();},
   invalidate(){generation++;clear();if(started)arm();},
   wake(){if(started&&!flight){arm(0);}},
   hint(){if(!started)return;notified=true;if(!flight)arm(400);},
   get running(){return started;},
   get inFlight(){return flight;}
 };
}

// Local QR label for the alphanumeric PILOT tracking reference. Version 3-L,
// single Reed–Solomon block (55 data + 15 ECC); no external QR service.
const qrAlphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function qrMul(x,y){let z=0;while(y){if(y&1)z^=x;y>>=1;x=(x<<1)^((x&128)?285:0);}return z;}
export function trackingQrMatrix(reference){
 const value=String(reference||'');if(value.length>77||!value.length||[...value].some(c=>!qrAlphabet.includes(c)))throw Error('Invalid QR reference');
 const bits=[];const append=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
 append(2,4);append(value.length,9);
 for(let i=0;i<value.length;i+=2){const a=qrAlphabet.indexOf(value[i]);if(i+1<value.length)append(a*45+qrAlphabet.indexOf(value[i+1]),11);else append(a,6);}
 for(let i=0;i<Math.min(4,440-bits.length);i++)bits.push(0);while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((x,b)=>x*2+b,0));for(let i=0;data.length<55;i++)data.push(i%2?17:236);
 let divisor=[1],root=1;for(let i=0;i<15;i++){let next=Array(divisor.length+1).fill(0);for(let j=0;j<divisor.length;j++){next[j]^=divisor[j];next[j+1]^=qrMul(divisor[j],root);}divisor=next;root=qrMul(root,2);}
 const rem=[...data,...Array(15).fill(0)];for(let i=0;i<55;i++){const factor=rem[i];for(let j=0;j<divisor.length;j++)rem[i+j]^=qrMul(divisor[j],factor);}
 const words=[...data,...rem.slice(55)],n=29,m=Array.from({length:n},()=>Array(n).fill(false)),f=Array.from({length:n},()=>Array(n).fill(false));
 const put=(x,y,b)=>{if(x>=0&&y>=0&&x<n&&y<n){m[y][x]=!!b;f[y][x]=true;}};
 for(let i=0;i<n;i++){put(6,i,i%2===0);put(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]])for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));put(cx+x,cy+y,d!==2&&d!==4);}
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)put(22+x,22+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 const format=0x77c4,bit=i=>(format>>>i)&1;
 for(let i=0;i<=5;i++)put(8,i,bit(i));put(8,7,bit(6));put(8,8,bit(7));put(7,8,bit(8));for(let i=9;i<15;i++)put(14-i,8,bit(i));
 for(let i=0;i<8;i++)put(n-1-i,8,bit(i));for(let i=8;i<15;i++)put(8,n-15+i,bit(i));put(8,n-8,true);
 let index=0,up=true;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let v=0;v<n;v++){const y=up?n-1-v:v;for(let x=right;x>=right-1;x--){if(f[y][x])continue;const b=index<words.length*8?((words[index>>3]>>>(7-(index&7)))&1):0;m[y][x]=!!(b^((x+y)%2===0));index++;}}up=!up;}
 return m;
}
export function networkMoneySummary(records,role){
 const rows=(records||[]).filter(r=>r.network).map(r=>({id:r.id,tracking:r.tracking,settled:!!r.network.settledAt,
 amount: ['customer','merchant','administrator'].includes(role)?Number(r.network.financial?.amountMinor||0):Number(r.network.financial?.shares?.find(s=>s.role===role)?.amountMinor||0),
 shares:r.network.financial?.shares||[]}));
 return {rows,pending:rows.filter(r=>!r.settled).reduce((t,r)=>t+r.amount,0),settled:rows.filter(r=>r.settled).reduce((t,r)=>t+r.amount,0)};
}

// Reconnect only while the user is in an active foreground workspace. The
// server's ready event, not the HTTP open event, verifies the private join.
export function createLiveSignal({url,connect=u=>new EventSource(u),onSignal=()=>{},onState=()=>{},schedule=setTimeout,cancel=clearTimeout}){
 let started=false,source=null,timer=null,failures=0,ready=false;
 const clear=()=>{if(timer!==null)cancel(timer);timer=null;};
 const disconnect=()=>{const old=source;source=null;old?.close();if(ready){ready=false;onState(false);}};
 function retry(wasReady){
   disconnect();if(!started)return;
   failures=wasReady?0:failures+1;
   timer=schedule(open,wasReady?600:Math.min(60000,2000*2**Math.min(failures,5)));
 }
 function open(){
   timer=null;if(!started||source)return;
   try{
     const current=source=connect(url);
     current.addEventListener('ready',()=>{if(source!==current||!started)return;ready=true;failures=0;onState(true);onSignal();});
     current.addEventListener('changed',()=>{if(source===current&&ready&&started)onSignal();});
     current.addEventListener('error',()=>{if(source===current)retry(ready);});
   }catch{retry(false);}
 }
 return {start(){if(!started){started=true;open();}},stop(){started=false;clear();disconnect();failures=0;},get ready(){return ready;}};
}

// Advisory dispatch ranking mirrors the database's deterministic selection:
// pickup REGION, on-duty assigned rider, enough unreserved weight, nearest
// service-area anchor, then least spare capacity. The allocator rechecks all
// permissions and locks capacity on the server; this is never a reservation.
export function dispatchRecommendation(record,fleet,presence,pointFor,anchorFor){
 if(record&&Object.hasOwn(record,'dispatchPresence'))presence=record.dispatchPresence;
 if(Array.isArray(record?.ownerFleetIds))fleet=(fleet||[]).filter(v=>record.ownerFleetIds.includes(v.id));
 const pickup=record?.route?.pickup,pickupAnchor=anchorFor(pickup?.id),weight=record?.route?.parcelDetails?.weightKg;
 const region=pickup?.region,validWeight=Number.isFinite(weight)&&weight>0;
 const riderReady=!!presence?.available&&pointFor(presence.areaId)?.region===region;
 const distance=(a,b)=>{const rad=n=>n*Math.PI/180,lat=rad(b[1]-a[1]),lng=rad(b[0]-a[0]);return Math.round(6371*2*Math.asin(Math.sqrt(Math.min(1,Math.sin(lat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(lng/2)**2)))*100)/100;};
 const candidates=(fleet||[]).map(v=>{
   const capacity=Number(v.capacityKg),reserved=Number(v.reservedKg);
   const free=Math.round((capacity-reserved)*100)/100,anchor=anchorFor(v.areaId);
   const reason=!v.available?'Offline':pointFor(v.areaId)?.region!==region?'Outside pickup region':!validWeight?'Weight required':!Number.isFinite(free)||free<weight?'Insufficient capacity':!anchor||!pickupAnchor?'Area unavailable':null;
   return {id:v.id,label:v.label,kind:v.kind,free,reason,distanceKm:anchor&&pickupAnchor?distance(anchor,pickupAnchor):null};
 });
 const eligible=candidates.filter(v=>!v.reason).sort((a,b)=>a.distanceKm-b.distanceKm||a.free-b.free||String(a.id).localeCompare(String(b.id),'en'));
 const blocker=!validWeight?'Declared parcel weight required':!riderReady?'Assigned rider must be on duty in the pickup region':!eligible.length?'No eligible vehicle has enough available capacity':null;
 return {weight,region,riderReady,candidates,eligible,choice:blocker?null:eligible[0],blocker};
}
export function fleetCapacity(fleet){
 const rows=Array.isArray(fleet)?fleet:[];
 let capacity=0,reserved=0,available=0,online=0;
 for(const v of rows){const c=Math.round(Number(v.capacityKg)*100),r=Math.round(Number(v.reservedKg)*100);if(!Number.isSafeInteger(c)||!Number.isSafeInteger(r)||c<0||r<0)continue;
  capacity+=c;reserved+=r;if(v.available){online++;available+=Math.max(0,c-r);}
 }
 return {total:rows.length,online,capacity:capacity/100,reserved:reserved/100,available:available/100,utilization:capacity?Math.round(100*reserved/capacity):0};
}
export function hubLookup(records,reference){
 const key=String(reference||'').trim().toUpperCase();if(!/^PILOT-[A-Z0-9-]{1,58}$/.test(key))return null;
 return (records||[]).find(r=>r.network&&r.tracking===key)||null;
}
export function ledgerReconciliation(records){
 const items=(records||[]).filter(r=>r.network);
 const rows=items.map(r=>{
   const f=r.network.financial||{},amount=f.amountMinor,shares=Array.isArray(f.shares)?f.shares:[];
   const valid=Number.isSafeInteger(amount)&&amount>=0&&shares.length>0&&new Set(shares.map(x=>x.role)).size===shares.length&&shares.every(x=>Number.isSafeInteger(x.amountMinor)&&x.amountMinor>=0);
   const total=shares.reduce((n,x)=>n+(Number.isSafeInteger(x.amountMinor)?x.amountMinor:0),0);
   return {tracking:r.tracking,amount,total,balanced:valid&&total===amount};
 });
 return {rows,balanced:rows.filter(r=>r.balanced).length,exceptions:rows.filter(r=>!r.balanced).length};
}
// Export only the already scoped projection. Escape quotes/newlines/formulas.
export function ledgerCsv(records,role){
 const {rows}=networkMoneySummary(records,role);
 const cell=value=>{let s=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return [['Tracking reference','Department','Currency','Amount (kobo)','Status','Actual funds moved'],...rows.map(r=>[r.tracking,role,'NGN',r.amount,r.settled?'Simulated settled':'Pending test allocation',0])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}

// Advisory queue: oldest request first within ready/blocked lanes. Allocation
// is still an explicit, serialized server operation (not a batch reservation).
export function dispatchQueue(records,fleet,presence,pointFor,anchorFor){
 const rows=(records||[]).filter(r=>r.status==='booked'&&r.network&&!r.network.allocated&&r.ownTask?.step===1).map(record=>{
  const recommendation=dispatchRecommendation(record,fleet,presence,pointFor,anchorFor);
  const created=Date.parse(record.createdAt||record.events?.find(e=>e.status==='booked')?.at||'');
  return {record,recommendation,created:Number.isFinite(created)?created:Infinity};
 });
 rows.sort((a,b)=>Number(!a.recommendation.choice)-Number(!b.recommendation.choice)||(a.created-b.created)||String(a.record.id).localeCompare(String(b.record.id),'en'));
 return {rows,ready:rows.filter(r=>r.recommendation.choice).length,blocked:rows.filter(r=>!r.recommendation.choice).length};
}

// Foreground-only sharing, one assignment at a time. A stop drains any pending
// write before clearing the server position; callbacks from old watches cannot
// publish. Browser suspension/unload still relies on the server's 5-minute TTL.
export function createForegroundPositionSharing({geolocation,publish,clearPosition,canRun=()=>true,onError=()=>{},now=Date.now,minInterval=15000}){
 let active=null,stopping=null;
 async function stop(){
  if(stopping)return stopping;
  const current=active;if(!current)return;
  active=null;if(current.watch!==null)geolocation.clearWatch(current.watch);
  stopping=(async()=>{try{await current.pending;await clearPosition(current.id);}finally{stopping=null;}})();
  return stopping;
 }
 function problem(error){onError(error);void stop().catch(onError);}
 function start(id){
  if(active||stopping)throw Error('Stop the active position sharing session first.');
  if(!geolocation?.watchPosition||!canRun(id))throw Error('Foreground device location is unavailable.');
  const current={id,watch:null,pending:null,last:-Infinity};active=current;
  try{
   current.watch=geolocation.watchPosition(position=>{
    if(active!==current)return;
    if(!canRun(id)){void stop().catch(onError);return;}
    const {longitude:lng,latitude:lat}=position.coords||{};
    if(!Number.isFinite(lng)||!Number.isFinite(lat)||lng<2||lng>15||lat<4||lat>14){problem(Error('Position is outside supported service bounds.'));return;}
    if(current.pending||now()-current.last<minInterval)return;
    current.last=now();
    current.pending=Promise.resolve().then(()=>active===current?publish(id,{lng,lat,source:'device'}):null).catch(problem).finally(()=>{current.pending=null;});
   },()=>{if(active===current)problem(Error('Location permission or device signal unavailable. Sharing stopped.'));},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
   if(active!==current)geolocation.clearWatch(current.watch);
  }catch(error){active=null;throw error;}
 }
 return {start,stop,get id(){return active?.id||null;}};
}
