import {buildSampleRoute} from '../apps/web/location-preview.js';
import {portalPath} from '../apps/web/portal-routes.js';
// Runs on the GitHub-hosted Ubuntu runner's installed Chrome and ChromeDriver.
// No third-party npm browser dependency. Only the local synthetic preview is used.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {DEMO_ROLES} from '../packages/core/modules.js';
import {makeServer} from '../apps/api/server.js';
import {servicePlans,dashboardAreas} from '../apps/web/ecosystem-plan.js';
import {capabilitySamples} from '../apps/web/capability-samples.js';
const driverBin=process.env.CHROMEWEBDRIVER?join(process.env.CHROMEWEBDRIVER,'chromedriver'):'chromedriver';
const driver=spawn(driverBin,['--port=9515','--allowed-ips=127.0.0.1'],{stdio:['ignore','ignore','inherit']});
let driverError;driver.on('error',e=>{driverError=e;});
const driverBase='http://127.0.0.1:9515';
const pilotAccounts=Object.fromEntries(Object.keys(DEMO_ROLES).map(role=>[role,randomBytes(24).toString('base64url')]));
const server=makeServer({pilotAccounts});server.listen(0,'127.0.0.1');
const base=await once(server,'listening').then(()=> 'http://127.0.0.1:'+server.address().port);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let session,connectedUiServer;
async function wd(path,method='GET',body){
  const response=await fetch(driverBase+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const result=await response.json();
  if(!response.ok||result.value?.error)throw new Error(result.value?.message||'WebDriver error '+response.status);
  return result.value;
}
async function waitFor(fn,label){
  let last;
  for(let i=0;i<60;i++){
    try{const result=await fn();if(result)return result;}catch(e){last=e;}
    await sleep(150);
  }
  throw new Error('Timed out: '+label+(last?' '+last.message:''));
}
const exec=script=>wd('/session/'+session+'/execute/sync','POST',{script,args:[]});
async function element(selector){
  const r=await wd('/session/'+session+'/element','POST',{using:'css selector',value:selector});
  return r['element-6066-11e4-a52e-4f735466cecf'];
}
const click=async selector=>{
  // Scroll interactively to the center before native WebDriver click so sticky
  // headers/bottom navigation cannot intercept a partially visible control.
  await exec('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",inline:"nearest",behavior:"instant"})');
  return wd('/session/'+session+'/element/'+await element(selector)+'/click','POST',{});
};
async function declareParcel(){
  await exec(`for(const [id,value] of [['parcel-weight','1.25'],['parcel-description','Sealed carton of shirts'],['parcel-handling','keep_dry'],['parcel-instructions','Do not stack']]){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}`);
}
const active=selector=>exec('return document.activeElement.matches('+JSON.stringify(selector)+')');
const key=async value=>wd('/session/'+session+'/actions','POST',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value},{type:'keyUp',value}]}]});
const computedLabel=async selector=>wd('/session/'+session+'/element/'+await element(selector)+'/computedlabel');
const computedRole=async selector=>wd('/session/'+session+'/element/'+await element(selector)+'/computedrole');
const visible=text=>waitFor(()=>exec('return document.body.innerText.includes('+JSON.stringify(text)+')'),text);
const assertHeading=async text=>{await visible(text);assert.equal(await active('h1'),true,'Navigation must focus the new page heading');};
// Actual computed, opaque solid-colour pairs only; photo contrast needs visual review.
const contrast=async selector=>exec(`
  const e=document.querySelector(${JSON.stringify(selector)}),style=getComputedStyle(e);
  const parse=c=>{const a=c.match(/[0-9.]+/g).map(Number);return a.length===3?[...a,1]:a};
  const lum=a=>a.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  let bg=e;while(bg&&parse(getComputedStyle(bg).backgroundColor)[3]===0)bg=bg.parentElement;
  const fore=parse(style.color),back=bg?parse(getComputedStyle(bg).backgroundColor):[255,255,255,1];
  if(fore[3]!==1||back[3]!==1)throw Error('Not a solid colour pair');
  const a=lum(fore),b=lum(back);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
`);
const assertContrast=async selectors=>{for(const selector of selectors){const ratio=await contrast(selector);assert.ok(ratio>=4.5,`${selector} contrast ${ratio.toFixed(2)}:1`);}};
const assertTouchTargets=async()=>{
 const small=await exec(`return [...document.querySelectorAll('button,select,input:not([type=radio])')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').filter(e=>{const r=e.getBoundingClientRect();return r.width<24||r.height<24;}).map(e=>e.outerHTML.slice(0,130));`);
 assert.deepEqual(small,[],'Visible controls must have at least 24px dimensions');
};
const shot=async name=>{await sleep(400);const data=await wd('/session/'+session+'/screenshot');await writeFile('dist/'+name+'.png',Buffer.from(data,'base64'));};
// Open each dedicated sample screen, review its first record, return to dashboard.
async function exerciseCapability(role,a){
  const spec=capabilitySamples[role][a.id];
  assert.ok(spec,role+' '+a.id);
  await click('[data-action="cap-open"]');await assertHeading(a.title);
  assert.equal(await exec('return document.querySelectorAll(".cap-record").length'),2);
  assert.equal(await exec('return document.querySelector(".cap-metrics article:nth-child(2) strong").textContent'),'1');
  assert.equal(await exec('return document.documentElement.scrollWidth<=innerWidth'),true,'Capability list reflows');
  const deep=(role==='customer'&&a.id==='shopping')||(role==='administrator'&&a.id==='finance')||(role==='merchant'&&a.id==='catalogue');
  if(deep){
    await assertContrast(['.cap-record-info small','.cap-state.cap-ready','.cap-state.cap-done','.cap-notice p']);
    await click('[data-cap-filter="ready"]');assert.equal(await exec('return document.querySelectorAll(".cap-record").length'),1);
    assert.equal(await active('[data-cap-filter="ready"]'),true);
    const search=await element('#cap-search-form input');await wd('/session/'+session+'/element/'+search+'/value','POST',{text:'no-sample-999'});
    await click('#cap-search-form button');await visible('No matching sample records');assert.equal(await active('#cap-search-form input'),true);
    await waitFor(()=>exec('return document.querySelector("#live-status").textContent.includes("0 sample records")'),'capability empty results announced');
    await click('[data-action="cap-clear"]');
    await shot('nearby-'+role+'-'+a.id+'-records');
  }
  const id=await exec('return document.querySelector(".cap-record").dataset.capRecord');
  await click('[data-cap-record="'+id+'"]');await assertHeading(spec.records[0].title);
  assert.equal(await exec('return document.querySelectorAll(".cap-details .record-fields dt").length'),spec.records[0].details.length);
  assert.equal(await exec('return document.documentElement.scrollWidth<=innerWidth'),true,'Capability detail reflows');
  await click('[data-action="cap-review"]');assert.equal(await computedLabel('#detail-dialog'),spec.action);
  if(deep){
    await key('\uE00C');await waitFor(()=>active('[data-action="cap-review"]'),'sample review cancellation restores focus');
    assert.equal(await exec('return document.querySelector(".cap-heading .cap-state").textContent.includes("Awaiting review")'),true);
    await click('[data-action="cap-review"]');
    await shot('nearby-'+role+'-'+a.id+'-review');
  }
  await click('[data-action="cap-confirm"]');await visible('Review complete');
  assert.equal(await exec('return document.querySelector(".cap-heading .cap-state").textContent.includes("Sample reviewed")'),true);
  await click('[data-action="cap-list-back"]');
  assert.equal(await active('[data-cap-record="'+id+'"]'),true,'Back restores sample record focus');
  assert.equal(await exec('return document.querySelector(".cap-metrics article:nth-child(3) strong").textContent'),'2');
  if(deep){await click('[data-cap-filter="ready"]');await visible('No matching sample records');await click('[data-action="cap-reset"]');assert.equal(await exec('return document.querySelector(".cap-metrics article:nth-child(2) strong").textContent'),'1');}
  await click('[data-action="cap-home"]');assert.equal(await active('[data-area="'+a.id+'"]'),true,'Dashboard restores sample area focus');
}

