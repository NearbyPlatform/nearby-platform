// Independent, fictional examples for frontend acceptance only.
// None represents provider verification, an actual order, a real financial balance,
// insurance, a signed agreement, a permission grant, or an operational decision.
import {dashboardAreas} from './ecosystem-plan.js';
const example=(title,subtitle,details)=>({title,subtitle,details});
const sample=(kind,first,second,action,review,outcome)=>({kind,records:[first,second],action,review,outcome});
export const capabilitySamples={
  customer:{
    shopping:sample('Order',
      example('Everyday essentials','Two sample vendors · draft basket',[['Shop A','Cotton tote · ₦8,000'],['Shop B','Notebook set · ₦6,500'],['Illustrative basket total','₦14,500'],['Delivery','Not yet selected']]),
      example('Kitchen bundle','One sample vendor · draft basket',[['Shop C','Two storage jars · ₦9,000'],['Illustrative basket total','₦9,000'],['Delivery','Not yet selected']]),
      'Review basket','Compare the example vendor groups, quantities and delivery choices.','Sample basket reviewed; no checkout, order or payment occurred.'),
    collection:sample('Collection',
      example('Ikeja collection example','Pickup point concept · Lagos',[['Point','Sample Ikeja outlet'],['Hours','09:00–17:00 (illustrative)'],['Collection window','Within 48 hours (example)'],['Recipient check','Required in production']]),
      example('Wuse drop-off example','Drop-off point concept · Abuja',[['Point','Sample Wuse outlet'],['Hours','08:00–16:00 (illustrative)'],['Storage','Small parcels only in sample']]),
      'Review collection details','Check the proposed point, operating hours and release requirements.','Sample point reviewed; no location was booked or verified.'),
    packing:sample('Packing request',
      example('Fragile item packaging','Small parcel · example',[['Material','Padded carton'],['Packing service','Cushioning and sealing'],['Illustrative cost','₦1,200'],['Parcel','Ceramic mug (fictional)']]),
      example('Document sleeve','Flat parcel · example',[['Material','Protective envelope'],['Illustrative cost','₦450'],['Parcel','Sample documents']]),
      'Review packing option','Review the material and packing requirements before selecting a future service.','Sample packing option reviewed; nothing was ordered.'),
    return:sample('Return',
      example('Sample tote return','Order ORD-DEMO-21 · return inquiry',[['Reason','Wrong item colour'],['Return method','Collection point'],['Inspection','Not performed'],['Refund','Not initiated']]),
      example('Example stationery exchange','Order ORD-DEMO-22 · exchange inquiry',[['Reason','Different variant requested'],['Return method','Pickup concept'],['Refund','Not initiated']]),
      'Review return request','Check the example order, collection method and required inspection.','Sample return reviewed; no pickup, exchange or refund was initiated.'),
    protection:sample('Referral',
      example('Parcel protection inquiry','Information-only example',[['Provider','Illustrative licensed-provider concept'],['Terms','Not supplied or verified'],['Eligibility','Not assessed'],['Premium','No quote']]),
      example('Delivery incident referral','Information-only example',[['Incident','Fictional damaged item'],['Provider','Not assigned'],['Claim','Not filed']]),
      'Review referral information','Review the information a licensed provider would require. Do not interpret this as cover or a quote.','Information reviewed; no policy, coverage, claim or referral was created.')
  },
  merchant:{
    catalogue:sample('Product',
      example('Natural canvas tote','SKU DEMO-TOTE · sample storefront',[['Variant','Natural / standard'],['Illustrative unit price','₦8,000'],['Sample on-hand stock','24 units'],['Storefront','Draft only']]),
      example('Gift box set','SKU DEMO-BOX · sample storefront',[['Variant','Cream / medium'],['Illustrative unit price','₦12,000'],['Sample on-hand stock','8 units']]),
      'Review catalogue entry','Check the variant, price and indicative stock before publishing would be possible.','Sample catalogue entry reviewed; nothing was published or updated remotely.'),
    warehouse:sample('Fulfilment task',
      example('Inbound tote carton','Example receiving task',[['SKU','DEMO-TOTE'],['Expected quantity','12 units'],['Sample location','Shelf A-02'],['Stock ledger','Not connected']]),
      example('Prepare stationery order','Example pick-and-pack task',[['SKU','DEMO-NOTE'],['Quantity','4 units'],['Packing','Protective carton']]),
      'Review fulfilment task','Compare expected stock, storage and dispatch preparation.','Sample fulfilment task reviewed; no stock or shipment changed.'),
    bulk:sample('Operations batch',
      example('Lagos dispatch batch','Illustrative bulk shipment file',[['Rows','6 sample shipments'],['Validation','2 missing destination fields (example)'],['Branch','Demo Lagos'],['Upload','No file or network transfer']]),
      example('Store staff review','Illustrative membership record',[['Role','Dispatch assistant'],['Access','Proposed shipment read only'],['Status','No permissions granted']]),
      'Review batch requirements','Check the example validation and access requirements.','Sample operations review recorded; no upload, export or staff access was granted.'),
    returns:sample('Return case',
      example('Tote colour mismatch','Order DEMO-M-17 · example',[['Claim','Different colour'],['Inspection','Pending sample review'],['Illustrative order amount','₦8,000'],['Refund','Not initiated']]),
      example('Stationery return','Order DEMO-M-19 · example',[['Claim','Damaged packaging'],['Inspection','Not performed'],['Refund','Not initiated']]),
      'Review example resolution','Review the returned item evidence and original order before any production decision.','Sample merchant return reviewed; no refund or stock adjustment occurred.'),
    insights:sample('Performance report',
      example('Sample weekly sales','Illustrative performance period',[['Orders','18 fictional orders'],['Gross order value','₦126,000 illustrative'],['Refunds','₦9,000 illustrative'],['Net settlement','Not calculated or payable']]),
      example('Sample delivery exceptions','Illustrative reporting period',[['Shipments','12 synthetic shipments'],['Exceptions','2 examples'],['Settlement','Not connected']]),
      'Review report','Review the fictional trend and distinction between order value and payable balances.','Sample report reviewed; no financial report or settlement was generated.'),
    supplies:sample('Supply request',
      example('Corrugated boxes','Sample packaging catalogue',[['Size','Medium'],['Quantity','20 pieces'],['Illustrative unit cost','₦650'],['Supplier','Unverified sample']]),
      example('Padded envelopes','Sample packaging catalogue',[['Size','A4'],['Quantity','30 pieces'],['Illustrative unit cost','₦300']]),
      'Review supply request','Check sample quantities, materials and indicative costs.','Sample supply request reviewed; no purchase order was made.')
  },
  rider:{
    vehicle:sample('Vehicle record',
      example('Motorcycle assignment concept','Illustrative vehicle agreement',[['Vehicle','Demo motorcycle R-01'],['Inspection','Not verified'],['Agreement','Draft example'],['Handover','Not initiated']]),
      example('Motorcycle return concept','Illustrative agreement closure',[['Vehicle','Demo motorcycle R-02'],['Condition','Fictional inspection notes'],['Agreement','Not signed']]),
      'Review vehicle record','Check the hypothetical vehicle and agreement details.','Sample vehicle record reviewed; no agreement or handover took place.'),
    proof:sample('Custody record',
      example('Sample pickup evidence','Job DEMO-R-14 · fictional parcel',[['Event','Collection'],['Location','Illustrative Ikeja area'],['Evidence','No actual signature or photo'],['Exception','None recorded in sample']]),
      example('Sample delivery exception','Job DEMO-R-15 · fictional parcel',[['Event','Attempted delivery'],['Reason','Recipient unavailable (example)'],['Evidence','Not verified']]),
      'Review custody evidence','Review proposed custody evidence and exception escalation requirements.','Sample evidence reviewed; no proof of delivery or actual custody event was recorded.'),
    earnings:sample('Earnings statement',
      example('Two sample jobs','Illustrative statement',[['Completed sample jobs','2'],['Example gross fee','₦3,400'],['Deductions','Not calculated'],['Payout','No payable balance']]),
      example('Example adjustment inquiry','Illustrative statement',[['Reference','DEMO-E-02'],['Amount','₦700 illustrative'],['Payout','Not initiated']]),
      'Review sample earnings','Check the fictional fee details against sample completed work.','Sample statement reviewed; no wallet, earnings credit or payout was created.'),
    maintenance:sample('Maintenance case',
      example('Routine service concept','Demo motorcycle R-01',[['Service','Scheduled inspection'],['Service interval','Example only'],['Partner','Not verified'],['Payment','Not collected']]),
      example('Tyre inspection request','Demo motorcycle R-02',[['Service','Inspection concept'],['Partner','Not assigned'],['Safety','No operational clearance']]),
      'Review service need','Review fictional service requirements and the need for a qualified maintenance partner.','Sample maintenance case reviewed; no service or safety clearance was issued.'),
    protection:sample('Referral',
      example('Rider incident inquiry','Information-only concept',[['Incident','Fictional incident'],['Provider','Not chosen'],['Terms','Not verified'],['Claim','Not filed']]),
      example('Agreement protection inquiry','Information-only concept',[['Provider','Licensed referral required'],['Eligibility','Not assessed'],['Coverage','None provided']]),
      'Review referral information','Review the information a licensed provider could require.','Sample referral reviewed; no cover or claim exists.')
  },
  owner:{
    agreements:sample('Agreement',
      example('Motorcycle O-01 availability','Fictional rental concept',[['Vehicle','Demo motorcycle O-01'],['Availability','Example weekly window'],['Terms','Draft only, no binding fee'],['Handover','Not scheduled']]),
      example('Motorcycle O-02 return','Fictional agreement concept',[['Vehicle','Demo motorcycle O-02'],['Condition','Inspection outstanding'],['Agreement','Not signed']]),
      'Review agreement concept','Review availability and proposed agreement dependencies.','Sample agreement reviewed; nothing was signed, matched or handed over.'),
    earnings:sample('Fleet statement',
      example('Fleet payment summary','Illustrative agreement statement',[['Vehicles','2 example motorcycles'],['Example gross amount','₦18,000'],['Partner liability','Not calculated'],['Payout','No payable balance']]),
      example('Agreement balance inquiry','Illustrative statement',[['Reference','DEMO-O-08'],['Example balance','₦6,000'],['Payment','Not collected']]),
      'Review fleet statement','Review example payment records and separated liabilities.','Sample fleet statement reviewed; no actual balance or payout exists.'),
    service:sample('Maintenance case',
      example('Fleet scheduled service','Demo motorcycle O-01',[['Service','Routine inspection concept'],['History','1 fictional service'],['Partner','Not assigned'],['Vehicle clearance','Not issued']]),
      example('Incident follow-up','Demo motorcycle O-02',[['Incident','Fictional maintenance issue'],['Inspection','Outstanding'],['Clearance','Not issued']]),
      'Review maintenance case','Review the hypothetical service history and incident details.','Sample maintenance case reviewed; no work or clearance occurred.'),
    protection:sample('Referral',
      example('Fleet protection inquiry','Information-only example',[['Vehicle','Demo motorcycle O-01'],['Provider','Not selected'],['Eligibility','Not assessed'],['Coverage','None provided']]),
      example('Incident documentation concept','Information-only example',[['Incident','Fictional incident'],['Referral','Not sent'],['Claim','Not filed']]),
      'Review referral information','Review information needed for a future referral to a licensed provider.','Sample information reviewed; no cover or claim was created.'),
    capacity:sample('Fleet insight',
      example('Example utilization report','Illustrative fleet metrics',[['Fleet','4 fictional motorcycles'],['Available','2 synthetic records'],['Maintenance','1 fictional record'],['Forecast','Not computed']]),
      example('Example maintenance demand','Illustrative report',[['Service requests','3 synthetic requests'],['Availability','Not verified'],['Recommendation','No live decision']]),
      'Review sample insight','Review synthetic metrics and the need for human oversight.','Sample insight reviewed; no actual forecasting or assignment occurred.')
  },
  outlet:{
    capacity:sample('Capacity record',
      example('Small parcel shelf A','Example storage plan',[['Location','Sample outlet A'],['Capacity','20 fictional slots'],['Occupied','8 synthetic slots'],['Uncollected policy','Not approved']]),
      example('Document shelf B','Example storage plan',[['Capacity','12 fictional slots'],['Occupied','4 synthetic slots'],['Hours','09:00–17:00 example']]),
      'Review storage plan','Review illustrative capacity and release requirements.','Sample storage plan reviewed; no real slot reserved or changed.'),
    custody:sample('Return custody record',
      example('Returned tote example','Fictional reverse collection',[['Return reference','DEMO-RET-31'],['Collection','Not authorized'],['Inspection','Not performed'],['Custody','No actual parcel']]),
      example('Returned carton example','Fictional reverse collection',[['Return reference','DEMO-RET-32'],['Destination','Sample merchant'],['Custody','No actual parcel']]),
      'Review return custody','Review the example return reference and custody requirements.','Sample return custody reviewed; no parcel was accepted or transferred.'),
    packing:sample('Packing task',
      example('Small carton preparation','Sample parcel preparation',[['Material','Cardboard carton'],['Quantity','1 piece'],['Illustrative cost','₦650'],['Shipment','Not booked']]),
      example('Envelope preparation','Sample parcel preparation',[['Material','Protective envelope'],['Quantity','2 pieces'],['Shipment','Not booked']]),
      'Review packing task','Review supplies and the proposed shipment handover.','Sample packing task reviewed; no packing or collection occurred.'),
    fulfilment:sample('Stock task',
      example('Merchant stock intake','Fictional outlet inventory',[['SKU','DEMO-BOX'],['Expected quantity','10 units'],['Storage','Sample shelf A-02'],['Stock ledger','Not connected']]),
      example('Merchant pick request','Fictional outlet inventory',[['SKU','DEMO-TOTE'],['Quantity','3 units'],['Dispatch','Not assigned']]),
      'Review stock task','Review example inbound or pick quantities and storage.','Sample stock task reviewed; no inventory or dispatch changed.'),
    staff:sample('Outlet statement',
      example('Collection fee summary','Illustrative outlet records',[['Sample collections','9'],['Illustrative fees','₦4,500'],['Payout','Not payable'],['Export','No real data']]),
      example('Outlet access proposal','Illustrative membership',[['Role','Collection assistant'],['Access','Proposed custody read only'],['Permissions','None granted']]),
      'Review outlet statement','Review fee and authorized access requirements.','Sample report reviewed; no payment, export or access was granted.')
  },
  carrier:{
    coverage:sample('Coverage record',
      example('Lagos local sample rate','Fictional carrier adapter',[['Area','Ikeja → Yaba example'],['Illustrative rate','₦1,800'],['Expiry','Not a live quote'],['Adapter','Not connected']]),
      example('Abuja local sample rate','Fictional carrier adapter',[['Area','Wuse → Garki example'],['Illustrative rate','₦2,000'],['Adapter','Not connected']]),
      'Review coverage example','Review service area, indicative rate and expiry requirements.','Sample coverage reviewed; no live rate or adapter configuration changed.'),
    custody:sample('Shipment exception',
      example('Sample custody handoff','Fictional shipment DEMO-C-01',[['Event','Handover concept'],['Evidence','Not verified'],['Claim','Not filed'],['Custody','No real parcel']]),
      example('Example delivery delay','Fictional shipment DEMO-C-02',[['Event','Delay concept'],['Reason','Capacity example'],['Claim','Not filed']]),
      'Review tracking example','Check fictional custody and proposed escalation requirements.','Sample tracking exception reviewed; no real event or claim was recorded.'),
    linehaul:sample('Linehaul record',
      example('Lagos to Abuja example','Illustrative route manifest',[['Origin','Sample Lagos terminal'],['Destination','Sample Abuja terminal'],['Example capacity','12 parcels'],['Manifest','Not created']]),
      example('Kano to Kaduna example','Illustrative route manifest',[['Example capacity','8 parcels'],['Handover','Not initiated'],['Route','Not verified']]),
      'Review route handover','Review example route, capacity and custody dependency.','Sample route reviewed; no vehicle or manifest was booked.'),
    settlements:sample('Carrier statement',
      example('Sample carrier fee summary','Illustrative reconciliation',[['Shipments','5 synthetic shipments'],['Illustrative fee','₦12,000'],['Liability','Not calculated'],['Payout','No payable balance']]),
      example('Dispatch staff proposal','Illustrative membership record',[['Role','Dispatcher'],['Access','Proposed read-only'],['Permissions','None granted']]),
      'Review sample statement','Review fictional fee records and authorized access boundaries.','Sample statement reviewed; no settlement or staff access was issued.'),
    performance:sample('Carrier insight',
      example('Example service performance','Illustrative reporting period',[['Deliveries','10 synthetic deliveries'],['Exceptions','2 synthetic exceptions'],['Demand','Not forecast'],['Decision','Human review required']]),
      example('Example capacity signal','Illustrative performance report',[['Capacity','12 fictional parcels'],['Demand','9 synthetic requests'],['Recommendation','No live decision']]),
      'Review sample performance','Review example service quality and capacity signals.','Sample performance reviewed; no live recommendation or dispatch occurred.')
  },
  transport_partner:{
    terminals:sample('Schedule record',
      example('Lagos terminal schedule','Fictional interstate departure',[['Route','Lagos → Abuja'],['Illustrative departure','Morning window'],['Example capacity','20 parcels'],['Vehicle','Not assigned']]),
      example('Kano terminal schedule','Fictional interstate departure',[['Route','Kano → Kaduna'],['Example capacity','12 parcels'],['Vehicle','Not assigned']]),
      'Review schedule example','Review example terminal, timing and capacity.','Sample schedule reviewed; no route or vehicle was scheduled.'),
    handover:sample('Custody transfer',
      example('Example origin load','Fictional manifest DEMO-T-01',[['Origin','Sample Lagos hub'],['Parcels','6 synthetic parcels'],['Loading scan','Not verified'],['Custody','No actual transfer']]),
      example('Example destination arrival','Fictional manifest DEMO-T-02',[['Destination','Sample Abuja hub'],['Arrivals','8 synthetic parcels'],['Custody','No actual transfer']]),
      'Review custody transfer','Review example manifest, scan and destination handover.','Sample transfer reviewed; no parcel custody changed.'),
    maintenance:sample('Service case',
      example('Vehicle inspection concept','Demo vehicle T-01',[['Service','Routine inspection'],['Partner','Not verified'],['Maintenance','Not performed'],['Clearance','Not issued']]),
      example('Spare-part inquiry','Demo vehicle T-02',[['Service','Sample parts request'],['Partner','Not assigned'],['Repair','Not performed']]),
      'Review service request','Review the hypothetical service requirement.','Sample service reviewed; no repair or operational clearance occurred.'),
    statements:sample('Transport statement',
      example('Route fee summary','Illustrative statement',[['Loads','3 synthetic loads'],['Illustrative fee','₦24,000'],['Settlement','Not payable'],['Export','No real data']]),
      example('Terminal staff proposal','Illustrative membership',[['Role','Terminal clerk'],['Access','Proposed manifest read only'],['Permissions','None granted']]),
      'Review transport statement','Review sample fee and staff access requirements.','Sample statement reviewed; no payment or permission was created.'),
    capacity:sample('Capacity insight',
      example('Example route utilization','Illustrative reporting period',[['Capacity','20 fictional parcels'],['Load','12 synthetic parcels'],['Prediction','Not computed'],['Optimization','Human review required']]),
      example('Example demand signal','Illustrative reporting period',[['Route','Kano → Kaduna'],['Requests','8 synthetic requests'],['Forecast','Not computed']]),
      'Review capacity insight','Review fictional route capacity and demand.','Sample insight reviewed; no vehicle or route decision was made.')
  },
  administrator:{
    operations:sample('Operations case',
      example('Sample delivery exception','Fictional operational review',[['Reference','DEMO-OPS-12'],['Issue','Recipient unavailable example'],['Provider','Unverified sample'],['Escalation','Not dispatched']]),
      example('Sample coverage gap','Fictional operational review',[['Reference','DEMO-OPS-13'],['Issue','Route adapter disconnected'],['Provider','Not verified']]),
      'Review operational case','Review fictional shipment evidence and support requirements.','Sample operations case reviewed; no real provider, claim or escalation changed.'),
    commerce:sample('Commerce case',
      example('Example vendor catalogue audit','Fictional merchant oversight',[['Merchant','Sample merchant A'],['Items','5 synthetic listings'],['Verification','Not performed'],['Publishing','Not enabled']]),
      example('Example refund audit','Fictional order oversight',[['Reference','DEMO-M-18'],['Original amount','₦6,000 illustrative'],['Refund','Not initiated']]),
      'Review commerce controls','Review the proposed vendor, order and refund controls.','Sample commerce review recorded; no merchant or refund was approved.'),
    collection:sample('Outlet control',
      example('Example outlet readiness','Fictional space review',[['Outlet','Sample outlet A'],['Storage','12 synthetic slots'],['Verification','Not performed'],['Release controls','Not operational']]),
      example('Example custody exception','Fictional parcel review',[['Reference','DEMO-SP-08'],['Issue','Uncollected parcel concept'],['Custody','No real parcel']]),
      'Review outlet controls','Review eligibility, custody evidence and suggested controls.','Sample outlet review recorded; no outlet or custody release was approved.'),
    fleet:sample('Mobility control',
      example('Example motorcycle documentation','Fictional fleet oversight',[['Vehicle','Demo motorcycle A'],['Owner/Rider','Synthetic record'],['Inspection','Not verified'],['Agreement','Not signed']]),
      example('Example maintenance incident','Fictional mobility oversight',[['Vehicle','Demo motorcycle B'],['Incident','Fictional maintenance issue'],['Clearance','Not issued']]),
      'Review mobility controls','Review fictional documents, inspection and agreement dependencies.','Sample mobility review recorded; no identity, vehicle or agreement was verified.'),
    finance:sample('Control case',
      example('Illustrative reconciliation','Fictional financial control example',[['Collection example','₦15,000 synthetic'],['Partner liability example','₦11,000 synthetic'],['Platform allocation example','₦4,000 synthetic'],['Ledger','No posted entries or payable balances']]),
      example('Illustrative access review','Fictional security control example',[['Role','Operations reviewer'],['Proposed access','Read-only concept'],['Audit','No permission granted']]),
      'Review control evidence','Check that example allocations reconcile and that permissions remain conceptual.','Sample control reviewed; no ledger posting, balance, payout or access changed.'),
    intelligence:sample('Network insight',
      example('Example demand signal','Fictional network report',[['Region','Sample Lagos area'],['Requests','30 synthetic requests'],['Forecast','Not computed'],['Decision','Human review required']]),
      example('Example risk signal','Fictional network report',[['Signal','Duplicate sample reference'],['Evidence','Not validated'],['Decision','No automated fraud finding']]),
      'Review network insight','Review synthetic data quality and human oversight requirements.','Sample insight reviewed; no fraud determination or automated operational decision occurred.')
  }
};
// A role-scoped in-memory store: nothing persisted, sent, or granted.
export function createCapabilityStore(role){
  const areas=Object.hasOwn(dashboardAreas,role)?dashboardAreas[role]:[];
  const definitions=Object.hasOwn(capabilitySamples,role)?capabilitySamples[role]:{};
  const state=new Map();
  for(const area of areas){
    const def=definitions[area.id];
    if(def)state.set(area.id,def.records.map((r,index)=>({...structuredClone(r),id:'SAMPLE-'+area.id.toUpperCase()+'-'+String(index+1).padStart(2,'0'),status:index===0?'ready':'reviewed'})));
  }
  const requireArea=(requestedRole,areaId)=>{
    if(requestedRole!==role||!state.has(areaId))throw new Error('Sample area is unavailable for this workspace.');
    return state.get(areaId);
  };
  const list=(requestedRole,areaId)=>structuredClone(requireArea(requestedRole,areaId));
  const get=(requestedRole,areaId,id)=>{
    const record=requireArea(requestedRole,areaId).find(r=>r.id===id);
    if(!record)throw new Error('Sample record not found.');
    return structuredClone(record);
  };
  const review=(requestedRole,areaId,id)=>{
    const records=requireArea(requestedRole,areaId),record=records.find(r=>r.id===id);
    if(!record)throw new Error('Sample record not found.');
    if(record.status!=='ready')throw new Error('This example has already been reviewed.');
    record.status='reviewed';return structuredClone(record);
  };
  const reset=(requestedRole,areaId)=>{
    const records=requireArea(requestedRole,areaId);
    records.forEach((r,i)=>{r.status=i===0?'ready':'reviewed';});
    return structuredClone(records);
  };
  return {list,get,review,reset};
}
