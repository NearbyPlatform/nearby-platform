import { buildSampleRoute } from './location-preview.js';

// Shared deterministic pilot domain. No external I/O, identity, or persistent storage.
export class DomainError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const logisticsFail = (status, code, message) => { throw new DomainError(status, code, message); };
const supportedCities = new Set(['Lagos','Abuja','Ibadan','Port Harcourt','Enugu','Benin City','Kano','Kaduna','Ikorodu','Gwagwalada','Ogbomoso']);
const parcelTypes = new Set(['documents', 'small', 'medium']);
// Pilot capacity is deliberately bounded. Rates remain size-based and illustrative.
export const PARCEL_PHOTO_MAX = 120000;
export const PARCEL_HANDLING = Object.freeze(['standard','fragile','keep_upright','keep_dry']);
export function isParcelPhoto(value) {
  return typeof value === 'string' && value.length <= PARCEL_PHOTO_MAX &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value);
}
export function validateParcelDetails(details) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) logisticsFail(400,'invalid_parcel','Enter the parcel weight and description.');
  const {weightKg,description,handling='standard',instructions='',photo=null}=details;
  if (typeof weightKg!=='number'||!Number.isFinite(weightKg)||weightKg<0.01||weightKg>25||Math.abs(weightKg*100-Math.round(weightKg*100))>1e-7)
    logisticsFail(400,'invalid_parcel','Enter a weight from 0.01 to 25 kg (up to two decimal places).');
  if(typeof description!=='string'||description.trim().length<3||description.trim().length>250)
    logisticsFail(400,'invalid_parcel','Describe the parcel contents in 3–250 characters.');
  if(!PARCEL_HANDLING.includes(handling)||typeof instructions!=='string'||instructions.trim().length>250)
    logisticsFail(400,'invalid_parcel','Choose a handling option and use at most 250 characters for instructions.');
  if(photo!==null&&!isParcelPhoto(photo))logisticsFail(400,'invalid_parcel_photo','Choose a JPEG photo within the pilot size limit.');
  return {weightKg,description:description.trim(),handling,instructions:instructions.trim(),photo,hasPhoto:!!photo};
}
// Recipient data is submitted only with a confirmed database booking, not a price quote.
export function validateRecipient(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))logisticsFail(400,'invalid_recipient','Enter the recipient’s name, phone and delivery address.');
  const clean=(key,min,max)=>{const value=input[key]??'';if(typeof value!=='string'||value.trim().length<min||value.trim().length>max||/[\x00-\x1f\x7f]/.test(value))logisticsFail(400,'invalid_recipient','Check the recipient’s name, phone, address and optional instructions.');return value.trim();};
  const phone=key=>{const raw=clean(key,key==='phone'?7:0,32);if(!raw)return '';let value=raw.replace(/[ ()-]/g,'');if(/^0[0-9]{10}$/.test(value))value='+234'+value.slice(1);else if(/^234[0-9]{10}$/.test(value))value='+'+value;if(!/^\+[1-9][0-9]{6,14}$/.test(value))logisticsFail(400,'invalid_recipient','Enter a valid phone number, for example a Nigerian mobile number or +country code.');return value;};
  return {name:clean('name',2,100),phone:phone('phone'),alternatePhone:phone('alternatePhone'),address:clean('address',3,160),instructions:clean('instructions',0,200)};
}
// Guest estimates accept only public service areas and parcel dimensions.
export function validateGuestEstimate(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['pickupId','dropoffId','parcelType','weightKg'].includes(k)))logisticsFail(400,'invalid_route','Choose two service areas, a parcel size and weight.');
  const {pickupId,dropoffId,parcelType,weightKg}=input;
  if(!parcelTypes.has(parcelType)||typeof pickupId!=='string'||typeof dropoffId!=='string'||pickupId.length>100||dropoffId.length>100)logisticsFail(400,'invalid_route','Choose two service areas and a parcel size.');
  try{buildSampleRoute(pickupId,dropoffId);}catch{logisticsFail(400,'invalid_route','Choose two different service areas.');}
  if(typeof weightKg!=='number'||!Number.isFinite(weightKg)||weightKg<.01||weightKg>25||Math.abs(weightKg*100-Math.round(weightKg*100))>1e-7)logisticsFail(400,'invalid_parcel','Enter a weight of 0.01–25 kg.');
  return {pickupId,dropoffId,parcelType,weightKg};
}
export const PROVIDERS = Object.freeze([
  Object.freeze({ id: 'demo-flex', name: 'Nearby Flex', icon: 'truck', service: 'Economy', base: 180000, days: '2–3 days' }),
  Object.freeze({ id: 'demo-direct', name: 'Nearby Direct', icon: 'package', service: 'Standard', base: 290000, days: '1–2 days' }),
  Object.freeze({ id: 'demo-priority', name: 'Nearby Priority', icon: 'bolt', service: 'Express', base: 460000, days: '1 day' })
]);
export const QUOTE_TTL_MS = 15 * 60 * 1000;
export const STATUSES = Object.freeze(['booked', 'picked_up', 'in_transit', 'delivered']);
export function validateRoute(input) {
  if (!input || !parcelTypes.has(input.parcelType)) logisticsFail(400, 'invalid_route', 'Select pickup, destination and parcel size.');
  const parcelDetails=input.parcelDetails===undefined?{}:{parcelDetails:validateParcelDetails(input.parcelDetails)};
  if (input.pickupId !== undefined || input.dropoffId !== undefined) {
    let resolved;
    try { resolved = buildSampleRoute(input.pickupId, input.dropoffId); }
    catch (error) { logisticsFail(400, 'invalid_route', error.message); }
    return { origin: resolved.pickup.city, destination: resolved.dropoff.city, parcelType: input.parcelType, ...resolved, ...parcelDetails };
  }
  // Legacy city-only clients are still accepted, but cannot claim street-level accuracy.
  if (!supportedCities.has(input.origin) || !supportedCities.has(input.destination)) logisticsFail(400, 'invalid_route', 'Choose supported sample cities.');
  const type = input.origin === input.destination ? 'local' : 'interstate';
  return { origin: input.origin, destination: input.destination, parcelType: input.parcelType, type, label: type === 'local' ? 'Within city' : 'Interstate delivery', ...parcelDetails };
}
export function minorMoney(minor, currency = 'NGN') {
  if (!Number.isSafeInteger(minor) || minor < 0 || currency !== 'NGN') logisticsFail(400, 'invalid_money', 'Expected non-negative integer kobo in NGN.');
  return { minor, currency };
}
// Illustrative deterministic rates, never live carrier quotes.
export function demoOffers(input) {
  const route = validateRoute(input);
  const distanceFee = route.type === 'local' ? 0 : route.type === 'intrastate' ? 90000 : 200000;
  const parcelFee = { documents: 0, small: 60000, medium: 120000 }[route.parcelType];
  return PROVIDERS.map((p, i) => ({
    providerId: p.id, provider: p.name, service: p.service, icon: p.icon,
    estimate: route.type === 'local' ? ['1–3 hours','1–2 hours','Within 1 hour'][i] : route.type === 'intrastate' ? ['Same day–next day','Same day','2–6 hours'][i] : p.days,
    amount: minorMoney(p.base + distanceFee + parcelFee),
    breakdown: { base: p.base, route: distanceFee, parcel: parcelFee },
    source: 'demo', eligible: true
  }));
}
export function createLogisticsStore({ now = Date.now, uuid = () => globalThis.crypto.randomUUID(), trackingRef = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), n => n.toString(16).padStart(2, '0')).join('').toUpperCase() } = {}) {
  const quotes = new Map(), bookings = new Map(), requests = new Map();
  const owned = (map, owner, id) => {
    const item = map.get(id);
    if (!item || item.owner !== owner) logisticsFail(404, 'not_found', 'Record not found.');
    return item;
  };
  const publicRecord = ({ owner, ...rest }) => structuredClone(rest);
  function quote(owner, input) {
    const route = validateRoute(input);
    if (quotes.size >= 2000) {
      for (const [id, q] of quotes) if (q.expiresAt <= now()) quotes.delete(id);
      if (quotes.size >= 2000) logisticsFail(503, 'demo_capacity', 'Demo capacity reached; try again later.');
    }
    const createdAt = now();
    const q = { id: uuid(), owner, route, offers: demoOffers(input), expiresAt: createdAt + QUOTE_TTL_MS, mode: 'demo' };
    quotes.set(q.id, q);
    return publicRecord(q);
  }
  function book(owner, { quoteId, providerId } = {}, key) {
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(key)) logisticsFail(400, 'invalid_idempotency_key', 'An idempotency key is required.');
    if (typeof quoteId !== 'string' || typeof providerId !== 'string') logisticsFail(400, 'invalid_booking', 'Select a quote and provider.');
    const requestKey = JSON.stringify([owner, key]);
    const fingerprint = JSON.stringify([quoteId, providerId]);
    const previous = requests.get(requestKey);
    if (previous) {
      if (previous.fingerprint !== fingerprint) logisticsFail(409, 'idempotency_conflict', 'Idempotency key already used for another request.');
      return publicRecord(bookings.get(previous.bookingId));
    }
    const q = owned(quotes, owner, quoteId);
    if (q.expiresAt <= now()) logisticsFail(409, 'quote_expired', 'Quote expired; request a new quote.');
    const offer = q.offers.find(o => o.providerId === providerId && o.eligible);
    if (!offer) logisticsFail(400, 'invalid_provider', 'Provider is not available for this quote.');
    if (bookings.size >= 1000) logisticsFail(503, 'demo_capacity', 'Demo booking capacity reached.');
    const at = new Date(now()).toISOString();
    const booking = {
      id: uuid(), owner, tracking: 'DEMO-' + trackingRef(),
      route: q.route, offer, status: 'booked', mode: 'demo', paymentStatus: 'not_collected',
      events: [{ status: 'booked', at, source: 'demo' }], createdAt: at
    };
    bookings.set(booking.id, booking);
    requests.set(requestKey, { fingerprint, bookingId: booking.id });
    return publicRecord(booking);
  }
  function advance(owner, id, expectedStatus) {
    const b = owned(bookings, owner, id);
    if (expectedStatus !== undefined && !STATUSES.includes(expectedStatus)) logisticsFail(400, 'invalid_status', 'Unknown sample tracking status.');
    if (expectedStatus !== undefined && b.status !== expectedStatus) {
      if (STATUSES.indexOf(b.status) === STATUSES.indexOf(expectedStatus) + 1) return publicRecord(b);
      logisticsFail(409, 'tracking_conflict', 'Tracking changed; refresh the shipment before trying again.');
    }
    const next = STATUSES[STATUSES.indexOf(b.status) + 1];
    if (!next) logisticsFail(409, 'terminal_status', 'Sample delivery is already complete.');
    b.status = next;
    b.events.push({ status: next, at: new Date(now()).toISOString(), source: 'demo' });
    return publicRecord(b);
  }
  return {
    quote, book, advance,
    get: (owner, id) => publicRecord(owned(bookings, owner, id)),
    list: owner => [...bookings.values()].filter(b => b.owner === owner).reverse().map(publicRecord),
    summary: () => ({
      quotes: quotes.size, bookings: bookings.size,
      delivered: [...bookings.values()].filter(b => b.status === 'delivered').length,
      paymentsCollectedMinor: 0, mode: 'demo'
    })
  };
}


