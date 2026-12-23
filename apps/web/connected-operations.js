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
  const ready=task?task.actionAllowed===true:record?.handoffAllowed===true;
  const done=task?task.step===task.maxStep:record?.status==='delivered'||(role==='outlet'&&record?.status==='in_transit');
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
 case 'rider':return ({booked:'collect',picked_up:'hub',in_transit:'delivery',delivered:'complete'})[status]||'collect';
 case 'owner':return status==='delivered'?'complete':done?'confirmed':'requested';
 case 'outlet':return status==='booked'?'expected':status==='picked_up'?'receive':'received';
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
 let started=false,timer=null,flight=false,generation=0,failures=0;
 const clear=()=>{if(timer!==null)cancel(timer);timer=null;};
 function arm(delay=interval){
   clear();if(!started)return;
   timer=schedule(()=>{timer=null;void tick();},delay);
 }
 async function tick(){
   if(!started)return;
   if(flight||!canRun()){arm();return;}
   flight=true;const g=generation;
   try{const result=await read();if(started&&g===generation){failures=0;apply(result);}}
   catch(e){if(started&&g===generation){failures++;onError(e);}}
   finally{flight=false;if(started)arm(Math.min(maxDelay,interval*2**Math.min(failures,3)));}
 }
 return {
   start(){if(started)return;started=true;failures=0;arm();},
   stop(){started=false;generation++;clear();},
   invalidate(){generation++;clear();if(started)arm();},
   wake(){if(started&&!flight){arm(0);}},
   get running(){return started;},
   get inFlight(){return flight;}
 };
}
