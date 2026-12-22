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
// Only load the pinned public library and stylesheet after an explicit user
// opt-in. No search strings, account identifiers, or private data are sent.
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
export function createMapLibreRenderer(library,host,{onReady,onFailure,choosePoint}){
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
      el.title=entry.label+' · approximate example';
      if(choosePoint){
        el.type='button';el.disabled=entry.disabled;el.setAttribute('aria-label',entry.label+' · approximate example');
        el.addEventListener('click',e=>{e.stopPropagation();if(!entry.disabled)choosePoint(entry.id);});
      }else el.setAttribute('aria-hidden','true');
      markers.push(new library.Marker({element:el,anchor:'center'}).setLngLat(entry.coordinates).addTo(map));
    }
    const boundsKey=scene.map(p=>p.id).join('|');
    if(boundsKey!==previousBounds){
      previousBounds=boundsKey;
      if(scene.length===0)map.jumpTo({center:[8,9.2],zoom:5});
      else if(scene.length===1)map.jumpTo({center:scene[0].coordinates,zoom:12.5});
      else{
        const xs=scene.map(p=>p.coordinates[0]),ys=scene.map(p=>p.coordinates[1]);
        map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:35,maxZoom:13.5,duration:0});
      }
    }
  }
  try{
    map=new library.Map({container:host,style:prototypeMapConfig.style,center:[8,9.2],zoom:5,attributionControl:true,scrollZoom:false,dragRotate:false,pitchWithRotate:false,cooperativeGestures:true});
    if(typeof library.NavigationControl==='function')map.addControl(new library.NavigationControl({showCompass:false}),'top-right');
    map.on('load',()=>{if(disposed)return;loaded=true;try{map.resize();update(scene);onReady();}catch(e){onFailure(e);}});
    map.on('error',event=>{if(!loaded&&!disposed)onFailure(event.error||Error('Public map tiles unavailable'));});
  }catch(e){onFailure(e);}
  return {update,resize(){if(loaded&&!disposed)map.resize();},dispose(){if(disposed)return;disposed=true;removeMarkers();map?.remove();}};
}
const mapSessions=new Map();
// Caller controls presentation; the schematic remains usable until live tiles
// load (or if the network/renderer is unavailable). The .map-surface wrapper
// gives the same local offline diagram throughout the UI.
export function mountInteractiveMap(surface,scene,{choosePoint=null}={}){
  const existing=mapSessions.get(surface);
  if(existing){existing.scene=scene;existing.renderer?.update(scene);return;}
  const host=surface.querySelector('.interactive-map-host');
  const status=surface.parentElement.querySelector('.map-provider-status');
  const toggle=surface.parentElement.querySelector('[data-action="toggle-live-map"]');
  if(!host||!status||!toggle)return;
  const s={scene,renderer:null,timer:null,active:true};
  mapSessions.set(surface,s);
  toggle.textContent='Close live map';toggle.setAttribute('aria-pressed','true');
  status.textContent='Loading MapLibre map… Sample locations remain selectable.';
  const fallback=(reason)=>{
    if(!s.active)return;
    console.warn('MapLibre preview fallback:',reason?.message||'Live map request timed out');
    unmountInteractiveMap(surface,'Map unavailable · sample diagram still works. Try again.');
  };
  s.timer=setTimeout(fallback,22000);
  loadMapLibrePreview().then(library=>{
    if(!s.active||!surface.isConnected)return;
    s.renderer=createMapLibreRenderer(library,host,{
      choosePoint,onReady(){
        if(!s.active||!surface.isConnected)return;
        clearTimeout(s.timer);surface.classList.add('map-live');host.removeAttribute('inert');host.setAttribute('aria-hidden','false');
        surface.querySelector('canvas')?.setAttribute('aria-hidden','true');
        s.renderer?.resize();status.textContent='MapLibre / OpenFreeMap · approximate sample pins only; no road route.';
      },onFailure:fallback
    });
    if(!s.active){s.renderer?.dispose();return;}
    s.renderer.update(s.scene);
  }).catch(fallback);
}
export function unmountInteractiveMap(surface,message='Sample diagram · open a live map to see approximate example pins.'){
  const s=mapSessions.get(surface);
  if(s){s.active=false;clearTimeout(s.timer);s.renderer?.dispose();mapSessions.delete(surface);}
  surface.classList.remove('map-live');surface.querySelector('canvas')?.removeAttribute('aria-hidden');
  const host=surface.querySelector('.interactive-map-host');if(host){host.setAttribute('inert','');host.setAttribute('aria-hidden','true');host.replaceChildren();}
  const status=surface.parentElement?.querySelector('.map-provider-status');if(status)status.textContent=message;
  const toggle=surface.parentElement?.querySelector('[data-action="toggle-live-map"]');
  if(toggle){toggle.textContent='Show live map';toggle.setAttribute('aria-pressed','false');}
}
export function updateInteractiveMap(surface,scene){
  const session=mapSessions.get(surface);
  if(session){session.scene=scene;session.renderer?.update(scene);session.renderer?.resize();}
}
export function hasInteractiveMap(surface){return mapSessions.has(surface);}
export function pruneInteractiveMaps(){
  for(const surface of mapSessions.keys())if(!surface.isConnected||surface.closest('[hidden],dialog:not([open])'))unmountInteractiveMap(surface);
}