// Public receiver display: only infer the order of broad milestones, never
// a geographic location, a completed handoff, or a promised arrival time.
export function receiverProgress(status){
  const stages=[
    ['booked','Booking confirmed','The sender has registered the shipment.'],
    ['picked_up','Parcel collected','The collection has been recorded.'],
    ['in_transit','In transit','The parcel is moving through the delivery network.'],
    ['delivered','Delivered','Delivery has been recorded.']
  ];
  if(status==='cancelled'||status==='exception'){
    return {title:status==='cancelled'?'Cancelled':'Delivery issue',detail:status==='cancelled'?'This shipment was cancelled.':'The delivery requires attention.',next:status==='cancelled'?'Contact the sender if you need help.':'Waiting for an updated status from the delivery team.',stages:[]};
  }
  const index=stages.findIndex(s=>s[0]===status);
  if(index<0)return null;
  return {title:stages[index][1],detail:stages[index][2],next:['Collection by the assigned delivery team.','Transport to the next delivery point or destination.','Destination handoff or final delivery; additional stops may be needed.','No further delivery steps.'][index],stages:stages.map(([id,label],i)=>({id,label,state:i<index?'earlier':i===index?'current':'pending'}))};
}

// Programmes share the eight existing role grants. Selection is only an
// unverified invitation preference; it never activates workforce access.
export const providerProgrammes=Object.freeze([
 {id:'walk',role:'rider',label:'Mobile dispatcher',description:'Walk lightweight parcels within approved neighbourhoods.',glyph:'package'},
 {id:'independent',role:'rider',label:'Independent dispatcher',description:'Deliver using your own approved bike, bicycle or vehicle.',glyph:'bike'},
 {id:'fleet',role:'owner',label:'Fleet partner',description:'Register your delivery business and approved vehicles.',glyph:'truck'},
 {id:'point',role:'outlet',label:'Neighbourhood Point',description:'Turn an approved shop or supermarket into a parcel drop-off and collection point.',glyph:'warehouse'},
 {id:'distribution',role:'outlet',label:'Distribution hub',description:'Receive, sort, store and transfer parcels at an approved facility.',glyph:'warehouse'},
 {id:'terminal',role:'outlet',label:'Transport Point',description:'Receive and hand over parcels at an approved transport terminal.',glyph:'pin'},
 {id:'transport',role:'transport_partner',label:'Transport partner',description:'Connect cities through approved transport routes.',glyph:'truck'}
].map(Object.freeze));
export function validProviderTrack(role,track){return typeof track==='string'&&providerProgrammes.some(p=>p.id===track&&p.role===role);}
export const checkpointLabels=Object.freeze({origin_received:'Received at origin hub',origin_released:'Released from origin hub',partner_received:'Received by transport partner',destination_arrived:'Arrived at destination area',destination_received:'Received at destination hub',destination_released:'Released for final delivery',delivery_verified:'Delivery verified'});
export function publicCheckpoints(value){
 if(value===undefined)return undefined;
 if(!Array.isArray(value)||value.length>7)return null;
 const seen=new Set();
 const result=[];
 for(const event of value){
  if(!event||typeof event.kind!=='string'||!Object.hasOwn(checkpointLabels,event.kind)||seen.has(event.kind)||typeof event.at!=='string'||!Number.isFinite(Date.parse(event.at)))return null;
  seen.add(event.kind);result.push({kind:event.kind,at:event.at});
 }
 return result.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