try{
  await waitFor(async()=>{if(driverError)throw driverError;const r=await wd('/status');return r.ready;},'ChromeDriver ready');
  const s=await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:loggingPrefs':{browser:'ALL'},'goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--window-size=1440,1000']}}}});
  session=s.sessionId;
  // Test-only clock override installed before the app loads; no app test hook.
  await wd('/session/'+session+'/goog/cdp/execute','POST',{cmd:'Page.addScriptToEvaluateOnNewDocument',params:{source:'const originalNow=Date.now; window.nearbyTestTimeOffset=0; Date.now=()=>originalNow()+window.nearbyTestTimeOffset;'}});
  await wd('/session/'+session+'/url','POST',{url:base+'/glass-v31.html'});
  await visible('Your world.');
  assert.equal(await exec('return document.body.dataset.designVersion'),'glass-v31');
  await visible('Glass V3.1 · Preview');
  await key('\uE004');assert.equal(await active('#skip-link'),true,'First Tab reaches skip link');
  await key('\uE007');assert.equal(await active('#entry h1'),true,'Skip link focuses welcome heading');
  await assertContrast(['.entry-lead','.entry-footer','.entry-main h1 em','.entry-actions .primary']);
  const brandLogo=await fetch(base+'/brand-reference.jpg');assert.equal(brandLogo.status,200);assert.match(brandLogo.headers.get('content-type'),/image\/jpeg/);
  assert.match(await exec('return getComputedStyle(document.querySelector(".entry-brand .brand-symbol")).backgroundImage'),/brand-reference\.jpg/);
  await mkdir('dist',{recursive:true});
  await shot('nearby-welcome-desktop');
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true);
  const merchant=await fetch(base+'/merchant.jpg');assert.equal(merchant.status,200);assert.match(merchant.headers.get('content-type'),/image\/jpeg/);
  assert.equal(await exec('return document.querySelector("link[href*=maplibre-gl]")===null'),true,'Welcome does not request map assets');
  await click('[data-entry="guest"]');
  await assertHeading('Good to see you.');
  await visible('Glass V3.1 · Demo');
  // Fail fast on the critical narrow-sheet and header layouts before the
  // extended workflow pass; restore desktop width for the full suite.
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});
  assert.equal(await exec('return document.documentElement.scrollWidth<=innerWidth'),true,'Compact header fits');
  await click('#workspace-switch');
  await shot('nearby-glass-v3-sheet-early');
  assert.equal(await exec('const d=document.querySelector("#detail-dialog");return d.scrollWidth<=d.clientWidth'),true,'Compact workspace sheet fits');
  assert.equal(await exec('return document.querySelector(".workspace-switch-actions").getBoundingClientRect().bottom<=document.documentElement.clientHeight'),true,'Compact confirmation visible');
  await key('\uE00C');await waitFor(()=>active('#workspace-switch'),'Early compact sheet focus restored');
  await click('[data-field="pickupId"]');
  await shot('nearby-glass-v3-picker-early');
  assert.equal(await exec('const d=document.querySelector("#detail-dialog");return d.scrollWidth<=d.clientWidth'),true,'Compact location sheet fits');
  await key('\uE00C');await waitFor(()=>active('[data-field="pickupId"]'),'Early compact picker focus restored');
  // Device-review state is explicit and independent of demo workspace data.
  await click('#mobile-nav [data-view="account"]');await click('[data-action="device-review"]');
  assert.equal(await computedLabel('#detail-dialog'),'Review this device');
  assert.equal(await exec('return document.querySelector(".device-review-checks").disabled'),true);
  assert.equal(await exec('const d=document.querySelector("#detail-dialog");return d.scrollWidth<=d.clientWidth'),true);
  const choose=async(selector,value)=>wd('/session/'+session+'/element/'+await element(selector+' option[value="'+value+'"]')+'/click','POST',{});
  await choose('#device-review-type','iphone');await choose('#review-welcome','pass');await choose('#review-layout','issue');
  await visible('2 of 9 checked');await visible('1 passed · 1 issues · 7 not tested');
  await wd('/session/'+session+'/element/'+await element('#device-review-notes')+'/value','POST',{text:'Synthetic test note.'});
  assert.match(await exec('return document.querySelector("#device-review-report").value'),/Synthetic test note/);
  await shot('nearby-v31-device-review-report');
  await key('\uE00C');await waitFor(()=>active('[data-action="device-review"]'),'Device review focus restored');
  await click('[data-action="device-review"]');await visible('2 of 9 checked');
  await choose('#device-review-type','android');await visible('0 of 9 checked');
  await choose('#device-review-type','iphone');await visible('2 of 9 checked');
  await click('[data-action="copy-device-review"]');await waitFor(()=>exec('return document.querySelector("#device-review-copy-status").textContent.length>0'),'Copy feedback');
  await key('\uE00C');await waitFor(()=>active('[data-action="device-review"]'),'Review sheet closed');
  // Landscape retains access to all navigation and the booking interaction.
  await wd('/session/'+session+'/window/rect','POST',{width:844,height:390});
  assert.equal(await exec('return document.documentElement.scrollWidth<=innerWidth'),true,'Landscape tablet rail reflows');
  assert.equal(await exec('return getComputedStyle(document.querySelector(".sidebar")).overflowY'), 'auto');
  await click('#desktop-nav [data-view="home"]');await visible('Good to see you.');
  await shot('nearby-v31-landscape-rail');
  await wd('/session/'+session+'/window/rect','POST',{width:640,height:390});
  assert.equal(await exec('return document.documentElement.scrollWidth<=innerWidth'),true,'Short phone landscape reflows');
  assert.equal(await exec('return getComputedStyle(document.querySelector(".topbar")).position'), 'relative');
  await click('#mobile-nav [data-view="send"]');await visible('Where are we sending it?');
  await shot('nearby-v31-landscape-booking');
  await click('#mobile-nav [data-view="home"]');await visible('Good to see you.');
  // The device preference controls material only.
  await wd('/session/'+session+'/goog/cdp/execute','POST',{cmd:'Emulation.setEmulatedMedia',params:{features:[{name:'prefers-reduced-transparency',value:'reduce'}]}});
  if(await exec('return matchMedia("(prefers-reduced-transparency: reduce)").matches')){
    assert.equal(await exec('return getComputedStyle(document.querySelector(".mobile-nav")).backdropFilter'),'none');
    await shot('nearby-v31-reduced-transparency');
  }
  await wd('/session/'+session+'/goog/cdp/execute','POST',{cmd:'Emulation.setEmulatedMedia',params:{features:[]}});
  await wd('/session/'+session+'/window/rect','POST',{width:1440,height:1000});await exec('window.scrollTo({top:0,behavior:"instant"})');
  // The glass dashboard gives booking and the live map one shared workspace.
  assert.equal(await exec('const a=document.querySelector(".route-form-fields").getBoundingClientRect(),b=document.querySelector(".quick-card .route-map-card").getBoundingClientRect();return a.right<=b.left&&Math.abs(a.top-b.top)<3'),true,'Desktop booking controls and map sit side by side');
  assert.equal(await exec('return document.querySelectorAll(".shipment-stat").length'),3);
  assert.equal(await exec('const hero=document.querySelector(".home-grid>.hero").getBoundingClientRect(),booking=document.querySelector(".home-grid>.quick-card").getBoundingClientRect(),activity=document.querySelector(".home-grid>.activity-section").getBoundingClientRect();return hero.bottom<booking.top&&booking.bottom<activity.top'),true,'Dashboard cards never overlap');

  await click('.shipment-stat[data-id="active"]');await assertHeading('Your activity');
  assert.equal(await exec('return document.querySelector("[data-filter=active]").getAttribute("aria-pressed")'),'true');
  await click('#desktop-nav [data-view="home"]');await assertHeading('Good to see you.');
  // Direct workspace switch opens a named dialog and requires an explicit choice.
  await click('#workspace-switch');assert.equal(await computedLabel('#detail-dialog'),'Switch workspace');
  assert.equal(await exec('return document.querySelectorAll("input[name=dialog-role]").length'),8);
  await key('\uE00C');await waitFor(()=>active('#workspace-switch'),'workspace switch cancellation restores focus');
  await click('#workspace-switch');await click('label.workspace-option:has(input[value="merchant"])');await click('[data-action="apply-workspace"]');await assertHeading('Merchant workspace');
  await click('.role-metric[data-id="active"]');await assertHeading('Orders');
  assert.equal(await exec('return document.querySelector("[data-work-filter=active]").getAttribute("aria-pressed")'),'true');
  await click('#workspace-switch');await click('label.workspace-option:has(input[value="customer"])');await click('[data-action="apply-workspace"]');await assertHeading('Good to see you.');
  await assertContrast(['.nav-caption','#desktop-nav .nav-link.active','.quick-foot','.location-field small']);
  assert.equal(await exec('return document.querySelectorAll(".service-card").length'),4);
  assert.equal(await exec('return document.querySelectorAll(".area-card").length'),dashboardAreas.customer.length);
  for(const a of dashboardAreas.customer){
    await click('[data-area="'+a.id+'"]');await visible(a.title);
    assert.equal(await computedLabel('#detail-dialog'),a.title);
    await visible('This workflow is planned, not operational.');
    assert.equal(await exec('return document.querySelectorAll(".plan-steps li").length'),3);
    await exerciseCapability('customer',a);
  }
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true);
  const hero=await fetch(base+'/courier.jpg');assert.equal(hero.status,200);assert.match(hero.headers.get('content-type'),/image\/jpeg/);
  await mkdir('dist',{recursive:true});await shot('nearby-desktop');
  const defaultOrigin=await exec('return document.querySelector("input[name=pickupId]").value');
  await click('[data-action="swap"]');assert.equal(await active('[data-action="swap"]'),true);
  assert.equal(await exec('return document.querySelector("input[name=dropoffId]").value'),defaultOrigin);
  await click('[data-action="swap"]');
  await visible('Within city');
  assert.equal(await exec('return document.querySelector(".route-map-surface").dataset.pickup'),'abj-wuse');
  assert.match(await exec('return new URL(document.querySelector(".map-link").href).searchParams.get("destination")'),/Garki Area 11/);
  // The map loads on entry without an opt-in or a schematic placeholder.
  const waitMapSettled=async selector=>{
    for(let i=0;i<130;i++){
      const state=await exec('return document.querySelector('+JSON.stringify(selector)+').dataset.mapState');
      if(['live','fallback'].includes(state))return state;
      await sleep(200);
    }
    throw Error('Default map did not resolve or fall back');
  };
  const assertMapState=async selector=>{
    const state=await waitMapSettled(selector);
    assert.equal(await exec('return document.querySelectorAll(".route-canvas,#picker-map,[data-action=toggle-live-map]").length'),0,'No schematic or opt-in toggle');
    const info=await exec('const s=document.querySelector('+JSON.stringify(selector)+'),host=s.querySelector(".interactive-map-host"),r=host.getBoundingClientRect();return {visible:getComputedStyle(host).visibility==="visible",sized:r.width>100&&r.height>100,hidden:host.getAttribute("aria-hidden"),retry:s.parentElement.querySelector(".map-retry").hidden,placeholder:s.querySelector(".map-placeholder").innerText}');
    assert.equal(info.sized,true);
    assert.equal(info.visible,state==='live');
    assert.equal(info.hidden,String(state!=='live'));
    assert.equal(info.retry,state==='live');
    if(state==='fallback')assert.match(info.placeholder,/Map temporarily unavailable/);
    return state;
  };
  const mapState=await assertMapState('.route-map-surface');
  if(mapState==='live'){
    assert.equal(await exec('return document.querySelectorAll(".route-diagram .nearby-map-marker").length'),2);
    await shot('nearby-maplibre-default');
  }else{
    let logs=[];try{logs=await wd('/session/'+session+'/log','POST',{type:'browser'});}catch(e){console.log('Browser diagnostics unavailable:',e.message);}
    for(const log of logs.filter(v=>/MapLibre|maplibre|openfreemap|cdn.jsdelivr.net|unpkg.com|WebGL/i.test(v.message)))console.log('Map diagnostic:',log.message.slice(0,500));
  }
  console.log('MapLibre default service result: '+mapState);
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'glass desktop feedback dismissed');
  await exec('window.scrollTo({top:0,behavior:"instant"})');
  await shot('nearby-glass-home-desktop');
  await shot('nearby-local-route');
  async function chooseDestination(search,id,label){
    await click('[data-field="dropoffId"]');
    assert.equal(await computedLabel('#detail-dialog'),'Choose delivery address');
    await click('[data-action="picker-clear"]');
    await wd('/session/'+session+'/element/'+await element('#picker-search')+'/value','POST',{text:search});
    await waitFor(()=>exec('return !!document.querySelector('+JSON.stringify('[data-picker-point="'+id+'"]')+')'),'address result '+id);
    await click('[data-picker-point="'+id+'"]');
    assert.equal(await exec('return document.querySelector("#picker-confirm").disabled'),false);
    await click('#picker-confirm');await visible(label);
    assert.equal(await active('[data-field="dropoffId"]'),true);
    assert.equal(await exec('return document.querySelector("input[name=dropoffId]").value'),id);
  }
  await chooseDestination('Gwagwalada','fct-gwagwalada','Within state / FCT');
  await chooseDestination('Ikeja','lag-ikeja','Interstate delivery');
  await shot('nearby-interstate-route');
  assert.match(await exec('return new URL(document.querySelector(".map-link").href).searchParams.get("destination")'),/Ikeja/);
  await click('[data-field="dropoffId"]');await click('[data-action="picker-clear"]');
  await wd('/session/'+session+'/element/'+await element('#picker-search')+'/value','POST',{text:'not-a-real-sample'});
  await visible('No matching sample address');assert.equal(await exec('return document.querySelector("#picker-confirm").disabled'),true);
  await click('[data-action="picker-clear"]');
  await wd('/session/'+session+'/element/'+await element('#picker-search')+'/value','POST',{text:'Abuja'});
  assert.equal(await exec('return document.querySelector("[data-picker-point=abj-wuse]").disabled'),true);
  await shot('nearby-location-picker');
  const pickerMapState=await assertMapState('.picker-map-surface');
  console.log('MapLibre default picker result: '+pickerMapState);
  if(pickerMapState==='live'){
    assert.equal(await exec('return document.querySelectorAll(".picker-map-wrap .nearby-map-marker").length'),4);
    await waitFor(()=>exec(`const host=document.querySelector(".picker-map-wrap .interactive-map-host"), bounds=host.getBoundingClientRect(), controls=[...host.querySelectorAll(".maplibregl-ctrl-group,.maplibregl-ctrl-attrib")].map(e=>e.getBoundingClientRect());return [...host.querySelectorAll(".nearby-map-marker")].every(m=>{const r=m.getBoundingClientRect();return r.left>=bounds.left&&r.right<=bounds.right&&r.top>=bounds.top&&r.bottom<=bounds.bottom&&controls.every(c=>r.right<=c.left||r.left>=c.right||r.bottom<=c.top||r.top>=c.bottom);})`),'All picker pins are clear of map controls and attribution');
    await shot('nearby-maplibre-picker-before-selection');
    await waitFor(()=>exec(`const r=document.querySelector('.picker-map-wrap .nearby-map-marker[aria-label^="Jabi,"]').getBoundingClientRect(), host=document.querySelector(".picker-map-wrap .interactive-map-host").getBoundingClientRect();return r.width>24&&r.height>24&&r.x>=host.x&&r.right<=host.right&&r.y>=host.y&&r.bottom<=host.bottom`),'Jabi pin visibly within map');
    await click('.picker-map-wrap .nearby-map-marker[aria-label^="Jabi,"]');
    assert.equal(await exec('return document.querySelector("[data-picker-point=abj-jabi]").getAttribute("aria-pressed")'),'true');
    await shot('nearby-maplibre-default-picker');
  }
  await click('[data-picker-point="abj-jabi"]');
  await key('\uE00C');await waitFor(()=>active('[data-field="dropoffId"]'),'location picker cancelled and focus restored');
  assert.equal(await exec('return document.querySelector("input[name=dropoffId]").value'),'lag-ikeja');
  await chooseDestination('Garki','abj-garki','Within city');
  await declareParcel();
  await exec(`const c=document.createElement('canvas');c.width=80;c.height=80;c.getContext('2d').fillRect(0,0,80,80);c.toBlob(blob=>{const dt=new DataTransfer();dt.items.add(new File([blob],'test-parcel.jpg',{type:'image/jpeg'}));const e=document.getElementById('parcel-image');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));},'image/jpeg');`);
  await waitFor(()=>exec('return !!document.querySelector("#parcel-photo-preview img")&&!document.querySelector("#workspace").hasAttribute("aria-busy")'),'Parcel photo compressed and ready');
  await click('#route-form button[type=submit]');
  await assertHeading('Choose your delivery');
  assert.equal(await exec('return document.querySelectorAll(".steps [aria-current=step]").length'),1);
  await assertContrast(['.steps li:not(.current):not(.done)','.offer-note','.offer-meta span']);
  assert.equal(await exec('return document.querySelectorAll(".offer-card").length'),3);
  await shot('nearby-comparison');
  await click('[data-action="select-offer"]');
  await assertHeading('Review your shipment');await visible('Total sample amount');await visible('1.25 kg');await visible('Sealed carton of shirts');
  await exec('window.nearbyTestTimeOffset=16*60*1000');
  await click('[data-action="confirm"]');await assertHeading('Where are we sending it?');await visible('This sample quote expired');
  assert.equal(await exec('return document.querySelector("#quote-error").getAttribute("role")'),'alert');
  await declareParcel();await click('#route-form button[type=submit]');await click('[data-action="select-offer"]');
  await click('[data-action="confirm"]');await assertHeading('Track shipment');await visible('Wuse 2, Abuja');await visible('Garki Area 11, Abuja');
  await waitFor(()=>exec('return document.querySelector("#live-status").textContent.includes("Sample booking confirmed")'),'booking announced');
  assert.equal(await exec('return document.querySelectorAll(".timeline [aria-current=step]").length'),1);
  for(let i=0;i<3;i++)await click('[data-action="advance"]');
  await visible('Sample delivery complete');assert.equal(await exec('return document.querySelector(".tracking-estimate").textContent'), 'Delivered');await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'tracking message dismissed');await shot('nearby-tracking');
  await click('#desktop-nav [data-view="explore"]');
  await visible('All services');assert.equal(await exec('return document.querySelectorAll(".service-card").length'),12);
  for(const [id,plan] of Object.entries(servicePlans)){
    await click('[data-module="'+id+'"]');await visible('This service is not live.');
    assert.equal(await exec('return document.querySelectorAll(".plan-capabilities li").length'),plan.capabilities.length);
    assert.equal(await exec('return document.querySelectorAll(".plan-steps li").length'),plan.journey.length);
    assert.equal(await exec('return document.querySelectorAll(".plan-roles span").length'),plan.participants.length);
    assert.equal(await exec('return document.querySelector(".plan-heading .area-state").textContent.includes("Stage '+plan.stage+'")'),true);
    if(id==='market')await shot('nearby-market-concept');
    await key('\uE00C');await waitFor(()=>active('[data-module="'+id+'"]'),'module focus restoration');
  }
  await click('[data-module="market"]');await visible('This service is not live.');
  assert.equal(await computedRole('#detail-dialog'),'dialog');
  assert.equal(await computedLabel('#detail-dialog'),'Nearby Market');
  assert.equal(await active('.dialog-close'),true);
  await key('\uE00C');await waitFor(()=>active('[data-module="market"]'),'dialog Escape restores opener focus');
  await click('[data-module="market"]');await key('\uE004');assert.equal(await active('#detail-dialog .btn'),true);
  await click('[data-action="close-dialog"]');await waitFor(()=>active('[data-module="market"]'),'close restores opener focus');
  await click('#desktop-nav [data-view="account"]');await click('label.role-option:has(input[value="rider"])');await click('[data-action="switch-role"]');
  await visible('Rider workspace');
  assert.equal(await exec('return document.querySelectorAll(".role-metric").length'),3);
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'rider notice dismissed');
  await shot('nearby-rider-desktop');
  const rolesToTest=[
    ['rider','Rider workspace','JOB-3101','Accepted'],
    ['owner','Vehicle owner workspace','VEH-4101','Inspection recorded'],
    ['outlet','Space partner workspace','SPC-5101','In storage'],
    ['carrier','Carrier workspace','DSP-6101','Reviewed'],
    ['transport_partner','Transport partner workspace','TRN-7101','Manifest reviewed'],
    ['administrator','Administration workspace','REV-8101','Under review'],
    ['merchant','Merchant workspace','ORD-2041','Preparing']
  ];
  const assertNoOverflow=async label=>{
    const measurement=await exec(`return {viewport:innerWidth,document:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return e.getClientRects().length&&r.right>innerWidth+1&&getComputedStyle(e).position!=='absolute';}).slice(0,12).map(e=>({tag:e.tagName,classes:e.className?.baseVal||e.className,right:Math.round(e.getBoundingClientRect().right)}))}`);
    assert.ok(measurement.document<=measurement.viewport,label+' must not overflow: '+JSON.stringify(measurement));
  };
  const selectRole=async(role,nav='desktop')=>{await click('#'+nav+'-nav [data-view="account"]');await click('label.role-option:has(input[value="'+role+'"])');await click('[data-action="switch-role"]');};
  for(const [role,title,id,next] of rolesToTest){
    if(role!=='rider')await selectRole(role);
    await visible(title);await assertNoOverflow(title);
    assert.equal(await exec('return document.querySelectorAll(".role-metric").length'),3);
    assert.equal(await exec('const p=document.querySelector(".work-progress");return p.max>0&&p.value>=0&&p.value<=p.max'),true);
    assert.equal(await exec('return document.querySelectorAll(".role-metric[data-action=role-metric]").length'),3);
    assert.equal(await exec('return document.querySelectorAll(".area-card").length'),dashboardAreas[role].length);
    for(const a of dashboardAreas[role]){
      await click('[data-area="'+a.id+'"]');await visible(a.title);
      assert.equal(await computedLabel('#detail-dialog'),a.title);
      assert.equal(await exec('return document.querySelectorAll(".plan-steps li").length'),3);
      assert.equal(await exec('return !!document.querySelector("[data-action=plan-preview]")'),!!a.previewView);
      if(role==='merchant'&&a.id==='catalogue')await shot('nearby-merchant-catalogue-concept');
      if(a.previewView){await key('\uE00C');await waitFor(()=>active('[data-area="'+a.id+'"]'),'area focus restoration');}
      else await exerciseCapability(role,a);
    }
    await click('#desktop-nav [data-view="role-queue"]');
    await click('[data-work-filter="new"]');
    assert.equal(await active('[data-work-filter="new"]'),true);
    await waitFor(()=>exec('return document.querySelector("#live-status").textContent.includes("1 sample record")'),'role results announced');
    assert.equal(await exec('return document.querySelectorAll(".role-record").length'),1);
    await click('[data-work-record="'+id+'"]');await assertHeading('Workflow progress');
    assert.equal(await exec('return document.querySelectorAll(".role-timeline [aria-current=step]").length'),1);
    await click('[data-action="role-back"]');
    assert.equal(await active('[data-work-record="'+id+'"]'),true,'Back restores record focus');
    assert.equal(await exec(`return document.querySelector('[data-work-filter="new"]').getAttribute('aria-pressed')`),'true');
    await click('[data-work-record="'+id+'"]');await visible('Workflow progress');
    await click('[data-action="role-advance"]');
    assert.equal(await active('[data-action="role-advance"]'),true);
    assert.equal(await exec('return document.querySelector(".role-heading .role-state").textContent.trim()'),next);
    for(let j=0;j<4&&await exec(`return !!document.querySelector('[data-action="role-advance"]')`);j++)await click('[data-action="role-advance"]');
    await visible('Workflow complete');
    await assertNoOverflow(title+' detail');
    await click('[data-view="role-queue"]');
    await click('[data-work-filter="complete"]');
    assert.equal(await exec(`return !!document.querySelector('[data-work-record="${id}"]')`),true);
    const search=await element('#role-search-form input');
    await wd('/session/'+session+'/element/'+search+'/value','POST',{text:'no-record-999'});
    await click('#role-search-form button');await visible('No matching sample records');
    assert.equal(await active('#role-search-form input'),true);
    await waitFor(()=>exec('return document.querySelector("#live-status").textContent.includes("0 sample records")'),'empty search results announced');
    await click('[data-action="role-clear"]');
    await click('#desktop-nav [data-view="home"]');await visible(title);
    if(role==='administrator'){
      await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'admin notice dismissed');await shot('nearby-admin-desktop');
      await click('#desktop-nav [data-view="explore"]');await visible('Module registry');
      assert.equal(await exec('return document.querySelectorAll(".service-card").length'),12);
    }
    if(role==='merchant'){await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'merchant notice dismissed');await shot('nearby-merchant-desktop');}
  }
  // Tablet icon-only rail preserves a computed accessible name.
  await wd('/session/'+session+'/window/rect','POST',{width:820,height:980});
  assert.equal(await computedLabel('#desktop-nav [data-view="role-queue"]'),'Orders');
  assert.match(await computedLabel('.sidebar-bottom [data-nav="account"]'),/Account options/);
  await assertNoOverflow('Tablet merchant');await shot('nearby-merchant-tablet');
  // Change viewport using the W3C WebDriver window rect endpoint; page is responsive.
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await selectRole('rider','mobile');await visible('Rider workspace');await assertNoOverflow('Mobile rider');
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile rider notice dismissed');await shot('nearby-rider-mobile');
  await click('#mobile-nav [data-view="role-queue"]');await click('[data-work-record="JOB-3101"]');await visible('Workflow progress');await assertNoOverflow('Mobile role detail');
  await shot('nearby-rider-detail-mobile');
  await selectRole('administrator','mobile');await visible('Administration workspace');await assertNoOverflow('Mobile admin');
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile admin notice dismissed');await shot('nearby-admin-mobile');
  await selectRole('customer','mobile');
  await assertHeading('Good to see you.');
  assert.match(await computedLabel('#workspace-switch'),/Customer/);
  assert.equal(await computedLabel('#mobile-nav [data-view="send"]'),'Send parcel');
  await assertTouchTargets();
  await assertContrast(['#mobile-nav .mobile-link:not(.active)','#mobile-nav .mobile-link.active','.quick-foot']);
  // Narrow viewport, including customer booking and partner screens.
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});
  assert.ok(await exec('return innerWidth<=340'),'Narrow viewport really applied');
  await assertNoOverflow('320px customer home');await assertTouchTargets();
  assert.equal(await exec('const n=document.querySelector("#mobile-nav"),s=getComputedStyle(n);return parseFloat(s.borderRadius)>=25&&s.backdropFilter.includes("blur")'),true,'Supported Chrome renders frosted mobile dock');
  assert.ok(await exec('return [...document.querySelectorAll("#mobile-nav button")].every(b=>b.getBoundingClientRect().height>=44)'), 'Mobile navigation has 44px+ tap height');
  assert.equal(await exec('const a=document.querySelector(".route-form-fields").getBoundingClientRect(),b=document.querySelector(".quick-card .route-map-card").getBoundingClientRect();return a.bottom<=b.top'),true,'Mobile booking controls precede the map');
  assert.equal(await exec('const r=document.querySelector("#mobile-nav").getBoundingClientRect();return r.left>0&&r.right<innerWidth&&r.bottom<innerHeight'),true,'Mobile navigation floats inside safe viewport');
  await click('#workspace-switch');await assertNoOverflow('320px workspace switch dialog');await assertTouchTargets();await shot('nearby-glass-workspace-switch');assert.equal(await exec('const d=document.querySelector("#detail-dialog");return d.scrollWidth<=d.clientWidth'),true,'Workspace sheet has no horizontal overflow');assert.equal(await exec('const a=document.querySelector(".workspace-switch-actions").getBoundingClientRect();return a.bottom<=document.documentElement.clientHeight'),true,'Workspace sheet confirmation remains visible');const sheet=await exec('const d=document.querySelector("#detail-dialog").getBoundingClientRect(),root=document.documentElement;return {left:d.left,right:d.right,bottom:d.bottom,width:d.width,layoutWidth:root.clientWidth,layoutHeight:root.clientHeight,innerWidth,innerHeight}');assert.ok(Math.abs(sheet.left)<=2&&sheet.right>=sheet.layoutWidth-2&&sheet.bottom>=sheet.layoutHeight-2,'Mobile modal is a full-width bottom sheet: '+JSON.stringify(sheet));await key('\uE00C');await waitFor(()=>active('#workspace-switch'),'compact workspace switch focus restored');
  assert.ok(await exec('return Math.abs(document.querySelector(".home-grid .hero").getBoundingClientRect().width-document.querySelector(".home-grid .quick-card").getBoundingClientRect().width)<1'),'Mobile home cards fill equal width');
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'compact home notice dismissed');await shot('nearby-compact-home');
  await click('#mobile-nav [data-view="send"]');await assertNoOverflow('320px booking form');await assertTouchTargets();
  await click('[data-field="pickupId"]');await assertNoOverflow('320px location picker');assert.equal(await exec('const d=document.querySelector("#detail-dialog");return d.scrollWidth<=d.clientWidth'),true,'Address sheet has no horizontal overflow');await shot('nearby-compact-location-picker');await key('\uE00C');await waitFor(()=>active('[data-field="pickupId"]'),'mobile picker focus restored');
  await declareParcel();await click('#route-form button[type=submit]');await assertNoOverflow('320px comparison');
  await click('[data-action="select-offer"]');await assertNoOverflow('320px review');
  await click('#mobile-nav [data-view="activity"]');await assertNoOverflow('320px activity');
  await selectRole('administrator','mobile');await assertNoOverflow('320px administration home');
  await click('[data-area="finance"]');await visible('Finance & access controls');await assertNoOverflow('320px concept dialog');
  assert.equal(await exec('return document.querySelector("#detail-dialog").scrollWidth<=document.querySelector("#detail-dialog").clientWidth'),true);
  await assertTouchTargets();await shot('nearby-compact-finance-concept');
  await click('[data-action="cap-open"]');await assertHeading('Finance & access controls');await assertNoOverflow('320px capability list');await assertTouchTargets();
  await shot('nearby-compact-finance-records');
  await click('[data-cap-record]');await visible('Illustrative reconciliation');await assertNoOverflow('320px capability detail');await shot('nearby-compact-finance-detail');
  await click('[data-action="cap-review"]');await assertNoOverflow('320px capability confirmation');await click('[data-action="cap-confirm"]');await visible('Review complete');
  await click('[data-action="cap-list-back"]');await click('[data-action="cap-home"]');assert.equal(await active('[data-area="finance"]'),true);

  await click('[data-area="partners"]');await click('[data-action="plan-preview"]');await assertHeading('Reviews');
  await click('#mobile-nav [data-view="home"]');
  await click('#mobile-nav [data-view="role-queue"]');await assertNoOverflow('320px review queue');await assertTouchTargets();await shot('nearby-compact-admin-queue');
  await click('[data-work-record="REV-8101"]');await assertNoOverflow('320px detail');
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await selectRole('customer','mobile');await visible('Good to see you.');
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true,'Mobile viewport must not overflow');
  assert.equal(await exec('return getComputedStyle(document.querySelector("#mobile-nav")).display !== "none"'),true);
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile message dismissed');await shot('nearby-mobile');
  await exec('document.querySelector(".quick-card").scrollIntoView({block:"start",behavior:"instant"})');await shot('nearby-glass-v3-mobile-booking');
  await click('#mobile-nav [data-view="account"]');
  await click('[data-entry="exit"]');
  await visible('Your world.');
  await shot('nearby-welcome-mobile');
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true,'Mobile entry must not overflow');
  await click('[data-entry="intro"]');await visible('Make Nearby');
  await click('label.entry-role:has(input[value="merchant"])');
  await click('[data-entry="register"]');await visible('ada@example.com');
  await click('[data-entry="verify"]');await visible('246810');
  const typeCode=async code=>wd('/session/'+session+'/element/'+await element('#demo-code')+'/value','POST',{text:code});
  await typeCode('123456');await click('#demo-code-form button[type=submit]');await visible('That is not the sample code');
  assert.equal(await active('#demo-code'),true);
  assert.equal(await exec('return document.querySelector("#demo-code").getAttribute("aria-invalid")'),'true');
  assert.match(await exec('return document.querySelector("#demo-code").getAttribute("aria-describedby")'),/demo-code-error/);
  await typeCode('246810');await click('#demo-code-form button[type=submit]');
  await visible('Merchant workspace');
  await assertNoOverflow('Mobile merchant');await shot('nearby-merchant-mobile');
  await click('#mobile-nav [data-view="send"]');await visible('Where are we sending it?');
  await click('#mobile-nav [data-view="role-queue"]');await visible('Orders');await assertNoOverflow('Mobile orders');
  assert.equal(await exec('return document.querySelector("#header-role").textContent'),'Merchant');
  await click('#mobile-nav [data-view="account"]');await visible('Ada · Demo account');await shot('nearby-account-mobile');
  await click('[data-entry="exit"]');await visible('Your world.');
  await click('[data-entry="guest"]');
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});
  // Validate all seven operational role home screens at compact phone width.
  for(const [role,title] of rolesToTest){
    await selectRole(role,'mobile');await visible(title);await assertNoOverflow('Glass V3 phone '+role);await assertTouchTargets();
    assert.equal(await exec('return document.querySelectorAll(".role-metric").length'),3);
    assert.ok(await exec('return [...document.querySelectorAll(".role-metric")].every(b=>b.getBoundingClientRect().height>=44)'));
    await click('#mobile-nav [data-view="role-queue"]');await assertNoOverflow('Glass V3 phone queue '+role);
  }
  // The second mode uses the actual HTTP server, not a browser-only substitute.
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await wd('/session/'+session+'/url','POST',{url:base+'/platform-v1.html?mode=server'});
  await visible('Platform v1 · API demo');
  assert.equal(await exec('return document.body.dataset.platformVersion'),'platform-v1');
  await click('[data-entry="guest"]');await visible('Good to see you.');
  await click('#mobile-nav [data-view="send"]');await assertHeading('Where are we sending it?');
  await declareParcel();await click('#route-form button[type=submit]');await assertHeading('Choose your delivery');
  await click('[data-action="select-offer"]');await assertHeading('Review your shipment');
  await click('[data-action="confirm"]');await assertHeading('Track shipment');
  await visible('Wuse 2, Abuja');await visible('Garki Area 11, Abuja');
  await assertNoOverflow('390px API tracking');
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});
  await assertNoOverflow('320px API tracking');
  await assertTouchTargets();
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  const cookies=await wd('/session/'+session+'/cookie');
  const cookie=cookies.find(c=>c.name==='nearby_demo');
  assert.ok(cookie?.httpOnly,'connected demo receives HTTP-only session cookie');
  const remoteList=async()=>await (await fetch(base+'/api/v1/bookings',{headers:{Cookie:cookie.name+'='+cookie.value}})).json();
  const records=await remoteList();assert.equal(records.length,1);assert.equal(records[0].route.type,'local');assert.equal(records[0].route.parcelDetails.weightKg,1.25);assert.equal(records[0].route.parcelDetails.description,'Sealed carton of shirts');
  for(let i=0;i<3;i++){
    await click('[data-action="advance"]');
    const expected=['picked_up','in_transit','delivered'][i];
    await waitFor(async()=> (await remoteList())[0].status===expected&&await exec('return !document.querySelector("#workspace").hasAttribute("aria-busy")'),'API tracking '+expected);
  }
  await visible('Sample delivery complete');await shot('nearby-connected-tracking');
  await click('#mobile-nav [data-view="account"]');await visible('API-connected logistics demo');
  await selectRole('rider','mobile');await visible('Rider workspace');
  assert.equal((await fetch(base+'/api/v1/bookings',{headers:{Cookie:cookie.name+'='+cookie.value}})).status,401,'role switch invalidates old session');
  console.log('Connected pilot: real cookie-scoped API quote, booking, tracking and workspace isolation passed.');
  // Independent test portals use server-issued codes, not arbitrary in-app role switching.
  await wd('/session/'+session+'/url','POST',{url:base+'/role-pilot-v1.html?mode=pilot'});
  await visible('Choose your');assert.equal(await exec('return document.querySelectorAll("[data-pilot-portal]").length'),8);
  await assertNoOverflow('390px role portals');
  await shot('nearby-role-portals');
  const portalLogin=async(role,title)=>{
    await wd('/session/'+session+'/url','POST',{url:base+'/role-pilot-v1.html?mode=pilot&portal='+role});
    await visible('Tester access code');
    await wd('/session/'+session+'/element/'+await element('#pilot-code')+'/value','POST',{text:pilotAccounts[role]});
    await click('#pilot-login-form button[type=submit]');await visible(title);
    assert.equal(await exec('return document.querySelector("#workspace-switch").disabled'),true);
  };
  await portalLogin('customer','Good to see you.');
  await click('#mobile-nav [data-view="send"]');await declareParcel();await click('#route-form button[type=submit]');await assertHeading('Choose your delivery');
  await click('[data-action="select-offer"]');await assertHeading('Review your shipment');
  await click('[data-action="confirm"]');await assertHeading('Track shipment');
  const trackingRef=(await exec('return document.querySelector(".page-heading p").textContent')).split(' · ')[0];
  assert.equal(await exec('return !!document.querySelector("[data-action=advance]")'),false);
  await portalLogin('rider','Connected shipments');await visible(trackingRef);await assertNoOverflow('390px rider handoff');
  await click('[data-action="pilot-handoff"]');await visible('Parcel collected');
  await waitFor(()=>exec('return !document.querySelector("#workspace").hasAttribute("aria-busy")'),'rider handoff returned');
  await shot('nearby-role-pilot-rider');
  await portalLogin('outlet','Connected shipments');await visible(trackingRef);
  await click('[data-action="pilot-handoff"]');await visible('In transit');
  await waitFor(()=>exec('return !document.querySelector("#workspace").hasAttribute("aria-busy")'),'hub handoff returned');
  await portalLogin('rider','Connected shipments');await click('[data-action="pilot-handoff"]');await visible('Delivered');
  await waitFor(()=>exec('return !document.querySelector("#workspace").hasAttribute("aria-busy")'),'delivery handoff returned');
  await portalLogin('customer','Good to see you.');await click('#mobile-nav [data-view="activity"]');await click('[data-booking]');
  await assertHeading('Track shipment');await visible('Delivered');
  assert.equal(await exec('return document.querySelector(".tracking-estimate").textContent'),'Delivered');
  await visible(trackingRef);await assertNoOverflow('390px role pilot customer tracking');await shot('nearby-role-pilot-delivered');
  await wd('/session/'+session+'/url','POST',{url:base+'/role-pilot-v1.html?mode=database&portal=rider'});
  await visible('Secure account access is unavailable.');
  assert.equal(await exec('return !!document.querySelector("#pilot-login-form")'),false,'unconfigured host must not collect credentials');
  await assertNoOverflow('390px unavailable database pilot');
  // Exercise the new database-mode DOM with isolated synthetic upstream
  // responses. Real authorization, custody and persistence run independently
  // in the PostgreSQL and Supabase integration workflows.
  const operationsRoles=['customer','merchant','rider','owner','outlet','carrier','transport_partner','administrator'];
  const departmentLayouts=['sender','fulfilment','dispatch','fleet','custody','coordination','linehaul','oversight'];
  const operationHeadings=['Sender desk','Fulfilment desk','Dispatch board','Fleet readiness','Hub custody desk','Carrier assignment','Linehaul manifests','Operations oversight'];
  const fixtureId='20000000-0000-4000-8000-000000000099', fixtureRef='PILOT-MOBILE-FIXTURE';
  const operationFixtures=Object.fromEntries(operationsRoles.map(role=>{
    const custody=role==='rider'||role==='outlet';
    const status=role==='outlet'?'picked_up':role==='administrator'?'delivered':role==='transport_partner'?'in_transit':'booked';
    const step=role==='transport_partner'?1:0,maxStep=role==='transport_partner'?2:1;
    return [role,{id:fixtureId,tracking:fixtureRef,route:{origin:'Abuja',destination:'Lagos',type:'interstate',parcelType:'small'},status,
      tasks:custody?[{role:'owner',step:1,maxStep:1}]:[{role,step,maxStep}],ownTask:custody?null:{role,step,maxStep,actionAllowed:true},handoffAllowed:custody,events:[]}];
  }));
  let enhanced=false,fixtureFleet=[],fixturePresence=null,fixtureCases=[],recipientQuote=null,recipientBooking=null;
  const enhancedNotices=Object.fromEntries(operationsRoles.map(role=>[role,[{id:1,bookingId:fixtureId,tracking:fixtureRef,kind:'booked',role:'customer',at:'2026-12-23T12:00:00Z',read:false}]]));
  const response=(data,status=200)=>new Response(data===null?null:JSON.stringify(data),{status});
  const fixtureUpstream=async(url,options)=>{
    const payload=JSON.parse(options.body),role=payload.p_role;
    if(url.endsWith('_point_directory')){assert.equal(options.headers.Authorization,undefined);return response({items:[{id:fixtureId,label:'Synthetic directory point',kind:'point',businessAddress:'Synthetic business road',hours:'Test hours',areaId:'abj-wuse',maxKg:5}],bookingEnabled:false,pilotOnly:true});}
    if(url.endsWith('_receiver_status')){
      assert.equal(options.headers.Authorization,undefined);assert.equal(payload.p_token,'a'.repeat(64));return response({status:'in_transit',updatedAt:'2026-12-26T12:00:00Z',checkpoints:[{kind:'origin_received',at:'2026-12-26T11:00:00Z'}]});
    }
    if(url.endsWith('_guest_estimate')){
      assert.equal(options.headers.Authorization,undefined);assert.deepEqual(payload,{p_pickup_id:'abj-wuse',p_dropoff_id:'lag-ikeja',p_parcel_type:'small',p_weight_kg:2});
      return response({type:'interstate',distanceKm:500,minMinor:1000000,maxMinor:1500000,managed:true,pilotOnly:true,options:[{amountMinor:1000000,charges:{pickup:200000,originHub:100000,linehaul:600000,platform:100000}},{amountMinor:1500000,charges:{base:500000,route:800000,parcel:200000}}]});
    }
    if(url.endsWith('_request_provider_access')){assert.equal(options.headers.Authorization,undefined);assert.deepEqual(payload,{p_role:'rider',p_email:'walker@example.invalid',p_consent:true,p_track:'walk'});return response({accepted:true});}
    if(url.endsWith('_request_access')){
      assert.equal(options.headers.Authorization,undefined);assert.ok(['merchant','customer'].includes(role));assert.equal(payload.p_email,role+'@example.invalid');assert.equal(payload.p_consent,true);return response({accepted:true});
    }
    if(url.includes('/auth/v1/token')){
      const account=payload.email.split('@')[0];
      return operationsRoles.includes(account)&&payload.password==='mobile-fixture-only'?response({access_token:'fixture.'+account+'.signature',expires_in:3600}):response({message:'invalid'},400);
    }
    if(url.includes('/auth/v1/logout'))return response(null,204);
    if(options.headers.Authorization!=='Bearer fixture.'+role+'.signature'||!operationsRoles.includes(role))return response({message:'forbidden'},403);
    if(url.endsWith('_access'))return response({role,mode:'database_pilot'});
    if(url.endsWith('_workforce_review_list')){assert.ok(['administrator','rider','owner','outlet'].includes(role));return response({items:[{userId:fixtureId,role:role==='administrator'?'rider':role,revision:0,outcome:'pending',email:role==='administrator'?'fixture@example.invalid':null,verified:false}],enforced:false,pilotOnly:true});}
    if(url.endsWith('_point_manage')){assert.ok(['administrator','outlet'].includes(role));return response({items:[],pilotOnly:true});}
    if(url.endsWith('_walking_preflight')){assert.equal(role,'administrator');return response({distanceKm:1.56,maxKm:2,maxKg:3,withinLimits:true,eligibleRiders:1,capacityReserved:false,bookingEnabled:false,pilotOnly:true});}
    if(url.endsWith('_receiver_share')){assert.equal(role,'customer');return response(payload.p_action==='create'?{token:'a'.repeat(64),expiresAt:'2026-12-29T12:00:00Z'}:{revoked:true});}

    if(url.endsWith('_price_preview'))return response({type:'local',distanceKm:5,offers:[],managed:false});
    if(url.endsWith('_quote_details')&&role==='customer'){
      assert.equal(payload.p_recipient,undefined);
      const points=buildSampleRoute(payload.p_pickup_id,payload.p_dropoff_id);
      const route={...points,origin:points.pickup.city,destination:points.dropoff.city,parcelType:payload.p_parcel_type,parcelDetails:payload.p_details};
      recipientQuote={id:'20000000-0000-4000-8000-000000000096',route,offers:[{providerId:'20000000-0000-4000-8000-000000000095',provider:'Fixture courier',service:'Standard',icon:'truck',estimate:'1 day',amount:{minor:240000,currency:'NGN'},breakdown:{base:180000,route:0,parcel:60000}}]};
      return response(recipientQuote);
    }
    if(url.endsWith('_book_recipient')&&role==='customer'){
      assert.equal(payload.p_recipient.name,'Synthetic Receiver');assert.equal(payload.p_recipient.phone,'+2348000000000');assert.equal(payload.p_recipient.address,'Synthetic test destination');
      recipientBooking={id:fixtureId,tracking:fixtureRef,route:recipientQuote.route,offer:recipientQuote.offers[0],status:'booked',events:[],createdAt:'2026-12-23T12:00:00Z',mode:'database_pilot'};
      return response(recipientBooking);
    }
    if(url.endsWith('_journey_settings'))return response({revision:0,rules:null,pilotOnly:true});
    if(url.endsWith('_journey_earnings'))return response([]);
    if(url.endsWith('_freight'))return response({pilotOnly:true,payable:false,rates:[],requests:[],partners:[]});
    if(url.endsWith('_marketplace'))return response({pilotOnly:true,partners:[],hybrid:role==='administrator'?{revision:0,directEnabled:false,maxKm:20,maxKg:5}:null});
    if(url.endsWith('_merchant_batches')||url.endsWith('_returns'))return response([]);
    if(url.endsWith('_launch_readiness'))return response({pilotOnly:true,tariffRevision:0,poolEnabled:false,rosterMembers:0,onDutyRiders:0,availableVehicles:1,networkEnabled:true,connectedEnabled:true,syncEnabled:true,readinessEnabled:true,roadBudgetEnabled:false,benchmarkKg:5,regions:[{region:'FCT',areas:5,riders:0,owners:0,hubs:0,eligible:false}]});
    if(url.endsWith('_recipient'))return response({recipient:payload.p_booking_id===fixtureId?{name:'Synthetic Receiver',phone:'+2348000000000',alternatePhone:'',address:'Synthetic test destination',instructions:''}:null});
    if(url.endsWith('_list'))return response(role==='customer'&&recipientBooking?[recipientBooking]:[]);
    if(url.endsWith('_operations'))return response({enabled:true,items:[operationFixtures[role]]});
    const record=operationFixtures[role];
    if(url.endsWith('_road_attempt')){
      if(!enhanced||payload.p_booking_id!==fixtureId)return response({message:'not_found'},404);
      const stops=record.route.stops;
      if(!stops)return response({message:'routing_stops'},400);
      return response(Object.fromEntries(['pickup','dropoff'].map(k=>[k,{lng:stops[k].lng,lat:stops[k].lat}])));
    }
    if(url.endsWith('_network')){
      if(!enhanced)return response({message:'not_found'},404);
      return response({enabled:true,networkEnabled:true,readinessEnabled:true,supportCases:role==='administrator'||role==='customer'?fixtureCases:[],items:[record],shipments:role==='customer'&&recipientBooking?[recipientBooking]:[],fleet:['owner','carrier','administrator'].includes(role)?fixtureFleet:[],presence:fixturePresence,notifications:enhancedNotices[role]});
    }
    if(url.endsWith('_network_action')&&enhanced){
      const {p_action:action,p_data:data}=payload,n=record.network;
      if(action==='register_vehicle')fixtureFleet.push({id:'20000000-0000-4000-8000-000000000097',...data,available:false,reservedKg:0,readiness:'pending'});
      else if(action==='vehicle_availability')fixtureFleet[0].available=data.available;
      else if(action==='vehicle_readiness'){fixtureFleet[0].readiness=data.state;fixtureFleet[0].available=false;fixtureFleet[0].checkedAt='2026-12-23T12:00:00Z';}
      else if(action==='support_open')fixtureCases.push({id:data.caseId,bookingId:fixtureId,tracking:fixtureRef,reporterRole:role,category:data.category,description:data.description,status:'open',updatedAt:'2026-12-23T12:00:00Z'});
      else if(action==='support_update'){const c=fixtureCases.find(x=>x.id===data.caseId);c.status=data.status;c.response=data.response;}
      else if(action==='rider_availability')fixturePresence={...data,updatedAt:'2026-12-23T12:00:00Z'};
      else if(action==='allocate'){n.allocated=true;n.vehicle={label:fixtureFleet[0]?.label||'Test van',kind:'van',capacityKg:25};}
      else if(action==='hub_receive'){if(data.tracking!==fixtureRef)return response({message:'invalid_scan'},400);n.hubReceivedAt='2026-12-23T12:00:00Z';record.status='in_transit';record.handoffAllowed=false;}
      else if(action==='hub_release')n.hubReleasedAt='2026-12-23T12:00:00Z';
      else if(action==='deliver'){if(data.pin!=='123456')return response({ok:true,accepted:false,remaining:4});record.status='delivered';record.handoffAllowed=false;n.proofVerifiedAt='2026-12-23T12:00:00Z';return response({ok:true,accepted:true});}
      else if(action==='settle')n.settledAt='2026-12-23T12:00:00Z';
      else if(action==='read_notifications')enhancedNotices[role].forEach(x=>{if(data.ids.includes(x.id))x.read=true;});
      else if(action==='location')n.location={...data,at:'2026-12-23T12:00:00Z'};
      else if(action==='stop_location')n.location=null;
      return response({ok:true});
    }
    if(url.endsWith('_operation_advance')){
      if(payload.p_booking_id!==fixtureId||payload.p_expected_step!==record.ownTask?.step)return response({message:'operation_conflict'},409);
      record.ownTask.step++;record.ownTask.actionAllowed=false;record.tasks[0].step++;
      record.events.push({role,step:record.ownTask.step,at:'2026-12-23T12:00:00Z'});
      return response(record);
    }
    if(url.endsWith('_advance')){
      if(payload.p_booking_id!==fixtureId||payload.p_expected_status!==record.status)return response({message:'tracking_conflict'},409);
      record.status=role==='outlet'?'in_transit':'picked_up';record.handoffAllowed=false;
      return response(record);
    }
    return response({message:'not_found'},404);
  };
  connectedUiServer=makeServer({supabaseConfig:{url:'http://127.0.0.1:54321',publishableKey:'sb_publishable_browser_fixture'},supabaseFetch:fixtureUpstream,roadRouting:async stops=>{assert.equal(stops.pickup.address,undefined);return {provider:'OSRM',distanceMeters:5801,durationSeconds:640,estimated:true,trafficAware:false};}});
  connectedUiServer.listen(0,'127.0.0.1');
  const connectedBase=await once(connectedUiServer,'listening').then(()=> 'http://127.0.0.1:'+connectedUiServer.address().port);
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await wd('/session/'+session+'/window/rect','POST',{width:1440,height:1000});
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/?mode=database'});
  await visible('From here.');
  assert.equal(await exec('return document.querySelectorAll("[data-pilot-portal]").length'),0,'homepage is not the directory');
  assert.equal(await exec('return [...document.querySelectorAll(".logistics-site a")].some(a=>new URL(a.href).hash)'),false,'homepage links navigate to independent pages');
  await assertNoOverflow('1440px logistics homepage');await shot('nearby-landing-desktop');
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await assertNoOverflow('390px logistics homepage');await shot('nearby-landing-mobile');
  await click('[data-public-mode="air"]');await visible('Domestic air freight');
  assert.equal(await exec('return document.querySelector("[data-public-mode=air]").getAttribute("aria-pressed")'),'true');
  await click('[data-public-mode="international"]');await visible('Cross-border freight');
  assert.equal(await exec('return new URL(document.querySelector(".service-detail-link").href).pathname'),'/portal/customer/sign-in');
  await click('[data-public-mode="road"]');await visible('Local & interstate');
  await assertNoOverflow('390px service explorer');
  assert.equal(await exec('return document.querySelector(".logistics-header .logistics-nav-button").textContent.trim().startsWith("Choose workspace")'),true);
  assert.equal(await exec('return new URL(document.querySelector(".logistics-hero .logistics-cta").href).pathname'),'/estimate');
  assert.equal(await exec('return new URL(document.querySelector(".customer-signup").href).pathname'),'/portal/customer/sign-in');
  assert.equal(await exec('return document.querySelectorAll(".logistics-hero a[href*=workspaces]").length'),0);
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});await assertNoOverflow('320px customer homepage');
  await click('.logistics-header .logistics-nav-button');await visible('Choose your workspace.');
  assert.equal(await exec('return location.pathname'),'/workspaces');
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/?mode=database'});await visible('From here.');
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await click('.logistics-journey a');await visible('Every handoff.');
  assert.equal(await exec('return location.pathname'),'/network');
  await assertNoOverflow('390px network overview');await shot('nearby-network-overview');
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/points?mode=database'});
  await visible('Nearby Points');await visible('Neighbourhood Point');await assertNoOverflow('390px Nearby Points');
  assert.equal(await exec('return document.querySelectorAll("[data-provider-programme]").length'),3);
  await click('[data-action="point-directory"]');await visible('Synthetic directory point');await visible('service not activated');await assertNoOverflow('390px verified directory');
  await click('.network-intro .logistics-cta');await visible('Earn with');await visible('Mobile dispatcher');
  await assertNoOverflow('390px provider programmes');
  await click('[data-provider-programme="walk"]');await visible('Get started.');
  await waitFor(()=>exec('return document.querySelector("#provider-programme")?.value==="walk"'),'walking programme selected');
  await wd('/session/'+session+'/element/'+await element('#onboarding-email')+'/value','POST',{text:'walker@example.invalid'});
  await click('#onboarding-request-form input[type=checkbox]');await click('#onboarding-request-form button[type=submit]');await visible('Request received.');
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/network?mode=database'});await visible('Every handoff.');
  await click('.network-intro .logistics-cta');await visible('Choose your workspace.');
  assert.equal(await exec('return location.pathname'),'/workspaces');
  assert.equal(await exec('return !!document.querySelector(".logistics-hero")'),false);
  const portalLinks=await exec('return [...document.querySelectorAll("[data-pilot-portal]")].map(a=>new URL(a.href).pathname)');
  assert.deepEqual(portalLinks,operationsRoles.map(r=>portalPath(r)));
  await assertNoOverflow('390px workspace directory');await shot('nearby-workspace-directory');
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});await assertNoOverflow('320px workspace directory');
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await click('[data-pilot-portal="rider"]');await visible('Welcome back.');
  await waitFor(()=>exec('return !!document.querySelector("#pilot-code")'),'rider login ready');
  assert.equal(await exec('return document.querySelector("#portal-switch").value'),'rider');
  await assertNoOverflow('390px rider sign in');await shot('nearby-landing-rider');
  await click('[data-entry-password]');assert.equal(await exec('return document.querySelector("#pilot-code").type'),'text');
  await click('[data-entry-password]');assert.equal(await exec('return document.querySelector("#pilot-code").type'),'password');
  await exec('const s=document.querySelector("#portal-switch");s.value="merchant";s.dispatchEvent(new Event("change",{bubbles:true}))');
  await waitFor(()=>exec('return location.pathname==="/portal/merchant/sign-in" && !!document.querySelector("#pilot-code")'),'merchant workspace');
  await click('.auth-tabs a[href*="/sign-up"]');await visible('Get started.');
  assert.equal(await exec('return location.pathname'),'/portal/merchant/sign-up');
  await waitFor(()=>exec('return !!document.querySelector("#onboarding-request-form")'),'invitation form ready');
  assert.equal(await exec('return !!document.querySelector("input[type=password]")'),false);
  await wd('/session/'+session+'/element/'+await element('#onboarding-email')+'/value','POST',{text:'merchant@example.invalid'});
  await click('#onboarding-request-form input[type=checkbox]');
  await assertNoOverflow('390px signup');await shot('nearby-landing-signup');
  await click('#onboarding-request-form button[type=submit]');await visible('Request received.');
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/portal/administrator/sign-up?mode=database'});
  await visible('Administrator access is assigned privately.');
  assert.equal(await exec('return !!document.querySelector("#onboarding-request-form")'),false);
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/portal/administrator/dashboard?mode=database'});
  await waitFor(()=>exec('return location.pathname==="/portal/administrator/sign-in" && !!document.querySelector("#pilot-code")'),'unauthenticated dashboard redirects to its sign-in');
  console.log('Portal landing: eight deep links, desktop/mobile layout, role switching, password visibility, invitation request and admin restriction passed.');
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/estimate?mode=database'});
  await waitFor(()=>exec('return !!document.querySelector("#guest-estimate-form button[type=submit]:enabled")'),'guest estimate ready');
  await exec(`for(const [id,value] of [['guest-pickup','abj-wuse'],['guest-dropoff','lag-ikeja'],['guest-size','small'],['guest-weight','2']]){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);
  await click('#guest-estimate-form button[type=submit]');await visible('₦10,000');await visible('₦15,000');await visible('Origin hub handling');await visible('Nearby service fee');
  await assertNoOverflow('390px guest estimate');await shot('nearby-guest-estimate');
  await click('[data-action=guest-continue]');await visible('What are you sending?');
  assert.equal(await exec('return !!document.querySelector("#pilot-email")'),false);
  await exec(`document.querySelector('#parcel-description').value='Synthetic guest parcel';document.querySelector('#parcel-handling').value='keep_dry';`);
  await assertNoOverflow('390px guest parcel');await shot('nearby-guest-parcel');
  await click('#guest-parcel-form button[type=submit]');await visible('Who is receiving it?');
  await exec(`for(const [id,value] of [['recipient-name','Guest Receiver'],['recipient-phone','08000000000'],['recipient-address','Synthetic guest address']])document.getElementById(id).value=value;`);
  await click('#guest-recipient-form button[type=submit]');await visible('Review your delivery');
  await visible('Guest Receiver');await visible('Synthetic guest parcel');
  await assertNoOverflow('390px guest review');await shot('nearby-guest-review');
  await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});await assertNoOverflow('320px guest review');
  await click('[data-action=guest-back]');await visible('Who is receiving it?');assert.equal(await exec('return document.querySelector("#recipient-name").value'),'Guest Receiver');
  await click('#guest-recipient-form button[type=submit]');
  await click('[data-action=guest-auth-signup]');await visible('Request a customer account');
  await exec(`document.querySelector('#guest-email').value='customer@example.invalid'`);
  await click('#guest-invite-form input[type=checkbox]');await click('#guest-invite-form button[type=submit]');await visible('Request received.');
  assert.equal(await exec('return location.pathname'),'/estimate');
  await click('[data-action=guest-auth-signin]');await visible('Continue with your account');
  assert.equal(await exec('return JSON.stringify(sessionStorage).includes("Guest Receiver") || JSON.stringify(localStorage).includes("Guest Receiver")'),false);
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await exec(`document.querySelector('#pilot-email').value='customer@example.invalid';document.querySelector('#pilot-code').value='wrong-password';`);
  await click('#guest-login-form button[type=submit]');await waitFor(()=>exec('return !!document.querySelector("#guest-checkout-error")?.textContent'),'Invalid login stays in guest checkout');
  await visible('Guest Receiver');
  await exec(`document.querySelector('#pilot-code').value='mobile-fixture-only';`);
  await click('#guest-login-form button[type=submit]');await visible('Choose your delivery');
  assert.equal(await exec('return location.pathname'),'/portal/customer/dashboard');
  await click('[data-action=select-offer]');await visible('Review your shipment');
  assert.equal(await exec('return document.querySelector("#recipient-name").value'),'Guest Receiver');
  assert.equal(await exec('return document.querySelector("#recipient-phone").value'),'+2348000000000');
  assert.equal(await exec('return document.querySelector("#recipient-address").value'),'Synthetic guest address');
  await visible('Synthetic guest parcel');await assertNoOverflow('390px authenticated review');
  await click('#mobile-nav [data-view=account]');await click('[data-entry=exit]');await visible('Choose your');
  console.log('Guest booking: anonymous route and estimate, parcel and receiver, review, denied login, invitation, no private storage, authenticated re-quote and preserved draft passed.');

  for(const [idx,role] of operationsRoles.entries()){
    await wd('/session/'+session+'/url','POST',{url:connectedBase+'/?mode=database&portal='+role});
    await visible('Email address');await visible('Password');
    await wd('/session/'+session+'/element/'+await element('#pilot-email')+'/value','POST',{text:role+'@example.invalid'});
    await wd('/session/'+session+'/element/'+await element('#pilot-code')+'/value','POST',{text:'mobile-fixture-only'});
    await click('#pilot-login-form button[type=submit]');
    await visible(operationHeadings[idx]);await visible(fixtureRef);
    if(role==='customer'){
      await click('[data-action=recipient-details]');await visible('Synthetic Receiver');await visible('+2348000000000');
      await assertNoOverflow('Receiver details');await click('.dialog-close');
    }

    assert.equal(await exec('return location.pathname'),portalPath(role,'dashboard'));
    assert.equal(await exec('return document.querySelector(".practice-drawer").open'),false,'Sample tools are collapsed by default');
    await click('.practice-drawer summary');
    assert.equal(await exec('return document.querySelector(".practice-drawer").open'),true);
    await click('.practice-drawer summary');
    await click('#quick-command');
    assert.equal(await active('#command-query'),true);
    await wd('/session/'+session+'/element/'+await element('#command-query')+'/value','POST',{text:'no-such-tool'});
    await visible('No matching tools');
    await key('\uE00C');await waitFor(()=>active('#quick-command'),'Command sheet restores focus');
    await click('#quick-command');
    await wd('/session/'+session+'/element/'+await element('#command-query')+'/value','POST',{text:'Account'});
    await click('[data-command-key="view:account"]');await visible('Your development account');
    await click('#mobile-nav [data-view="home"]');await visible(operationHeadings[idx]);

    assert.equal(await exec('return document.querySelector(".ops-heading h2").textContent'),operationHeadings[idx]);
    assert.equal(await exec('return document.querySelector(".department-ops").dataset.departmentLayout'),departmentLayouts[idx]);
    assert.equal(await exec('return document.querySelectorAll(".dept-metric").length'),['rider','customer'].includes(role)?4:3);
    const lane=await exec('return document.querySelector(".ops-card").dataset.lane');
    await click('.dept-metric[data-id="lane:'+lane+'"]');
    assert.equal(await exec('return document.querySelector(".dept-metric[aria-pressed=true]").dataset.id'),'lane:'+lane);
    assert.equal(await exec('return document.querySelectorAll(".ops-card").length'),1);
    await click('.ops-filter [data-id=all]');
    await exec('document.querySelector("#ops-search-form input").value="no matching reference"');
    await click('#ops-search-form button');await visible('No matching shipments');
    await exec('document.querySelector("#ops-search-form input").value="PILOT-MOBILE-FIXTURE"');
    await click('#ops-search-form button');await visible(fixtureRef);
    assert.equal(await exec('return document.querySelectorAll(".ops-card").length'),1);
    await exec('document.querySelector("#ops-search-form input").value=""');
    await click('#ops-search-form button');
    if(await exec('return !!document.querySelector("[data-action=ops-focus]")')){
      await click('[data-action=ops-focus]');
      assert.equal(await exec('return document.activeElement.matches(".ops-card .btn.primary")'),true,'Open next assignment focuses its real action');
    }
    await click('.dept-connection summary');
    assert.equal(await exec('return document.querySelector(".dept-connection").open'),true);
    await click('.dept-connection summary');

    if(role==='merchant'){
      assert.equal(await exec('return document.querySelector("#mobile-nav [data-view=activity] span").textContent'),'Track');
      assert.equal(await computedLabel('#mobile-nav [data-view=activity]'),'Track shipments');
    }
    assert.equal(await exec('const h=document.querySelector(".department-ops .ops-heading"),p=h.querySelector("div > p:last-child");return p.getBoundingClientRect().width>=h.getBoundingClientRect().width-2'),true,'Mobile mission spans the full header');
    await assertNoOverflow('390px live operations '+role);await assertTouchTargets();
    await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});
    await assertNoOverflow('320px live operations '+role);
    await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
    await click('.ops-details summary');
    assert.equal(await exec('return document.querySelector(".ops-details").open'),true);
    await exec('document.querySelector(".ops-panel").scrollIntoView({block:"start",behavior:"instant"})');
    await shot('nearby-connected-'+role);
    await click('.ops-card [data-action="ops-advance"],.ops-card [data-action="ops-handoff"]');
    await waitFor(()=>exec('return !document.querySelector("#workspace").hasAttribute("aria-busy") && !document.querySelector(".ops-card [data-action=ops-advance],.ops-card [data-action=ops-handoff]")'),'connected action '+role);
    await click('[data-action="ops-refresh"]');
    await waitFor(()=>exec('return !document.querySelector("#workspace").hasAttribute("aria-busy")'),'connected refresh '+role);
    assert.equal(await exec('return document.querySelectorAll(".ops-card").length'),1);
    await click('#mobile-nav [data-view="account"]');
    if(['administrator','rider','owner','outlet'].includes(role)){await click('[data-action=workforce-review-list]');await visible('Assignment enforcement: not enabled');await assertNoOverflow('390px workforce review '+role);await click('.dialog-close');}
    if(['administrator','outlet'].includes(role)){await click('[data-action=point-manage]');await visible('Directory commissioning only');await assertNoOverflow('390px point management '+role);await click('.dialog-close');}
    if(role==='administrator'){await click('[data-action=walking-preflight]');await visible('Walking dispatch readiness');await exec(`for(const [name,value] of [['pickupId','enu-independence'],['dropoffId','enu-newhaven'],['weightKg','2']])document.querySelector('#walking-preflight-form [name="'+name+'"]').value=value;`);await click('#walking-preflight-form button[type=submit]');await visible('1 eligible riders');await visible('No booking or capacity reservation');await assertNoOverflow('390px walking preflight');await click('.dialog-close');}
    if(role==='administrator'){await click('[data-action=launch-readiness]');await visible('Pickup regions with eligible teams');await visible('FCT');await visible('Publish approved test rates');await assertNoOverflow('390px launch readiness');await shot('nearby-launch-readiness');await click('.dialog-close');}
    await click('[data-entry="exit"]');await visible('Choose your');
  }
  // Enhanced database fixture: exercise role-specific actions with the real
  // authenticated adapter. SQL/disposable Supabase independently enforce gates.
  enhanced=true;
  for(const role of operationsRoles){
    const r=operationFixtures[role];
    r.status=role==='outlet'?'picked_up':role==='rider'||role==='transport_partner'?'in_transit':role==='administrator'?'delivered':'booked';
    r.route.pickup={id:'abj-wuse',area:'Wuse 2',city:'Abuja',region:'FCT',label:'Wuse 2, Abuja'};
    r.route.dropoff={id:'lag-ikeja',area:'Ikeja',city:'Lagos',region:'Lagos State',label:'Ikeja, Lagos'};
    if(role==='customer')r.route.stops={pickup:{address:'Synthetic pickup',lng:7.49512,lat:9.06123},dropoff:{address:'Synthetic delivery',lng:7.52456,lat:9.08912},straightLineKm:4.5};
    r.route.parcelDetails={weightKg:1.25,description:'Test carton',handling:'standard',instructions:'',hasPhoto:false};
    r.network={allocated:role!=='carrier'&&role!=='owner',vehicle:{label:'Test van',kind:'van',capacityKg:25},hubReceivedAt:role==='rider'||role==='transport_partner'?'2026-12-23T12:00:00Z':null,
      hubReleasedAt:role==='rider'||role==='transport_partner'?'2026-12-23T12:00:00Z':null,proofVerifiedAt:role==='administrator'?'2026-12-23T12:00:00Z':null,
      hasProofPhoto:false,settledAt:null,pin:['customer','merchant'].includes(role)?'123456':null,location:null,financial:{amountMinor:['customer','merchant','administrator'].includes(role)?440000:null,currency:'NGN',collected:false,shares:[{role,amountMinor:110000}]}};
    if(r.ownTask){r.ownTask.step=role==='administrator'||role==='carrier'||role==='transport_partner'?1:0;r.ownTask.actionAllowed=!['administrator','carrier'].includes(role);r.tasks=[{role,step:r.ownTask.step,maxStep:r.ownTask.maxStep}];}
    else r.handoffAllowed=true;
  }
  for(const role of operationsRoles){
    await wd('/session/'+session+'/url','POST',{url:connectedBase+'/?mode=database&portal='+role});
    await visible('Email address');
    await wd('/session/'+session+'/element/'+await element('#pilot-email')+'/value','POST',{text:role+'@example.invalid'});
    await wd('/session/'+session+'/element/'+await element('#pilot-code')+'/value','POST',{text:'mobile-fixture-only'});
    await click('#pilot-login-form button[type=submit]');await visible(fixtureRef);await visible('Test ledger');
    if(['customer','merchant','administrator','transport_partner'].includes(role)){
      await click('.freight-launch [data-action=freight]');await visible('Air & international freight');await visible('Planning estimates only.');await assertNoOverflow('Freight desk '+role);await click('.dialog-close');
    }
    if(role==='customer'){
      enhancedNotices[role].push({id:2,bookingId:fixtureId,tracking:fixtureRef,kind:'vehicle_allocated',role:'carrier',at:'2026-12-23T12:00:00Z',read:false});
      await sleep(13000);await visible('Updates · 2'); // No refresh action.
      await click('[data-action=network-pin]');await visible('123456');await click('.dialog-close');
      await click('[data-action=network-qr]');assert.equal(await exec('return !!document.querySelector(".network-qr path")'),true);await click('.dialog-close');
      await click('#mobile-nav [data-view=send]');await visible('Precise test addresses');
      await click('input[name=preciseStops]');await visible('Choose pickup pin on map');
      await assertNoOverflow('Precise address form');
      await click('#mobile-nav [data-view=home]');
    }
    if(role==='merchant'){
      await click('.network-launch [data-action=merchant-batches]');await visible('Merchant fulfilment centre');
      await click('[data-action=batch-create]');await visible('Create merchant orders');
      await click('[data-action=batch-add]');assert.equal(await exec('return document.querySelectorAll(".merchant-order-row").length'),2);
      await assertNoOverflow('Merchant batch editor');await click('.dialog-close');
    }else if(role==='administrator'||role==='transport_partner'){
      await click('.network-launch [data-action=marketplace]');
      await visible(role==='administrator'?'Hybrid routing policy':'Registered company name');
      await assertNoOverflow('Partner marketplace '+role);if(role==='administrator'){await click('[data-action=journey-settings]');await visible('Journey pricing rules');await visible('Planned overnight storage');await assertNoOverflow('Journey tariff editor');}await click('.dialog-close');
    }
    await click('.network-launch [data-action=network-tab][data-id=work]');await visible('Network desk');
    if(role==='customer'){
      await click('[data-action=network-map]');await visible('Dashed line gives direction only');
      await visible('Requesting an estimate shares only the two declared pins');
      await click('[data-action=network-road-estimate]');await visible('5.8 km by road');await visible('not live traffic');
      await assertNoOverflow('Road estimate dialogue');await click('.dialog-close');
      // Closing a modal deliberately wakes deferred background synchronization.
      // Reacquire the element if that refresh replaces it before the native click.
      await waitFor(async()=>{await click('[data-action=network-support-open]');return true;},'Support button after synchronized map close');
      await wd('/session/'+session+'/element/'+await element('#network-support-open-form textarea')+'/value','POST',{text:'Synthetic support case'});
      await click('#network-support-open-form button[type=submit]');await visible('Shipment support');await visible('Synthetic support case');
      assert.equal(fixtureCases.length,1);
      await click('.network-tabs [data-id=work]');
    }else if(role==='rider'){
      await click('#network-duty-form button[value=true]');await visible('On duty');
      await click('[data-action=network-share]');await click('[data-action=network-test-location]');await visible('Synthetic location shared');
      await click('[data-action=network-deliver]');
      await wd('/session/'+session+'/element/'+await element('#network-pin-input')+'/value','POST',{text:'123456'});
      await click('#network-deliver-form button[type=submit]');await visible('Delivery PIN verified');
    }else if(role==='owner'){
      await click('[data-action=network-vehicle]');
      await wd('/session/'+session+'/element/'+await element('#network-vehicle-form [name=label]')+'/value','POST',{text:'Fixture van'});
      await wd('/session/'+session+'/element/'+await element('#network-vehicle-form [name=capacityKg]')+'/value','POST',{text:'25'});
      await click('#network-vehicle-form button[type=submit]');await visible('Fixture van');await visible('Check required');
      assert.equal(await exec('return document.querySelector("[data-action=network-vehicle-toggle]").disabled'),true);
      await click('[data-action=network-readiness]');await visible('Vehicle readiness');
      for(const name of ['brakes','tyres','lights','loadSecurity'])await click('#network-readiness-form [name='+name+']');
      await click('#network-readiness-form button[type=submit]');await visible('Self-check recorded');
      await click('[data-action=network-vehicle-toggle]');await visible('Available');
    }else if(role==='outlet'){
      await click('[data-action=network-receive]');
      await wd('/session/'+session+'/element/'+await element('#network-scan')+'/value','POST',{text:fixtureRef});
      await click('#network-scan-form button[type=submit]');await visible('Release parcel');await click('[data-action=network-release]');await visible('Hub released');
    }else if(role==='carrier'){
      await visible('Allocation queue');await click('[data-action=network-allocate]');await visible('Vehicle: Fixture van');
    }else if(role==='transport_partner'){
      await click('.ops-card [data-action=ops-advance]');await visible('Your assigned step is complete.');
    }else if(role==='administrator'){
      await click('[data-action=network-settle]');await visible('Simulated settlement recorded');
      await click('.network-tabs [data-id=support]');await visible('Synthetic support case');
      await click('[data-action=network-support-update]');
      await wd('/session/'+session+'/element/'+await element('#network-support-update-form textarea')+'/value','POST',{text:'Reviewing synthetic case'});
      await click('#network-support-update-form button[type=submit]');await visible('In review');
      await click('[data-action=network-support-update]');
      await wd('/session/'+session+'/element/'+await element('#network-support-update-form textarea')+'/value','POST',{text:'Resolved synthetic case'});
      await click('#network-support-update-form button[type=submit]');await visible('Resolved synthetic case');
      assert.equal(fixtureCases[0].status,'resolved');await click('.network-tabs [data-id=work]');
    }
    await assertNoOverflow('390px network desk '+role);await assertTouchTargets();
    await wd('/session/'+session+'/window/rect','POST',{width:320,height:800});await assertNoOverflow('320px network desk '+role);
    await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
    await exec('window.scrollTo(0,0)');await shot('nearby-network-'+role);
    await click('.network-tabs [data-id=alerts]');await visible('Shipment updates');await click('[data-action=network-read-all]');await visible('0 unread');
    await click('.network-tabs [data-id=finance]');await visible('₦0 actually collected or paid');await assertNoOverflow('Network ledger '+role);
    await click('#mobile-nav [data-view=account]');await click('[data-entry=exit]');await visible('Choose your');
  }
  await wd('/session/'+session+'/url','POST',{url:connectedBase+'/?mode=database&portal=customer'});
  await visible('Email address');
  await wd('/session/'+session+'/element/'+await element('#pilot-email')+'/value','POST',{text:'customer@example.invalid'});
  await wd('/session/'+session+'/element/'+await element('#pilot-code')+'/value','POST',{text:'mobile-fixture-only'});
  await click('#pilot-login-form button[type=submit]');await visible('Sender desk');
  const idle=()=>waitFor(()=>exec('return !document.querySelector("#entry[aria-busy],#workspace[aria-busy]")'),'booking request settled');
  await idle();await click('#mobile-nav [data-view=send]');await declareParcel();
  await click('#route-form button[type=submit]');await visible('Choose your delivery');await idle();
  await click('[data-action=select-offer]');await visible('Who is receiving it?');
  await click('[data-action=confirm]');assert.equal(recipientBooking,null,'Missing recipient blocks booking');
  for(const [id,value] of [['recipient-name','Synthetic Receiver'],['recipient-phone','08000000000'],['recipient-address','Synthetic test destination']]){
    await wd('/session/'+session+'/element/'+await element('#'+id)+'/value','POST',{text:value});
  }
  await assertNoOverflow('390px recipient checkout');await shot('nearby-recipient-review');
  await click('[data-action=confirm]');await visible('Track shipment');await idle();assert.ok(recipientBooking);
  await click('[data-action=recipient-details]');await visible('Synthetic Receiver');await idle();await click('.dialog-close');
  await click('[data-action=receiver-share]');await click('[data-action=receiver-create]');
  const link=await waitFor(()=>exec('return document.querySelector("#receiver-share-url")?.value'),'receiver share URL produced');assert.ok(link.endsWith('#'+'a'.repeat(64)));await idle();
  await click('.dialog-close');

  await click('#mobile-nav [data-view=account]');await click('[data-entry=exit]');await visible('Choose your');
  await wd('/session/'+session+'/url','POST',{url:link});
  await visible('In transit');await idle();await visible('Next expected step');await visible('Destination handoff or final delivery');await visible('Received at origin hub');await click('[data-action=receiver-refresh]');await visible('In transit');
  await assertNoOverflow('390px receiver tracking');await shot('nearby-receiver-tracking');
  console.log('Receiver share: expiring status-only link, independent recipient page and anonymous status passed.');
  console.log('Recipient checkout: no private quote data, required fields, normalized phone, confirmed booking and scoped disclosure passed.');
  console.log('Enhanced network UI passed: all eight connected desks, auto-sync without manual refresh, PIN/QR, precise address controls, duty, fleet registration, allocation, scanned receipt/release, location, delivery, notifications, ledger, and responsive reflow.');
  console.log('Database-mode DOM checks passed: eight purpose-specific department layouts, stage filters, assigned shipment search, next action focus, handoff connections, 320px and 390px reflow, touch targets, participant details, action, refresh and logout with isolated upstream fixtures.');
  console.log('Database sign-in guard passed: unconfigured server contains no credential form.');
  console.log('Role pilot UI passed: eight sign-in portals, server-assigned role, shared customer/rider/hub handoff and customer re-login.');
  console.log('Glass V3.1 checks passed: device review drafts and report, landscape navigation, narrow sheets,  unique versioned entry, frosted mobile dock, full-width bottom sheets, all eight roles at compact phone size.');
  console.log('Capability sample checks passed: all 42 dedicated sample workspaces, record drill-down, sample review, local state, search, empty state, reset, cancellation and compact reflow.');
  console.log('Roadmap coverage checks passed: all twelve service concepts and all eight role-specific capability groups, including sample workflow links and planned-state labels.');
  console.log('Accessibility checks passed: keyboard skip link, focus placement and restoration, dialog computed name and Escape, named tablet and mobile navigation, result and status announcements, opaque contrast spot checks, quote expiry recovery, 320px reflow and touch targets.');
  console.log('Browser smoke passed: onboarding, sample-code validation, account, desktop and mobile dashboard, quote, review, booking, tracking, module dialog, role switching all role workspaces and simulated transitions, search/empty states, module registry and no horizontal overflow.');
}finally{
  if(session)await wd('/session/'+session,'DELETE').catch(()=>{});
  driver.kill();
  connectedUiServer?.close();
  server.close();
}
