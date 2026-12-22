// Synthetic workspace fixtures and state transitions. No network, verification,
// permissions, real orders, identity, financial or operational effects.
const workflow=(...steps)=>steps.map(([label,action,note])=>({label,action,note}));
const orderFlow=workflow(['New order','Prepare sample order','Review items and prepare the example parcel.'],['Preparing','Mark ready for collection','Represent a packed order ready for handover.'],['Ready for collection','Record sample handover','Simulate a handover; no courier is booked.'],['Handed over',null,'The local sample order is complete.']);
const riderFlow=workflow(['Assigned','Accept sample job','Review the parcel and pickup area.'],['Accepted','Record sample pickup','Simulate collection from the pickup point.'],['Collected','Record sample delivery','Simulate a delivery confirmation; no actual proof is collected.'],['Delivered',null,'Sample delivery is complete.']);
const vehicleFlow=workflow(['Registration draft','Record sample inspection','Review the sample motorcycle details.'],['Inspection recorded','Review sample agreement','Review a conceptual agreement; nothing is signed.'],['Agreement reviewed','Record sample handover','Simulate a handover; no vehicle is rented or transferred.'],['Handover recorded',null,'Example vehicle workflow is complete.']);
const outletFlow=workflow(['Expected','Record sample intake','Confirm the example parcel reference.'],['In storage','Prepare sample collection','Review the stored parcel and example collection details.'],['Ready for collection','Record sample release','Simulate a release; no recipient identity is verified.'],['Released',null,'Sample parcel custody workflow is complete.']);
const carrierFlow=workflow(['Dispatch requested','Review sample dispatch','Check example coverage and parcel requirements.'],['Reviewed','Assign sample dispatch','Simulate an assignment; no transport partner is contacted.'],['Assigned','Record sample completion','Record a synthetic completion event.'],['Completed',null,'Example dispatch is complete.']);
const transportFlow=workflow(['Manifest draft','Review sample manifest','Review the example route and capacity.'],['Manifest reviewed','Record sample departure','Simulate the custody transfer and departure.'],['In transit','Record sample arrival','Simulate arrival at a destination hub.'],['Arrived',null,'Example interstate movement is complete.']);
const adminFlow=workflow(['Review requested','Start sample review','Review the fictional partner details.'],['Under review','Close sample review','Record a local review outcome; no partner is approved or verified.'],['Review closed',null,'The mock review has been closed.']);
const record=(id,title,subtitle,stage,glyph,fields)=>({id,title,subtitle,stage,glyph,fields});
const definitions={
  merchant:{
    title:'Merchant workspace', subtitle:'Manage sample orders and keep every parcel moving.', hero:'Grow your business.\nMove with ease.', heroSub:'Prepare orders, compare delivery options and keep customers informed.', icon:'market', photo:'merchant', queue:'Orders', singular:'order', history:'Order history', metricNames:['New orders','In preparation','Handed over'], flow:orderFlow,
    records:[
      record('ORD-2041','Canvas tote & pouch','2 items · Lagos',0,'market',[['Order reference','ORD-2041'],['Sample destination','Abuja'],['Items','Canvas tote, pouch'],['Sample order value','₦18,500']]),
      record('ORD-2042','Gift box set','1 item · Ibadan',1,'box',[['Order reference','ORD-2042'],['Sample destination','Ibadan'],['Items','Gift box set'],['Sample order value','₦12,000']]),
      record('ORD-2038','Everyday essentials','3 items · Lagos',2,'package',[['Order reference','ORD-2038'],['Sample destination','Lagos'],['Items','Three items'],['Sample order value','₦24,500']]),
      record('ORD-2034','Stationery bundle','2 items · Enugu',3,'package',[['Order reference','ORD-2034'],['Sample destination','Enugu'],['Items','Stationery bundle'],['Sample order value','₦8,000']])
    ]
  },
  rider:{
    title:'Rider workspace',subtitle:'See your sample assignments and delivery steps.',hero:'Ready for your\nnext move?',heroSub:'Review pickups and record example delivery milestones in one place.',icon:'bike',photo:'courier',queue:'Jobs',singular:'job',history:'Delivery history',metricNames:['Assigned','Underway','Delivered'],flow:riderFlow,
    records:[
      record('JOB-3101','Small parcel pickup','Ikeja → Yaba · sample',0,'package',[['Job reference','JOB-3101'],['Pickup area','Ikeja, Lagos'],['Destination area','Yaba, Lagos'],['Parcel','Small parcel'],['Example estimate','35 minutes']]),
      record('JOB-3102','Document delivery','Surulere → Lekki · sample',1,'box',[['Job reference','JOB-3102'],['Pickup area','Surulere, Lagos'],['Destination area','Lekki, Lagos'],['Parcel','Documents'],['Example estimate','50 minutes']]),
      record('JOB-3098','Parcel delivered','Wuse → Garki · sample',3,'check',[['Job reference','JOB-3098'],['Pickup area','Wuse, Abuja'],['Destination area','Garki, Abuja'],['Parcel','Small parcel']])
    ]
  },
  owner:{
    title:'Vehicle owner workspace',subtitle:'Review sample motorcycles, inspections and agreements.',hero:'Keep your fleet\nmoving.',heroSub:'Follow the proposed registration, inspection and handover journey.',icon:'bike',queue:'Vehicles',singular:'vehicle',history:'Fleet history',metricNames:['Drafts','In review','Handed over'],flow:vehicleFlow,
    records:[
      record('VEH-4101','Motorcycle A','Registration draft · sample',0,'bike',[['Vehicle reference','VEH-4101'],['Type','Motorcycle'],['Sample city','Kano'],['Ownership evidence','Illustrative placeholder only']]),
      record('VEH-4102','Motorcycle B','Inspection example · sample',1,'tool',[['Vehicle reference','VEH-4102'],['Type','Motorcycle'],['Sample city','Kaduna'],['Inspection','Sample condition record']]),
      record('VEH-4095','Motorcycle C','Past handover · sample',3,'bike',[['Vehicle reference','VEH-4095'],['Sample city','Abuja'],['Agreement','Concept record only']])
    ]
  },
  outlet:{
    title:'Space partner workspace',subtitle:'Track sample parcel intake, storage and collection.',hero:'A little closer\nto your community.',heroSub:'Preview the flow of parcels through a neighbourhood collection point.',icon:'warehouse',queue:'Parcels',singular:'parcel',history:'Custody history',metricNames:['Expected','In custody','Released'],flow:outletFlow,
    records:[
      record('SPC-5101','Small parcel','Incoming · sample',0,'package',[['Parcel reference','SPC-5101'],['Sample location','Ikeja collection point'],['Parcel type','Small parcel'],['Storage slot','A-04 (example)']]),
      record('SPC-5102','Document envelope','Storage B-02 · sample',1,'box',[['Parcel reference','SPC-5102'],['Sample location','Ikeja collection point'],['Parcel type','Documents'],['Storage slot','B-02 (example)']]),
      record('SPC-5098','Collection completed','Released · sample',3,'check',[['Parcel reference','SPC-5098'],['Sample location','Ikeja collection point'],['Custody','Sample release recorded']])
    ]
  },
  carrier:{
    title:'Carrier workspace',subtitle:'Manage sample dispatch requests and carrier records.',hero:'Make every\nconnection count.',heroSub:'Review route coverage and simulate dispatch assignments.',icon:'truck',queue:'Dispatch',singular:'dispatch',history:'Dispatch history',metricNames:['Requests','In progress','Completed'],flow:carrierFlow,
    records:[
      record('DSP-6101','Lagos to Abuja','Small parcel · sample',0,'truck',[['Dispatch reference','DSP-6101'],['Sample origin','Lagos'],['Sample destination','Abuja'],['Service','Standard delivery']]),
      record('DSP-6102','Ibadan to Lagos','Document · sample',1,'package',[['Dispatch reference','DSP-6102'],['Sample origin','Ibadan'],['Sample destination','Lagos'],['Service','Economy']]),
      record('DSP-6096','Abuja to Kaduna','Completed · sample',3,'check',[['Dispatch reference','DSP-6096'],['Sample origin','Abuja'],['Sample destination','Kaduna'],['Service','Standard delivery']])
    ]
  },
  transport_partner:{
    title:'Transport partner workspace',subtitle:'Review schedules, manifests and sample custody transfers.',hero:'Connect cities.\nMove together.',heroSub:'Preview route manifests, terminal departure and arrival records.',icon:'truck',queue:'Routes',singular:'manifest',history:'Manifest history',metricNames:['Drafts','In transit / review','Arrived'],flow:transportFlow,
    records:[
      record('TRN-7101','Lagos → Abuja','Manifest draft · sample',0,'truck',[['Manifest reference','TRN-7101'],['Sample origin terminal','Lagos hub'],['Sample destination terminal','Abuja hub'],['Example parcel count','12']]),
      record('TRN-7102','Kano → Kaduna','Manifest review · sample',1,'package',[['Manifest reference','TRN-7102'],['Sample origin terminal','Kano hub'],['Sample destination terminal','Kaduna hub'],['Example parcel count','8']]),
      record('TRN-7099','Abuja → Enugu','Arrived · sample',3,'check',[['Manifest reference','TRN-7099'],['Sample origin terminal','Abuja hub'],['Sample destination terminal','Enugu hub'],['Example parcel count','10']])
    ]
  },
  administrator:{
    title:'Administration workspace',subtitle:'Review sample partner operations and module readiness.',hero:'See the network.\nStay in control.',heroSub:'Explore the planned operations dashboard without accessing any real users or finances.',icon:'shield',queue:'Reviews',singular:'review',history:'Review history',metricNames:['Requested','Under review','Closed'],flow:adminFlow,
    records:[
      record('REV-8101','Example carrier onboarding','Partner review · sample',0,'truck',[['Review reference','REV-8101'],['Partner type','Carrier'],['Sample coverage','Lagos / Abuja'],['Evidence','Fictional review record']]),
      record('REV-8102','Example collection point','Outlet review · sample',1,'warehouse',[['Review reference','REV-8102'],['Partner type','Space partner'],['Sample coverage','Kano'],['Evidence','Fictional review record']]),
      record('REV-8098','Example merchant review','Closed review · sample',2,'market',[['Review reference','REV-8098'],['Partner type','Merchant'],['Evidence','Sample review closed; no approval']])
    ]
  }
};
export const roleDefinition=role=>definitions[role]||null;
export function createRoleWorkspaceStore(role){
  const definition=roleDefinition(role);
  const data=definition?structuredClone(definition.records):[];
  const terminal=definition?definition.flow.length-1:0;
  const category=item=>item.stage===terminal?'complete':item.stage===0?'new':'active';
  const decorate=item=>({...structuredClone(item),category:category(item),status:definition.flow[item.stage].label,nextAction:definition.flow[item.stage].action,nextNote:definition.flow[item.stage].note,complete:item.stage===terminal});
  function requireRole(candidate){if(candidate!==role||!definition)throw new Error('Switch to the appropriate sample workspace first.');}
  function list(candidate){requireRole(candidate);return data.map(decorate);}
  function get(candidate,id){requireRole(candidate);const item=data.find(r=>r.id===id);return item?decorate(item):null;}
  function advance(candidate,id,expectedStage){
    requireRole(candidate);
    const item=data.find(r=>r.id===id);
    if(!item)throw new Error('Sample record not found.');
    if(item.stage!==expectedStage)throw new Error('This sample record changed. Review the current stage.');
    if(item.stage>=terminal)throw new Error('This sample workflow is already complete.');
    item.stage++;
    return decorate(item);
  }
  return {list,get,advance};
}
