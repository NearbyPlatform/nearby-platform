// Fictional address-selection fixtures at real area/city-level names.
// Geographic demonstration anchors live in the independent map provider.
const point=(id,area,city,region)=>Object.freeze({id,area,city,region,country:'Nigeria',label:area+', '+city+', '+region+', Nigeria',source:'sample'});
export const samplePoints=Object.freeze([
  point('abj-wuse','Wuse 2','Abuja','FCT'),
  point('abj-garki','Garki Area 11','Abuja','FCT'),
  point('abj-jabi','Jabi','Abuja','FCT'),
  point('abj-maitama','Maitama','Abuja','FCT'),
  point('fct-gwagwalada','Central area','Gwagwalada','FCT'),
  point('lag-ikeja','Ikeja','Lagos','Lagos State'),
  point('lag-yaba','Yaba','Lagos','Lagos State'),
  point('lag-lekki','Lekki Phase 1','Lagos','Lagos State'),
  point('lag-ikorodu','Ikorodu central','Ikorodu','Lagos State'),
  point('oyo-ibadan','Bodija','Ibadan','Oyo State'),
  point('oyo-ibadan-2','Dugbe','Ibadan','Oyo State'),
  point('oyo-ogbomoso','Central area','Ogbomoso','Oyo State'),
  point('kan-nassarawa','Nassarawa','Kano','Kano State'),
  point('kan-sabon','Sabon Gari','Kano','Kano State'),
  point('kad-barnawa','Barnawa','Kaduna','Kaduna State'),
  point('kad-kawo','Kawo','Kaduna','Kaduna State'),
  point('riv-gra','GRA','Port Harcourt','Rivers State'),
  point('riv-diobu','Diobu','Port Harcourt','Rivers State'),
  point('enu-independence','Independence Layout','Enugu','Enugu State'),
  point('enu-newhaven','New Haven','Enugu','Enugu State'),
  point('edo-gra','GRA','Benin City','Edo State')
]);
export const defaultLocationPair=Object.freeze({pickupId:'abj-wuse',dropoffId:'abj-garki'});
export const getSamplePoint=id=>samplePoints.find(p=>p.id===id)||null;
export const searchSamplePoints=query=>{
  const words=String(query||'').toLowerCase().trim().replaceAll(',',' ').split(/\s+/).filter(Boolean);
  return samplePoints.filter(p=>words.every(w=>p.label.toLowerCase().includes(w)));
};
export function buildSampleRoute(pickupId,dropoffId){
  const pickup=getSamplePoint(pickupId),dropoff=getSamplePoint(dropoffId);
  if(!pickup||!dropoff)throw Error('Choose a sample pickup and delivery point.');
  if(pickup.id===dropoff.id)throw Error('Pickup and delivery points must be different.');
  const type=pickup.region!==dropoff.region?'interstate':pickup.city!==dropoff.city?'intrastate':'local';
  const label=type==='interstate'?'Interstate delivery':type==='intrastate'?'Within state / FCT':'Within city';
  return {pickup,dropoff,type,label};
}
export function sampleMapUrl(pickupId,dropoffId){
  const {pickup,dropoff}=buildSampleRoute(pickupId,dropoffId);
  // Google Maps URLs, no key. Only selected public area labels are sent on click.
  return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',origin:pickup.label,destination:dropoff.label,travelmode:'driving'}).toString();
}
