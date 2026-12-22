// Browser-only review fixtures. No authentication, real delivery, payments or APIs.
import {buildSampleRoute} from "./location-preview.js";
export const cities = Object.freeze(['Lagos','Abuja','Ibadan','Port Harcourt','Enugu','Benin City','Kano','Kaduna','Ikorodu','Gwagwalada','Ogbomoso']);
export const sizes = Object.freeze([
  {id:'documents',name:'Document',detail:'Envelope or papers'},
  {id:'small',name:'Small parcel',detail:'A small package'},
  {id:'medium',name:'Medium parcel',detail:'A medium package'}
]);
export const modules = Object.freeze([
  {id:'logistics',name:'Logistics',description:'Send and track parcels',icon:'package',tone:'green',status:'internal_preview'},
  {id:'market',name:'Market',description:'Shop from local merchants',icon:'market',tone:'peach',status:'coming_soon'},
  {id:'spaces',name:'Spaces',description:'Find a drop-off or collection point',icon:'pin',tone:'blue',status:'coming_soon'},
  {id:'transport',name:'Transport',description:'Move goods between cities',icon:'truck',tone:'sand',status:'coming_soon'},
  {id:'mobility',name:'Mobility',description:'Connect riders and vehicle owners',icon:'bike',tone:'green',status:'coming_soon'},
  {id:'packaging',name:'Packaging',description:'Find packing supplies',icon:'box',tone:'peach',status:'coming_soon'},
  {id:'fulfilment',name:'Fulfilment',description:'Storage, packing and dispatch',icon:'warehouse',tone:'blue',status:'coming_soon'},
  {id:'returns',name:'Returns',description:'Reverse collection and exchange',icon:'returns',tone:'sand',status:'coming_soon'},
  {id:'business-tools',name:'Business Tools',description:'Run your partner workspace',icon:'business',tone:'green',status:'coming_soon'},
  {id:'protection',name:'Protection',description:'Connect with licensed providers',icon:'shield',tone:'blue',status:'coming_soon'},
  {id:'autocare',name:'AutoCare',description:'Maintenance and repair services',icon:'tool',tone:'peach',status:'coming_soon'},
  {id:'intelligence',name:'Intelligence',description:'Insights and recommendations',icon:'chart',tone:'sand',status:'coming_soon'}
]);
export const roles = Object.freeze([
  ['customer','Customer'],['merchant','Merchant'],['rider','Rider'],['owner','Vehicle owner'],
  ['outlet','Outlet / space'],['carrier','Carrier'],['transport_partner','Transport partner'],['administrator','Administrator']
]);
const providers = [
  {id:'demo-flex',name:'Nearby Flex',service:'Economy',estimate:'2–3 days',base:180000,icon:'truck'},
  {id:'demo-direct',name:'Nearby Direct',service:'Standard',estimate:'1–2 days',base:290000,icon:'package'},
  {id:'demo-priority',name:'Nearby Priority',service:'Express',estimate:'1 day',base:460000,icon:'bolt'}
];
export const statuses = Object.freeze([['booked','Booking confirmed'],['picked_up','Parcel collected'],['in_transit','In transit'],['delivered','Delivered']]);
export const money = minor => new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(minor/100);
export const statusText = id => statuses.find(s=>s[0]===id)?.[1] || 'Unknown';
export function createPreviewStore({now=Date.now,id=()=>globalThis.crypto.randomUUID()}={}) {
  let role='customer';
  let bookings=[],quotes=new Map(),requests=new Map();
  function setRole(value) {
    if (!roles.some(r=>r[0]===value)) throw new Error('Unknown preview workspace.');
    if(role !== value){role=value; bookings=[];quotes=new Map();requests=new Map();}
    return role;
  }
  const requireCustomer=()=>{if(!['customer','merchant'].includes(role))throw new Error('Use the customer or merchant workspace to book.');};
  function quote(form){
    requireCustomer();
    if(!form||!sizes.some(s=>s.id===form.parcelType))throw new Error('Select pickup, destination and parcel size.');
    let route;
    if(form.pickupId!==undefined||form.dropoffId!==undefined){
      const resolved=buildSampleRoute(form.pickupId,form.dropoffId);
      route={origin:resolved.pickup.city,destination:resolved.dropoff.city,parcelType:form.parcelType,pickup:resolved.pickup,dropoff:resolved.dropoff,type:resolved.type,label:resolved.label};
    }else{
      if(!cities.includes(form.origin)||!cities.includes(form.destination))throw new Error('Select sample cities.');
      const type=form.origin===form.destination?'local':'interstate';
      route={origin:form.origin,destination:form.destination,parcelType:form.parcelType,type,label:type==='local'?'Within city':'Interstate delivery'};
    }
    const routeFee=route.type==='local'?0:route.type==='intrastate'?90000:200000;
    const sizeFee={documents:0,small:60000,medium:120000}[route.parcelType];
    const q={id:id(),route,mode:'demo',expiresAt:now()+15*60*1000,offers:providers.map(p=>({
      providerId:p.id,provider:p.name,service:p.service,estimate:route.type==='local'?['1–3 hours','1–2 hours','Within 1 hour'][providers.indexOf(p)]:route.type==='intrastate'?['Same day–next day','Same day','2–6 hours'][providers.indexOf(p)]:p.estimate,icon:p.icon,
      amount:{minor:p.base+routeFee+sizeFee,currency:'NGN'},breakdown:{base:p.base,route:routeFee,parcel:sizeFee},source:'demo'
    }))};
    quotes.set(q.id,q);return structuredClone(q);
  }
  function book(q,providerId,key){
    requireCustomer();
    const fingerprint=JSON.stringify([q?.id,providerId]);
    if(typeof key!=='string'||!key)throw new Error('A booking reference is required.');
    const previous=requests.get(key);
    if(previous){if(previous.fingerprint!==fingerprint)throw new Error('Booking reference already used.');return structuredClone(bookings.find(b=>b.id===previous.bookingId));}
    const stored=quotes.get(q?.id);
    if(!stored||stored.expiresAt<=now())throw new Error('This sample quote expired. Get a fresh quote.');
    const offer=stored.offers.find(o=>o.providerId===providerId);
    if(!offer)throw new Error('Select a valid sample delivery option.');
    const bookingId=id(),at=new Date(now()).toISOString();
    const booking={id:bookingId,tracking:'DEMO-'+bookingId.replaceAll('-','').slice(0,12).toUpperCase(),route:stored.route,offer,status:'booked',mode:'demo',paymentStatus:'not_collected',events:[{status:'booked',at,source:'demo'}],createdAt:at};
    bookings.unshift(booking);requests.set(key,{fingerprint,bookingId});return structuredClone(booking);
  }
  function advance(bookingId){
    requireCustomer();
    const b=bookings.find(b=>b.id===bookingId);
    if(!b)throw new Error('Shipment not found in this preview.');
    const next=statuses[statuses.findIndex(s=>s[0]===b.status)+1];
    if(!next)throw new Error('This delivery is already complete.');
    b.status=next[0];b.events.push({status:b.status,at:new Date(now()).toISOString(),source:'demo'});return structuredClone(b);
  }
  return {get role(){return role},setRole,quote,book,advance,list:()=>structuredClone(bookings),get:bookingId=>structuredClone(bookings.find(b=>b.id===bookingId)??null)};
}
