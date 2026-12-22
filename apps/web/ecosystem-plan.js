// Design scope derived from Nearby Master Development Roadmap v1.0 (14 Dec 2026).
// These are concepts and dependencies, not permissions, operational features or release promises.
const service=(stage,summary,capabilities,journey,participants,gate)=>({stage,summary,capabilities,journey,participants,gate});
export const servicePlans={
  logistics:service(3,'Compare suitable delivery options and follow a parcel from booking to receipt. The current booking and tracking experience uses sample data.',
    ['Quote and provider comparison','Pickup or drop-off booking','Dispatch and tracking','Custody handovers and proof of delivery','Exceptions, claims and reverse collection','Support and payment reconciliation'],
    ['Choose parcel and route','Compare eligible providers','Confirm booking and collection','Track custody and delivery','Resolve exceptions or returns'],
    ['customer','merchant','rider','outlet','carrier','transport_partner','administrator'],'Verified carrier and dispatch partners, coverage, pricing, payment sandbox, support and approved limited-area pilot.'),
  market:service(4,'A multi-vendor marketplace connecting shopping to delivery through a shared order and fulfilment experience.',
    ['Vendor storefronts and onboarding','Catalogue, variants, prices and inventory','Multi-vendor cart and split orders','Checkout and allocated payments','Vendor fulfilment and delivery selection','Cancellations, exchanges, refunds and merchant analytics'],
    ['Discover products','Build a cart across vendors','Review split orders and checkout','Vendors prepare goods','Track delivery or request return'],
    ['customer','merchant','administrator'],'Verified vendors, stock controls, payment allocation, fulfilment and a small approved vendor cohort.'),
  spaces:service(5,'Neighbourhood shops, pharmacies and business centres can become verified collection, drop-off, storage and return points.',
    ['Outlet and hub onboarding','Opening hours, coverage and capacity','Parcel intake and custody scan','Storage slots and recipient notification','Verified collection and release','Uncollected parcels and return routing'],
    ['Select eligible collection point','Accept and scan parcel','Store parcel and notify recipient','Verify collection','Record release or return'],
    ['customer','merchant','outlet','rider','carrier','administrator'],'Verified outlets and hubs, custody procedures, capacity, secure release and selected collection-point pilot.'),
  transport:service(5,'Connect local pickup and destination delivery through interstate operators, routes and terminals.',
    ['Operator and terminal onboarding','Vehicle and route schedules','Capacity and consolidated loads','Manifest and custody transfers','Departure and arrival scans','Destination handover and reconciliation'],
    ['Choose route and capacity','Consolidate at origin hub','Prepare manifest and transfer custody','Record transit and arrival','Handover for final delivery or collection'],
    ['merchant','outlet','carrier','transport_partner','administrator'],'Verified operators, approved routes, terminal capacity, tested manifest and custody procedures.'),
  mobility:service(6,'A governed network connecting motorcycle owners and riders through verified vehicles and documented agreements.',
    ['Owner and rider onboarding','Ownership evidence and inspection','Availability and matching','Rental or revenue-share agreements','Handover, return and maintenance','Incidents, payment records and termination'],
    ['Register owner and vehicle','Verify rider and inspect vehicle','Review availability and agreement','Record handover and maintenance','Complete return or termination'],
    ['rider','owner','administrator'],'Verification, qualified legal and insurance review, liability, agreements, payment controls and restricted pilot.'),
  packaging:service(6,'Packaging products, packing services and supplies for safe parcel preparation.',
    ['Packaging supplies catalogue','Size and material choices','Packing service selection','Merchant supply orders','Preparation and dispatch connection'],
    ['Choose packaging or service','Review quantity and price','Prepare item for packing','Confirm collection or dispatch'],
    ['customer','merchant','outlet','administrator'],'Approved catalogue, stock, suppliers, pricing, ordering and fulfilment procedures.'),
  fulfilment:service(6,'Merchant storage and inventory connected to picking, packing, dispatch and reverse logistics.',
    ['Storage capacity and inventory','Inbound goods and stock ledger','Order picking and packing','Dispatch preparation and custody','Returns inspection and inventory updates'],
    ['Receive stock','Allocate available inventory','Pick and pack order','Record shipment handover','Reconcile stock or returns'],
    ['merchant','outlet','carrier','administrator'],'Stock ledger, controlled storage, pick/pack accuracy, custody and order integration.'),
  returns:service(6,'Manage the reverse journey of goods from a return request to inspection, exchange or refund.',
    ['Return eligibility and authorization','Reverse pickup or drop-off','Return routing and custody','Inspection and disposition','Exchange or refund status'],
    ['Request eligible return','Choose collection method','Track reverse custody','Inspect returned goods','Resolve exchange or refund'],
    ['customer','merchant','rider','outlet','carrier','administrator'],'Agreed return policies, verified custody and inspection, original-order linkage and tested refund reconciliation.'),
  'business-tools':service(6,'Shared workspace controls for merchants and operational partners.',
    ['Bulk shipment preparation','Staff roles and branch permissions','Operational and financial reporting','Controlled exports','Future versioned API access'],
    ['Set up organization and staff','Prepare or import work','Review operational records','Review performance','Export authorized reports'],
    ['merchant','rider','owner','outlet','carrier','transport_partner','administrator'],'Server-enforced permissions, organization boundaries, audit, validated imports and controlled exports.'),
  protection:service(6,'Future referrals to appropriately licensed protection providers. Nearby is not presented as an insurer.',
    ['Licensed provider discovery','Eligibility and referral information','Review provider terms','Incident record coordination','Referral or claim status from provider'],
    ['Review eligible provider options','Read provider terms','Refer to licensed provider','Track referral or incident status'],
    ['customer','merchant','rider','owner','carrier','administrator'],'Qualified compliance review, licensed providers, disclosed terms and lawful referral agreements; no unauthorized insurance claims.'),
  autocare:service(6,'Maintenance and repair partner discovery for riders, owners and transport operators.',
    ['Maintenance partner discovery','Service and spare-parts catalogue','Maintenance request coordination','Repair or inspection records','Service history and follow-up'],
    ['Identify maintenance need','Review eligible partner','Request service coordination','Record service performed','Review maintenance history'],
    ['rider','owner','carrier','transport_partner','administrator'],'Verified service partners, service terms, records, quality and safety processes.'),
  intelligence:service(7,'Explainable operational insight using reliable, lawful data and supervised recommendations.',
    ['Delivery and merchant analytics','Carrier recommendations','Demand heatmaps and forecasting','Capacity planning and route optimization','Exception insights and fraud signals','Human review and measured rollout'],
    ['Collect reliable permitted data','Validate data quality','Produce explainable signals','Review recommendations','Measure outcomes and monitor'],
    ['merchant','owner','outlet','carrier','transport_partner','administrator'],'Sufficient lawful operating data, quality evaluation, explainability, human oversight, monitoring and rollback.')
};
const area=(id,title,icon,summary,serviceId,tasks,previewView='')=>({id,title,icon,summary,serviceId,tasks,previewView});
export const dashboardAreas={
  customer:[
    area('shopping','Shopping & orders','market','Discover vendors, carts and delivered orders.','market',['Browse products and variants','Track split orders','Review delivery, cancellations and refunds']),
    area('collection','Collection points','pin','Choose pickup, drop-off and return locations.','spaces',['Find eligible points','Review collection details','Follow secure release']),
    area('packing','Packing supplies','box','Prepare a parcel with the right packaging.','packaging',['Choose packing materials','Review packing service','Prepare parcel for delivery']),
    area('return','Returns & support','returns','Follow reverse deliveries and resolution.','returns',['Request an eligible return','Choose collection or drop-off','Review inspection and refund status']),
    area('protection','Protection options','shield','Learn about future licensed-provider referrals.','protection',['Review provider terms','Check referral status','Coordinate incident records'])
  ],
  merchant:[
    area('orders','Order operations','market','Work through sample orders and handovers.','market',['Review incoming orders','Prepare orders and hand over','Review order history'],'role-queue'),
    area('catalogue','Storefront & stock','market','Manage product listings, variants and inventory.','market',['Create and review catalogue','Maintain variant pricing','Review stock availability']),
    area('warehouse','Fulfilment','warehouse','Manage inbound stock, picking and packing.','fulfilment',['Record inbound inventory','Pick and pack orders','Reconcile dispatch and returns']),
    area('bulk','Bulk shipments & staff','business','Prepare shipments and manage staff access.','business-tools',['Validate bulk shipment data','Manage branch and staff permissions','Export authorized reports']),
    area('returns','Returns & refunds','returns','Resolve cancellations, returns and exchanges.','returns',['Review return eligibility','Track inspection','Reconcile original order and refund']),
    area('insights','Sales & settlements','chart','Review future sales, fees, balances and performance.','intelligence',['Review sales and order trends','Reconcile payment allocations and partner liabilities','Review exceptions and actionable insights']),
    area('supplies','Packaging supplies','box','Order supplies for vendor fulfilment.','packaging',['Review supply catalogue','Prepare packing order','Track dispatch preparation'])
  ],
  rider:[
    area('jobs','Delivery assignments','bike','Work through the sample pickup and delivery queue.','logistics',['Review assignment','Accept sample job','Record sample collection and delivery'],'role-queue'),
    area('vehicle','Vehicle & agreements','bike','Explore inspection, availability and handover.','mobility',['Review rider verification requirements','Review agreement and vehicle details','Record maintenance and return']),
    area('proof','Custody & proof','track','Plan delivery proof and exceptions.','logistics',['Review collection evidence','Record proof and custody updates','Escalate failed deliveries']),
    area('earnings','Earnings & payment history','chart','Understand future earning and settlement records.','business-tools',['Review completed work records','Review payment and fee breakdowns','Reconcile authorized reports']),
    area('maintenance','Maintenance & incidents','tool','Coordinate repair and vehicle service records.','autocare',['Identify maintenance need','Review approved partners','Record service and incidents']),
    area('protection','Protection referrals','shield','Review future licensed-provider options.','protection',['Review provider eligibility','Read terms','Track referral status'])
  ],
  owner:[
    area('fleet','Fleet & inspection','bike','Review sample motorcycle records and handovers.','mobility',['Review draft registration','Record sample inspection','Review agreement and handover'],'role-queue'),
    area('agreements','Availability & agreements','business','Plan matching, agreements and vehicle return.','mobility',['Review availability','Review rental or revenue-share terms','Record custody and termination']),
    area('earnings','Fleet earnings','chart','Review future payments and agreement balances.','business-tools',['Review agreement payment records','Separate fees from partner funds','Reconcile authorized statements']),
    area('service','Maintenance & incidents','tool','Coordinate scheduled service and repairs.','autocare',['Review service history','Coordinate repair needs','Record maintenance and incidents']),
    area('protection','Protection referrals','shield','Review licensed-provider referral concepts.','protection',['Review eligibility','Read provider terms','Track referral status']),
    area('capacity','Fleet performance','chart','Plan availability and maintenance using reliable data.','intelligence',['Review utilization','Review maintenance demand','Review supervised recommendations'])
  ],
  outlet:[
    area('intake','Intake & collection','warehouse','Review sample intake, storage and collection.','spaces',['Record sample intake','Prepare sample collection','Record sample release'],'role-queue'),
    area('capacity','Storage & capacity','box','Plan service hours, storage slots and capacity.','spaces',['Review service hours','Assign storage slots','Review uncollected parcel policy']),
    area('custody','Return handling','returns','Coordinate reverse collections and secure custody.','returns',['Receive authorized return','Record custody','Transfer for inspection']),
    area('packing','Packaging services','box','Manage packing services and supplies.','packaging',['Review available materials','Prepare packing request','Connect packed parcel to shipment']),
    area('fulfilment','Storage & fulfilment','warehouse','Plan inventory and merchant dispatch preparation.','fulfilment',['Receive merchant inventory','Prepare pick and pack','Reconcile handovers']),
    area('staff','Staff & statements','business','Plan staff access, partner fees and records.','business-tools',['Review authorized staff','Review collection and fee statements','Export permitted records'])
  ],
  carrier:[
    area('dispatch','Dispatch operations','truck','Manage sample dispatch requests and completion.','logistics',['Review route coverage','Assign sample dispatch','Record sample completion'],'role-queue'),
    area('coverage','Coverage & price adapters','pin','Plan service areas, eligible rates and capacity.','logistics',['Review service geography','Maintain rate and expiry inputs','Review carrier adapter status']),
    area('custody','Tracking & exceptions','track','Plan custody events, proof and claims.','logistics',['Review shipment events','Record custody and proof','Escalate claims or exceptions']),
    area('linehaul','Interstate connections','truck','Plan route schedules, capacity and manifest handovers.','transport',['Review terminal and route','Prepare manifest','Coordinate final custody transfer']),
    area('settlements','Settlements & staff','business','Plan payout reconciliation and authorized staff access.','business-tools',['Review fee and settlement records','Reconcile provider liabilities','Manage permitted staff access']),
    area('performance','Delivery performance','chart','Review future reliability, demand and capacity.','intelligence',['Review service performance','Review demand and capacity','Review supervised recommendations'])
  ],
  transport_partner:[
    area('manifests','Routes & manifests','truck','Review sample interstate manifest workflows.','transport',['Review sample manifest','Record sample departure','Record sample arrival'],'role-queue'),
    area('terminals','Terminals & schedules','pin','Plan terminals, vehicles, routes and timetables.','transport',['Manage eligible terminals','Review vehicle schedule','Review available route capacity']),
    area('handover','Custody & arrivals','track','Plan loading, arrival and destination transfers.','transport',['Review parcel manifest','Record departure and arrival scan','Record destination handover']),
    area('maintenance','Vehicle service','tool','Coordinate vehicle inspection and maintenance.','autocare',['Review maintenance needs','Review partner service','Record maintenance history']),
    area('statements','Statements & permissions','business','Plan reconciliation, staff and reports.','business-tools',['Review service and fee records','Review staff access','Reconcile authorized statements']),
    area('capacity','Capacity planning','chart','Use validated demand and route performance.','intelligence',['Review load utilization','Review demand forecasts','Review supervised optimization'])
  ],
  administrator:[
    area('partners','Partner reviews','shield','Review mock onboarding records without approving real partners.','business-tools',['Review example partner evidence','Start sample review','Close sample review'],'role-queue'),
    area('operations','Network operations','truck','Oversee service coverage, dispatch and exceptions.','logistics',['Review coverage and eligible providers','Review custody and operational exceptions','Escalate support and claims']),
    area('commerce','Commerce oversight','market','Review vendor, catalogue and order governance.','market',['Review vendor onboarding','Review order and inventory integrity','Review cancellations and refunds']),
    area('collection','Outlets & custody','warehouse','Review outlet, terminal, storage and handover readiness.','spaces',['Review outlet verification and capacity','Review custody and release controls','Review uncollected parcels']),
    area('fleet','Mobility & service network','bike','Review verification, inspection and agreement controls.','mobility',['Review rider and vehicle documentation','Review maintenance and incidents','Review agreement and termination readiness']),
    area('finance','Finance & access controls','business','Plan ledger, reconciliation, permissions and audit.','business-tools',['Review collections, liabilities and payout reconciliation','Review staff permissions and audit records','Review security, access and incident controls']),
    area('intelligence','Network intelligence','chart','Review lawful insights, risk signals and rollout quality.','intelligence',['Review demand and capacity metrics','Review exception and fraud signals','Monitor explainability and human review'])
  ]
};
