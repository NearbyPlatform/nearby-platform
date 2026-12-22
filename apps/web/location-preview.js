// Fictional address-selection fixtures at real area/city-level names.
// x/y are schematic positions, NOT coordinates or a surveyed map.
const point=(id,area,city,region,x,y,lx,ly)=>Object.freeze({id,area,city,region,country:'Nigeria',x,y,lx,ly,label:area+', '+city+', '+region+', Nigeria',source:'sample'});
export const samplePoints=Object.freeze([
  point('abj-wuse','Wuse 2','Abuja','FCT',55,36,29,34),
  point('abj-garki','Garki Area 11','Abuja','FCT',55,36,62,66),
  point('abj-jabi','Jabi','Abuja','FCT',55,36,17,52),
  point('abj-maitama','Maitama','Abuja','FCT',55,36,65,22),
  point('fct-gwagwalada','Central area','Gwagwalada','FCT',48,42,50,50),
  point('lag-ikeja','Ikeja','Lagos','Lagos State',15,77,27,25),
  point('lag-yaba','Yaba','Lagos','Lagos State',15,77,43,53),
  point('lag-lekki','Lekki Phase 1','Lagos','Lagos State',15,77,75,69),
  point('lag-ikorodu','Ikorodu central','Ikorodu','Lagos State',22,70,50,50),
  point('oyo-ibadan','Bodija','Ibadan','Oyo State',24,62,36,42),
  point('oyo-ibadan-2','Dugbe','Ibadan','Oyo State',24,62,69,67),
  point('oyo-ogbomoso','Central area','Ogbomoso','Oyo State',30,53,50,50),
  point('kan-nassarawa','Nassarawa','Kano','Kano State',65,13,27,30),
  point('kan-sabon','Sabon Gari','Kano','Kano State',65,13,64,62),
  point('kad-barnawa','Barnawa','Kaduna','Kaduna State',56,24,30,55),
  point('kad-kawo','Kawo','Kaduna','Kaduna State',56,24,65,25),
  point('riv-gra','GRA','Port Harcourt','Rivers State',64,87,33,33),
  point('riv-diobu','Diobu','Port Harcourt','Rivers State',64,87,65,65),
  point('enu-independence','Independence Layout','Enugu','Enugu State',72,65,46,35),
  point('enu-newhaven','New Haven','Enugu','Enugu State',72,65,68,62),
  point('edo-gra','GRA','Benin City','Edo State',40,74,50,50)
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
// Render a diagram, never a real or navigable map. All diagrams are proportional
// to explicitly illustrative placements, not routing distances.
const mapHitTargets=new WeakMap();
export function renderSampleDiagram(canvas,points,{pickupId,dropoffId,activeId=null}={}){
  if(!canvas)return;
  const bounds=canvas.getBoundingClientRect(),w=Math.max(1,bounds.width),h=Math.max(1,bounds.height);
  const dpr=Math.min(globalThis.devicePixelRatio||1,2);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const g=canvas.getContext('2d');if(!g)return;
  g.scale(dpr,dpr);
  g.fillStyle='#edf2e9';g.fillRect(0,0,w,h);
  // A neutral grid communicates that this is a route diagram, not basemap imagery.
  g.strokeStyle='#d8e4dc';g.lineWidth=1;
  for(let x=0;x<w;x+=28){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}
  for(let y=0;y<h;y+=28){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}
  const local=points.length>0&&points.every(p=>p.city===points[0].city);
  const pos=(p,i)=>{
    const pad=24;let x=local?p.lx:p.x,y=local?p.ly:p.y;
    // National diagrams offset collocated fixtures so regional endpoints remain distinct.
    if(!local){x+=(p.lx-50)*.13;y+=(p.ly-50)*.13;}
    return {x:pad+(w-pad*2)*Math.max(3,Math.min(97,x))/100,y:pad+(h-pad*2)*Math.max(3,Math.min(97,y))/100};
  };
  const targets=points.map((p,i)=>({...pos(p,i),point:p,index:i+1}));
  const from=targets.find(p=>p.point.id===pickupId),to=targets.find(p=>p.point.id===dropoffId);
  if(from&&to&&from.point.id!==to.point.id){
    g.setLineDash([7,5]);g.strokeStyle='#126355';g.lineWidth=3;g.beginPath();g.moveTo(from.x,from.y);g.lineTo(to.x,to.y);g.stroke();g.setLineDash([]);
  }
  for(const t of targets){
    const selected=t.point.id===activeId||t.point.id===pickupId,delivery=t.point.id===dropoffId;
    g.beginPath();g.arc(t.x,t.y,selected||delivery?13:10,0,Math.PI*2);
    g.fillStyle=delivery?'#e66a18':selected?'#144d47':'#ffffff';g.fill();
    g.strokeStyle=selected||delivery?'#fff':'#246958';g.lineWidth=2;g.stroke();
    g.fillStyle=selected||delivery?'#fff':'#144d47';g.font='bold 12px system-ui';g.textAlign='center';g.textBaseline='middle';
    g.fillText(t.point.id===pickupId?'A':delivery?'B':String(t.index),t.x,t.y);
  }
  mapHitTargets.set(canvas,targets);
}
export function samplePointAt(canvas,clientX,clientY){
  const bounds=canvas.getBoundingClientRect(),targets=mapHitTargets.get(canvas)||[];
  const hit=targets.map(t=>({t,d:Math.hypot(t.x-(clientX-bounds.left),t.y-(clientY-bounds.top))})).filter(v=>v.d<=23).sort((a,b)=>a.d-b.d)[0];
  return hit?.t.point.id||null;
}
