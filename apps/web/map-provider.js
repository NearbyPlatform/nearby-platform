// Nearby-owned public prototype configuration. No Care360 assets, credentials,
// API keys, account, geocoding service or routing service are shared.
export const prototypeMapConfig=Object.freeze({
  provider:'maplibre',
  style:'https://tiles.openfreemap.org/styles/liberty',
  script:'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.0/dist/maplibre-gl.js',
  stylesheet:'https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.0/dist/maplibre-gl.css',
  alternateScript:'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.js',
  alternateStylesheet:'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.css',
  attribution:'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors'
});
// Rounded, approximate public area anchors for the synthetic fixture IDs.
// These are illustrative map positions, not verified addresses, landmarks,
// dispatch coordinates, distances or personal locations. Order is [lng,lat].
const sampleAnchors=Object.freeze({
 'abj-wuse':[7.487,9.081],'abj-garki':[7.491,9.035],
 'abj-jabi':[7.420,9.066],'abj-maitama':[7.499,9.095],
 'fct-gwagwalada':[7.060,8.930],
 'lag-ikeja':[3.352,6.602],'lag-yaba':[3.379,6.512],
 'lag-lekki':[3.470,6.441],'lag-ikorodu':[3.510,6.619],
 'oyo-ibadan':[3.913,7.435],'oyo-ibadan-2':[3.886,7.391],
 'oyo-ogbomoso':[4.250,8.133],
 'kan-nassarawa':[8.555,11.997],'kan-sabon':[8.541,12.019],
 'kad-barnawa':[7.451,10.471],'kad-kawo':[7.447,10.573],
 'riv-gra':[7.000,4.824],'riv-diobu':[6.994,4.791],
 'enu-independence':[7.514,6.448],'enu-newhaven':[7.524,6.458],
 'edo-gra':[5.619,6.304]
});
export function sampleAnchor(id){
  return Object.hasOwn(sampleAnchors,id)?[...sampleAnchors[id]]:null;
}
export function mapScene(points,{pickupId=null,dropoffId=null,activeId=null,disabledId=null}={}){
  return points.map((p,i)=>({
    id:p.id, label:p.label, coordinates:sampleAnchor(p.id), number:p.id===pickupId?'A':p.id===dropoffId?'B':String(i+1),
    tone:p.id===dropoffId?'delivery':p.id===pickupId||p.id===activeId?'selected':'neutral',disabled:p.id===disabledId
  })).filter(p=>p.coordinates);
}
// Load the pinned public library and stylesheet when a map screen is displayed.
// No search strings, account identifiers, or private data are sent.
let mapLibrePromise;
export function loadMapLibrePreview(){
  if(!mapLibrePromise){
    const loadFrom=async(scriptUrl,cssUrl)=>{
      const script=document.createElement('script'),style=document.createElement('link');
      script.src=scriptUrl;script.async=true;script.referrerPolicy='no-referrer';
      style.rel='stylesheet';style.href=cssUrl;style.referrerPolicy='no-referrer';
      let timer;
      const scriptReady=new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error('Map browser library did not load'));});
      const cssReady=new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=()=>reject(Error('Map stylesheet did not load'));});
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Map library request timed out')),6500);});
      document.head.append(style,script);
      try{
        await Promise.race([Promise.all([scriptReady,cssReady]),timeout]);
        const library=globalThis.maplibregl;
        if(typeof library?.Map!=='function'||typeof library?.Marker!=='function')throw Error('Map browser library did not initialize');
        return library;
      }catch(e){style.remove();script.remove();throw e;}finally{clearTimeout(timer);}
    };
    mapLibrePromise=loadFrom(prototypeMapConfig.script,prototypeMapConfig.stylesheet)
      .catch(first=>{console.warn('MapLibre primary library unavailable:',first.message);return loadFrom(prototypeMapConfig.alternateScript,prototypeMapConfig.alternateStylesheet);})
      .catch(e=>{mapLibrePromise=null;throw e;});
  }
  return mapLibrePromise;
}
// Renderer adapter: later providers can implement the same update/resize/dispose
// contract. Quote/booking data and location classification never depend on it.
export function createMapLibreRenderer(library,host,{onReady,onFailure,choosePoint,chooseCoordinate,connectRoute=false}){
  let map,markers=[],disposed=false,scene=[],previousBounds='',loaded=false;
  function removeMarkers(){for(const marker of markers)marker.remove();markers=[];}
  function update(next){
    scene=next;
    if(!loaded||disposed)return;
    removeMarkers();
    for(const entry of scene){
      const el=document.createElement(choosePoint?'button':'span');
      el.className='nearby-map-marker '+entry.tone;
      el.textContent=entry.number;
      el.title=entry.label+(entry.precise?' · declared pin':' · approximate example');
      if(choosePoint){
        el.type='button';el.disabled=entry.disabled;el.setAttribute('aria-label',entry.label+' · approximate example');
        el.addEventListener('click',e=>{e.stopPropagation();if(!entry.disabled)choosePoint(entry.id);});
      }else el.setAttribute('aria-hidden','true');
      markers.push(new library.Marker({element:el,anchor:'center'}).setLngLat(entry.coordinates).addTo(map));
    }
    const endpoints=scene.filter(p=>['A','B'].includes(p.number));
    if(connectRoute&&endpoints.length===2&&typeof map.addSource==='function'){
      const data={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:endpoints.map(p=>p.coordinates)}};
      const source=map.getSource?.('nearby-line');if(source)source.setData(data);else{
        map.addSource('nearby-line',{type:'geojson',data});map.addLayer({id:'nearby-line',type:'line',source:'nearby-line',paint:{'line-color':'#14524b','line-width':3,'line-dasharray':[2,2]}});
      }
    }
    const boundsKey=scene.map(p=>p.id+':'+p.coordinates.join(',')).join('|');
    if(boundsKey!==previousBounds){
      previousBounds=boundsKey;
      if(scene.length===0)map.jumpTo({center:[8,9.2],zoom:5});
      else if(scene.length===1)map.jumpTo({center:scene[0].coordinates,zoom:12.5});
      else{
        const xs=scene.map(p=>p.coordinates[0]),ys=scene.map(p=>p.coordinates[1]);
        map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:{top:48,right:56,bottom:56,left:35},maxZoom:13.5,duration:0});
      }
    }
  }
  try{
    map=new library.Map({container:host,style:prototypeMapConfig.style,center:[8,9.2],zoom:5,attributionControl:true,scrollZoom:false,dragRotate:false,pitchWithRotate:false,cooperativeGestures:true});
    if(typeof library.NavigationControl==='function')map.addControl(new library.NavigationControl({showCompass:false}),'top-right');
    if(chooseCoordinate)map.on('click',event=>{if(event.lngLat)chooseCoordinate({lng:event.lngLat.lng,lat:event.lngLat.lat});});
    map.on('load',()=>{if(disposed)return;loaded=true;try{map.resize();update(scene);onReady();}catch(e){onFailure(e);}});
    map.on('error',event=>{if(!loaded&&!disposed)onFailure(event.error||Error('Public map tiles unavailable'));});
  }catch(e){onFailure(e);}
  return {update,resize(){if(loaded&&!disposed)map.resize();},dispose(){if(disposed)return;disposed=true;removeMarkers();map?.remove();}};
}
const mapSessions=new Map();
const states=Object.freeze({
  pending:['Loading map…','Loading MapLibre map…'],
  loading:['Loading map…','Loading MapLibre map… Locations remain selectable.'],
  live:['','MapLibre / OpenFreeMap · approximate sample pins only; no road route.'],
  fallback:['Map temporarily unavailable','Choose a location using the address fields, or retry the map.']
});
function setMapState(surface,state){
  const parent=surface.parentElement,placeholder=surface.querySelector('.map-placeholder strong');
  const host=surface.querySelector('.interactive-map-host'),status=parent?.querySelector('.map-provider-status');
  const retry=parent?.querySelector('[data-action="retry-live-map"]');
  surface.dataset.mapState=state;
  surface.classList.toggle('map-live',state==='live');
  surface.setAttribute('aria-busy',String(state==='loading'||state==='pending'));
  if(placeholder)placeholder.textContent=states[state][0];
  if(status)status.textContent=state==='live'&&surface.dataset.precise==='true'?'MapLibre · declared pins and straight-line connection, not a road route.':(state!=='live'&&surface.classList.contains('has-coordinate-preview')?states[state][1]+' Coordinate diagram only · not a street map.':states[state][1]);
  if(retry)retry.hidden=state!=='fallback';
  if(host){
    if(state==='live'){host.removeAttribute('inert');host.setAttribute('aria-hidden','false');}
    else{host.setAttribute('inert','');host.setAttribute('aria-hidden','true');}
  }
}
// Display an honest coordinate-only overview while the actual MapLibre map
// loads. It uses the supplied coordinates, never invented streets or terrain.
export function coordinateProjection(scene,width=600,height=220){
 const points=(scene||[]).filter(p=>Array.isArray(p.coordinates)&&p.coordinates.length===2&&p.coordinates.every(Number.isFinite));
 if(!points.length)return [];
 const meanLat=points.reduce((n,p)=>n+p.coordinates[1],0)/points.length,cos=Math.cos(meanLat*Math.PI/180);
 const xs=points.map(p=>p.coordinates[0]*cos),ys=points.map(p=>p.coordinates[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const factor=Math.min((width-96)/Math.max(maxX-minX,1e-9),(height-76)/Math.max(maxY-minY,1e-9));
 return points.map((p,i)=>({...p,x:width/2+(xs[i]-(minX+maxX)/2)*factor,y:height/2-(ys[i]-(minY+maxY)/2)*factor}));
}
function drawCoordinatePreview(surface,scene,connectRoute){
 if(!connectRoute||!scene?.some(p=>p.number==='A')||!scene?.some(p=>p.number==='B'))return;
 const placeholder=surface.querySelector('.map-placeholder');if(!placeholder)return;
 let canvas=placeholder.querySelector('canvas');if(!canvas){canvas=document.createElement('canvas');canvas.className='coordinate-preview';canvas.width=600;canvas.height=220;canvas.setAttribute('aria-hidden','true');placeholder.prepend(canvas);}
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const pts=coordinateProjection(scene,600,220),a=pts.find(p=>p.number==='A'),b=pts.find(p=>p.number==='B');
 ctx.clearRect(0,0,600,220);ctx.strokeStyle='#d1e4d6';ctx.lineWidth=1;
 for(let x=20;x<600;x+=28){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,220);ctx.stroke();}
 for(let y=14;y<220;y+=28){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(600,y);ctx.stroke();}
 if(a&&b){ctx.beginPath();ctx.strokeStyle='#14524b';ctx.lineWidth=4;ctx.setLineDash([9,8]);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
 for(const p of pts){ctx.beginPath();ctx.arc(p.x,p.y,21,0,Math.PI*2);ctx.fillStyle=p.number==='B'?'#d67a19':p.number==='R'?'#336baf':'#14524b';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 20px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(p.number,p.x,p.y);}
 surface.classList.add('has-coordinate-preview');
}
export function ensureInteractiveMap(surface,scene,opts={}){
  const existing=mapSessions.get(surface);
  if(existing){existing.scene=scene;drawCoordinatePreview(surface,scene,opts.connectRoute);existing.renderer?.update(scene);existing.renderer?.resize();return;}
  if(surface.dataset.mapState!=='fallback')mountInteractiveMap(surface,scene,opts);
}
export function mountInteractiveMap(surface,scene,{choosePoint=null,chooseCoordinate=null,connectRoute=false}={}){
  const existing=mapSessions.get(surface);
  if(existing){existing.scene=scene;existing.renderer?.update(scene);return;}
  const host=surface.querySelector('.interactive-map-host');
  if(!host)return;
  const s={scene,renderer:null,timer:null,active:true};
  mapSessions.set(surface,s);drawCoordinatePreview(surface,scene,connectRoute);setMapState(surface,'loading');
  const fallback=(reason)=>{
    if(!s.active)return;
    console.warn('MapLibre preview fallback:',reason?.message||'Live map request timed out');
    unmountInteractiveMap(surface,'fallback');
  };
  s.timer=setTimeout(fallback,22000);
  loadMapLibrePreview().then(library=>{
    if(!s.active||!surface.isConnected)return;
    s.renderer=createMapLibreRenderer(library,host,{
      choosePoint,chooseCoordinate,connectRoute,onReady(){
        if(!s.active||!surface.isConnected)return;
        clearTimeout(s.timer);setMapState(surface,'live');s.renderer?.resize();
      },onFailure:fallback
    });
    if(!s.active){s.renderer?.dispose();return;}
    s.renderer.update(s.scene);
  }).catch(fallback);
}
export function unmountInteractiveMap(surface,state='pending'){
  const s=mapSessions.get(surface);
  if(s){s.active=false;clearTimeout(s.timer);s.renderer?.dispose();mapSessions.delete(surface);}
  setMapState(surface,state);
  surface.querySelector('.interactive-map-host')?.replaceChildren();
}
export function pruneInteractiveMaps(){
  for(const surface of mapSessions.keys())if(!surface.isConnected||surface.closest('[hidden],dialog:not([open])'))unmountInteractiveMap(surface);
}
