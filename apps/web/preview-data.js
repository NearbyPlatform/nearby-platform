// Browser-only review fixtures. No authentication, real delivery, payments or APIs.
import { createLogisticsStore } from './logistics-contract.js';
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
export const statuses = Object.freeze([['booked','Booking confirmed'],['picked_up','Parcel collected'],['in_transit','In transit'],['delivered','Delivered']]);
export const money = minor => new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:0,maximumFractionDigits:2}).format(minor/100);
export const statusText = id => statuses.find(s=>s[0]===id)?.[1] || 'Unknown';
export function createPreviewStore({now=Date.now,id=()=>globalThis.crypto.randomUUID()}={}) {
  let role='customer', domain=createLogisticsStore({now,uuid:id});
  const owner='local-preview';
  function setRole(value) {
    if (!roles.some(r=>r[0]===value)) throw new Error('Unknown preview workspace.');
    if(role!==value){role=value;domain=createLogisticsStore({now,uuid:id});}
    return role;
  }
  const requireCustomer=()=>{if(!['customer','merchant'].includes(role))throw new Error('Use the customer or merchant workspace to book.');};
  return {
    get role(){return role},setRole, logout:()=>{},
    quote:form=>{requireCustomer();return domain.quote(owner,form);},
    book:(q,providerId,key)=>{requireCustomer();return domain.book(owner,{quoteId:q?.id,providerId},key);},
    advance:bookingId=>{requireCustomer();return domain.advance(owner,bookingId);},
    list:()=>domain.list(owner),
    get:bookingId=>{try{return domain.get(owner,bookingId);}catch(error){if(error.code==='not_found')return null;throw error;}}
  };
}
