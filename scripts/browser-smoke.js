// Runs on the GitHub-hosted Ubuntu runner's installed Chrome and ChromeDriver.
// No third-party npm browser dependency. Only the local synthetic preview is used.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {makeServer} from '../apps/api/server.js';
const driverBin=process.env.CHROMEWEBDRIVER?join(process.env.CHROMEWEBDRIVER,'chromedriver'):'chromedriver';
const driver=spawn(driverBin,['--port=9515','--allowed-ips=127.0.0.1'],{stdio:['ignore','ignore','inherit']});
let driverError;driver.on('error',e=>{driverError=e;});
const driverBase='http://127.0.0.1:9515';
const server=makeServer();server.listen(0,'127.0.0.1');
const base=await once(server,'listening').then(()=> 'http://127.0.0.1:'+server.address().port);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let session;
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
const visible=text=>waitFor(()=>exec('return document.body.innerText.includes('+JSON.stringify(text)+')'),text);
const shot=async name=>{await sleep(400);const data=await wd('/session/'+session+'/screenshot');await writeFile('dist/'+name+'.png',Buffer.from(data,'base64'));};
try{
  await waitFor(async()=>{if(driverError)throw driverError;const r=await wd('/status');return r.ready;},'ChromeDriver ready');
  const s=await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1440,1000']}}}});
  session=s.sessionId;
  await wd('/session/'+session+'/url','POST',{url:base});
  await visible('Your world.');
  const brandLogo=await fetch(base+'/brand-reference.jpg');assert.equal(brandLogo.status,200);assert.match(brandLogo.headers.get('content-type'),/image\/jpeg/);
  assert.match(await exec('return getComputedStyle(document.querySelector(".entry-brand .brand-symbol")).backgroundImage'),/brand-reference\.jpg/);
  await mkdir('dist',{recursive:true});
  await shot('nearby-welcome-desktop');
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true);
  const merchant=await fetch(base+'/merchant.jpg');assert.equal(merchant.status,200);assert.match(merchant.headers.get('content-type'),/image\/jpeg/);
  await click('[data-entry="guest"]');
  await visible('Good to see you.');
  assert.equal(await exec('return document.querySelectorAll(".service-card").length'),4);
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true);
  const hero=await fetch(base+'/courier.jpg');assert.equal(hero.status,200);assert.match(hero.headers.get('content-type'),/image\/jpeg/);
  await mkdir('dist',{recursive:true});await shot('nearby-desktop');
  await click('#route-form button[type=submit]');
  await visible('Choose your delivery');
  assert.equal(await exec('return document.querySelectorAll(".offer-card").length'),3);
  await shot('nearby-comparison');
  await click('[data-action="select-offer"]');
  await visible('Review your shipment');await visible('Total sample amount');
  await click('[data-action="confirm"]');await visible('Track shipment');
  for(let i=0;i<3;i++)await click('[data-action="advance"]');
  await visible('Sample delivery complete');assert.equal(await exec('return document.querySelector(".tracking-estimate").textContent'), 'Delivered');await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'tracking message dismissed');await shot('nearby-tracking');
  await click('#desktop-nav [data-view="explore"]');
  await visible('All services');assert.equal(await exec('return document.querySelectorAll(".service-card").length'),12);
  await click('[data-module="market"]');await visible('This service is not live.');await click('[data-action="close-dialog"]');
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
  const assertNoOverflow=async label=>assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true,label+' must not overflow');
  const selectRole=async(role,nav='desktop')=>{await click('#'+nav+'-nav [data-view="account"]');await click('label.role-option:has(input[value="'+role+'"])');await click('[data-action="switch-role"]');};
  for(const [role,title,id,next] of rolesToTest){
    if(role!=='rider')await selectRole(role);
    await visible(title);await assertNoOverflow(title);
    assert.equal(await exec('return document.querySelectorAll(".role-metric").length'),3);
    await click('#desktop-nav [data-view="role-queue"]');
    await click('[data-work-filter="new"]');
    assert.equal(await exec('return document.querySelectorAll(".role-record").length'),1);
    await click('[data-work-record="'+id+'"]');await visible('Workflow progress');
    await click('[data-action="role-advance"]');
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
    await click('[data-action="role-clear"]');
    await click('#desktop-nav [data-view="home"]');await visible(title);
    if(role==='administrator'){
      await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'admin notice dismissed');await shot('nearby-admin-desktop');
      await click('#desktop-nav [data-view="explore"]');await visible('Module registry');
      assert.equal(await exec('return document.querySelectorAll(".service-card").length'),12);
    }
    if(role==='merchant'){await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'merchant notice dismissed');await shot('nearby-merchant-desktop');}
  }
  // Change viewport using the W3C WebDriver window rect endpoint; page is responsive.
  await wd('/session/'+session+'/window/rect','POST',{width:390,height:844});
  await selectRole('rider','mobile');await visible('Rider workspace');await assertNoOverflow('Mobile rider');
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile rider notice dismissed');await shot('nearby-rider-mobile');
  await click('#mobile-nav [data-view="role-queue"]');await click('[data-work-record="JOB-3101"]');await visible('Workflow progress');await assertNoOverflow('Mobile role detail');
  await shot('nearby-rider-detail-mobile');
  await selectRole('administrator','mobile');await visible('Administration workspace');await assertNoOverflow('Mobile admin');
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile admin notice dismissed');await shot('nearby-admin-mobile');
  await selectRole('customer','mobile');
  await visible('Good to see you.');
  assert.equal(await exec('return document.documentElement.scrollWidth <= innerWidth'),true,'Mobile viewport must not overflow');
  assert.equal(await exec('return getComputedStyle(document.querySelector("#mobile-nav")).display !== "none"'),true);
  await waitFor(()=>exec('return document.querySelector("#feedback").hidden'),'mobile message dismissed');await shot('nearby-mobile');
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
  await typeCode('246810');await click('#demo-code-form button[type=submit]');
  await visible('Merchant workspace');
  await assertNoOverflow('Mobile merchant');await shot('nearby-merchant-mobile');
  await click('#mobile-nav [data-view="send"]');await visible('Where are we sending it?');
  await click('#mobile-nav [data-view="role-queue"]');await visible('Orders');await assertNoOverflow('Mobile orders');
  assert.equal(await exec('return document.querySelector("#header-role").textContent'),'Merchant');
  await click('#mobile-nav [data-view="account"]');await visible('Ada · Demo account');await shot('nearby-account-mobile');
  await click('[data-entry="exit"]');await visible('Your world.');
  console.log('Browser smoke passed: onboarding, sample-code validation, account, desktop and mobile dashboard, quote, review, booking, tracking, module dialog, role switching all role workspaces and simulated transitions, search/empty states, module registry and no horizontal overflow.');
}finally{
  if(session)await wd('/session/'+session,'DELETE').catch(()=>{});
  driver.kill();
  server.close();
}
