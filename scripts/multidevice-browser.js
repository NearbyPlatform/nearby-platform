import {publicPortalPages,portalPath} from '../apps/web/portal-routes.js';
// Eight concurrently active browser sessions against the disposable local
// Supabase stack. Run only through supabase-local-smoke.js (no hosted credentials).
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createServer} from 'node:http';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const allowedPages=new Set(publicPortalPages().map(p=>p.path));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg'};

export async function runMultiDeviceBrowser({accounts,handler,origin,realtime=false}){
  assert.equal(process.env.NEARBY_DISPOSABLE_LOCAL,'1');
  assert.equal(origin,'https://nearby-test.example.invalid');
  execFileSync(process.execPath,['scripts/build-hosted.js'],{stdio:'inherit'});
  await mkdir('dist/multidevice',{recursive:true});
  const security=JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers;
  const source=join(process.cwd(),'dist/hosted');
  let base;
  // Browser cookies and CSP are unchanged. Only this local test HTTP bridge
  // translates the loopback origin into the actual hosted adapter's HTTPS origin.
  const http=createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,base);
      if(u.origin!==base||req.headers.host!==new URL(base).host){res.writeHead(403).end();return;}
      if(u.pathname==='/api/v1/database/dispatch'){
        const headers=new Headers();
        for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
        if(headers.get('origin')===base)headers.set('origin',origin);
        headers.set('host',new URL(origin).host);
        const chunks=[];let size=0;
        for await(const b of req){size+=b.length;if(size>3000000){res.writeHead(413).end();return;}chunks.push(b);}
        const abort=new AbortController();res.on('close',()=>abort.abort());
        const response=await handler(new Request(origin+u.pathname+u.search,{method:req.method,headers,signal:abort.signal,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})}));
        for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);
        // Diagnostic only: record mutation status, never payloads, tokens or pins.
        if(response.status>=400&&req.method==='GET')console.log('MULTIDEVICE read response '+response.status+' '+u.searchParams.get('nearby_route'));
        if(req.method==='POST'&&u.searchParams.get('nearby_route')?.startsWith('operations/'))console.log('MULTIDEVICE operation response '+response.status);
        if(response.headers.getSetCookie().length)res.setHeader('Set-Cookie',response.headers.getSetCookie());
        if(response.headers.get('content-type')?.startsWith('text/event-stream')){
          res.writeHead(response.status);res.flushHeaders();const stream=Readable.fromWeb(response.body);res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);return;
        }
        res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));return;
      }
      const routedPage=allowedPages.has(u.pathname);
      const filename=routedPage?u.pathname.slice(1)+'.html':u.pathname==='/'?'index.html':basename(u.pathname);
      if(!routedPage&&u.pathname!=='/'&&u.pathname!=='/'+filename){res.writeHead(404).end();return;}
      const mime=types[filename.slice(filename.lastIndexOf('.'))];if(!mime){res.writeHead(404).end();return;}
      const content=await readFile(join(source,filename));for(const {key,value} of security)res.setHeader(key,value);
      res.setHeader('Content-Type',mime);res.writeHead(200).end(content);
    }catch(e){res.writeHead(e.code==='ENOENT'?404:500).end();}
  });
  http.listen(0,'127.0.0.1');await once(http,'listening');base='http://127.0.0.1:'+http.address().port;
  const driverBin=process.env.CHROMEWEBDRIVER?join(process.env.CHROMEWEBDRIVER,'chromedriver'):'chromedriver';
  const driver=spawn(driverBin,['--port=9516','--allowed-ips=127.0.0.1'],{stdio:['ignore','ignore','inherit']});
  let driverError;driver.on('error',e=>{driverError=e;});
  const driverBase='http://127.0.0.1:9516',sessions={};
  const wd=async(path,method='GET',body)=>{
    const r=await fetch(driverBase+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(40000)});
    const j=await r.json();if(!r.ok||j.value?.error)throw Error(j.value?.error||'WebDriver '+r.status);return j.value;
  };
  const until=async(fn,label,timeout=35000)=>{
    const start=Date.now();let last;
    while(Date.now()-start<timeout){try{if(await fn())return Date.now()-start;}catch(e){last=e;}await sleep(180);}
    throw Error('Timed out '+label+(last?' ('+last.message+')':''));
  };
  const roleProfiles={customer:[320,780,true],merchant:[390,844,true],rider:[430,932,true],owner:[768,1024,true],outlet:[375,667,true],carrier:[1280,800,false],transport_partner:[820,1180,true],administrator:[1440,900,false]};
  const evalPage=(r,script,args=[])=>wd('/session/'+sessions[r]+'/execute/sync','POST',{script,args});
  const cdp=(r,cmd,params)=>wd('/session/'+sessions[r]+'/goog/cdp/execute','POST',{cmd,params});
  const renderSize=async(r,w,h,mobile)=>{
    await cdp(r,'Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false,screenWidth:w,screenHeight:h});
    await cdp(r,'Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?5:1});
  };
  const has=(r,s)=>evalPage(r,'return [...document.querySelectorAll(arguments[0])].some(e=>e.getClientRects().length&&!e.closest("[hidden]")&&!e.disabled)',[s]);
  const visible=(r,t)=>evalPage(r,'return document.body.innerText.includes(arguments[0])',[t]);
  const waitText=(r,t,limit)=>until(()=>visible(r,t),r+' '+t,limit);
  async function element(r,s){
    const item=await evalPage(r,'return [...document.querySelectorAll(arguments[0])].find(e=>e.getClientRects().length&&!e.closest("[hidden]")&&!e.disabled)||null',[s]);
    if(!item)throw Error('Missing visible control '+s);return item[Object.keys(item).find(k=>k.includes('element-'))];
  }
  async function click(r,s){
    // A live snapshot can legitimately replace a node before WebDriver has
    // dispatched the physical click. Re-resolve only explicitly stale nodes;
    // never repeat a successful click or a potentially committed mutation.
    for(let attempt=0;attempt<5;attempt++){
      await until(()=>has(r,s),r+' control '+s);
      try{
        await evalPage(r,'const e=[...document.querySelectorAll(arguments[0])].find(e=>e.getClientRects().length&&!e.closest("[hidden]")&&!e.disabled);if(e)e.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});',[s]);
        await wd('/session/'+sessions[r]+'/element/'+await element(r,s)+'/click','POST',{});return;
      }catch(e){if(attempt===4||!(/stale element reference|Missing visible control/.test(e.message)))throw Error(r+' '+s+': '+e.message);await sleep(80);}
    }
  }
  async function fill(r,s,value){
    await until(()=>has(r,s),r+' input '+s);const el=await element(r,s);await wd('/session/'+sessions[r]+'/element/'+el+'/clear','POST',{});
    await wd('/session/'+sessions[r]+'/element/'+el+'/value','POST',{text:String(value)});
  }
  const idle=r=>until(()=>evalPage(r,'return !document.querySelector("#workspace").hasAttribute("aria-busy")&&!document.querySelector("#entry").hasAttribute("aria-busy")'),r+' mutation complete');
  const card=id=>'[data-operation-id="'+id+'"]';
  const act=(r,id,a)=>click(r,card(id)+' [data-action="'+a+'"]');
  async function advanceParticipant(r,id){
    await idle(r);
    const progress=()=>evalPage(r,'return document.querySelector(arguments[0])?.querySelector("progress")?.value',[card(id)]);
    const previous=await progress();assert.ok(Number.isFinite(previous));
    await act(r,id,'ops-advance');
    // The committed step is durable; a transient success toast is not. Never
    // retry an ambiguous mutation or accept an uncommitted visual response.
    await until(async()=>await progress()>previous,r+' committed participant progress');
    await idle(r);
  }
  const status=(r,id,s)=>evalPage(r,'return document.querySelector(arguments[0])?.querySelector(".status-chip")?.classList.contains(arguments[1])===true',[card(id),s]);
  function screenshot(r,name){return wd('/session/'+sessions[r]+'/screenshot').then(data=>writeFile('dist/multidevice/'+name+'-'+r+'.png',Buffer.from(data,'base64')));}
  async function reflow(r,label){
    const sizing=await evalPage(r,'return {width:innerWidth,scroll:document.documentElement.scrollWidth,visibility:document.visibilityState,small:[...document.querySelectorAll("button, select, input:not([type=radio])")].filter(e=>e.getClientRects().length&&!e.closest("[hidden]")&&getComputedStyle(e).visibility!=="hidden").filter(e=>{const b=e.getBoundingClientRect();return b.width<24||b.height<24;}).map(e=>e.id||e.getAttribute("data-action")||e.tagName)}');
    assert.equal(sizing.visibility,'visible',r+' not foreground-active');assert.ok(sizing.scroll<=sizing.width+1,r+' horizontal overflow '+label+' '+JSON.stringify(sizing));assert.deepEqual(sizing.small,[],r+' tiny controls '+label);
  }
  const roles=Object.keys(roleProfiles);
  const assignedFor=(sender,local)=>[sender,'rider','owner','outlet','carrier','administrator',...(local?[]:['transport_partner'])];
  const counts=[];
  async function propagate(id,assigned,predicate,label){
    const start=Date.now();await Promise.all(assigned.map(r=>until(()=>predicate(r),label+' / '+r,45000)));
    // Accounts not assigned to this booking must never render its record.
    await Promise.all(roles.filter(r=>!assigned.includes(r)).map(async r=>assert.equal(await evalPage(r,'return !!document.querySelector(arguments[0])',[card(id)]),false,roleMessage(r,label))));
    const ms=Date.now()-start;counts.push({label,ms,assigned:assigned.length});console.log('MULTIDEVICE PASS '+label+' '+assigned.length+' scoped dashboards, max wait '+ms+' ms');
  }
  const roleMessage=(r,label)=>r+' unauthorized record in '+label;
  async function gotoWork(r){await click(r,'.network-launch [data-id="work"],.network-tabs [data-id="work"]');await waitText(r,'Network desk');}
  async function uploadPhoto(r,input){
    await evalPage(r,`const c=document.createElement('canvas');c.width=200;c.height=150;const x=c.getContext('2d');x.fillStyle='#EEE8DC';x.fillRect(0,0,200,150);x.fillStyle='#B68D5D';x.fillRect(36,35,128,90);x.fillStyle='#443625';x.font='12px sans-serif';x.fillText('TEST ONLY',65,87);c.toBlob(blob=>{const dt=new DataTransfer();dt.items.add(new File([blob],'fictional-qa-parcel.jpg',{type:'image/jpeg'}));const e=document.querySelector(arguments[0]);e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));},'image/jpeg');`,[input]);
  }
  async function book(sender,local){
    const old=new Set(await evalPage(sender,'return [...document.querySelectorAll("[data-operation-id]")].map(e=>e.dataset.operationId)'));
    await click(sender,'.page-heading [data-view="home"]');await click(sender,'[data-view="send"]');
    await until(()=>has(sender,'#route-form'),sender+' route form');
    await click(sender,'[data-action="pick-location"][data-field="dropoffId"]');
    await fill(sender,'#picker-search',local?'Wuse':'Ikeja');
    await click(sender,'[data-picker-point="'+(local?'abj-wuse':'lag-ikeja')+'"]');await click(sender,'#picker-confirm');
    await click(sender,'input[name="preciseStops"]');await fill(sender,'input[name="pickupAddress"]','Fictional multi-device depot A');
    await fill(sender,'input[name="dropoffAddress"]',local?'Fictional nearby depot B':'Fictional Lagos QA depot');
    await fill(sender,'input[name="dropoffLat"]',local?'9.085':'6.602');await fill(sender,'input[name="dropoffLng"]',local?'7.492':'3.352');
    await fill(sender,'#parcel-weight','1.10');await fill(sender,'#parcel-description','Synthetic browser QA '+(local?'local':'interstate')+' carton');await fill(sender,'#parcel-instructions','QA only: do not stack');
    await uploadPhoto(sender,'#parcel-image');await waitText(sender,'Photo ready · submitted');
    await reflow(sender,'precise booking');
    await click(sender,'#route-form button[type="submit"]');await click(sender,'[data-action="select-offer"]');await waitText(sender,'Review your shipment');
    await fill(sender,'#recipient-name','Synthetic QA Receiver');await fill(sender,'#recipient-phone','08000000000');
    assert.equal(await evalPage(sender,'return document.querySelector("#recipient-address").value'),local?'Fictional nearby depot B':'Fictional Lagos QA depot');
    await click(sender,'[data-action="confirm"]');await waitText(sender,'Sample booking confirmed',45000);await idle(sender);
    await click(sender,'[data-view="home"]');await gotoWork(sender);
    let id;await until(async()=>{id=(await evalPage(sender,'return [...document.querySelectorAll("[data-operation-id]")].map(e=>e.dataset.operationId)')).find(id=>!old.has(id));return !!id;},sender+' new record');
    return {id,tracking:await evalPage(sender,'return document.querySelector(arguments[0]).querySelector(".ops-ref").textContent',[card(id)])};
  }
  try{
    await until(async()=>{if(driverError)throw driverError;return (await wd('/status')).ready;},'browser driver ready',20000);
    // One independent profile per account. No shared cookies, storage or auth.
    for(const role of roles){
      const s=await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-gpu','--window-size=1440,1000']}}}});
      sessions[role]=s.sessionId;await renderSize(role,...roleProfiles[role]);
    }
    await Promise.all(roles.map(async r=>{
      await wd('/session/'+sessions[r]+'/url','POST',{url:base+portalPath(r)});
      await fill(r,'#pilot-email',accounts[r].email);await fill(r,'#pilot-code',accounts[r].password);await click(r,'#pilot-login-form button[type="submit"]');
      await waitText(r,'Test ledger',45000);await gotoWork(r);await reflow(r,'initial');await screenshot(r,'initial');
    }));
    if(realtime){
      await Promise.all(roles.map(r=>waitText(r,'Live connection',30000)));
      console.log('MULTIDEVICE PASS eight real private Supabase subscriptions through authenticated server-side SSE');
    }
    console.log('MULTIDEVICE PASS all eight separate authenticated browsers foreground active at 320/375/390/430/768/820/1280/1440px');
    // Disconnected account access must not be granted from browser state.
    const ids=await Promise.all(roles.map(async r=>(await cdp(r,'Network.getCookies',{urls:[base+'/api/v1/database/dispatch']})).cookies));
    const tokenValues=ids.map(list=>list.find(c=>c.name==='nearby_sb_access'));
    assert.ok(tokenValues.every(c=>c&&c.secure&&c.httpOnly&&c.sameSite==='Strict'&&c.path==='/api/v1/database'), 'Scoped session cookies must be Secure, HttpOnly and Strict');assert.equal(new Set(tokenValues.map(c=>c.value)).size,8,'Shared session token');
    // Redundant real duty confirmation; register a fictional vehicle via the owner UI.
    await click('rider','#network-duty-form button[value="true"]');await waitText('rider','Duty status updated');
    await click('owner','[data-action="network-vehicle"]');await fill('owner','#network-vehicle-form [name="label"]','Browser QA fleet van');
    await fill('owner','#network-vehicle-form [name="capacityKg"]','4');await click('owner','#network-vehicle-form button[type="submit"]');await waitText('owner','Browser QA fleet van');
    // Two journeys exercise both customer and merchant; the other sender stays isolated.
    for(const [sender,local] of [['merchant',false],['customer',true]]){
      const type=local?'local':'interstate',assigned=assignedFor(sender,local),{id,tracking}=await book(sender,local);
      await propagate(id,assigned,r=>status(r,id,'booked'),type+' booking');
      await act(sender,id,'network-pin');const pin=await evalPage(sender,'return document.querySelector(".net-pin").textContent');assert.match(pin,/^[0-9]{6}$/);await click(sender,'.dialog-close');
      await act(sender,id,'network-qr');assert.ok(await has(sender,'.network-qr'));
      const qr=await wd('/session/'+sessions[sender]+'/execute/async','POST',{script:`const done=arguments[arguments.length-1],svg=document.querySelector('.network-qr');const img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=c.height=370;c.getContext('2d').drawImage(img,0,0,370,370);done(c.toDataURL('image/png').split(',')[1]);};img.onerror=()=>done(null);img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));`,args:[]});
      assert.ok(qr,'QR render');await screenshot(sender,type+'-qr');await click(sender,'.dialog-close');
      // PIN exists only in sender UI. Participant actions from separate browsers.
      for(const r of assigned.filter(r=>r!==sender))assert.equal(await evalPage(r,'return document.querySelector(arguments[0])?.querySelector("[data-action=network-pin]")!==null',[card(id)]),false);
      // Eight independent dashboards remain active. Advance these two independent
      // human acknowledgements in order to distinguish click delivery from DB
      // concurrent-write testing (covered separately by the adapter suite).
      await advanceParticipant(sender,id);
      await advanceParticipant('carrier',id);
      await until(()=>evalPage('carrier','return document.querySelector(arguments[0])?.innerText.includes("Recommended allocation")',[card(id)]),'dispatch recommendation');
      await act('carrier',id,'network-allocate');
      await propagate(id,assigned,r=>evalPage(r,'return document.querySelector(arguments[0])?.innerText.includes("Vehicle:")',[card(id)]),type+' dispatch allocation');
      await act('owner',id,'ops-advance');if(!local)await act('transport_partner',id,'ops-advance');
      await act('rider',id,'ops-handoff');
      await propagate(id,assigned,r=>status(r,id,'picked_up'),type+' pickup');
      await act('rider',id,'network-share');await click('rider','[data-action="network-test-location"]');
      await propagate(id,assigned,r=>evalPage(r,'return document.querySelector(arguments[0])?.innerText.includes("Last test pin")',[card(id)]),type+' shared location');
      await act(sender,id,'network-map');await waitText(sender,'Fictional multi-device depot A');await screenshot(sender,type+'-map');await click(sender,'.dialog-close');
      await act('outlet',id,'view-parcel-photo');await waitText('outlet','Sender’s parcel photo');await click('outlet','.dialog-close');
      if(local){
        await click('outlet','[data-action="network-find"]');await fill('outlet','#network-find-reference',tracking);
        await click('outlet','#network-find-form button[type=submit]');await until(()=>has('outlet','#network-scan-form'),'hub-wide lookup');
        assert.equal(await evalPage('outlet','return document.querySelector("#network-scan").value'),tracking);
      }else await act('outlet',id,'network-receive');
      await fill('outlet','#network-scan','WRONG-TEST-REFERENCE');await click('outlet','#network-scan-form button[type="submit"]');await until(()=>has('outlet','.request-error'),'Invalid hub scan rejected');
      // Force the portable path when native QR detection is unavailable (as on Safari);
      // the second journey always exercises that path.
      if(local)await evalPage('outlet',"Object.defineProperty(window,'BarcodeDetector',{value:undefined,configurable:true});");
      await evalPage('outlet',`const bytes=Uint8Array.from(atob(arguments[0]),x=>x.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([bytes],'parcel-qr.png',{type:'image/png'}));const e=document.querySelector('#network-scan-file');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));`,[qr]);
      await waitText('outlet','QR decoded. Confirm the reference.');assert.equal(await evalPage('outlet','return document.querySelector("#network-scan").value'),tracking);console.log('MULTIDEVICE PASS parcel QR image decoded locally'+(local?' without BarcodeDetector':''));
      await click('outlet','#network-scan-form button[type="submit"]');await waitText('outlet','Parcel receipt recorded');
      await propagate(id,assigned,r=>status(r,id,'in_transit'),type+' hub receipt');
      await act('outlet',id,'network-release');if(!local)await act('transport_partner',id,'ops-advance');
      await propagate(id,assigned,r=>evalPage(r,'return document.querySelector(arguments[0])?.innerText.includes("Hub released")',[card(id)]),type+' custody release');
      await act('rider',id,'network-deliver');await fill('rider','#network-pin-input',pin==='000000'?'111111':'000000');await click('rider','#network-deliver-form button[type="submit"]');await waitText('rider','PIN did not match');
      await fill('rider','#network-pin-input',pin);await uploadPhoto('rider','#network-proof-file');await waitText('rider','Photo ready for private delivery evidence');
      await click('rider','#network-deliver-form button[type="submit"]');
      await propagate(id,assigned,r=>status(r,id,'delivered'),type+' PIN-verified delivery');
      await act('administrator',id,'network-proof');await waitText('administrator','Private delivery evidence');await click('administrator','.dialog-close');
      await act('administrator',id,'ops-advance');await act('administrator',id,'network-settle');await waitText('administrator','Simulated settlement recorded');
      // Ledger and alerts are visited independently; no manual refresh.
      await Promise.all(roles.map(async r=>{
        await click(r,'.network-tabs [data-id="finance"]');await waitText(r,'₦0 actually collected or paid');
        if(assigned.includes(r))await until(()=>evalPage(r,'return [...document.querySelectorAll(".network-ledger-row")].some(e=>e.innerText.includes(arguments[0])&&e.innerText.includes("Simulated settled"))',[tracking]),type+' settled ledger '+r);
        else assert.equal(await evalPage(r,'return [...document.querySelectorAll(".network-ledger-row")].some(e=>e.innerText.includes(arguments[0]))',[tracking]),false);
        await reflow(r,type+' ledger');if(r==='administrator'){await waitText(r,'Balanced allocations');assert.ok(await has(r,'[data-action=network-export]'));}await click(r,'.network-tabs [data-id="alerts"]');await waitText(r,'Shipment updates');
        if(assigned.includes(r))await until(()=>evalPage(r,'return [...document.querySelectorAll(".network-alert")].some(e=>e.innerText.includes(arguments[0])&&e.innerText.includes("Test settlement recorded"))',[tracking]),type+' settlement alert '+r);
        if(await has(r,'[data-action="network-read-all"]')){await click(r,'[data-action="network-read-all"]');await waitText(r,'0 unread');}
        await gotoWork(r);await screenshot(r,type+'-complete');
      }));
      console.log('MULTIDEVICE PASS '+type+' completed: UI booking, photo, allocation, pickup, share, scan rejection/receipt/release, PIN failure/retry, proof photo, ledger and alerts');
    }
    // Responsive checks on every role at the narrow phone and desktop widths.
    await Promise.all(roles.map(async r=>{
      for(const [w,h,t] of [[320,780,true],[390,844,true],[768,1024,true],[1440,900,false]]){await renderSize(r,w,h,t);await reflow(r,w+'px');}
      await renderSize(r,...roleProfiles[r]);await screenshot(r,'final');
      await wd('/session/'+sessions[r]+'/url','POST',{url:base+portalPath(r,'dashboard')});await waitText(r,'Test ledger');await gotoWork(r);await reflow(r,'session restored');
    }));
    // Offline/reconnection is tested in the real browser: no shipment write.
    await cdp('rider','Network.enable',{});await cdp('rider','Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await until(()=>evalPage('rider','return navigator.onLine===false'),'rider offline');await waitText('rider','Connection interrupted');
    await cdp('rider','Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await until(()=>evalPage('rider','return navigator.onLine===true'),'rider online');await until(()=>evalPage('rider','return !!document.querySelector("[data-sync-status][data-sync-state=ok]")'),'recovered automatically',45000);
    await Promise.all(roles.map(async r=>{await click(r,'[data-view="account"]');await click(r,'[data-entry="exit"]');await waitText(r,'Choose your');const cookies=(await cdp(r,'Network.getCookies',{urls:[base+'/api/v1/database/dispatch']})).cookies;assert.ok(!cookies.some(c=>c.name==='nearby_sb_access'||c.name==='nearby_sb_portal'),r+' session cookie retained');}));
    await writeFile('dist/multidevice/results.json',JSON.stringify({profiles:roleProfiles,propagation:counts,journeys:['interstate','same-area local'],scope:'disposable Supabase; Chromium viewport/touch emulation; no live device or Vercel SSO claims'},null,2));
    console.log('MULTIDEVICE PASS 8 simultaneous independent browser sessions; 32 role/viewport layout pairs; two journeys; reconnect, persistent session and logout; zero manual refresh actions');
  }finally{
    await Promise.allSettled(Object.entries(sessions).map(async([r,s])=>{try{await screenshot(r,'last')}catch{}try{await wd('/session/'+s,'DELETE')}catch{}}));driver.kill();await new Promise(resolve=>http.close(resolve));
  }
}
