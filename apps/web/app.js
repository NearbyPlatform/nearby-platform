import { portalPath, parsePortalPath } from './portal-routes.js';
import { cities, sizes, modules, roles, statuses, statusText, money, createPreviewStore } from './preview-data.js?v=managed-tariffs-v1';
import { createConnectedPreviewStore } from './logistics-client.js?v=provider-commissioning-v2';
import { validateParcelDetails, validateRecipient, validateGuestEstimate, receiverProgress, providerProgrammes, validProviderTrack, checkpointLabels, publicCheckpoints, isParcelPhoto, PARCEL_PHOTO_MAX } from './logistics-contract.js?v=provider-network-v1';
import { operationView, operationTitle, departmentSpec, departmentModel, createOperationSync, createLiveSignal, trackingQrMatrix, networkMoneySummary, dispatchRecommendation, fleetCapacity, hubLookup, ledgerReconciliation, ledgerCsv, dispatchQueue, createForegroundPositionSharing } from './connected-operations.js?v=marketplace-v1';
import { icon } from './icons.js';
import { roleDefinition, createRoleWorkspaceStore } from './role-workspaces.js';
import { servicePlans, dashboardAreas } from './ecosystem-plan.js';
import { capabilitySamples, createCapabilityStore } from './capability-samples.js';
import { defaultLocationPair, getSamplePoint, samplePoints, searchSamplePoints, buildSampleRoute, sampleMapUrl } from './location-preview.js';
import { REVIEW_DEVICES, REVIEW_CHECKS, createDeviceReview, reviewSummary } from './device-review.js';
import { mapScene, sampleAnchor, ensureInteractiveMap, mountInteractiveMap, pruneInteractiveMaps } from './map-provider.js?v=map-default-v1';

const $=selector=>document.querySelector(selector);
const workspace=$('#workspace'), dialog=$('#detail-dialog'), feedback=$('#feedback');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const deviceReview=createDeviceReview();
const params=new URLSearchParams(location.search);
const hostedMode=document.querySelector('meta[name="nearby-hosted"]')?.content==='database';
const databaseMode=location.protocol!=='file:'&&(hostedMode||params.get('mode')==='database');
const pilotMode=databaseMode||(location.protocol!=='file:'&&params.get('mode')==='pilot');
let customerSignupEnabled=false,registrationEmail="",registrationVerified=false;
let databaseReady=null,realtimeEnabled=false,liveSignal=null,liveConnected=false;
const serverMode=location.protocol!=='file:'&&(params.get('mode')==='server'||pilotMode);
const newStore=()=>serverMode?createConnectedPreviewStore(pilotMode?{base:databaseMode?'/api/v1/database':'/api/v1/pilot',pilot:true,database:databaseMode,hosted:hostedMode}:{}):createPreviewStore({id:makeId});
let pilotAssigned=[],operationsSnapshot=null,operationsError='',operationsSynced='',operationsFilter='all',operationsSearch='';
let store=newStore(),mutationPending=false,autoSync=null,syncLastKey='',syncDeferred=false,interactionHeld=false,interactionTimer=null;
if(serverMode){
  document.body.dataset.connectionMode=databaseMode?'database':pilotMode?'pilot':'server';
  $('.environment').innerHTML=databaseMode?'<span class="env-dot"></span> Database pilot · Development':'<span class="env-dot"></span> Platform v1 · API demo';
  $('.preview-pill').innerHTML=databaseMode?'<span></span> DB pilot':pilotMode?'<span></span> Role pilot':'<span></span> API demo';
  $('.preview-pill').setAttribute('aria-label','Platform Preview v1, API-connected demo');
  $('.preview-pill').title='Platform Preview v1 · API-connected demo';
}else document.body.dataset.connectionMode='offline';
const customerNav=[['home','Home','home'],['send','Send parcel','package'],['activity','Activity','track'],['explore','Explore','grid'],['account','Account','user']];
let view='home',step=1,quote=null,selected=null,activeBooking=null,bookingKey=null,filter='all',searchText='',notificationTimer;
let quoteProblem='', announcementTimer;
let roleWorkspaceStore=createRoleWorkspaceStore('customer'),roleQueueFilter='all',roleSearch='',roleRecordId=null,roleReturnView='role-queue';
let capabilityStore=createCapabilityStore('customer'),capabilityId=null,capRecordId=null,capFilter='all',capSearch='';
let route={...defaultLocationPair,parcelType:'small'};
const emptyParcel=()=>({weightKg:'',description:'',handling:'standard',instructions:'',photo:null});
let parcelDraft=emptyParcel();
const emptyRecipient=()=>({name:"",phone:"",alternatePhone:"",address:"",instructions:""});
let recipientDraft=emptyRecipient();
const handlingLabels={standard:'Standard care',fragile:'Fragile · handle with care',keep_upright:'Keep upright',keep_dry:'Keep dry'};

let pickerField=null,pickerQuery='',pickerSelection=null;
const canBook=()=>['customer','merchant'].includes(store.role);
const roleName=()=>roles.find(r=>r[0]===store.role)?.[1]||'Customer';
const labelForSize=id=>sizes.find(s=>s.id===id)?.name||'Parcel';
const shortId=id=>id.replace('DEMO-','').slice(0,8);
// Use persistent live regions instead of showing a live region and text in the same DOM update.
function announce(message,isError=false){
  clearTimeout(announcementTimer);
  const polite=$('#live-status'),urgent=$('#live-error');
  polite.textContent='';urgent.textContent='';
  announcementTimer=setTimeout(()=>{(isError?urgent:polite).textContent=message;},30);
}
function focusPage(root=workspace){
  const heading=root.querySelector('h1')||root;
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
function focusControl(selector,fallback=workspace){
  const target=$(selector);
  if(target&&!target.disabled){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
  else focusPage(fallback);
}
function notify(message,isError=false){
  announce(message,isError);
  clearTimeout(notificationTimer);
  feedback.hidden=false;
  feedback.className='toast'+(isError?' toast-error':'');
  feedback.textContent=message;
  notificationTimer=setTimeout(()=>{feedback.hidden=true;},4200);
}
const entryRoot=$('#entry'), shell=$('.app-shell');
const portalChoices=[
  ['customer','Customer','Send and track parcels','user'],
  ['merchant','Merchant','Manage orders and deliveries','business'],
  ['rider','Dispatch rider','Walking and vehicle-based delivery','bike'],
  ['owner','Vehicle owner','Manage vehicles and fleet agreements','truck'],
  ['outlet','Nearby Points / hubs','Receive, hold and release parcels','warehouse'],
  ['carrier','Carrier','Manage delivery operations','truck'],
  ['transport_partner','Transport partner','Manage routes and capacity','truck'],
  ['administrator','Administrator','Review and supervise the platform','shield']
];
const portalTitle=role=>portalChoices.find(p=>p[0]===role)?.[1]||'Customer';
const pageRoute=parsePortalPath(location.pathname);
const knownPortal=pageRoute?.role||(portalChoices.some(p=>p[0]===params.get('portal'))?params.get('portal'):null);
const publicPath=location.pathname.replace(/\/$/,'').replace(/\.html$/,'');
const isSignup=pageRoute?pageRoute.stage==='sign-up':params.get('intent')==='signup';
let entryStage=pilotMode?(knownPortal?'pilot-login':publicPath==='/track'?'pilot-track':publicPath==='/estimate'?'pilot-estimate':publicPath==='/network'?'pilot-network':publicPath==='/join-network'?'pilot-join':publicPath==='/points'?'pilot-points':publicPath==='/workspaces'||publicPath.endsWith('role-pilot-v1')?'pilot-portals':'pilot-home'):(knownPortal?'auth':'welcome'), demoProfile=false, demoRole=knownPortal||'customer', entryMode=knownPortal&&!isSignup?'sign-in':'register', codeError=false;
const entryBrand=()=>'<button class="brand entry-brand" data-entry="welcome" aria-label="Nearby welcome"><span class="brand-symbol" aria-hidden="true"></span><span class="brand-wordmark" aria-hidden="true"></span></button>';
const feature=(glyph,title,description)=>`<div class="entry-feature"><span class="service-icon green">${icon(glyph)}</span><div><strong>${title}</strong><p>${description}</p></div></div>`;
// Each public page has a distinct, refreshable URL. The API still checks grants.
const withPilotMode=path=>hostedMode?path:path+'?mode='+(databaseMode?'database':'pilot');
const entryUrl=(role=null,signup=false)=>withPilotMode(role?portalPath(role,signup?'sign-up':'sign-in'):'/workspaces');
const homeUrl=()=>withPilotMode('/');
const estimateUrl=()=>withPilotMode('/estimate');
const publicBookingUrl=()=>databaseMode?estimateUrl():entryUrl('customer');
const networkUrl=()=>withPilotMode('/network');
const joinUrl=()=>withPilotMode('/join-network');
const pointsUrl=()=>withPilotMode('/points');
const providerUrl=p=>entryUrl(p.role,true)+(entryUrl(p.role,true).includes('?')?'&':'?')+'programme='+encodeURIComponent(p.id);
const dashboardUrl=role=>withPilotMode(portalPath(role,'dashboard'));
const portalDetails={
 customer:['Personal','Send something. Stay in control.','Book a parcel, compare delivery options and follow its journey.','package'],
 merchant:['Business','Keep your business moving.','Manage customer orders, bookings and dispatch from one workspace.','business'],
 rider:['Delivery','Every delivery starts here.','See assigned work, collect parcels and record secure handoffs.','bike'],
 owner:['Fleet','Put your fleet to work.','Manage vehicle availability, readiness and assignments.','truck'],
 outlet:['Network','Make every handoff count.','Receive parcels, verify custody and coordinate collection.','warehouse'],
 carrier:['Operations','Run your delivery network.','Coordinate capacity, assignments and shipment status.','truck'],
 transport_partner:['Routes','Connect cities and communities.','Manage linehaul routes, capacity and arrival handoffs.','pin'],
 administrator:['Management','See the whole picture.','Review permissions, exceptions and operational activity.','shield']
};
const landingBrand=()=>'<a class="brand landing-brand" href="'+esc(homeUrl())+'" aria-label="Nearby home"><span class="brand-symbol" aria-hidden="true"></span><span class="brand-wordmark" aria-hidden="true"></span></a>';
let accessRequested=false;
function landingFooter(){return '<footer class="landing-footer"><span>Nearby · Made for Nigeria</span><span>'+icon('shield')+' Invitation-only access · No real deliveries or payments yet</span></footer>'}
function publicHeader(current='home'){
 return `<header class="logistics-header">${landingBrand()}<nav aria-label="Main navigation"><a href="${esc(homeUrl())}" ${current==='home'?'aria-current="page"':''}>Home</a><a href="${esc(networkUrl())}" ${current==='network'?'aria-current="page"':''}>Our network</a><a class="public-sign-in" href="${esc(entryUrl('customer'))}">Sign in</a><a class="logistics-nav-button" href="${esc(entryUrl())}" ${current==='workspaces'?'aria-current="page"':''}><span>Choose workspace</span> ${icon('chevron')}</a></nav></header>`;
}
function publicFooter(){return `<footer class="logistics-footer"><div>${landingBrand()}<small>Moving people, parcels and businesses across Nigeria.</small></div><nav aria-label="Footer navigation"><a href="${esc(networkUrl())}">How it works</a><a href="${esc(entryUrl())}">All workspaces</a></nav><span>${icon('shield')} Invitation-only development · No real deliveries or payments</span></footer>`;}
function landingHome(){
 return `<div class="logistics-site customer-home">${publicHeader()}<div class="logistics-content"><section class="logistics-hero" aria-labelledby="logistics-hero-title"><div class="logistics-hero-photo" role="img" aria-label="Illustrative active Nigerian logistics hub with couriers, delivery vans and parcel loading"></div><div class="logistics-hero-shade"></div><div class="logistics-hero-content"><h1 id="logistics-hero-title"><span>From here.</span><span>To <em>anywhere.</em></span></h1><p>Send across town, across states or across borders. One connected logistics network.</p><div class="logistics-actions"><a class="logistics-cta" href="${esc(publicBookingUrl())}">Send a parcel ${icon('arrow')}</a><a class="customer-signup" href="${esc(entryUrl('customer'))}">Already have an account? Sign in ${icon('chevron')}</a></div></div><div class="logistics-journey" aria-label="Illustrative delivery stages"><div class="journey-top"><span>${icon('track')} THE DELIVERY JOURNEY</span><small>Illustration</small></div><ol class="journey-motion"><li><span>${icon('package')}</span><strong>Pickup</strong></li><li><span>${icon('warehouse')}</span><strong>Hub</strong></li><li><span>${icon('truck')}</span><strong>Linehaul</strong></li><li><span>${icon('check')}</span><strong>Delivery</strong></li></ol><a href="${esc(networkUrl())}">Explore the network ${icon('arrow')}</a></div></section>
 <section class="logistics-launch" aria-label="Start your journey">${databaseMode?'<a href="'+esc(estimateUrl())+'"><span class="launch-icon">'+icon('pin')+'</span><div><strong>Check delivery price</strong><small>Estimate before you sign in</small></div>'+icon('arrow')+'</a>':''}<a href="${esc(withPilotMode('/track'))}"><span class="launch-icon">${icon('track')}</span><div><strong>Track a parcel</strong><small>Follow a shared tracking link</small></div>${icon('arrow')}</a><a href="${esc(pointsUrl())}"><span class="launch-icon">${icon('warehouse')}</span><div><strong>Nearby Points</strong><small>Parcel drop-off and collection network</small></div>${icon('arrow')}</a><a href="${esc(entryUrl('merchant'))}"><span class="launch-icon amber">${icon('business')}</span><div><strong>Move your business</strong><small>Order fulfilment and shipping operations</small></div>${icon('arrow')}</a><a href="${esc(joinUrl())}"><span class="launch-icon blue">${icon('bike')}</span><div><strong>Deliver with Nearby</strong><small>Individuals, shops and fleet partners</small></div>${icon('arrow')}</a></section>
 ${publicServices()}
 <section class="logistics-bottom"><div><h2>One journey. Every department.</h2><p>From booking and dispatch to hub custody and delivery confirmation, each team has its own workspace.</p></div><a class="logistics-text-link" href="${esc(entryUrl())}">Explore all eight workspaces ${icon('arrow')}</a></section></div>${publicFooter()}</div>`;
}
const publicModes=[
 ['road','Road','truck','Local & interstate','Pickup, road transport and delivery. Hub or direct partner handover depends on the journey.','Send by road'],
 ['air','Air','✈','Domestic air freight','Request an estimate based on dimensions, weight and approved partner corridors.','Explore air estimates'],
 ['international','International','track','Cross-border freight','Explore international air, road and sea estimates. Partner review is required before confirmation.','Explore freight estimates']
];
function publicServices(){
 return `<section class="freight-public service-explorer" aria-labelledby="service-explorer-title"><div class="freight-public-title"><h2 id="service-explorer-title">How are we moving it?</h2></div><div class="service-selector" role="group" aria-label="Delivery mode">${publicModes.map(([id,label,glyph],i)=>`<button data-public-mode="${id}" aria-pressed="${i===0}">${glyph==='✈'?'<span aria-hidden="true">✈</span>':icon(glyph)}${label}</button>`).join('')}</div><div id="service-explorer-detail" aria-live="polite">${serviceDetail(publicModes[0])}</div></section>`;
}
function serviceDetail([id,label,glyph,title,description,action]){
 return `<div class="service-detail"><div><h3>${esc(title)}</h3><p>${esc(description)}</p><small>${id==='road'?'Invitation-only test bookings':'Estimates only · no carrier reservation yet'}</small></div><a class="service-detail-link" href="${esc(id==='road'?publicBookingUrl():entryUrl('customer'))}">${esc(action)} ${icon('arrow')}</a></div>`;
}
let guestSelection=null,guestResult=null,guestStep=1,guestAuth='signin',guestAccessRequested=false;
const guestDraftKey='nearby:estimate:v1';
function receiverTrackPage(){
 const valid=/^#[0-9a-f]{64}$/.test(location.hash);
 return `<div class="logistics-site directory-site">${publicHeader()}<div class="logistics-content directory-content"><a class="logistics-back" href="${esc(homeUrl())}">${icon('back')} Nearby home</a><section class="directory-heading"><div><h1>Your parcel.</h1><p>Follow the delivery status using a private link from the sender.</p></div></section><section class="guest-estimate-result" id="receiver-track-result" aria-live="polite"><span class="service-icon green">${icon('track')}</span><h2>${valid?'Check delivery progress':'Tracking link required'}</h2><p>${valid?'This link displays shipment status only. No account is required.':'Ask the sender for a fresh Nearby tracking link.'}</p>${valid&&databaseReady===true?btn('Check status','data-action="receiver-refresh"'):''}<small>Nearby pilot · no real delivery or payment</small></section></div>${publicFooter()}</div>`;
}
async function showReceiverStatus(){
 const token=location.hash.slice(1);if(!/^[0-9a-f]{64}$/.test(token))return;
 const result=$('#receiver-track-result');if(!result)return;
 try{const v=await store.receiverStatus(token);const progress=receiverProgress(v.status);if(!progress)throw Error('Tracking unavailable');
 const checkpoints=publicCheckpoints(v.checkpoints);const confirmed=checkpoints?.length?'<section class="receiver-confirmed"><h3>Recorded handoffs</h3><ol>'+checkpoints.map(e=>'<li><strong>'+esc(checkpointLabels[e.kind])+'</strong><small>'+esc(new Date(e.at).toLocaleString())+'</small></li>').join('')+'</ol></section>':'';
 const journey=progress.stages.length?'<ol class="receiver-journey" aria-label="Delivery milestones">'+progress.stages.map(stage=>'<li class="receiver-milestone '+stage.state+'" '+(stage.state==='current'?'aria-current="step"':'')+'><span class="receiver-milestone-dot">'+icon(stage.state==='current'?'track':stage.state==='earlier'?'check':'package')+'</span><span>'+esc(stage.label)+'<small>'+({earlier:'Earlier stage',current:'Current status',pending:'Upcoming'})[stage.state]+'</small></span></li>').join('')+'</ol>':'';
 result.innerHTML='<span class="service-icon green">'+icon(v.status==='delivered'?'check':'truck')+'</span><h2>'+esc(progress.title)+'</h2><p>'+esc(progress.detail)+'</p><p>Last recorded update: '+esc(new Date(v.updatedAt).toLocaleString())+'</p>'+journey+confirmed+'<div class="receiver-next"><strong>Next expected step</strong><p>'+esc(progress.next)+'</p></div><small>Test shipment status. Exact location and arrival time are not verified here. No contact details, PIN or live rider position is displayed.</small>'+btn('Refresh status','data-action="receiver-refresh"');
 }catch{result.innerHTML='<h2>Tracking unavailable</h2><p>This link may be expired or replaced. Ask the sender for a new link, or try refreshing.</p>'+btn('Try again','data-action="receiver-refresh"');}
}
function openReceiverShare(id){
 networkDialog('Receiver tracking link','Share status without requiring a Nearby account. Creating a new link replaces the previous one. Links expire after seven days. Never share the delivery PIN with the link.',btn('Create new link','data-action="receiver-create" data-id="'+esc(id)+'"')+btn('Revoke existing link','data-action="receiver-revoke" data-id="'+esc(id)+'"','','secondary'));
}
// Sensitive guest fields are kept only in this page's memory, never in URLs,
 // browser storage or anonymous RPCs. The actual price is recalculated after login.
function guestEstimatePage(){
 const sel=guestSelection||{},options=(value)=>samplePoints.map(p=>'<option value="'+esc(p.id)+'" '+(value===p.id?'selected':'')+'>'+esc(p.area+', '+p.city+', '+p.region)+'</option>').join('');
 const titles=['Where to?','What are you sending?','Who is receiving it?','Review your delivery'];
 const subtitles=['Get a price estimate without an account.','Tell us about the packed parcel.','The receiver does not need a Nearby account.','Sign in only when you’re ready to continue.'];
 const steps=['Route','Parcel','Receiver','Review'];
 const progress='<ol class="guest-progress" aria-label="Booking progress">'+steps.map((label,i)=>'<li '+(guestStep===i+1?'aria-current="step"':'')+' class="'+(guestStep>=i+1?'reached':'')+'"><span>'+(i+1)+'</span>'+label+'</li>').join('')+'</ol>';
 const back=guestStep>1?'<button class="text-btn guest-back" data-action="guest-back">'+icon('back')+' Back</button>':'<a class="logistics-back" href="'+esc(homeUrl())+'">'+icon('back')+' Nearby home</a>';
 const parcelForm='<form id="guest-parcel-form" class="landing-form guest-estimate-form" autocomplete="off">'+parcelFields().replace('name="parcelWeight" type="number"','name="parcelWeight" readonly type="number"').replace('Photo ready · submitted when you compare options.','Photo ready · kept on this page until sign-in.').replace('The declared weight is for handling and verification. Pilot prices still use parcel size.','Change the weight on the route step to recalculate the estimate.')+btn('Continue to receiver','type="submit"')+'</form>';
 const receiverForm=recipientFields().replace('id="recipient-form"','id="guest-recipient-form"').replace('class="recipient-form"','class="recipient-form guest-estimate-form"').replace('</form>',btn('Review delivery','type="submit"')+'</form>');
 const estimateForm=`<form id="guest-estimate-form" class="landing-form guest-estimate-form"><label for="guest-pickup">Pickup area</label><select id="guest-pickup" name="pickupId" required><option value="">Choose pickup area</option>${options(sel.pickupId)}</select><label for="guest-dropoff">Delivery area</label><select id="guest-dropoff" name="dropoffId" required><option value="">Choose delivery area</option>${options(sel.dropoffId)}</select><label for="guest-size">Parcel size</label><select id="guest-size" name="parcelType">${sizes.map(x=>'<option value="'+esc(x.id)+'" '+((sel.parcelType||'small')===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')}</select><label for="guest-weight">Weight (kg)</label><input id="guest-weight" type="number" name="weightKg" required min=".01" max="25" step=".01" inputmode="decimal" value="${esc(sel.weightKg||'')}" placeholder="e.g. 2"><p class="parcel-hint">Choose supported pilot areas. No personal details are sent for the estimate.</p>${btn('Calculate estimate','type="submit" '+(databaseReady===true?'':'disabled'))}</form>`;
 const summary=guestStep===4?'<div class="guest-review"><h3>Shipment summary</h3><dl><dt>Pickup</dt><dd>'+esc(pointLabel(getSamplePoint(sel.pickupId)))+'</dd><dt>Destination</dt><dd>'+esc(pointLabel(getSamplePoint(sel.dropoffId)))+'</dd><dt>Parcel</dt><dd>'+esc(labelForSize(sel.parcelType))+' · '+esc(sel.weightKg)+' kg · '+esc(parcelDraft.description)+'</dd><dt>Receiver</dt><dd>'+esc(recipientDraft.name)+' · '+esc(recipientDraft.phone)+'</dd><dt>Delivery address</dt><dd>'+esc(recipientDraft.address)+'</dd></dl></div>':'';
 return `<div class="logistics-site directory-site"><div>${publicHeader()}</div><div class="logistics-content directory-content guest-booking">${back}<section class="directory-heading"><div><h1>${titles[guestStep-1]}</h1><p>${subtitles[guestStep-1]}</p></div></section>${progress}<section class="guest-estimate-layout">${guestStep===1?estimateForm:guestStep===2?parcelForm:guestStep===3?receiverForm:guestCheckoutForm()}<section class="guest-estimate-result" aria-live="polite" id="guest-estimate-result">${guestResult?guestEstimateSummary(guestResult,guestStep===1):'<span class="service-icon green">'+icon('package')+'</span><h2>Estimate your delivery</h2><p>'+(databaseReady===false?'The estimate service is unavailable. Please try again later.':'Choose two service areas and enter the parcel weight.')+'</p><small>No real delivery or payment occurs in this pilot.</small>'}${summary}</section></section><p class="guest-privacy">${icon('shield')} Private details stay on this page until you sign in. Refreshing or leaving clears them. Use fictional details for this pilot.</p></div>${publicFooter()}</div>`;
}
const guestChargeLabels={base:'Base delivery',route:'Distance charge',parcel:'Parcel charge',pickup:'Pickup / direct delivery',originHub:'Origin hub handling',originStorage:'Origin overnight storage',linehaul:'Transport company',destinationHub:'Destination hub handling',destinationStorage:'Destination overnight storage',lastMile:'Final doorstep delivery',platform:'Nearby service fee'};
function guestPriceOptions(v){
 if(!v.options?.length)return '';
 return '<div class="guest-price-options"><h3>Estimated price options</h3>'+v.options.map((o,i)=>'<details class="guest-price-option" '+(i===0?'open':'')+'><summary><span>Option '+(i+1)+'</span><strong>'+money(o.amountMinor)+'</strong></summary><dl>'+Object.entries(guestChargeLabels).filter(([k])=>o.charges[k]>0).map(([k,label])=>'<div><dt>'+esc(label)+'</dt><dd>'+money(o.charges[k])+'</dd></div>').join('')+'</dl></details>').join('')+'<small>Estimate options only. No provider or capacity is reserved.</small></div>';
}
function guestEstimateSummary(v,showContinue=false){
 const range=money(v.minMinor)+(v.minMinor===v.maxMinor?'':' – '+money(v.maxMinor));
 return '<span class="service-icon green">'+icon('check')+'</span><p>'+esc(tariffTypes[v.type])+'</p><h2>'+esc(range)+'</h2><p>'+esc(v.distanceKm)+' km approximate straight-line distance · '+(v.managed?'Manager-configured pilot pricing':'Sample tariff')+'</p><small>Estimate only. Final options and charges are checked after sign-in. No payment or capacity reserved.</small>'+guestPriceOptions(v)+(showContinue?btn('Continue to parcel details','data-action="guest-continue"'):'');
}
function renderGuestEstimate(v){$('#guest-estimate-result').innerHTML=guestEstimateSummary(v,true);}
function customerRegistrationForm(){
 if(registrationVerified)return '<p role="status">Email confirmed. Sign in with the password you created to continue.</p>'+ (entryStage==='pilot-estimate'?btn('Continue to sign in','data-action="guest-auth-signin"'): '<a class="landing-secondary" href="'+esc(entryUrl('customer'))+'">Sign in '+icon('arrow')+'</a>');
 if(registrationEmail)return '<form id="customer-verify-form" class="landing-form"><p>Enter the verification code sent to '+esc(registrationEmail)+'. If you already have an account, sign in instead.</p><label for="customer-email-code">Email verification code</label><input id="customer-email-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required>'+btn('Verify email','type="submit"')+'<button type="button" class="landing-secondary" data-action="customer-registration-reset">Change email or request another code</button></form>';
 return '<form id="customer-register-form" class="landing-form"><label for="customer-register-email">Email address</label><input id="customer-register-email" name="email" type="email" autocomplete="email" maxlength="254" required><label for="customer-register-password">Create password</label><input id="customer-register-password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required><small>Use at least 12 characters.</small><label class="onboarding-consent"><input type="checkbox" name="consent" required><span>I agree to Nearby using my email for account verification and registration.</span></label>'+btn('Create customer account','type="submit"')+'</form>';
}
function guestCheckoutForm(){
 const tabs='<div class="auth-tabs" aria-label="Account action"><button type="button" data-action="guest-auth-signin" '+(guestAuth==='signin'?'aria-current="page"':'')+'>Sign in</button><button type="button" data-action="guest-auth-signup" '+(guestAuth==='signup'?'aria-current="page"':'')+'>New customer</button></div>';
 return '<section class="guest-estimate-form guest-checkout">'+tabs+'<h2>'+(guestAuth==='signin'?'Continue with your account':customerSignupEnabled?'Create your account':'Request a customer account')+'</h2>'+(guestAuth==='signin'?'<form id="guest-login-form" class="landing-form"><label for="pilot-email">Email address</label><input id="pilot-email" name="email" type="email" autocomplete="username" required maxlength="254"><label for="pilot-code">Password</label><input id="pilot-code" name="password" type="password" autocomplete="current-password" required maxlength="256">'+btn('Sign in and confirm price','type="submit"')+'</form>':customerSignupEnabled?customerRegistrationForm():guestAccessRequested?'<p role="status">Request received. Your account is not active yet. Return to sign in when your invitation has been approved.</p>':'<p>Customer accounts still require pilot approval. You can request access without losing the details on this page.</p><form id="guest-invite-form" class="landing-form"><label for="guest-email">Email address</label><input id="guest-email" name="email" type="email" autocomplete="email" required maxlength="254"><label class="onboarding-consent"><input type="checkbox" name="consent" required><span>I agree to Nearby using my email to review my request for up to 30 days.</span></label>'+btn('Request invitation','type="submit"')+'</form>')+'<p id="guest-checkout-error" class="entry-error" role="alert"></p></section>';
}
function renderGuestStep(next){guestStep=next;render();focusPage(entryRoot);}
function continueGuestEstimate(){
 if(!guestSelection||!guestResult)return;
 parcelDraft.weightKg=String(guestSelection.weightKg);
 renderGuestStep(2);
}
function saveGuestParcel(form){const d=new FormData(form);parcelDraft={...parcelDraft,weightKg:String(guestSelection.weightKg),description:String(d.get('parcelDescription')||''),handling:String(d.get('parcelHandling')||'standard'),instructions:String(d.get('parcelInstructions')||'')};}
function guestBack(){if(mutationPending)return;const form=$('#guest-parcel-form');if(form)saveGuestParcel(form);const rec=$('#guest-recipient-form');if(rec)recipientDraft=Object.fromEntries(new FormData(rec));renderGuestStep(Math.max(1,guestStep-1));}
async function submitGuestLogin(email,password){
 const data=validateGuestEstimate(guestSelection),details=validateParcelDetails({...parcelDraft,weightKg:data.weightKg}),recipient=validateRecipient(recipientDraft);
 // Force the customer role; neither the browser route nor draft can grant access.
 await store.setRole('customer',{email,password});
 if(store.role!=='customer')throw Error('A customer account is required.');
 // No private data is persisted through navigation; transition in the same document.
 const draft={route:{pickupId:data.pickupId,dropoffId:data.dropoffId,parcelType:data.parcelType},parcel:details,recipient};
 guestSelection=null;guestResult=null;guestStep=1;guestAccessRequested=false;
 await enterWorkspace(true,undefined,true,draft);
}
function consumeGuestEstimate(){
 try{const raw=sessionStorage.getItem(guestDraftKey);sessionStorage.removeItem(guestDraftKey);if(!raw)return false;const saved=JSON.parse(raw);if(saved.until<Date.now())return false;const draft=validateGuestEstimate(saved.route);route={pickupId:draft.pickupId,dropoffId:draft.dropoffId,parcelType:draft.parcelType};parcelDraft.weightKg=String(draft.weightKg);return true;}catch{return false;}
}
function landingPortals(){
 return `<div class="logistics-site directory-site">${publicHeader('workspaces')}<div class="logistics-content directory-content"><a class="logistics-back" href="${esc(homeUrl())}">${icon('back')} Nearby home</a><section class="directory-heading"><div><h1>Choose your workspace.</h1><p>One connected logistics network. Select your role to sign in or request an invitation.</p></div><div class="directory-emblem" aria-hidden="true">${icon('grid')}</div></section><div class="directory-grid">${portalChoices.map(([id,title,desc,glyph])=>`<a class="directory-card role-${id}" href="${esc(entryUrl(id))}" data-pilot-portal="${id}"><span class="landing-role-icon">${icon(glyph)}</span><span><strong>${esc(title)}</strong><small>${esc(desc)}</small></span><span class="directory-arrow">${icon('arrow')}</span></a>`).join('')}</div><div class="directory-access">${icon('shield')} <div><strong>Your account controls your access.</strong><p>Selecting a role opens its sign-in page. It never grants permissions automatically.</p></div></div></div>${publicFooter()}</div>`;
}
function landingNetwork(){
 const stages=[['customer','package','Book & prepare','Declare the parcel, select a route and review available delivery options.'],['rider','bike','Collect & dispatch','A rider receives an assignment and records the collection.'],['outlet','warehouse','Hub custody','Hub staff verify the reference, receive and release parcels.'],['transport_partner','truck','Connect routes','Transport partners coordinate manifests and interstate movement.'],['rider','shield','Secure delivery','Confirm recipient handoff with the delivery verification process.']];
 return `<div class="logistics-site network-site">${publicHeader('network')}<div class="logistics-content directory-content"><a class="logistics-back" href="${esc(homeUrl())}">${icon('back')} Nearby home</a><section class="network-intro"><div><h1>Every handoff.<br><em>Connected.</em></h1><p>A parcel moves through different teams. Nearby gives each team a dedicated workspace and keeps its authorized journey connected.</p><a class="logistics-cta" href="${esc(entryUrl())}">Choose your workspace ${icon('arrow')}</a></div><div class="network-intro-photo" role="img" aria-label="Illustrative logistics hub receiving parcels and preparing vehicles"></div></section><section class="network-journey-list" aria-label="Parcel journey">${stages.map(([id,glyph,title,desc])=>`<a href="${esc(entryUrl(id))}"><span class="launch-icon">${icon(glyph)}</span><div><strong>${title}</strong><p>${desc}</p></div>${icon('arrow')}</a>`).join('')}</section><div class="directory-access">${icon('shield')}<div><strong>Development network</strong><p>Connected workflows are available to invited testers. No commercial deliveries or payments are enabled.</p></div></div></div>${publicFooter()}</div>`;
}
function providerNetworkPage(pointsOnly=false){
 const programmes=providerProgrammes.filter(p=>!pointsOnly||p.role==='outlet');
 return `<div class="logistics-site directory-site">${publicHeader()}<div class="logistics-content directory-content"><a class="logistics-back" href="${esc(homeUrl())}">${icon('back')} Nearby home</a><section class="network-intro"><div><h1>${pointsOnly?'Nearby <em>Points.</em>':'Earn with <em>Nearby.</em>'}</h1><p>${pointsOnly?'Find reviewed business locations for the future parcel collection network. Booking and drop-off are not yet enabled.':'One delivery network for people, neighbourhood businesses and logistics companies. Choose how you want to participate.'}</p><a class="logistics-cta" href="${esc(pointsOnly?joinUrl():pointsUrl())}">${pointsOnly?'See all partner programmes':'Explore Nearby Points'} ${icon('arrow')}</a></div><div class="network-intro-photo" role="img" aria-label="Illustrative parcel distribution hub"></div></section>${pointsOnly?'<section class="panel" aria-labelledby="points-directory-heading"><h2 id="points-directory-heading">Verified business directory</h2><p>Only reviewed, consented business locations appear here. Do not travel to a site or leave a parcel until Nearby confirms service activation.</p><div id="point-directory-results" aria-live="polite"></div>'+ (databaseMode?btn('Check verified locations','data-action="point-directory"','search','secondary'):'<p>Available on the connected pilot.</p>')+'</section>':''}<section class="directory-grid" aria-label="Partner programmes">${programmes.map(p=>`<a class="directory-card" data-provider-programme="${p.id}" href="${esc(providerUrl(p))}"><span class="landing-role-icon">${icon(p.glyph)}</span><span><strong>${esc(p.label)}</strong><small>${esc(p.description)}</small><small>Request invitation</small></span><span class="directory-arrow">${icon('arrow')}</span></a>`).join('')}</section><div class="directory-access">${icon('shield')}<div><strong>Verification before access</strong><p>Requests do not activate accounts or delivery assignments. Identity, guarantor, business or vehicle checks as applicable will be reviewed through approved secure channels. Do not send sensitive identity documents through an invitation form. Walking and partner-point delivery are not yet commercially active.</p></div></div></div>${publicFooter()}</div>`;
}
function providerProgrammeField(role){
 const choices=providerProgrammes.filter(p=>p.role===role);if(!choices.length)return '';
 const selected=validProviderTrack(role,params.get('programme'))?params.get('programme'):'';
 return '<label for="provider-programme">How would you like to join?</label><select id="provider-programme" name="providerTrack"><option value="">Choose later</option>'+choices.map(p=>'<option value="'+p.id+'" '+(selected===p.id?'selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select><small>Programme selection helps the review team. It does not grant platform access.</small>';
}
function pilotEntryScreen(){
  if(entryStage==='pilot-home')return landingHome();
  if(entryStage==='pilot-estimate')return guestEstimatePage();
  if(entryStage==='pilot-track')return receiverTrackPage();
  if(entryStage==='pilot-network')return landingNetwork();
  if(entryStage==='pilot-join')return providerNetworkPage();
  if(entryStage==='pilot-points')return providerNetworkPage(true);
  if(entryStage!=='pilot-login')return landingPortals();
  const [category,headline,description,glyph]=portalDetails[demoRole]||portalDetails.customer;
  const signup=entryMode==='register';
  const nextSteps={customer:'After approval: sign in, choose your delivery and add receiver details.',merchant:'After approval: confirm your business details and start managing shipments.',rider:'Before any assignment: identity, guarantor and service-area verification. Vehicle documents apply to vehicle-based delivery.',owner:'Before fleet assignments: verify business, ownership, individual riders, vehicle readiness and coverage.',outlet:'Before receiving parcels: verify business, location, responsible staff, storage and collection facilities.',carrier:'After approval: verify your operating coverage and dispatch capacity.',transport_partner:'After approval: verify your company, routes and operating agreement.'};
  const online=!databaseMode||databaseReady===true;
  const loginForm=databaseMode?`<form id="pilot-login-form" class="landing-form"><label for="pilot-email">Email address</label><input id="pilot-email" name="email" type="email" autocomplete="username" required maxlength="254" placeholder="Enter your email address"><label for="pilot-code">Password</label><div class="landing-password"><input id="pilot-code" name="password" type="password" autocomplete="current-password" required maxlength="256" placeholder="Enter your password"><button type="button" data-entry-password aria-label="Show password" aria-pressed="false">Show</button></div>${btn('Sign in to '+portalTitle(demoRole),'type="submit"')}</form>`:`<form id="pilot-login-form" class="landing-form"><label for="pilot-code">Tester access code</label><input id="pilot-code" name="accessCode" type="password" autocomplete="off" required minlength="24" maxlength="256" placeholder="Enter your issued code">${btn('Sign in to '+portalTitle(demoRole),'type="submit"')}</form>`;
  const signupForm=demoRole==='customer'&&customerSignupEnabled?customerRegistrationForm():demoRole==='administrator'?'<div class="onboarding-notice"><strong>Administrator access is assigned privately.</strong><p>Contact the platform owner for an invitation. You cannot create an administrator account yourself.</p></div>':!databaseMode?'<div class="onboarding-notice"><strong>Sign-up is unavailable in the local role preview.</strong><p>Use the dedicated hosted Nearby pilot to request an invitation.</p></div>':accessRequested?'<div class="onboarding-notice" role="status"><strong>Request received.</strong><p>Your request has been recorded for review. No account has been activated. Sign in only after receiving an approved invitation.</p></div>':`<form id="onboarding-request-form" class="landing-form"><label for="onboarding-email">Email address</label><input id="onboarding-email" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="Your email address">${providerProgrammeField(demoRole)}<label class="onboarding-consent"><input type="checkbox" name="consent" required><span>I agree to Nearby using this email to review and contact me about my requested workspace. Requests are available for review for up to 30 days.</span></label>${btn('Request invitation','type="submit"')}</form>`;
  const available=online?(signup?signupForm:loginForm):`<div class="onboarding-notice" role="status"><strong>${databaseReady===null?'Checking connection…':'Secure account access is unavailable.'}</strong><p>${databaseReady===null?'Please wait while Nearby verifies its account service.':'Do not enter your credentials on an unconfigured preview.'}</p>${databaseReady===false?'<a class="landing-secondary" href="'+esc(entryUrl(demoRole,signup))+'">Try again '+icon('arrow')+'</a>':''}</div>`;
  return `<div class="landing-stage auth-stage"><header class="landing-header">${landingBrand()}<a class="landing-nav-cta" href="${esc(entryUrl())}">${icon('back')} All workspaces</a></header><div class="auth-grid"><section class="auth-story"><div class="auth-story-photo role-${esc(demoRole)}" role="img" aria-label="Illustrative Nearby delivery or business operations"></div><div class="auth-story-content"><span class="auth-story-icon">${icon(glyph)}</span><p>${esc(category)} · ${esc(portalTitle(demoRole))}</p><h2>${esc(headline)}</h2><p>${esc(description)}</p></div></section><section class="auth-panel"><div class="auth-role-select"><label for="portal-switch">Your workspace</label><div class="auth-role-switch"><span class="landing-role-icon">${icon(glyph)}</span><select id="portal-switch" aria-label="Choose your workspace">${portalChoices.map(([id,title])=>`<option value="${id}" ${demoRole===id?'selected':''}>${esc(title)}</option>`).join('')}</select></div></div><div class="auth-tabs" aria-label="Account action"><a href="${esc(entryUrl(demoRole))}" ${!signup?'aria-current="page"':''}>Sign in</a><a href="${esc(entryUrl(demoRole,true))}" ${signup?'aria-current="page"':''}>Sign up</a></div><h1>${signup?'Get started.':'Welcome back.'}</h1><p class="auth-lead">${signup?(demoRole==='customer'&&customerSignupEnabled?'Create your account and verify your email.':'Enter your email to request access. We’ll review your application before activating your account.'):'Sign in to your '+esc(portalTitle(demoRole))+' workspace with your invited account.'}</p>${available}${signup&&demoRole!=='administrator'&&!accessRequested&&!(demoRole==='customer'&&customerSignupEnabled)?'<p class="auth-next-step">'+icon('shield')+' '+esc(nextSteps[demoRole])+'</p>':''}<div class="auth-help">${signup?'Already invited?':'New to Nearby?'} <a href="${esc(entryUrl(demoRole,!signup))}">${signup?'Sign in':'Sign up'}</a></div><a class="auth-back" href="${esc(entryUrl())}">${icon('back')} Choose another workspace</a></section></div>${landingFooter()}</div>`;
}
function entryScreen(){
  if(pilotMode)return pilotEntryScreen();
  const welcome=entryStage==='welcome', intro=entryStage==='intro', verify=entryStage==='verify';
  const signIn=entryMode==='sign-in';
  const art=welcome||verify?'merchant':'courier';
  const heroTitle=welcome?'Good things<br> are closer.':intro?'From here<br>to anywhere.':'Your next move<br>starts here.';
  return `<div class="entry-layout ${welcome?'entry-layout-welcome':'entry-layout-step'}">
    <section class="entry-content">
      <header class="entry-header">${entryBrand()}<span class="entry-preview"><span></span> ${serverMode?'Platform v1 · API demo':'Glass V3.1 · Preview'}</span></header>
      <div class="entry-main">
        ${welcome?`<div class="entry-welcome"><div class="entry-tag"><span></span> Built for everyday life in Nigeria</div><h1>Your world.<br><em>Within reach.</em></h1><p class="entry-lead">Send parcels, discover local services and keep your world moving. All from one place.</p>
          <div class="entry-features">${feature('package','Send with confidence','Compare delivery options in seconds.')}${feature('track','Stay in the know','Follow a parcel from pickup to delivery.')}${feature('grid','Discover more','A growing ecosystem of everyday services.')}</div>
          <div class="entry-actions">${btn('Get started','data-entry="intro"')}${btn('Explore the demo','data-entry="guest"','arrow','secondary')}</div>
          <p class="entry-small">Already familiar? <button class="text-btn" data-entry="sign-in">Preview sign-in</button></p></div>`:
        intro?`<div class="entry-step"><button class="back-btn" data-entry="welcome">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 1 of 3"><span class="filled"></span><span></span><span></span></div><h1>Make Nearby<br><em>your own.</em></h1><p class="entry-lead">${entryMode==='sign-in'?'Choose the portal for your sample sign-in.':'Choose how you would like to use Nearby.'}</p><fieldset class="entry-roles"><legend>Start as</legend>${portalChoices.map(([id,title,desc,glyph])=>`<label class="entry-role"><input name="entry-role" type="radio" value="${id}" ${demoRole===id?'checked':''}><span class="service-icon green">${icon(glyph)}</span><span><strong>${title}</strong><small>${desc}</small></span><span class="role-indicator"></span></label>`).join('')}</fieldset><div class="entry-actions">${btn('Continue','data-entry="register"')}<button class="text-btn" data-entry="guest">Skip and explore the demo</button></div></div>`:
        verify?`<div class="entry-step"><button class="back-btn" data-entry="auth-back">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 3 of 3"><span class="filled"></span><span class="filled"></span><span class="filled"></span></div><span class="entry-auth-icon">${icon('shield')}</span><h1>Check your<br><em>sample code.</em></h1><p class="entry-lead">This is a local verification preview. No message is sent and no real account is created.</p><form id="demo-code-form"><label for="demo-code">Demo verification code</label><input id="demo-code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="000000" aria-describedby="demo-code-hint${codeError?' demo-code-error':''}" ${codeError?'aria-invalid="true"':''} required><p id="demo-code-hint" class="demo-code-hint">Use the sample code <strong>246810</strong>.</p>${codeError?'<p id="demo-code-error" class="entry-error" role="alert">That is not the sample code. Try 246810.</p>':''}${btn('Verify and continue','type="submit"')}</form><button class="text-btn" data-entry="guest">Continue as a guest instead</button></div>`:
        `<div class="entry-step"><button class="back-btn" data-entry="intro">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 2 of 3"><span class="filled"></span><span class="filled"></span><span></span></div><h1>${signIn?esc(portalTitle(demoRole))+'<br><em>sign-in.</em>':'Let’s get<br><em>you started.</em>'}</h1><p class="entry-lead">${signIn?'Preview the sign-in experience.':'Preview creating a Nearby account.'} Use the provided sample identity; no personal details are needed.</p><div class="sample-identity"><span class="avatar large">A</span><div><strong>Ada · demo account</strong><small>ada@example.com</small></div><span class="status-chip">Sample</span></div><div class="entry-actions">${btn('Continue with sample account','data-entry="verify"')}${btn('Explore as a guest','data-entry="guest"','','secondary')}</div><p class="entry-small">${signIn?'New to Nearby?':'Already have an account?'} <button class="text-btn" data-entry="${signIn?'intro':'sign-in'}">${signIn?'Get started':'Preview sign-in'}</button></p></div>`}
      </div>
      <footer class="entry-footer"><span>${icon('shield')} No real account, payment or delivery</span><span>Nearby · Nigeria</span></footer>
    </section>
    <aside class="entry-art ${art}" aria-label="${art==='merchant'?'Illustrative local merchant preparing a parcel':'Illustrative courier holding a parcel'}"><div class="entry-art-shade"></div><div class="entry-art-copy"><div class="entry-art-mark" aria-hidden="true"><span class="brand-symbol"></span></div><h2>${heroTitle}</h2><p>${welcome?'Connecting people, businesses and the places between.':'Simple journeys. Thoughtfully connected.'}</p></div></aside>
  </div>`;
}
function showEntry(stage){
  entryStage=stage;codeError=false;render();focusPage(entryRoot);
}
function resetOperations(){void stopForegroundLocation();proofDraft=null;stopDraft={enabled:false,pickup:null,dropoff:null};autoSync?.stop();autoSync=null;liveSignal?.stop();liveSignal=null;liveConnected=false;syncLastKey='';syncDeferred=false;operationsSnapshot=null;operationsError='';operationsSynced='';operationsFilter='all';operationsSearch='';}
async function loadOperations(){
  if(!databaseMode)return;
  try{operationsSnapshot=await store.operations();if(Array.isArray(operationsSnapshot.shipments)){store.acceptShipments(operationsSnapshot.shipments);if(['rider','outlet'].includes(store.role))pilotAssigned=operationsSnapshot.shipments;}operationsError='';operationsSynced=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});syncLastKey=JSON.stringify(operationsSnapshot);}
  catch(error){operationsError=error.message||'Unable to refresh connected operations.';}
}
async function refreshConnected(){
  if(canBook())await store.refresh();
  if(['rider','outlet'].includes(store.role))pilotAssigned=await store.assigned();
  await loadOperations();
}
function syncSurfaceActive(){
  return !entryStage&&!document.hidden&&navigator.onLine!==false&&!mutationPending&&!interactionHeld&&!dialog.open&&['home','activity','role-queue','role-history','network'].includes(view)
    && !document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
}
function syncStatusText(){return operationsError?'Connection interrupted · refresh':liveConnected?'Live connection · '+(operationsSynced||'syncing'):operationsSynced?'Auto-sync · '+operationsSynced:'Connecting…';}
function maintainLiveSignal(){
  if(!liveSignal)return;
  if(!entryStage&&!document.hidden&&navigator.onLine!==false&&['home','activity','role-queue','role-history','network'].includes(view))liveSignal.start();
  else liveSignal.stop();
}
function showSyncStatus(){
  if(operationsError)for(const b of document.querySelectorAll('.ops-card [data-action=ops-advance],.ops-card [data-action=ops-handoff],.ops-card [data-action=network-allocate],.ops-card [data-action=network-receive],.ops-card [data-action=network-release],.ops-card [data-action=network-deliver],.ops-card [data-action=network-settle]'))b.disabled=true;
  for(const label of document.querySelectorAll('[data-sync-status]')){
    label.textContent=syncStatusText();
    label.dataset.syncState=operationsError?'stale':'ok';
  }
}
function renderSyncedWorkspace(){
  // Restore focused controls and open disclosures; never rerender a booking
  // form, a modal, or an input in which someone is typing.
  if(!syncSurfaceActive()){syncDeferred=true;return;}
  const old=document.activeElement, selectors=['data-action','data-view','data-id','data-stage','data-network'];
  const attrs=old&&workspace.contains(old)?selectors.filter(a=>old.hasAttribute(a)).map(a=>'['+a+'="'+CSS.escape(old.getAttribute(a))+'"]'):[];
  const open=[...workspace.querySelectorAll('.ops-card details[open]')].map(el=>({id:el.closest('[data-operation-id]')?.dataset.operationId,selector:el.closest('.dispatch-assessment')?'.dispatch-assessment details':'.ops-details'})).filter(x=>x.id);
  const connectionOpen=!!$('.dept-connection[open]'),practiceOpen=!!$('.practice-drawer[open]');
  const y=window.scrollY;
  render();for(const item of open){const details=$('[data-operation-id="'+CSS.escape(item.id)+'"] '+item.selector);if(details)details.open=true;}
  if(connectionOpen&&$('.dept-connection'))$('.dept-connection').open=true;
  if(practiceOpen&&$('.practice-drawer'))$('.practice-drawer').open=true;
  const next=attrs.length?workspace.querySelector(attrs.join('')):null;
  if(next&&!next.disabled)next.focus({preventScroll:true});
  window.scrollTo({top:y,behavior:'instant'});syncDeferred=false;
}
function startOperationSync(){
  if(!databaseMode)return;
  autoSync?.stop();liveSignal?.stop();liveSignal=null;liveConnected=false;
  const sessionStore=store;
  autoSync=createOperationSync({
    canRun:()=>{const allowed=sessionStore===store&&syncSurfaceActive();if(sessionStore===store&&!allowed&&!entryStage)syncDeferred=true;return allowed;},
    interval:()=>liveConnected?30000:12000,
    read:()=>sessionStore.syncSnapshot(),
    apply:result=>{
      if(sessionStore!==store||entryStage)return;
      // Defer the entire result if a user started an edit while fetching.
      if(!syncSurfaceActive()){syncDeferred=true;return;}
      const changed=operationsError||syncLastKey!==JSON.stringify(result.operations)||JSON.stringify(canBook()?store.list():pilotAssigned)!==JSON.stringify(result.shipments);
      operationsSnapshot=result.operations;operationsError='';syncLastKey=JSON.stringify(result.operations);operationsSynced=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
      sessionStore.acceptShipments(result.shipments);if(['rider','outlet'].includes(store.role))pilotAssigned=result.shipments;
      if(changed){renderSyncedWorkspace();announce('Assigned shipment information updated.');}else{syncDeferred=false;showSyncStatus();}
    },
    onError:error=>{
      if(['session_required','forbidden'].includes(error.code)){const oldRole=store.role;resetOperations();store=newStore();pilotAssigned=[];activeBooking=null;quote=null;parcelDraft=emptyParcel();recipientDraft=emptyRecipient();demoRole=oldRole;showEntry('pilot-login');announce('Your session ended. Sign in again.',true);return;}
      const first=!operationsError;operationsError=error.message||'Unable to synchronize operations.';if(first){renderSyncedWorkspace();showSyncStatus();announce('Connection interrupted. Shipment data may be outdated.',true);}else showSyncStatus();
    }
  });
  autoSync.start();
  if(hostedMode&&realtimeEnabled&&typeof EventSource==='function'){
    liveSignal=createLiveSignal({url:'/api/v1/database/dispatch?nearby_route=sync-stream',onSignal:()=>{if(!syncSurfaceActive())syncDeferred=true;autoSync?.hint();},onState:value=>{liveConnected=value;showSyncStatus();}});
    maintainLiveSignal();
  }
}
// A push notification can arrive between pointerdown and click. Never
// replace actionable DOM controls under a finger or mouse; apply a fresh
// snapshot after the interaction instead. The server still checks every step.
function beginInteraction(){interactionHeld=true;clearTimeout(interactionTimer);}
function endInteraction(){
 clearTimeout(interactionTimer);interactionTimer=setTimeout(()=>{interactionHeld=false;if(syncDeferred)autoSync?.wake();},500);
}
document.addEventListener('pointerdown',e=>{if(workspace.contains(e.target))beginInteraction();},true);
document.addEventListener('pointerup',endInteraction,true);
document.addEventListener('pointercancel',endInteraction,true);
window.addEventListener('blur',endInteraction);
document.addEventListener('keydown',e=>{if(workspace.contains(e.target)&&['Enter',' '].includes(e.key)){beginInteraction();endInteraction();}},true);
document.addEventListener('focusout',()=>{if(syncDeferred)setTimeout(()=>autoSync?.wake(),0);});
window.addEventListener('pagehide',()=>{void stopForegroundLocation();if(entryStage==='pilot-estimate'){parcelDraft=emptyParcel();recipientDraft=emptyRecipient();guestSelection=null;guestResult=null;guestStep=1;guestAuth='signin';guestAccessRequested=false;registrationEmail='';registrationVerified=false;}});
window.addEventListener('pageshow',e=>{if(e.persisted&&entryStage==='pilot-estimate')render();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)void stopForegroundLocation();maintainLiveSignal();if(!document.hidden)autoSync?.wake();});
window.addEventListener('online',()=>{maintainLiveSignal();autoSync?.wake();});
window.addEventListener('offline',()=>{maintainLiveSignal();if(databaseMode&&!entryStage){operationsError='No network connection.';renderSyncedWorkspace();showSyncStatus();}});
async function enterWorkspace(profile,accessCode,restored=false,guestResume=null){
  if(!restored){await store.setRole(profile?demoRole:'customer',accessCode);if(databaseMode){location.replace(dashboardUrl(store.role));return;}}
  if(databaseMode&&restored&&pageRoute?.stage!=='dashboard'){history.replaceState(null,'',dashboardUrl(store.role));}
  pilotAssigned=pilotMode&&['rider','outlet'].includes(store.role)?await store.assigned():[];
  resetOperations();await loadOperations();
  demoProfile=profile;resetRoleWorkspace();networkTab='work';stopDraft={enabled:false,pickup:null,dropoff:null};proofDraft=null;
  entryStage=null;parcelDraft=emptyParcel();recipientDraft=emptyRecipient();step=1;quote=null;selected=null;activeBooking=null;bookingKey=null;quoteProblem='';
  if(guestResume&&store.role==='customer'){
    route=guestResume.route;parcelDraft={...guestResume.parcel,weightKg:String(guestResume.parcel.weightKg)};recipientDraft=guestResume.recipient;
    // A new authenticated quote, never the anonymous estimate, controls the price.
    try{quote=await store.quote({...route,parcelDetails:validateParcelDetails({...parcelDraft,weightKg:Number(parcelDraft.weightKg)})});step=2;notify('Review the current delivery options and price before confirming.');}
    catch(error){quote=null;step=1;quoteProblem=error.message||'Unable to refresh your price. Compare delivery options to retry.';}
    navigate('send');
  }else navigate(databaseMode&&store.role==='customer'&&consumeGuestEstimate()?'send':'home');startOperationSync();
}
async function handleEntry(action){
  if(pilotMode&&action!=='exit'){showEntry('pilot-portals');return;}
  if(action==='guest'){await enterWorkspace(false);return;}
  if(action==='sign-in'){entryMode='sign-in';demoRole='customer';showEntry('intro');return;}
  if(action==='register'){demoRole=$('input[name="entry-role"]:checked')?.value||demoRole;showEntry('auth');return;}
  if(action==='auth-back'){showEntry('auth');return;}
  if(action==='exit'){try{sessionStorage.removeItem(guestDraftKey);}catch{}await stopForegroundLocation();stopDraft={enabled:false,pickup:null,dropoff:null};proofDraft=null;autoSync?.stop();liveSignal?.stop();await store.logout();demoProfile=false;store=newStore();resetRoleWorkspace();demoRole='customer';route={...defaultLocationPair,parcelType:'small'};parcelDraft=emptyParcel();recipientDraft=emptyRecipient();quoteProblem='';pilotAssigned=[];resetOperations();if(pilotMode){location.replace(entryUrl());return;}showEntry('welcome');return;}
  if(['welcome','intro','verify'].includes(action)){if(action==='welcome')entryMode='register';showEntry(action);}
}

function renderNav(){
  if(databaseMode&&!$('#quick-command'))$('.header-right').insertAdjacentHTML('afterbegin',`<button id="quick-command" class="quick-command" data-action="command-open" aria-label="Find a workspace tool" aria-haspopup="dialog">${icon('search')}<span>Find a tool</span><kbd aria-hidden="true">Ctrl K</kbd></button>`);
  const nav=activeNav();let active=view==='role-detail'?roleReturnView:view;
  if(['capability','capability-detail','network'].includes(active))active='home';
  if(store.role==='merchant'&&active==='role-history')active='role-queue';
  if(store.role==='merchant'&&active==='explore')active='home';
  const items=nav.map(([id,label,glyph])=>`<button class="nav-link ${id===active?'active':''}" data-view="${id}" aria-label="${esc(label)}" ${id===active?'aria-current="page"':''}>${icon(glyph)}<span>${id==='send'?'Send parcel':label}</span></button>`).join('');
  $('#desktop-nav').innerHTML=items;
  $('#mobile-nav').innerHTML=nav.map(([id,label,glyph])=>`<button class="mobile-link ${id===active?'active':''}" data-view="${id}" aria-label="${esc(store.role==='merchant'&&id==='activity'?'Track shipments':label)}" ${id===active?'aria-current="page"':''}>${icon(glyph)}<span>${id==='send'?'Send':store.role==='merchant'&&id==='activity'?'Track':label}</span></button>`).join('');
  $('#header-role').textContent=roleName();
  $('.nav-caption').textContent=roleName()+' workspace';
  $('#workspace-switch').setAttribute('aria-label',pilotMode?'Signed-in tester role, '+roleName():'Change preview workspace, '+roleName());
  $('#workspace-switch').disabled=pilotMode;
  $('.sidebar-bottom [data-nav=account]').setAttribute('aria-label','Account options, '+(pilotMode?'Tester account':demoProfile?'Ada, demo account':'Guest preview')+', '+roleName());
  $('#sidebar-profile').textContent=pilotMode?portalTitle(store.role)+' · Test':demoProfile?'Ada · Demo':'Guest preview';
  $('#sidebar-role').textContent=roleName();
  $('#breadcrumb').textContent=['capability','capability-detail'].includes(view)?(currentArea()?.title||'Workspace'):nav.find(n=>n[0]===view)?.[1]||'Overview';
}
function commandItems(){
 const items=activeNav().map(([id,label,glyph])=>({key:'view:'+id,label,detail:'Workspace page',glyph,view:id}));
 if(databaseMode&&operationsSnapshot&&Object.hasOwn(operationsSnapshot,'networkEnabled')){
  const title={customer:'Shipment tools',merchant:'Fulfilment tools',rider:'Duty & tracking',owner:'Fleet desk',outlet:'Hub inventory',carrier:'Allocation desk',transport_partner:'Route control',administrator:'Network oversight'}[store.role];
  for(const [id,label,glyph] of [['work',title,'grid'],['alerts','Shipment updates','clock'],['finance','Test ledger','chart'],...(readinessEnabled()?[['support','Support cases','info']]:[])])items.push({key:'network:'+id,label,detail:'Connected network',glyph,network:id});
 }
 return items;
}
function commandResults(){
 const root=$('#command-results'),query=$('#command-query');if(!root||!query)return;
 const term=query.value.trim().toLowerCase(),items=commandItems().filter(i=>(i.label+' '+i.detail).toLowerCase().includes(term));
 root.innerHTML=items.map(i=>`<button class="command-result" data-command-key="${esc(i.key)}"><span class="command-glyph">${icon(i.glyph)}</span><span><strong>${esc(i.label)}</strong><small>${esc(i.detail)}</small></span>${icon('chevron')}</button>`).join('')||'<p class="command-empty">No matching tools. Try a different search.</p>';
 $('#command-count').textContent=items.length+' '+(items.length===1?'tool':'tools');
}
function openCommand(){
 if(!databaseMode||entryStage||dialog.open||mutationPending)return;
 planDialog(`<header class="plan-heading"><h2 id="dialog-title">Find a tool</h2><p id="dialog-description">Search your ${esc(roleName())} workspace.</p></header><label class="command-input">${icon('search')}<input id="command-query" placeholder="Search pages and tools" type="text" inputmode="search" role="searchbox" autocomplete="off" aria-label="Search workspace tools"></label><small id="command-count" role="status" class="command-count"></small><div id="command-results" class="command-results"></div>`);
 commandResults();$('#command-query').focus();
}
function chooseCommand(key){
 const item=commandItems().find(i=>i.key===key);if(!item)return;
 dialogOpener=null;dialog.close();
 if(item.view){navigate(item.view);return;}
 if(item.network){networkTab=item.network;view='network';render();focusPage();}
}
document.addEventListener('keydown',e=>{
 if(databaseMode&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!entryStage&&!dialog.open&&!mutationPending){e.preventDefault();openCommand();}
 if(e.target.id==='command-query'&&e.key==='Escape'&&dialog.open&&!mutationPending){e.preventDefault();dialog.close();return;}
 if(e.target.id==='command-query'&&e.key==='Enter'){const first=$('#command-results .command-result');if(first){e.preventDefault();chooseCommand(first.dataset.commandKey);}}
});
function navigate(next,reset=false,preserveFilters=false){
  const nav=activeNav();
  if(!nav.some(n=>n[0]===next)&&!(store.role==='merchant'&&['explore','role-history'].includes(next))&&next!=='send')return;
  if(next==='send'&&!canBook()){notify('Choose the customer or merchant workspace to send a sample parcel.',true);next='account';}
  if(!preserveFilters&&['role-queue','role-history'].includes(next)){roleQueueFilter='all';roleSearch='';}
  if(databaseMode&&view!==next&&['home','activity','role-queue','role-history'].includes(next)){operationsFilter='all';operationsSearch='';}
  if(reset&&next==='send'){recipientDraft=emptyRecipient();stopDraft={enabled:false,pickup:null,dropoff:null};step=1;quote=null;selected=null;bookingKey=null;quoteProblem='';}
  if(next==='activity'){activeBooking=null;filter='all';searchText='';}
  view=next;render();
  focusPage();
}
function btn(label,attrs='',glyph='arrow',variant='primary'){
  return `<button class="btn ${variant}" ${attrs}>${esc(label)}${glyph?icon(glyph):''}</button>`;
}
function pointLabel(p){return p.area+', '+p.city;}
function selectedRoute(){
 if(networkEnabled()&&route.pickupId===route.dropoffId){const point=getSamplePoint(route.pickupId);return {pickup:point,dropoff:point,type:'local',label:'Within city'};}
 return buildSampleRoute(route.pickupId,route.dropoffId);
}
function locationButton(field,point,label){
  return `<button type="button" class="location-field" data-action="pick-location" data-field="${field}" aria-label="${label}: ${esc(point.label)}. Choose example location"><span class="location-pin ${field==='dropoffId'?'dropoff':''}">${field==='pickupId'?'A':'B'}</span><span><small>${label}</small><strong>${esc(pointLabel(point))}</strong><small>${esc(point.region)} · Sample area</small></span>${icon('chevron','chevron')}</button>`;
}
function mapSurface(kind,attrs=''){
  return `<div class="map-surface ${kind==='picker'?'picker-map-surface':'route-map-surface'}" data-map-state="pending" ${attrs} aria-busy="true"><div class="interactive-map-host" inert aria-hidden="true"></div><div class="map-placeholder" aria-hidden="true"><span class="map-loading-spinner"></span><strong>Loading map…</strong></div></div>`;
}
function mapProviderFooter(){
  return `<div class="map-provider-controls"><small class="map-provider-status" role="status">Loading MapLibre map…</small><button type="button" class="map-retry text-btn" data-action="retry-live-map" hidden>Retry map ${icon('arrow')}</button></div>`;
}
function routeDiagram(r,compact=false){
  if(!r.pickup||!r.dropoff)return '';
  const precise=!!r.stops;const url=r.pickup.id===r.dropoff.id?'':sampleMapUrl(r.pickup.id,r.dropoff.id);
  return `<section class="route-map-card ${compact?'map-compact':''}" aria-label="Route map preview"><div class="route-map-heading"><div><h3>${esc(r.label)}</h3><p>${esc(r.pickup.region===r.dropoff.region?r.pickup.region:r.pickup.region+' → '+r.dropoff.region)}</p></div><span class="map-demo-label">${precise?'Declared pins':'Sample'}</span></div><div class="route-diagram">${mapSurface('route',`data-pickup="${esc(r.pickup.id)}" data-dropoff="${esc(r.dropoff.id)}" ${precise?'data-precise="true" data-stops="'+esc(JSON.stringify(r.stops))+'"':''}`)}<div class="map-legend"><span><i>A</i>Pickup</span><span><i>B</i>Delivery</span></div>${mapProviderFooter()}</div><div class="map-caption"><small>${precise?esc(r.stops.straightLineKm)+' km straight-line · not a road route':'No road route or live distance'}</small>${url&&!precise?'<a class="map-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">External directions '+icon('arrow')+'</a>':''}</div></section>`;
}
function parcelFields(){
  const p=parcelDraft;
  return `<fieldset class="parcel-fields"><legend>Parcel information</legend>
    <p class="parcel-hint">Tell us what will be handed over. All test parcels must weigh 0.01–25 kg.</p>
    <label class="parcel-label" for="parcel-weight">Actual weight <span>*</span></label>
    <div class="parcel-unit"><input id="parcel-weight" name="parcelWeight" type="number" inputmode="decimal" min="0.01" max="25" step="0.01" required value="${esc(p.weightKg)}" placeholder="e.g. 1.50"><span>kg</span></div>
    <label class="parcel-label" for="parcel-description">Contents / description <span>*</span></label>
    <textarea id="parcel-description" name="parcelDescription" rows="3" minlength="3" maxlength="250" required placeholder="e.g. Two shirts packed in a sealed carton">${esc(p.description)}</textarea>
    <label class="parcel-label" for="parcel-handling">Special handling</label>
    <select id="parcel-handling" name="parcelHandling">${Object.entries(handlingLabels).map(([key,label])=>`<option value="${key}" ${p.handling===key?'selected':''}>${esc(label)}</option>`).join('')}</select>
    <label class="parcel-label" for="parcel-instructions">Packaging or handling notes <small>Optional</small></label>
    <textarea id="parcel-instructions" name="parcelInstructions" rows="2" maxlength="250" placeholder="e.g. Sealed carton, do not stack">${esc(p.instructions)}</textarea>
    <div class="parcel-photo-field"><label class="parcel-label" for="parcel-image">Parcel photo <small>Optional</small></label><p class="parcel-hint">Photograph the packed parcel for reference at handovers. Do not include IDs, private documents or address labels.</p>
      <input id="parcel-image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" aria-describedby="parcel-photo-status">
      <div id="parcel-photo-preview">${parcelPhotoPreview()}</div><p id="parcel-photo-status" class="parcel-hint" role="status">${p.photo?'Photo ready · submitted when you compare options.':'Choose a photo or use your phone camera if available.'}</p></div>
    <p class="parcel-hint">The declared weight is for handling and verification. Pilot prices still use parcel size.</p>
  </fieldset>`;
}
function parcelPhotoPreview(){
  return isParcelPhoto(parcelDraft.photo)?`<div class="parcel-image-preview"><img src="${esc(parcelDraft.photo)}" alt="Selected parcel photo"><button type="button" class="btn secondary" data-action="remove-parcel-photo">Remove photo</button></div>`:'';
}
function parcelRecord(r,bookingId=null){
  const p=r?.parcelDetails;
  if(!p)return '';
  const picture=isParcelPhoto(p.photo)?p.photo:(!bookingId&&p.hasPhoto&&isParcelPhoto(parcelDraft.photo)?parcelDraft.photo:null);
  return `<section class="parcel-record" aria-label="Declared parcel details"><h3>${icon('package')} Declared parcel details</h3><dl><div><dt>Actual weight</dt><dd>${esc(p.weightKg)} kg</dd></div><div><dt>Contents</dt><dd>${esc(p.description)}</dd></div><div><dt>Handling</dt><dd>${esc(handlingLabels[p.handling]||p.handling)}</dd></div>${p.instructions?`<div><dt>Instructions</dt><dd>${esc(p.instructions)}</dd></div>`:''}</dl>${picture?`<img class="parcel-record-photo" src="${esc(picture)}" alt="Sender's packed parcel photo">`:p.hasPhoto&&bookingId&&databaseMode?btn('View parcel photo','data-action="view-parcel-photo" data-id="'+esc(bookingId)+'"','arrow','secondary'):''}</section>`;
}
async function compressParcelPhoto(file){
  if(!file||file.size>15*1024*1024||!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type))throw Error('Choose a JPEG, PNG, WebP or supported iPhone photo up to 15 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>60000000)throw Error('Choose a smaller photo.');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    for(const size of [1000,800,640,480,360]){
      const scale=Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [0.82,0.65,0.5]){
        const jpeg=canvas.toDataURL('image/jpeg',quality);
        if(jpeg.length<=PARCEL_PHOTO_MAX&&isParcelPhoto(jpeg))return jpeg;
      }
    }
    throw Error('Could not compress this picture. Choose a smaller one.');
  }catch(e){throw Error(e.message==='Choose a smaller photo.'||e.message==='Could not compress this picture. Choose a smaller one.'?e.message:'This image format could not be opened. Try JPEG or PNG.');}
  finally{URL.revokeObjectURL(url);}
}
function stopDefault(which){
 const field=which==='pickup'?'pickupId':'dropoffId',point=getSamplePoint(route[field]),[lng,lat]=sampleAnchor(point.id);
 return {address:'',lng:String(lng),lat:String(lat)};
}
function detailedStops(){
 if(!networkEnabled())return '';
 const controls=['pickup','dropoff'].map(which=>{
   const p=stopDraft[which]||stopDefault(which),label=which==='pickup'?'Pickup':'Delivery';
   return '<div class="net-stop-edit"><strong>'+label+' address</strong><label>Test address<input name="'+which+'Address" value="'+esc(p.address)+'" maxlength="160" placeholder="Fictional street or depot name"></label><div class="net-coordinate-grid"><label>Latitude<input name="'+which+'Lat" type="number" min="4" max="14" step="any" value="'+esc(p.lat)+'"></label><label>Longitude<input name="'+which+'Lng" type="number" min="2" max="15" step="any" value="'+esc(p.lng)+'"></label></div><button type="button" class="btn secondary" data-action="network-pick-pin" data-id="'+which+'">'+icon('pin')+' Choose '+which+' pin on map</button></div>';
 }).join('');
 return '<fieldset class="net-stops-field"><legend>Precise test addresses</legend><label class="net-toggle"><input name="preciseStops" type="checkbox" '+(stopDraft.enabled?'checked':'')+'> Include exact address text and map pins</label><div id="network-stop-fields" '+(stopDraft.enabled?'':'hidden')+'>'+controls+'<p class="net-note">Pins must be close to their selected service areas. Use fictional test addresses only. The straight-line preview is not geocoded road routing or a fare calculation.</p></div></fieldset>';
}
function saveStopDraft(form){
 if(!networkEnabled()||!form?.elements.preciseStops)return;
 const fd=new FormData(form);stopDraft.enabled=fd.has('preciseStops');
 for(const key of ['pickup','dropoff'])stopDraft[key]={address:String(fd.get(key+'Address')||''),lng:String(fd.get(key+'Lng')||''),lat:String(fd.get(key+'Lat')||'')};
}
function declaredStops(){
 if(!networkEnabled()||!stopDraft.enabled){
   if(route.pickupId===route.dropoffId)throw Error('For delivery within one service area, add two different precise test pins.');
   return null;
 }
 const result={};
 for(const key of ['pickup','dropoff']){
   const p=stopDraft[key];if(!p?.address.trim()||p.address.trim().length<3||!p.lng.trim()||!p.lat.trim()||!Number.isFinite(Number(p.lng))||!Number.isFinite(Number(p.lat)))throw Error('Enter both test addresses and choose their map pins.');
   result[key]={address:p.address.trim(),lng:Number(p.lng),lat:Number(p.lat)};
 }
 return result;
}
function precisePinDialog(which){
 if(!['pickup','dropoff'].includes(which))return;
 saveRoute($('#route-form'));stopDraft.enabled=true;pinTarget=which;
 const p=stopDraft[which]||stopDefault(which);const position={lng:Number(p.lng),lat:Number(p.lat)};
 networkDialog('Choose '+which+' pin','Tap the map near your selected service area. You can also type the coordinates directly.',
 '<div class="route-diagram network-dialog-map">'+mapSurface('route','data-network-pin="true" data-precise="true"')+mapProviderFooter()+'</div><form id="network-pin-form" class="network-form"><div class="net-coordinate-grid"><label>Latitude<input name="lat" id="net-pin-lat" type="number" min="4" max="14" step="any" required value="'+esc(position.lat)+'"></label><label>Longitude<input name="lng" id="net-pin-lng" type="number" min="2" max="15" step="any" required value="'+esc(position.lng)+'"></label></div>'+btn('Use this pin','type="submit"','check')+'</form>');
 const surface=$('[data-network-pin]');
 const scene=()=>[{id:'pin',number:which==='pickup'?'A':'B',label:'Declared test pin',tone:'selected',coordinates:[Number($('#net-pin-lng').value),Number($('#net-pin-lat').value)],precise:true}];
 ensureInteractiveMap(surface,scene(),{chooseCoordinate:coords=>{
   $('#net-pin-lat').value=coords.lat.toFixed(5);$('#net-pin-lng').value=coords.lng.toFixed(5);
   ensureInteractiveMap(surface,scene());
 }});
}

let previewTimer,previewSequence=0,previewCache=null;
const tariffTypes={local:'Within city · intrastate',intrastate:'Between cities · same state / FCT',interstate:'Across state / FCT boundaries'};
function estimateCard(r){return '<section class="estimate-card" aria-label="Delivery price estimate"><small>'+esc(tariffTypes[r.type]||r.label)+'</small><div id="price-preview" role="status" aria-live="polite">Enter parcel weight for a price estimate.</div></section>';}
function schedulePricePreview(){
 clearTimeout(previewTimer);const seq=++previewSequence,el=$('#price-preview');if(!databaseMode||!el)return;
 const weightKg=Number(parcelDraft.weightKg);if(!Number.isFinite(weightKg)||weightKg<.01||weightKg>25||Math.abs(weightKg*100-Math.round(weightKg*100))>.000001){el.textContent='Enter a valid parcel weight to see estimated prices.';return;}
 let stops;try{stops=declaredStops();}catch(e){el.textContent=e.message;return;}
 const data={pickupId:route.pickupId,dropoffId:route.dropoffId,parcelType:route.parcelType,weightKg,stops};
 const key=JSON.stringify([store.role,data]);const show=v=>{
  if(seq!==previewSequence||!el.isConnected)return;
  const amounts=v.offers?.map(o=>o.amount?.minor).filter(Number.isSafeInteger)||[];
  if(!amounts.length){el.textContent='No current delivery prices.';return;}
  const availability={eligible:'Required teams appear eligible now. Capacity is not reserved.',unavailable:'Required pickup or destination team unavailable. Try again later.',legacy_pilot:'Fixed-account test workflow; automatic dispatch not enabled.'}[v.serviceAvailability];
  el.innerHTML=(availability?'<span class="availability-indicator '+(v.serviceAvailability==='unavailable'?'availability-blocked':'')+'">'+esc(availability)+'</span>':'')+'<strong>'+money(Math.min(...amounts))+(Math.max(...amounts)!==Math.min(...amounts)?' – '+money(Math.max(...amounts)):'')+'</strong><span>'+esc(v.distanceKm)+' km straight-line estimate · '+(v.journeyRevision?'Journey pricing v'+esc(v.journeyRevision):v.managed?'Manager tariff v'+esc(v.tariffRevision):'Sample rates · tariff not yet published')+'</span><small>Not road distance. Compare options for a 15-minute test quote. No payment collected.</small>';
 };
 if(previewCache?.key===key&&Date.now()-previewCache.at<15000){show(previewCache.value);return;}
 el.textContent='Calculating estimated delivery prices…';
 previewTimer=setTimeout(async()=>{try{const v=await store.pricePreview(data);if(seq!==previewSequence)return;previewCache={key,at:Date.now(),value:v};show(v);}catch(e){if(seq===previewSequence&&el.isConnected)el.textContent='Estimate unavailable. Check your locations or compare delivery options.';}},350);
}
function tariffBand(type,b){
 return '<div class="tariff-band" data-band-route="'+type+'"><label>Up to km<input required type="number" name="maxKm" min="1" max="3000" step="1" value="'+esc(b.maxKm)+'"></label>'+[['baseMinor','Base (₦)'],['perKmMinor','Per km (₦)'],['perKgMinor','Per kg (₦)'],['standardMinor','Standard extra (₦)'],['expressMinor','Express extra (₦)']].map(([k,l])=>'<label>'+l+'<input required type="number" min="0" max="100000" step=".01" name="'+k+'" value="'+esc(b[k]/100)+'"></label>').join('')+btn('Remove band','type="button" data-action="tariff-remove"','','secondary')+'</div>';
}
const draftBand=()=>({maxKm:3000,baseMinor:100000,perKmMinor:10000,perKgMinor:10000,standardMinor:20000,expressMinor:50000});
function openTariffEditor(settings){
 const rules=settings.rules||Object.fromEntries(Object.keys(tariffTypes).map(k=>[k,[draftBand()]]));
 planDialog('<header class="plan-heading"><h2 id="dialog-title">Delivery tariffs</h2><p id="dialog-description">'+(settings.revision?'Published version '+esc(settings.revision):'No rates published. The draft values are examples only; replace them with approved rates.')+' Each band applies its rate to the entire distance. Final band must end at 3000 km. Rates use straight-line estimates for private testing only.</p></header><form id="tariff-form" class="network-form" data-revision="'+esc(settings.revision)+'">'+Object.entries(tariffTypes).map(([k,label])=>'<fieldset class="tariff-group"><legend>'+esc(label)+'</legend><div data-tariff-group="'+k+'">'+rules[k].map(b=>tariffBand(k,b)).join('')+'</div>'+btn('Add distance band','type="button" data-action="tariff-add" data-id="'+k+'"','','secondary')+'</fieldset>').join('')+'<p>Publishing changes future test quotes only; previously issued quotes retain their price.</p>'+btn('Publish test tariffs','type="submit"','check')+'</form>');
}

const journeyMoneyFields={dispatchBase:'Dispatch base',dispatchKm:'Dispatch per estimated km',dispatchKg:'Dispatch per kg',hubHandling:'Hub handling per visit',storageNight:'Storage per overnight',linehaulBase:'General linehaul base',linehaulKm:'General linehaul per km',linehaulKg:'General linehaul per kg',platformFee:'Nearby service fee'};
const journeySplitFields={riderBps:'Rider share (%)',ownerBps:'Vehicle owner share (%)',carrierBps:'Carrier coordination share (%)'};
function openJourneySettings(settings){
 const r=settings.rules||{},regions=[...new Set(samplePoints.map(p=>p.region))];
 networkDialog('Journey pricing rules',settings.revision?'Published test policy v'+settings.revision+'. New quotes use these rates; booked prices never change.':'No journey policy published. Enter approved test tariffs; no real prices are assumed.',
 '<form id="journey-form" class="network-form" data-revision="'+esc(settings.revision)+'"><fieldset class="tariff-group"><legend>Per-leg tariffs (₦)</legend><div class="market-grid">'+Object.entries(journeyMoneyFields).map(([k,label])=>'<label>'+esc(label)+'<input name="'+k+'" type="number" min="'+(['dispatchBase','linehaulBase'].includes(k)?1:0)+'" max="100000" step=".01" required value="'+(r[k]==null?'':esc(r[k]/100))+'"></label>').join('')+'</div><small>Approved partner corridor linehaul charges override the general linehaul rate.</small></fieldset><fieldset class="tariff-group"><legend>Planned overnight storage</legend><div class="market-grid">'+[['originNights','Origin hub nights'],['destinationNights','Destination hub nights']].map(([k,label])=>'<label>'+label+'<input name="'+k+'" type="number" min="0" max="7" step="1" required value="'+esc(r[k]??0)+'"></label>').join('')+'</div><small>Actual Lagos-time midnight crossings are reconciled after release. No automatic additional customer charge.</small></fieldset><fieldset class="tariff-group"><legend>Dispatch allocation (must total 100%)</legend><div class="market-grid">'+Object.entries(journeySplitFields).map(([k,label])=>'<label>'+esc(label)+'<input name="'+k+'" type="number" min="0" max="100" step=".01" required value="'+(r[k]==null?'':esc(r[k]/100))+'"></label>').join('')+'</div></fieldset><fieldset class="tariff-group"><legend>Hub reference areas</legend><p>Choose the operational reference area in each supported region. Distances are estimates, not exact road routes. Unsupported regions have no journey quote.</p>'+regions.map(region=>'<label>'+esc(region)+'<select name="hub:'+esc(region)+'"><option value="">Not configured</option>'+samplePoints.filter(p=>p.region===region).map(p=>'<option value="'+esc(p.id)+'" '+(r.hubs?.[region]===p.id?'selected':'')+'>'+esc(p.area+', '+p.city)+'</option>').join('')+'</select></label>').join('')+'</fieldset>'+btn('Publish journey test policy','type="submit"','check')+'</form>');
}
function openJourneyEarnings(rows){
 const names={pickup:'Pickup / direct trip',originHub:'Origin handling',originStorage:'Origin overnight storage',linehaul:'Linehaul',destinationHub:'Destination handling',destinationStorage:'Destination overnight storage',lastMile:'Final delivery',platform:'Nearby service'};
 networkDialog('Journey earnings','Amounts are allocated to your actual assignments and become eligible at custody milestones. Storage is capped by the agreed quote. No actual funds were collected or paid.',
 (rows.length?rows.map(r=>'<article class="market-partner"><div class="network-section-head"><div><strong>'+esc(names[r.component]||r.component)+'</strong><p>'+esc(r.tracking)+' · '+esc(r.role)+'</p></div><strong>'+money(r.amountMinor)+'</strong></div><small>'+esc(r.state.replaceAll('_',' '))+(r.quotedMinor!==r.amountMinor?' · Quoted '+money(r.quotedMinor):'')+'</small></article>').join(''):'<p class="muted">No journey allocations yet.</p>')+btn('Refresh earnings','data-action="journey-earnings"','arrow','secondary'));
}
function journeyCustomerNote(o){
 if(!o?.journey)return '';
 const j=o.journey;
 return '<div class="net-note">Estimated legs: '+esc(j.pickupKm)+' km pickup/direct'+(j.linehaulKm?' · '+esc(j.linehaulKm)+' km linehaul':'')+(j.lastMileKm?' · '+esc(j.lastMileKm)+' km final delivery':'')+'. Planned storage: '+esc(j.originNights)+' origin / '+esc(j.destinationNights)+' destination nights. Fixed quote; unexpected delay never adds a charge.</div>';
}
function journeyStorageNote(r){
 const s=r?.network?.financial?.storage;if(!s)return '';
 const actual=x=>x==null?'Awaiting release':String(x);
 return '<div class="market-partner"><strong>Hub storage reconciliation</strong><p>Origin: '+esc(s.originPlanned)+' planned / '+esc(actual(s.originActual))+' actual nights · Destination: '+esc(s.destinationPlanned)+' planned / '+esc(actual(s.destinationActual))+' actual nights.</p><p>Unused storage credit reserve: '+money(s.unusedMinor)+' · Uncharged overstay: '+money(s.overstayMinor)+'</p><small>No extra customer charge. No actual refund or payment.</small>'+(store.role==='administrator'&&r.status==='delivered'&&s.reviewRequired&&!s.reviewed?networkBtn('Review storage variance','journey-review',r.id,'check'):'')+(s.reviewed?'<p>Manager reviewed variance.</p>':'')+'</div>';
}
let marketplaceSnapshot=null,merchantBatchSnapshot=[],merchantBatchCurrent=null,batchDraftKey=null,returnsSnapshot=[];
function areaName(id){const p=getSamplePoint(id);return p?p.area+', '+p.city:id;}
function marketplacePanel(snapshot){
 marketplaceSnapshot=snapshot;
 const admin=store.role==='administrator',h=snapshot.hybrid;
 const profile=snapshot.partners.map(p=>'<article class="market-partner"><div class="network-section-head"><div><h3>'+esc(p.companyName)+'</h3><p>Partner-operated portal · no live external API</p></div><span class="net-chip '+(p.state==='approved'?'net-green':'net-wait')+'">'+esc(p.state)+'</span></div>'+
 (admin?'<div class="network-form-actions">'+btn(p.state==='approved'?'Pause new bookings':'Approve test partner','data-action="market-review" data-id="'+esc(p.providerId)+'" data-stage="'+(p.state==='approved'?'paused':'approved')+'"','check','secondary')+'</div>':'')+
 (p.rates.length?'<div class="market-rate-list">'+p.rates.map(r=>'<div><strong>'+esc(areaName(r.originArea))+' → '+esc(areaName(r.destinationArea))+'</strong><small>'+money(r.totalMinor)+' · '+esc(r.maxKg)+' kg max · '+esc(r.etaHours)+'h · '+(r.enabled?'Enabled':'Paused')+'</small>'+(admin&&p.state==='approved'?btn('Edit rate','data-action="market-rate" data-id="'+esc(p.providerId)+'" data-stage="'+esc(r.id)+'"','','secondary'):'')+'</div>').join('')+'</div>':'<p class="muted">No manager-approved test rates.</p>')+
 (admin&&p.state==='approved'?btn('Publish corridor test rate','data-action="market-rate" data-id="'+esc(p.providerId)+'"','arrow','secondary'):'')+'</article>').join('');
 networkDialog(admin?'Logistics integration centre':'Partner company workspace',admin?'Review company identity independently before approval. Approved portal operators can report their own shipment progress. Live external integrations and payments remain disconnected.':'Submit your company for manager review. An existing invitation and membership are required; approval does not connect an external API.',
 (admin?'<form class="network-form market-rule" id="hybrid-rule-form" data-revision="'+esc(h.revision)+'"><h3>Hybrid routing policy</h3><label><input type="checkbox" name="enabled" '+(h.directEnabled?'checked':'')+'> Allow eligible direct city delivery</label><div class="market-grid"><label>Maximum estimate km<input type="number" min="1" max="50" step=".01" name="km" required value="'+esc(h.maxKm)+'"></label><label>Maximum parcel kg<input type="number" min=".01" max="25" step=".01" name="kg" required value="'+esc(h.maxKg)+'"></label></div><p class="net-note">Local direct delivery and approved interstate terminal handovers use independent custody checks. Destination hub coverage is still required.</p>'+btn('Save routing policy','type="submit"','check')+'</form>':'')+
 (!admin&&!snapshot.partners.length?'<form id="market-apply-form" class="network-form"><label>Registered company name<input name="companyName" minlength="2" maxlength="80" required placeholder="Your logistics company"></label>'+btn('Submit for review','type="submit"','check')+'</form>':'')+
 '<div class="market-partner-list">'+(profile||'<p class="muted">No company applications yet.</p>')+'</div>'+
 (admin?'<div class="market-candidates"><h3>External integration candidates</h3><p>Authorization, official API credentials and commercial agreement are required. None has been activated.</p><p>GIG Logistics · GIG Mobility · DHL Express · Independent carriers</p></div>':'')+
 btn('Air & international freight','data-action="freight"','arrow','secondary')+(admin?btn('Journey pricing rules','data-action="journey-settings"','chart','secondary'):'')+btn('Refresh','data-action="marketplace"','arrow','secondary'));
}
const freightModes={domestic_air:'Domestic air',international_air:'International air',international_road:'Cross-border road',sea:'Sea freight'};
const freightFeeLabels={pickup:'Pickup',originHandling:'Origin handling',freightBase:'Freight base',perKg:'Freight per chargeable kg',destinationHandling:'Destination handling',lastMile:'Final-mile delivery',brokerage:'Brokerage service (not duties)',platform:'Nearby fee'};
const freightComponentLabels={...freightFeeLabels,freight:'Transport charge'};
const freightMoney=amount=>money(amount);
const freightRoute=r=>r.originCity+' ('+r.originCountry+') → '+r.destinationCity+' ('+r.destinationCountry+')';
function freightLaunch(){
 if(!databaseMode||!['customer','merchant','transport_partner','administrator'].includes(store.role))return '';
 const title=store.role==='administrator'?'Freight corridors & tariffs':store.role==='transport_partner'?'Freight review desk':'Air & international freight';
 const note=store.role==='administrator'?'Approve routes and pricing for verified partners.':store.role==='transport_partner'?'Review assigned freight estimate requests.':'Compare air, cross-border road and sea estimates.';
 return '<section class="freight-launch"><span class="freight-launch-symbol" aria-hidden="true">✈</span><div><h2>'+esc(title)+'</h2><p>'+esc(note)+'</p></div>'+btn('Open freight desk','data-action="freight"','arrow','secondary')+'</section>';
}
function extraReceiverFields(prefix=''){
 const field=(name,label,attrs)=>'<label>'+label+'<input name="'+esc(prefix+name)+'" '+attrs+'></label>';
 return '<div class="receiver-contact-fields"><h4>Receiver details</h4>'+field('name','Full name','required minlength="2" maxlength="100" autocomplete="off"')+field('phone','Phone number','required type="tel" maxlength="32" autocomplete="off" placeholder="+country code"')+field('address','Delivery address','required minlength="3" maxlength="160" autocomplete="off"')+'<details class="recipient-extra"><summary>Additional details (optional)</summary>'+field('alternatePhone','Alternative phone','type="tel" maxlength="32" autocomplete="off"')+field('instructions','Delivery instructions','maxlength="200" autocomplete="off"')+'</details></div>';
}
function readExtraReceiver(data,prefix=''){
 return validateRecipient(Object.fromEntries(['name','phone','address','alternatePhone','instructions'].map(k=>[k,data.get(prefix+k)])));
}
function freightReceiverForm(id){
 networkDialog('Who is receiving it?','Use fictional contact details for this pilot. Only the sender and the assigned, approved partner can view them during active review. No carrier booking or message is sent.','<form id="freight-recipient-form" class="network-form" data-id="'+esc(id)+'">'+extraReceiverFields()+btn('Submit review request','type="submit"','arrow')+'</form>');
}
function showFreightRecipient(contact){
 networkDialog('Receiver details','Private contact for this freight review request.',contact?'<dl class="recipient-record">'+[['Name',contact.name],['Phone',contact.phone],['Alternative phone',contact.alternatePhone],['Delivery address',contact.address],['Instructions',contact.instructions]].filter(([,v])=>v).map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>':'<p>No receiver contact was recorded for this older request.</p>');
}
function freightRequestCard(q){
 const r=q.rate, sender=['customer','merchant'].includes(store.role), partner=store.role==='transport_partner';
 return '<article class="market-partner freight-request"><div class="network-section-head"><div><h3>'+esc(freightRoute(r))+'</h3><p>'+esc(freightModes[r.mode])+' · '+esc(r.company)+'</p></div><span class="net-chip net-wait">'+esc(({requested:'Awaiting review',reviewed:'Partner reviewed',declined:'Declined',cancelled:'Cancelled'})[q.status]||q.status)+'</span></div><p>'+freightMoney(q.amountMinor)+' estimate · '+esc(q.parcel.chargeableGrams/1000)+' kg chargeable · '+esc(q.id.slice(0,8))+'</p><small>'+esc(q.parcel.contents)+'</small>'+(q.partnerNote?'<p>'+esc(q.partnerNote)+'</p>':'')+((sender||(partner&&['requested','reviewed'].includes(q.status)))?btn('Receiver details','data-action="freight-recipient" data-id="'+esc(q.id)+'"','','secondary'):'')+(sender&&['requested','reviewed'].includes(q.status)?btn('Cancel request','data-action="freight-cancel" data-id="'+esc(q.id)+'"','','secondary'):'')+(partner&&q.status==='requested'?'<form id="freight-review-form" data-id="'+esc(q.id)+'" class="network-form"><label>Review note<textarea name="note" minlength="3" maxlength="300" required placeholder="Capacity, document checks or reasons for declining"></textarea></label><div class="network-form-actions">'+btn('Record review','type="submit" name="decision" value="review"','check')+btn('Decline','type="submit" name="decision" value="decline"','','secondary')+'</div></form>':'')+'</article>';
}
function freightPanel(snapshot){
 const admin=store.role==='administrator',sender=['customer','merchant'].includes(store.role);
 const available=snapshot.rates.filter(r=>r.enabled&&r.partnerState==='approved');
 const routeOptions=[...new Map(available.map(r=>[JSON.stringify([r.originCountry,r.originCity.toLowerCase(),r.destinationCountry,r.destinationCity.toLowerCase()]),r])).values()];
 let body='<p class="freight-notice">Planning estimates only. No booking, payment, customs clearance or carrier reservation is created. Duties, taxes and insurance are excluded until separately confirmed.</p>';
 if(sender&&routeOptions.length)body+='<form id="freight-quote-form" class="network-form"><h3>Compare freight estimates</h3><label>Route<select name="rateId" required>'+routeOptions.map(r=>'<option value="'+esc(r.id)+'">'+esc(freightRoute(r))+'</option>').join('')+'</select></label><div class="market-grid"><label>Actual weight (kg)<input name="kg" type="number" min=".1" max="1000" step=".001" required></label><label>Declared value (₦)<input name="value" type="number" min="0" max="100000000" step=".01" required></label></div><div class="freight-dimensions">'+[['lengthCm','Length'],['widthCm','Width'],['heightCm','Height']].map(([k,l])=>'<label>'+l+' (cm)<input name="'+k+'" type="number" min="1" max="300" step="1" required></label>').join('')+'</div><label>Parcel contents<input name="contents" minlength="3" maxlength="200" required placeholder="Describe the contents"></label><label><input type="checkbox" name="nonRestricted" required> I confirm this is ordinary unrestricted cargo, subject to partner checks.</label>'+btn('Compare estimates','type="submit"','arrow')+'</form>';
 else if(sender)body+='<div class="ops-empty"><strong>No approved freight routes yet</strong><p>Estimates become available after Nearby approves a partner and corridor tariff. No sample prices are advertised.</p></div>';
 if(admin)body+='<h3>Approved corridor tariffs</h3>'+(snapshot.partners.length?'<form id="freight-rate-form" class="network-form"><label>Approved partner<select name="providerId">'+snapshot.partners.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><label>Mode<select name="mode">'+Object.entries(freightModes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><div class="market-grid">'+['origin','destination'].map(k=>'<label>'+k+' country (ISO 2-letter)<input name="'+k+'Country" minlength="2" maxlength="2" pattern="[A-Za-z]{2}" required value="NG"></label><label>'+k+' city<input name="'+k+'City" minlength="2" maxlength="80" required></label><label>'+k+' terminal<input name="'+k+'Terminal" minlength="2" maxlength="100" required></label>').join('')+'</div><div class="market-grid"><label>Maximum chargeable kg<input name="maxKg" type="number" min=".1" max="1000" step=".001" required></label><label>Volumetric divisor (cm³/kg)<input name="divisor" type="number" min="1000" max="1000000" required></label><label>Estimated hours<input name="etaHours" type="number" min="1" max="2160" required></label></div><div class="market-grid">'+Object.entries(freightFeeLabels).map(([k,v])=>'<label>'+esc(v)+' (₦)<input name="'+k+'" min="0" max="1000000" step=".01" type="number" required></label>').join('')+'</div>'+btn('Publish pilot corridor','type="submit"','check')+'</form>':'<p class="muted">Approve a verified transport partner in the integration centre first.</p>');
 if(!sender)body+='<div class="market-partner-list">'+(snapshot.rates.map(r=>'<article class="market-partner"><h3>'+esc(freightRoute(r))+'</h3><p>'+esc(freightModes[r.mode])+' · '+esc(r.company)+' · '+(r.enabled?'Enabled':'Paused')+'</p><small>'+esc(r.originTerminal)+' → '+esc(r.destinationTerminal)+' · '+esc(r.maxGrams/1000)+' kg maximum</small>'+(admin&&r.enabled?btn('Pause corridor','data-action="freight-pause" data-id="'+esc(r.id)+'"','','secondary'):'')+'</article>').join('')||'<p class="muted">No published freight tariffs.</p>')+'</div>';
 body+='<h3>Freight review requests</h3><div class="market-partner-list">'+(snapshot.requests.map(freightRequestCard).join('')||'<p class="muted">No freight requests yet.</p>')+'</div>'+btn('Refresh freight desk','data-action="freight"','arrow','secondary');
 networkDialog('Air & international freight','Rate comparison and partner review · prototype',body);
}
function freightOffers(result){
 networkDialog('Compare freight estimates','Choose an estimate to ask the assigned partner to review. No payment or carrier booking.', '<div class="market-partner-list">'+(result.offers.map(q=>'<article class="market-partner"><h3>'+esc(freightModes[q.rate.mode])+' · '+esc(q.rate.company)+'</h3><p>'+esc(freightRoute(q.rate))+' · '+esc(q.rate.etaHours)+' estimated hours</p><p>'+esc(q.parcel.grams/1000)+' kg actual / '+esc(q.parcel.chargeableGrams/1000)+' kg chargeable</p><div class="price-breakdown">'+Object.entries(q.rate.components).map(([k,v])=>'<div><span>'+esc(freightComponentLabels[k]||k)+'</span><strong>'+freightMoney(v)+'</strong></div>').join('')+'<div class="total"><span>Estimated total</span><strong>'+freightMoney(q.amountMinor)+'</strong></div></div><small>Excludes customs duties, taxes and insurance. Estimate expires in 15 minutes.</small>'+btn('Request partner review','data-action="freight-request" data-id="'+esc(q.id)+'"','arrow')+'</article>').join('')||'<div class="ops-empty">No eligible options for these dimensions and chargeable weight.</div>')+'</div>'+btn('Back to freight desk','data-action="freight"','back','secondary'));
}
function marketplaceRateForm(providerId,rateId){
 const p=marketplaceSnapshot?.partners.find(x=>x.providerId===providerId);if(!p||p.state!=='approved')throw Error('Approved partner required.');
 const r=p.rates.find(x=>x.id===rateId);
 networkDialog('Corridor test rate',p.companyName+' · One all-inclusive synthetic price. Exact origin and destination service areas; interstate only.',
 '<form id="market-rate-form" class="network-form" data-id="'+esc(p.providerId)+'" data-revision="'+esc(p.revision)+'"><label>Origin area<select name="origin">'+testAreaOptions(r?.originArea||'abj-wuse')+'</select></label><label>Destination area<select name="destination">'+testAreaOptions(r?.destinationArea||'enu-independence')+'</select></label><div class="market-grid"><label>Maximum kg<input type="number" name="kg" min=".01" max="25" step=".01" required value="'+esc(r?.maxKg||5)+'"></label><label>Estimated hours<input type="number" name="eta" min="1" max="336" step="1" required value="'+esc(r?.etaHours||48)+'"></label></div><div class="market-grid">'+Object.entries(partnerChargeLabels).filter(([key])=>!key.endsWith('Storage')).map(([key,label])=>'<label>'+esc(label)+' (₦)<input name="'+key+'" type="number" min="'+(key==='linehaul'?1:0)+'" max="1000000" step=".01" required value="'+(r?esc(r.components[key]/100):'')+'"></label>').join('')+'</div><label>Optional approved direct partner terminal<select name="directOriginArea"><option value="">Origin hub required</option>'+samplePoints.map(p=>'<option value="'+esc(p.id)+'" '+(r?.directOriginArea===p.id?'selected':'')+'>'+esc(p.area+', '+p.city)+'</option>').join('')+'</select></label><small>Enable only after a verified custody agreement for this terminal and origin region.</small><label><input type="checkbox" name="enabled" '+(!r||r.enabled?'checked':'')+'> Publish this test rate</label>'+btn('Save approved test rate','type="submit"','check')+'</form>'+btn('Back to integration centre','data-action="marketplace"','back','secondary'));
}
function batchRow(i){
 return '<fieldset class="tariff-group merchant-order-row"><legend>Order details</legend><label>Order reference<input name="orderRef" maxlength="60" required placeholder="Order-001"></label><div class="market-grid"><label>Pickup<select name="pickupId">'+testAreaOptions('abj-wuse')+'</select></label><label>Destination<select name="dropoffId">'+testAreaOptions('enu-independence')+'</select></label><label>Parcel type<select name="parcelType">'+sizes.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select></label><label>Weight (kg)<input type="number" name="weightKg" min=".01" max="25" step=".01" required></label></div><label>Contents<input name="description" minlength="3" maxlength="250" required placeholder="Sealed clothing parcel"></label>'+btn('Remove order','type="button" data-action="batch-remove"','','secondary')+'</fieldset>';
}
function openMerchantBatches(items){
 merchantBatchSnapshot=items;
 networkDialog('Merchant fulfilment centre','Prepare up to ten orders together, compare individual delivery options, then reserve all eligible shipments in a single transaction.',
 btn('Create order batch','data-action="batch-create"','package')+'<div class="market-partner-list">'+(items.length?items.map(b=>'<article class="market-partner"><div class="network-section-head"><div><h3>'+b.items.length+' orders</h3><p>'+esc(new Date(b.createdAt).toLocaleString())+'</p></div><span class="net-chip '+(b.bookedAt?'net-green':'net-wait')+'">'+(b.bookedAt?'Booked':'Quoted')+'</span></div><small>'+b.items.map(x=>esc(x.orderRef)).join(' · ')+'</small>'+btn(b.bookedAt?'View shipments & labels':'Review options','data-action="batch-open" data-id="'+esc(b.id)+'"','arrow','secondary')+'</article>').join(''):'<p class="muted">No saved batches.</p>')+'</div>'+btn('Refresh list','data-action="merchant-batches"','arrow','secondary'));
}
function openBatchCreate(){
 batchDraftKey=crypto.randomUUID();
 networkDialog('Create merchant orders','Use unique order references. Up to ten orders; no money is moved and no real dispatch occurs.',
 '<form class="network-form" id="batch-create-form"><div id="batch-order-rows">'+batchRow(0)+'</div><div class="network-form-actions">'+btn('Add another order','type="button" data-action="batch-add"','package','secondary')+btn('Get quotations','type="submit"','arrow')+'</div></form>');
}
function updateBatchTotal(){
 const form=$('#batch-book-form');if(!form)return;
 const total=[...form.querySelectorAll('select')].reduce((n,x)=>n+Number(x.selectedOptions[0]?.dataset.amount||0),0);
 $('#batch-total').textContent=money(total);
}
function openBatch(b){
 merchantBatchCurrent=b;
 if(b.bookedAt){
  networkDialog('Booked merchant orders','Private synthetic shipment labels. Print or export without exposing delivery PINs. No payment was collected.',
   '<div class="batch-labels">'+b.items.map(x=>'<article><strong>'+esc(x.orderRef)+'</strong>'+qrLabel(x.booking.tracking)+'<small>'+esc(x.booking.tracking)+'</small><p>'+esc(x.booking.route.destination)+'</p></article>').join('')+'</div><p><strong>Consolidated test amount: '+money(b.totalMinor)+'</strong></p><div class="network-form-actions">'+btn('Print parcel labels','data-action="batch-print"','package')+btn('Export shipping CSV','data-action="batch-export"','arrow','secondary')+'</div>'+btn('Back to batches','data-action="merchant-batches"','back','secondary'));return;
 }
 const expired=b.items.some(x=>x.quote.expiresAt<=Date.now());
 networkDialog('Compare batch quotes','Choose one delivery option and enter fictional receiver details per order. Capacity is rechecked for every booking; if one fails, the entire batch is rolled back. Prices are test amounts.',
 '<form id="batch-book-form" class="network-form" data-id="'+esc(b.id)+'">'+b.items.map(x=>'<fieldset class="tariff-group"><legend>'+esc(x.orderRef)+'</legend><small>'+esc(areaName(x.input.pickupId))+' → '+esc(areaName(x.input.dropoffId))+' · '+esc(x.input.parcelDetails.weightKg)+' kg</small><label>Delivery option<select name="'+esc(x.id)+'" required>'+x.quote.offers.map(o=>'<option data-amount="'+esc(o.amount.minor)+'" value="'+esc(o.providerId)+'">'+esc(o.provider+' · '+money(o.amount.minor)+' · '+routeModeLabel(o.routeMode))+'</option>').join('')+'</select></label>'+extraReceiverFields(x.id+':')+'</fieldset>').join('')+'<div class="market-total"><span>Combined test amount</span><strong id="batch-total"></strong></div>'+(expired?'<p class="entry-error">Quotes expired. Refresh them before booking.</p>':'')+btn('Confirm test batch','type="submit"'+(expired?' disabled':''),'check')+'</form>'+btn('Refresh all quotations','data-action="batch-refresh" data-id="'+esc(b.id)+'"','arrow','secondary')+btn('Back to batches','data-action="merchant-batches"','back','secondary'));
 updateBatchTotal();
}
function openReturns(items){
 returnsSnapshot=items;const admin=store.role==='administrator';
 networkDialog('Returns and reverse logistics',admin?'Approve eligible test return requests before the sender generates a new reverse quotation. No refund is issued.':'Request returns from a delivered shipment in its shipment controls. An approved return is a separately priced reverse journey, not a refund.',
 '<div class="market-partner-list">'+(items.length?items.map(r=>'<article class="market-partner"><div class="network-section-head"><div><h3>'+esc(r.originalTracking)+'</h3><p>'+esc(r.reason)+'</p></div><span class="net-chip '+(r.state==='approved'||r.state==='booked'?'net-green':'net-wait')+'">'+esc(r.state)+'</span></div>'+(r.returnTracking?'<p>Reverse shipment: '+esc(r.returnTracking)+'</p>':'')+(admin&&r.state==='requested'?'<div class="network-form-actions">'+btn('Approve return','data-action="return-review" data-id="'+esc(r.id)+'" data-stage="approved"','check')+btn('Reject','data-action="return-review" data-id="'+esc(r.id)+'" data-stage="rejected"','','secondary')+'</div>':!admin&&r.state==='approved'?btn('Compare return options','data-action="return-quote" data-id="'+esc(r.id)+'"','arrow'):'')+'</article>').join(''):'<p class="muted">No return requests.</p>')+'</div>'+btn('Refresh','data-action="returns"','arrow','secondary'));
}


const commissioningAreas=(selected='')=>'<option value="">Choose area</option>'+samplePoints.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.label)+'</option>').join('');
const commissioningProgrammes=(role,selected='')=>providerProgrammes.filter(p=>p.role===role).map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.label)+'</option>').join('');
function openWorkforceReview(snapshot){
 const admin=store.role==='administrator';
 if(!Array.isArray(snapshot?.items))throw Error('Verification data is unavailable.');
 networkDialog(admin?'Workforce verification':'My workforce verification',
 'Outcome records only. A human must independently review identity, guarantor and applicable business/vehicle evidence in approved secure channels. Do not enter ID numbers, documents or contact details. Review does not grant access or activate delivery.',
 '<p class="muted">Assignment enforcement: '+(snapshot.enforced?'enabled':'not enabled')+'</p><div class="market-partner-list">'+(snapshot.items.length?snapshot.items.map(x=>'<article class="market-partner"><h3>'+esc(admin?x.email:portalTitle(x.role))+'</h3><p>'+esc(portalTitle(x.role))+' · '+esc(x.programme||'Programme pending')+'</p><span class="net-chip '+(x.verified?'net-green':'net-wait')+'">'+esc(x.verified?'Current approval':x.outcome==='approved'?'Expired approval':x.outcome)+'</span>'+(x.expiresAt?'<p>Review due '+esc(new Date(x.expiresAt).toLocaleDateString())+'</p>':'')+(admin?'<form class="network-form commissioning-review" data-user="'+esc(x.userId)+'" data-role="'+esc(x.role)+'" data-revision="'+esc(x.revision)+'"><label>Programme<select name="programme" required>'+commissioningProgrammes(x.role,x.programme)+'</select></label><label>Review outcome<select name="outcome"><option value="">Select outcome</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option></select></label><label>External review reference (UUID)<input name="reference" required minlength="36" maxlength="36" autocomplete="off" placeholder="Approved review reference"></label><label>Review period (days)<input name="days" type="number" min="1" max="365" step="1" required></label><label class="onboarding-consent"><input type="checkbox" name="attested" required><span>I completed the applicable review and have evidence in the approved secure channel.</span></label>'+btn('Record reviewed outcome','type="submit"','check','secondary')+'</form>':'')+'</article>').join(''):'<p>No authorized workforce accounts found for this portal.</p>')+'</div>');
}
function openPointManage(snapshot){
 if(!Array.isArray(snapshot?.items))throw Error('Point records are unavailable.');
 const admin=store.role==='administrator',x=snapshot.items[0];
 let content='';
 if(admin){
   content='<div class="market-partner-list">'+(snapshot.items.length?snapshot.items.map(p=>'<article class="market-partner"><h3>'+esc(p.label)+'</h3><p>'+esc(p.businessAddress)+' · '+esc(p.hours)+'</p><p>'+esc(p.kind)+' · '+esc(areaName(p.areaId))+' · '+esc(p.maxKg)+' kg maximum · '+esc(p.slots)+' declared slots</p><p>'+esc(p.state)+' · '+(p.verified?'current operator verification':'operator not currently verified')+' · '+(p.consent?'publication consent recorded':'consent withdrawn')+'</p><form class="network-form point-review" data-id="'+esc(p.id)+'" data-revision="'+esc(p.revision)+'"><label class="onboarding-consent"><input type="checkbox" name="attested"><span>I have independently verified this physical business site, its published details and facilities.</span></label>'+btn('Approve directory entry','type="submit" name="action" value="approve"'+(!p.verified||!p.consent?' disabled':''),'check','secondary')+btn('Pause publication','type="submit" name="action" value="pause"','','secondary')+'</form></article>').join(''):'<p>No point submissions.</p>')+'</div>';
 }else{
   content=(x?'<p>Current listing: <strong>'+esc(x.state)+'</strong> · '+(x.verified?'Operator verified':'Operator review pending')+'</p>':'')+'<form id="point-profile-form" class="network-form" data-revision="'+esc(x?.revision??0)+'"><label>Public business name<input name="label" required minlength="2" maxlength="80" value="'+esc(x?.label)+'"></label><label>Point type<select name="kind">'+commissioningProgrammes('outlet',x?.kind)+'</select></label><label>Public business address<input name="businessAddress" required minlength="5" maxlength="180" value="'+esc(x?.businessAddress)+'"></label><label>Public opening hours<input name="hours" required minlength="3" maxlength="100" value="'+esc(x?.hours)+'"></label><label>Service area<select name="areaId" required>'+commissioningAreas(x?.areaId)+'</select></label><label>Maximum parcel weight (kg)<input type="number" name="maxKg" required min=".01" max="25" step=".01" value="'+esc(x?.maxKg)+'"></label><label>Declared storage slots<input type="number" name="slots" required min="1" max="500" step="1" value="'+esc(x?.slots)+'"></label><label class="onboarding-consent"><input type="checkbox" name="consent" required><span>I authorize publication of these business details after verification. This is a business location, not a home address.</span></label>'+btn('Submit for site review','type="submit"','check')+'</form>'+(x?.consent?btn('Withdraw directory consent','data-action="point-withdraw" data-stage="'+esc(x.revision)+'"','','secondary'):'');
 }
 networkDialog(admin?'Review Nearby Points':'Register a Nearby Point','Directory commissioning only. Storage slots are declared capacity, not live inventory or parcel reservations. Editing a profile returns it to pending review. No drop-offs or payments are enabled.',content);
}
function openWalkingPreflight(result){
 networkDialog('Walking dispatch readiness','This pilot preflight checks conservative area-centre limits and recently available reviewed walking dispatchers. It does not assign a parcel, reserve capacity, calculate a walking route or create earnings.',
 '<form class="network-form" id="walking-preflight-form"><label>Pickup area<select name="pickupId" required>'+commissioningAreas()+'</select></label><label>Delivery area<select name="dropoffId" required>'+commissioningAreas()+'</select></label><label>Parcel size<select name="parcelType"><option value="documents">Documents</option><option value="small">Small parcel</option><option value="medium">Medium parcel</option></select></label><label>Weight (kg)<input type="number" name="weightKg" min=".01" max="25" step=".01" required></label>'+btn('Check readiness','type="submit"','search')+'</form><div id="walking-result" aria-live="polite">'+(result?'<p>Area-centre distance: '+esc(result.distanceKm)+' km · limits '+esc(result.maxKm)+' km / '+esc(result.maxKg)+' kg</p><p>'+esc(result.withinLimits?'Within pilot screening limits':'Outside pilot screening limits')+' · '+esc(result.eligibleRiders)+' eligible riders</p><p>No booking or capacity reservation has been created.</p>':'')+'</div>');
}
async function showPointDirectory(){
 const target=$('#point-directory-results');if(!target)return;
 target.textContent='Checking directory…';
 try{const data=await store.pointDirectory();if(!target.isConnected)return;target.innerHTML=data.items.length?'<div class="market-partner-list">'+data.items.map(p=>'<article class="market-partner"><h3>'+esc(p.label)+'</h3><p>'+esc(p.businessAddress)+'</p><p>'+esc(p.hours)+' · '+esc(p.maxKg)+' kg maximum</p><small>Reviewed directory entry · service not activated</small></article>').join('')+'</div>':'<p>No verified, consented business locations are currently listed.</p>';}catch(error){if(target.isConnected)target.textContent='Directory unavailable. Please try again.';throw error;}
}
function openLaunchReadiness(s){
 const ready=s.regions.filter(r=>r.eligible).length;
 const status=(label,detail,ok)=>'<article class="launch-check"><span class="net-chip '+(ok?'net-green':'net-wait')+'">'+(ok?'Configured':'Needs action')+'</span><div><strong>'+esc(label)+'</strong><small>'+esc(detail)+'</small></div></article>';
 const c=s.commercial;
 const commercial=c?'<h3>Commercial commissioning</h3><div class="launch-checks">'+status('Journey tariffs',c.journeyTariffRevision?'Version '+c.journeyTariffRevision:'Publish a journey pricing policy',c.journeyTariffRevision>0)+status('Interstate partners',c.approvedPartners+' approved · '+c.roadPartnerRates+' enabled corridor rates',c.approvedPartners>0&&c.roadPartnerRates>0)+status('Air & international',c.freightRates+' enabled approved freight rates',c.freightRates>0)+status('Payment configuration','Database mode: '+c.paymentMode+' · '+c.confirmedTestCollections+' confirmed test collections',c.paymentMode==='live')+status('Settlement configuration',c.activeLiveRecipients+' live recipients · '+(c.payoutsEnabled?'payouts enabled':'payouts disabled')+' · '+c.unresolvedPayouts+' unresolved payout records',c.payoutsEnabled&&c.activeLiveRecipients>0&&c.unresolvedPayouts===0)+status('Commercial approval','Field acceptance, verified provider integration and business approval remain required',false)+'</div><p class="muted">Counts are database configuration facts, not proof of provider availability, contractual coverage, or live transfer success. This screen cannot enable payments or certify launch.</p><div class="launch-actions">'+btn('Manage journey pricing','data-action="journey-settings"','arrow','secondary')+btn('Manage transport partners','data-action="marketplace"','arrow','secondary')+btn('Manage freight rates','data-action="freight"','arrow','secondary')+'</div>':'<p class="muted">Commercial configuration details unavailable; do not infer readiness.</p>';

 planDialog('<header class="plan-heading"><h2 id="dialog-title">Launch readiness</h2><p id="dialog-description">Private pilot · Live configuration snapshot. Production launch remains blocked until commercial, field and provider acceptance.</p></header><div class="launch-summary"><div><strong>'+ready+' / '+s.regions.length+'</strong><small>Pickup regions with eligible teams</small></div><div><strong>'+esc(s.onDutyRiders)+'</strong><small>Riders on duty</small></div><div><strong>'+esc(s.availableVehicles)+'</strong><small>Available vehicles</small></div></div><div class="launch-checks">'+status('Managed tariffs',s.tariffRevision?'Test tariff version '+s.tariffRevision:'Publish approved test rates before managed pricing',s.tariffRevision>0)+status('Dispatch roster',s.rosterMembers+' configured members · '+(s.poolEnabled?'automatic selection enabled':'automatic selection disabled'),s.poolEnabled&&ready>0)+status('Operational services','Network, departmental synchronization and readiness',s.networkEnabled&&s.connectedEnabled&&s.syncEnabled&&s.readinessEnabled)+status('Road routing','Provider and route accuracy require separate acceptance; budget '+(s.roadBudgetEnabled?'enabled':'disabled'),false)+status('Destination hub',s.destinationHubWorkflow?'Pooled interstate custody workflow installed; physical acceptance pending':'Interstate destination custody pending',s.destinationHubWorkflow)+'</div>'+commercial+'<div class="launch-actions">'+btn('Manage delivery tariffs','data-action="tariff-settings"','arrow','secondary')+btn('Manage dispatch roster','data-action="dispatch-settings"','arrow','secondary')+'</div><h3>Pickup coverage · '+esc(s.benchmarkKg)+' kg check</h3><p class="muted">Configured roster only; eligibility is a snapshot, not a capacity reservation. For interstate bookings both regions must be eligible; road distance and physical service are not verified here.</p><div class="coverage-list">'+s.regions.map(r=>'<article class="launch-check"><span class="net-chip '+(r.eligible?'net-green':'net-wait')+'">'+(r.eligible?'Eligible':'Gap')+'</span><div><strong>'+esc(r.region)+'</strong><small>'+esc(r.areas)+' areas · '+esc(r.riders)+' riders · '+esc(r.owners)+' fleet owners · '+esc(r.hubs)+' hubs</small></div></article>').join('')+'</div>'+btn('Refresh readiness','data-action="launch-readiness"','arrow','secondary'));
}
function openDispatchEditor(settings){
 const members=new Map(settings.members.map(m=>[m.userId+':'+m.role,m]));
 planDialog('<header class="plan-heading"><h2 id="dialog-title">Intelligent dispatch roster</h2><p id="dialog-description">Assign approved organization members to service regions and set their maximum concurrent jobs. No access is granted here. Enabling the pool affects new bookings only; no eligible team means booking is refused.</p></header><form class="network-form" id="dispatch-form" data-revision="'+esc(settings.revision)+'"><label><input type="checkbox" name="enabled" '+(settings.enabled?'checked':'')+'> Enable automatic team selection</label>'+settings.eligible.map(a=>{const m=members.get(a.userId+':'+a.role);return '<fieldset class="tariff-group roster-member" data-user="'+esc(a.userId)+'" data-role="'+esc(a.role)+'"><legend>'+esc(portalTitle(a.role))+'</legend><label><input type="checkbox" name="include" '+(m?'checked':'')+'> '+esc(a.email||a.userId)+'</label><label>Service area<select name="areaId">'+testAreaOptions(m?.areaId||'abj-wuse')+'</select></label><label>Maximum open jobs<input type="number" name="maxJobs" min="1" max="30" step="1" required value="'+esc(m?.maxJobs||5)+'"></label></fieldset>';}).join('')+'<p>Rider duty, active permissions and vehicle readiness are rechecked. Carrier approval and physical handover remain required.</p>'+btn('Save test roster','type="submit"','check')+'</form>');
}
function readTariffForm(form){
 const rules={};for(const k of Object.keys(tariffTypes)){
  rules[k]=[...form.querySelectorAll('[data-band-route="'+k+'"]')].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(i=>[i.name,i.name==='maxKm'?Number(i.value):Math.round(Number(i.value)*100)])));
  const bands=rules[k];if(!bands.length||bands.length>8||bands.at(-1).maxKm!==3000||bands.some((b,i)=>!Number.isInteger(b.maxKm)||b.maxKm<1||(i&&b.maxKm<=bands[i-1].maxKm)||b.baseMinor<100||b.expressMinor<b.standardMinor))throw Error('Each route needs ascending distance bands ending at 3000 km, a positive base, and Express extra at least Standard extra.');
 }return rules;
}
function routeForm(compact=false){
  const r=selectedRoute();
  const controls=`
    ${quoteProblem?`<p id="quote-error" class="inline-error" role="alert">${esc(quoteProblem)}</p>`:''}
    <div class="location-fields route-address-glass"><div class="location-selectors">${locationButton('pickupId',r.pickup,'Pickup address')}${locationButton('dropoffId',r.dropoff,'Delivery address')}</div>
      <button class="swap" type="button" data-action="swap" aria-label="Swap pickup and destination">${icon('swap')}</button></div>
    <input type="hidden" name="pickupId" value="${esc(route.pickupId)}"><input type="hidden" name="dropoffId" value="${esc(route.dropoffId)}">
    ${detailedStops()}
    <fieldset class="size-options"><legend>Parcel size</legend><div class="size-grid">${sizes.map(s=>`<label class="size-option"><input type="radio" name="parcelType" value="${s.id}" ${s.id===route.parcelType?'checked':''}><span class="size-content">${icon(s.id==='documents'?'box':'package')}<strong>${esc(s.name)}</strong>${compact?'':`<small>${esc(s.detail)}</small>`}</span></label>`).join('')}</div></fieldset>
    ${parcelFields()}
    ${databaseMode?estimateCard(r):''}
    ${btn('Compare delivery options','type="submit"')}
  `;
  return `<form id="route-form" class="route-form ${compact?'compact':''}">${compact?`<div class="route-form-fields">${controls}</div>${routeDiagram(r,true)}`:controls}</form>`;
}
function drawRouteDiagrams(){
  pruneInteractiveMaps();
  document.querySelectorAll('.route-map-surface').forEach(surface=>{
    if(surface.closest('[hidden]')||surface.dataset.networkMap||surface.dataset.networkPin)return;
    const pickup=getSamplePoint(surface.dataset.pickup),dropoff=getSamplePoint(surface.dataset.dropoff);
    if(pickup&&dropoff){const r={pickup,dropoff,stops:surface.dataset.stops?JSON.parse(surface.dataset.stops):null};ensureInteractiveMap(surface,networkRouteScene(r,null),{connectRoute:!!r.stops});}
  });
  drawPickerDiagram();
}
function pickerResults(){
  const matching=searchSamplePoints(pickerQuery);
  // Show enough examples to choose while keeping a compact dialog. Search covers the entire fixture list.
  return {matching,displayed:matching.slice(0,8)};
}
function drawPickerDiagram(){
  const surface=$('.picker-map-surface');
  if(!surface||!dialog.open||!pickerField)return;
  const {displayed}=pickerResults();
  const opts={activeId:pickerSelection,disabledId:networkEnabled()?null:route[pickerField==='pickupId'?'dropoffId':'pickupId']};
  ensureInteractiveMap(surface,mapScene(displayed,opts),{choosePoint:choosePickerPoint});
}
function pickerResultsHtml(){
  const {matching,displayed}=pickerResults();
  const opposite=networkEnabled()?null:route[pickerField==='pickupId'?'dropoffId':'pickupId'];
  return `<p class="picker-count" role="status">${matching.length} matching example${matching.length===1?'':'s'}${matching.length>displayed.length?' · showing first '+displayed.length:''}</p>${displayed.length?`<div class="picker-results">${displayed.map((p,i)=>`<button type="button" class="picker-result ${pickerSelection===p.id?'selected':''}" data-picker-point="${esc(p.id)}" aria-pressed="${pickerSelection===p.id}" ${p.id===opposite?'disabled':''}><span class="picker-index">${i+1}</span><span><strong>${esc(p.area)}</strong><small>${esc(p.city)}, ${esc(p.region)}${p.id===opposite?' · Other endpoint':''}</small></span>${pickerSelection===p.id?icon('check'):''}</button>`).join('')}</div>`:'<div class="picker-empty"><strong>No matching sample address</strong><p>Try a city, state or area such as Wuse, Garki, Ikeja or Kano. Live street-address search is not connected.</p></div>'}`;
}
function refreshPicker(focusId=null){
  if(!dialog.open||!pickerField)return;
  $('#picker-results').innerHTML=pickerResultsHtml();
  const selectedPoint=getSamplePoint(pickerSelection);
  $('#picker-selected').textContent=selectedPoint?'Selected: '+selectedPoint.label:'Select an example address';
  $('#picker-confirm').disabled=!selectedPoint;
  drawPickerDiagram();
  if(focusId)focusControl('[data-picker-point="'+CSS.escape(focusId)+'"]',dialog);
}
function choosePickerPoint(id){
  const opposite=networkEnabled()?null:route[pickerField==='pickupId'?'dropoffId':'pickupId'];
  if(!pickerField||id===opposite||!pickerResults().displayed.some(p=>p.id===id))return;
  pickerSelection=id;refreshPicker(id);
}
function openLocationPicker(field){
  if(!canBook()||!['pickupId','dropoffId'].includes(field))return;
  pickerField=field;pickerQuery='';pickerSelection=route[field];
  // Start at the current endpoint's city. Users can clear the search to browse Nigeria.
  pickerQuery=getSamplePoint(pickerSelection).city;
  const label=field==='pickupId'?'pickup':'delivery';
  dialog.classList.remove('plan-dialog');
  dialog.classList.add('location-dialog');
  $('#dialog-content').innerHTML=`<button class="dialog-close" data-action="close-dialog" aria-label="Close address picker">${icon('close')}</button>
    <header class="picker-heading"><span class="service-icon green">${icon('pin')}</span><h2 id="dialog-title">Choose ${label} address</h2><p id="dialog-description">Type a sample area or city, then choose a result or its numbered map pin. Pins are approximate; exact address lookup is not connected.</p></header>
    <label class="picker-search-label" for="picker-search">Search sample address</label><div class="picker-search">${icon('search')}<input id="picker-search" value="${esc(pickerQuery)}" placeholder="e.g. Wuse 2, Abuja" autocomplete="off" spellcheck="false"><button type="button" class="text-btn" data-action="picker-clear">Clear</button></div>
    <div class="picker-layout"><div class="picker-map-wrap">${mapSurface('picker')}${mapProviderFooter()}</div><div id="picker-results">${pickerResultsHtml()}</div></div>
    <div class="picker-footer"><p id="picker-selected" aria-live="polite">Selected: ${esc(getSamplePoint(pickerSelection).label)}</p><button id="picker-confirm" class="btn primary" data-action="picker-confirm">Use ${label} address ${icon('arrow')}</button></div>`;
  pruneInteractiveMaps();if(!dialog.open){dialogOpener=document.activeElement;dialog.showModal();}dialog.scrollTop=0;drawPickerDiagram();
  const search=$('#picker-search');search.focus();search.select();
}
function sectionTitle(title,action=''){return `<div class="section-heading"><h2>${esc(title)}</h2>${action}</div>`;}
function serviceCard(m){
  return `<button class="service-card" data-module="${m.id}"><span class="service-icon ${m.tone}">${icon(m.icon)}</span><span class="service-copy"><strong>${esc(m.name)}</strong><small>${esc(m.description)}</small></span>${m.status==='coming_soon'?'<span class="coming-dot" title="Coming soon" aria-label="Coming soon">Soon</span>':icon('chevron','chevron')}</button>`;
}
function shipmentSnapshot(list){
  const counts=[list.length,list.filter(b=>b.status!=='delivered').length,list.filter(b=>b.status==='delivered').length];
  return `<div class="shipment-snapshot" aria-label="Sample shipment overview">${[['all','All shipments','package'],['active','In progress','track'],['delivered','Delivered','check']].map(([id,label,glyph],i)=>`<button class="shipment-stat" data-action="shipments-filter" data-id="${id}" aria-label="${counts[i]} ${label.toLowerCase()}. View sample shipments"><span class="stat-icon ${i===1?'stat-orange':''}">${icon(glyph)}</span><span class="stat-text"><strong>${counts[i]}</strong><small>${label}</small></span>${icon('chevron','stat-chevron')}</button>`).join('')}</div>`;
}
function home(){
  if(store.role!=='customer')return partnerHome();
  const list=store.list(),latest=list[0];
  if(databaseMode)return `<section class="page-heading home-heading"><div><h1>Good to see you.</h1><p>Send and follow your parcels in one place.</p></div><div class="city-chip">${icon('pin')}<span>Sample cities · Nigeria</span></div></section>
    <section class="sender-launch"><div class="sender-launch-text"><span class="sender-launch-icon">${icon('package')}</span><h2>Send it.<br>Stay close.</h2><p>Within your city or across states.</p><div class="sender-launch-actions">${btn('Send a parcel','data-view="send" data-reset="true"','arrow','light')}${btn('Track shipments','data-view="activity"','track','secondary')}</div></div><div class="sender-launch-photo" role="img" aria-label="Courier carrying a parcel"></div></section>
    ${freightLaunch()}${networkLaunch()}${connectedOperations()}
    <section class="activity-section">${sectionTitle('Your shipments','<button class="text-btn" data-view="activity">See all '+icon('arrow')+'</button>')}${shipmentSnapshot(list)}${latest?shipmentCard(latest):`<div class="empty-card"><span class="service-icon green">${icon('track')}</span><div><h3>No bookings yet</h3><p>Create a test shipment to follow its journey.</p></div></div>`}</section>
    ${practiceDrawer(workspaceAreas())}`;
  return `<section class="page-heading home-heading"><div><h1>Good to see you${demoProfile&&!pilotMode?', Ada': ''}.</h1><p>What are we moving today?</p></div><div class="city-chip">${icon('pin')}<span>Sample cities · Nigeria</span></div></section>
    <div class="home-grid">
      <section class="hero"><div class="hero-copy"><h2>Send it. <br>Stay close.</h2><p>Local or interstate, from pickup to delivery.</p></div><div class="hero-photo" role="img" aria-label="Illustrative courier with a parcel"></div><div class="hero-noise" aria-hidden="true"></div></section>
      <section class="quick-card"><div class="quick-head"><span class="service-icon green">${icon('package')}</span><div><h2>Send a parcel</h2><p>Choose your locations and compare delivery options.</p></div></div>${routeForm(true)}<div class="quick-foot">${icon('info')} <span>Sample prices only. No payment will be collected.</span></div></section>
      <section class="activity-section">${sectionTitle('Your shipments','<button class="text-btn" data-view="activity">See all '+icon('arrow')+'</button>')}${shipmentSnapshot(list)}${latest?shipmentCard(latest):`<div class="empty-card"><span class="service-icon green">${icon('track')}</span><div><h3>Nothing on the move yet</h3><p>Your first sample booking will appear here.</p></div></div>`}</section>
      <section class="service-section">${sectionTitle('Explore Nearby','<button class="text-btn" data-view="explore">View all '+icon('arrow')+'</button>')}<div class="service-grid">${modules.slice(0,4).map(serviceCard).join('')}</div></section>
    </div>${connectedOperations()}${workspaceAreas()}`;
}
function steps(){
  return `<ol class="steps" aria-label="Booking progress">${['Route & parcel','Compare','Review'].map((s,i)=>`<li class="${i+1===step?'current':i+1<step?'done':''}" ${i+1===step?'aria-current="step"':''}><span class="step-dot">${i+1<step?icon('check'):i+1}</span><span>${s}</span></li>`).join('')}</ol>`;
}
function routeSummary(){return routeSummaryFor(quote?.route||{...selectedRoute(),parcelType:route.parcelType});}
function flow(){
  if(!canBook())return partnerHome();
  const headings={1:['Where are we sending it?','Choose addresses, then declare parcel weight, contents and handling.'],2:['Choose your delivery','Compare sample prices, options and estimated delivery times.'],3:['Review your shipment','Check the details before confirming your sample booking.']};
  const [heading,sub]=headings[step];
  return `<div class="flow-container"><div class="flow-top"><button class="back-btn" data-action="back">${icon('back')} ${step===1?'Home':'Back'}</button>${steps()}</div><section class="page-heading"><div><h1>${heading}</h1><p>${sub}</p></div></section>
  ${step===1?`<div class="flow-layout"><section class="panel"><h2>Parcel details</h2>${routeForm()}${databaseMode?btn('Air & international freight','data-action="freight"','arrow','secondary'):''}</section><aside class="flow-aside map-aside">${routeDiagram(selectedRoute())}<p>Local, within-state and interstate routes use illustrative rates. No actual distance or journey time has been calculated.</p><div class="aside-tip">${icon('shield')}<span>Nothing is sent and no payment is collected in this preview.</span></div></aside></div>`:step===2?compare():review()}</div>`;
}
function quoteAvailabilityNotice(p){const state=p?.serviceAvailability;return state==='unavailable'?'<p class="availability-indicator availability-blocked" role="status">Required pickup or destination team unavailable when quoted. Booking may be refused until coverage changes.</p>':state==='eligible'?'<p class="availability-indicator">Required teams appeared eligible when quoted. Capacity is rechecked when booking.</p>':state==='legacy_pilot'?'<p class="availability-indicator">Fixed-account test workflow; automatic dispatch disabled.</p>':'';}
const routeModeLabel=mode=>({direct_delivery:'Direct doorstep delivery',origin_hub:'Via Nearby hub',hub_to_hub:'Origin hub → destination hub',direct_partner:'Doorstep pickup → partner terminal → destination hub'})[mode]||'Pilot delivery';
const partnerChargeLabels={pickup:'Pickup / direct delivery',originHub:'Origin hub handling',originStorage:'Origin overnight storage',linehaul:'Transport company',destinationHub:'Destination hub handling',destinationStorage:'Destination overnight storage',lastMile:'Final doorstep delivery',platform:'Nearby service charge'};
function compare(){
  if(!quote)return '<p>No quote. Return to parcel details.</p>';
  return `<div class="flow-layout"><section>${routeSummary()}${quoteAvailabilityNotice(quote.route.pricing)}<div class="offer-list">${quote.offers.map((o,i)=>`<article class="offer-card ${selected===o.providerId?'selected':''}"><div class="offer-leading"><span class="service-icon ${i===0?'green':i===1?'blue':'sand'}">${icon(o.icon)}</span><div><h3>${esc(o.provider)}</h3><p>${esc(o.service)} · ${o.integrationMode==='manual_portal'?'Approved partner · test rate':'Sample provider'}</p></div></div><p class="net-note">${esc(routeModeLabel(o.routeMode))}</p><div class="offer-meta"><span>${icon('clock')}${esc(o.estimate)}</span><strong>${money(o.amount.minor)}</strong></div>${i===0?'<span class="offer-note">Lowest sample price</span>':''}<button class="btn ${selected===o.providerId?'primary':'secondary'}" data-action="select-offer" data-id="${esc(o.providerId)}">Choose ${esc(o.service)} ${icon('arrow')}</button></article>`).join('')}</div></section><aside class="flow-aside"><span class="service-icon sand">${icon('info')}</span><h2>Compare at a glance</h2><p>Each example includes base, route and parcel charges. Partner estimates are manager-approved test rate records, not live provider responses. ${quote.route.pricing?.managed?'Prices use manager tariff version '+esc(quote.route.pricing.tariffRevision)+'.':'Prices are sample rates.'}</p>${routeDiagram(quote.route,true)}${quote.route.returnId?'<p class="net-note">Approved reverse journey. To change it, request review rather than editing the route.</p>':'<button class="text-btn" data-action="edit-route">Edit parcel details '+icon('arrow')+'</button>'}</aside></div>`;
}
function recipientFields(){
 const r=recipientDraft,exact=quote?.route?.stops?.dropoff?.address;
 return `<form id="recipient-form" class="recipient-form" autocomplete="off"><fieldset><legend>Who is receiving it?</legend><p class="parcel-hint">Use fictional details in this pilot. The receiver does not need a Nearby account.</p>
 <label for="recipient-name">Full name <span aria-hidden="true">*</span></label><input id="recipient-name" name="name" required minlength="2" maxlength="100" value="${esc(r.name)}" placeholder="Receiver’s name">
 <label for="recipient-phone">Phone number <span aria-hidden="true">*</span></label><input id="recipient-phone" name="phone" type="tel" inputmode="tel" required maxlength="32" value="${esc(r.phone)}" placeholder="080… or +234…">
 <label for="recipient-address">Delivery address <span aria-hidden="true">*</span></label><input id="recipient-address" name="address" required minlength="3" maxlength="160" value="${esc(exact||r.address)}" ${exact?'readonly':''} placeholder="Street, building or landmark">
 <details class="recipient-extra" ${r.alternatePhone||r.instructions?'open':''}><summary>Additional details (optional)</summary><label for="recipient-alternate">Alternative phone</label><input id="recipient-alternate" name="alternatePhone" type="tel" inputmode="tel" maxlength="32" value="${esc(r.alternatePhone)}"><label for="recipient-instructions">Delivery instructions</label><input id="recipient-instructions" name="instructions" maxlength="200" value="${esc(r.instructions)}" placeholder="e.g. gate or reception"></details>
 <p class="parcel-hint">The address must be within the selected delivery area. Contact details are available only to authorized participants.</p></fieldset></form>`;
}
function saveRecipient(){
 const form=$('#recipient-form');if(!form)return null;
 recipientDraft=Object.fromEntries(new FormData(form));
 return recipientDraft;
}
function recipientButton(id,record=null){
 if(!canBook()&&record?.status==='delivered')return '';
 if(record?.network?.transfer&&(store.role==='rider'&&!record.network.transfer.releasedAt||store.role==='outlet'&&!record.network.transfer.receivedAt))return '';
 return databaseMode&&['customer','merchant','rider','outlet'].includes(store.role)?btn('Receiver details','data-action="recipient-details" data-id="'+esc(id)+'"','user','secondary'):'';
}
function review(){
  const offer=quote?.offers.find(o=>o.providerId===selected);
  if(!offer)return '<p>Choose a delivery option first.</p>';
  return `<div class="flow-layout"><section class="panel"><h2>Shipment details</h2>${routeSummary()}${quoteAvailabilityNotice(quote.route.pricing)}${routeDiagram(quote.route,true)}<div class="review-provider"><span class="service-icon green">${icon(offer.icon)}</span><div><h3>${esc(offer.provider)}</h3><p>${esc(offer.service)} · ${esc(offer.estimate)} · ${esc(routeModeLabel(offer.routeMode))}</p></div><button class="text-btn" data-action="edit-offer">Change</button></div>${journeyCustomerNote(offer)}<div class="price-breakdown"><h3>Price breakdown</h3>${(offer.components?Object.entries(partnerChargeLabels).filter(([k])=>Number.isSafeInteger(offer.components[k])&&offer.components[k]>0).map(([k,label])=>[label,offer.components[k]]):[['Base delivery',offer.breakdown.base],['Route charge',offer.breakdown.route],['Parcel charge',offer.breakdown.parcel]]).map(([label,amount])=>`<div><span>${label}</span><strong>${money(amount)}</strong></div>`).join('')}<div class="total"><span>Total sample amount</span><strong>${money(offer.amount.minor)}</strong></div></div></section><aside class="flow-aside review-aside"><span class="service-icon green">${icon('shield')}</span><h2>Ready to book?</h2>${databaseMode?recipientFields():''}<p>${pilotMode?'This creates a shared test shipment with the required eligible team. No payment or real pickup will occur.':'This confirms a sample shipment in your current browser session. No payment or real pickup will occur.'}</p>${btn('Confirm sample booking','data-action="confirm"')}<button class="text-btn" data-action="edit-offer">Choose a different option</button></aside></div>`;
}
function shipmentCard(b){
  return `<button class="shipment-card" data-booking="${esc(b.id)}"><span class="service-icon ${b.status==='delivered'?'blue':'green'}">${icon(b.status==='delivered'?'check':'package')}</span><span class="shipment-info"><strong>${esc(b.route.pickup?pointLabel(b.route.pickup):b.route.origin)} → ${esc(b.route.dropoff?pointLabel(b.route.dropoff):b.route.destination)}</strong><small>${esc(b.offer.provider)} · ${esc(shortId(b.tracking))}</small></span><span class="shipment-status"><span class="status-chip ${esc(b.status)}">${esc(statusText(b.status))}</span><small>${money(b.offer.amount.minor)}</small></span>${icon('chevron','chevron')}</button>`;
}
function activity(){
  if(!canBook())return partnerHome();
  if(activeBooking)return tracking(activeBooking);
  const all=store.list();
  const filtered=all.filter(b=>(filter==='all'||(filter==='active'&&b.status!=='delivered')||(filter==='delivered'&&b.status==='delivered'))&&[b.tracking,b.route.origin,b.route.destination,b.route.pickup?.label||'',b.route.dropoff?.label||'',b.offer.provider].some(v=>v.toLowerCase().includes(searchText.trim().toLowerCase())));
  return `<section class="page-heading"><div><h1>Your activity</h1><p>Manage your sample shipments and track their progress.</p></div>${pilotMode?btn('Refresh shipments','data-action="pilot-refresh-bookings"','arrow','secondary'):btn('Send a parcel','data-view="send" data-reset="true"','arrow')}</section>${connectedOperations('all',true)}<section class="panel activity-panel"><div class="activity-tools"><div class="tabs" role="group" aria-label="Filter shipments">${[['all','All'],['active','In progress'],['delivered','Delivered']].map(([id,label])=>`<button class="${filter===id?'chosen':''}" data-filter="${id}" aria-pressed="${filter===id}">${label}</button>`).join('')}</div><form class="search-form" id="search-form">${icon('search')}<input name="search" value="${esc(searchText)}" placeholder="Search by tracking ID or address" aria-label="Search shipments"><button type="submit" class="text-btn">Search</button></form></div><p class="results-count" id="result-count">${filtered.length} sample ${filtered.length===1?'shipment':'shipments'}</p><div class="shipments">${filtered.length?filtered.map(shipmentCard).join(''):`<div class="large-empty"><span class="service-icon green">${icon('track')}</span><h2>${all.length?'No matching shipments':'No shipments yet'}</h2><p>${all.length?'Try another filter or tracking reference.':'Book your first sample delivery and follow its journey here.'}</p>${all.length?btn('Clear filters','data-action="clear-filter"','', 'secondary'):serverMode?btn('Send a sample parcel','data-view="send" data-reset="true"','arrow'):btn('Try a sample shipment','data-action="seed-booking"','arrow')}</div>`}</div></section>`;
}
function tracking(id){
  const b=store.get(id);
  if(!b){activeBooking=null;return activity();}
  const current=statuses.findIndex(s=>s[0]===b.status);
  return `<button class="back-btn" data-action="activity-back">${icon('back')} All shipments</button><section class="page-heading"><div><h1>Track shipment</h1><p>${esc(b.tracking)} · Sample shipment</p></div><span class="status-chip ${esc(b.status)}">${esc(statusText(b.status))}</span></section><div class="flow-layout"><section class="panel"><div class="tracking-hero"><div><span class="summary-label">${b.status==='delivered'?'Delivery status':'Estimated delivery'}</span><div class="tracking-estimate">${b.status==='delivered'?'Delivered':esc(b.offer.estimate)}</div><p>${esc(b.offer.provider)} · simulated</p></div><span class="tracking-illustration">${icon('truck')}</span></div>${routeSummaryFor(b.route,b.id)}${routeDiagram(b.route,true)}<h2>Delivery progress</h2><ol class="timeline">${statuses.map(([sid,label],i)=>{const event=b.events.find(e=>e.status===sid);return `<li class="${i<=current?'complete':''} ${i===current?'now':''}" ${i===current?'aria-current="step"':''}><span class="timeline-node">${i<=current?icon('check'):''}</span><div><strong>${esc(label)}</strong><small>${event?esc(new Date(event.at).toLocaleString()):'Not yet reached'}</small></div></li>`;}).join('')}</ol></section><aside class="flow-aside"><span class="service-icon green">${icon('info')}</span><h2>Demo tracking</h2><p>${b.status==='delivered'?'The simulated parcel has completed its journey. No real delivery took place.':pilotMode?'Your assigned rider and hub advance this shared test shipment. Refresh to see their recorded handoffs.':'Advance the sample parcel through each delivery stage. This does not represent a real courier location.'}</p>${pilotMode?btn('Refresh shipment status','data-action="pilot-refresh-bookings"','arrow','secondary'):b.status!=='delivered'?btn('Simulate next event','data-action="advance"','arrow'):'<span class="status-chip delivered">'+icon('check')+' Sample delivery complete</span>'}<button class="text-btn" data-action="copy-tracking">Copy tracking reference</button>${databaseMode?btn('Share receiver tracking','data-action="receiver-share" data-id="'+esc(id)+'"','arrow','secondary'):''}</aside></div>${connectedOperations('all',true,id)}`;
}
function routeSummaryFor(r,bookingId=null){
  return `<div class="route-summary address-summary"><div><span class="summary-label">Pickup</span><strong>${esc(r.pickup?pointLabel(r.pickup):r.origin)}</strong>${r.pickup?`<small>${esc(r.pickup.region)}</small>`:''}</div>${icon('arrow')}<div><span class="summary-label">Delivery</span><strong>${esc(r.dropoff?pointLabel(r.dropoff):r.destination)}</strong>${r.dropoff?`<small>${esc(r.dropoff.region)}</small>`:''}</div><span class="summary-parcel">${icon('package')}${esc(labelForSize(r.parcelType))}</span></div>${networkStopSummary(r)}${parcelRecord(r,bookingId)}${bookingId?recipientButton(bookingId):''}`;
}
function explore(){
  if(store.role==='administrator')return `<section class="page-heading"><div><h1>Module registry</h1><p>Review planned services and their current preview states.</p></div></section>${adminModulesPreview()}<section class="service-section">${sectionTitle('All services')}<div class="explore-grid">${modules.map(serviceCard).join('')}</div></section>`;
  return `<section class="page-heading"><div><h1>More ways to move.</h1><p>Discover the services that will make up the Nearby ecosystem.</p></div></section><div class="explore-feature"><div class="service-icon green">${icon('package')}</div><div><span class="status-chip delivered">Interactive preview</span><h2>Nearby Logistics</h2><p>Compare sample rates, book a parcel and track its journey.</p></div>${canBook()?btn('Explore Logistics','data-view="send" data-reset="true"'):btn('View service details','data-module="logistics"','arrow','secondary')}</div><section class="service-section">${sectionTitle('All services')}<div class="explore-grid">${modules.map(serviceCard).join('')}</div></section>`;
}
function activeNav(){
  if(store.role==='customer')return customerNav;
  const p=roleDefinition(store.role);
  if(!p)return customerNav;
  if(store.role==='merchant')return [['home','Home','home'],['role-queue','Orders','market'],['send','Send parcel','package'],['activity','Shipments','track'],['account','Account','user']];
  return [['home','Home','home'],['role-queue',p.queue,p.icon],['role-history','History','clock'],['explore',store.role==='administrator'?'Modules':'Explore','grid'],['account','Account','user']];
}
function resetRoleWorkspace(){
  roleWorkspaceStore=createRoleWorkspaceStore(store.role);
  capabilityStore=createCapabilityStore(store.role);capabilityId=null;capRecordId=null;capFilter='all';capSearch='';
  roleQueueFilter='all';roleSearch='';roleRecordId=null;roleReturnView='role-queue';
}
const roleRecords=()=>roleWorkspaceStore.list(store.role);
const roleStatusClass=record=>record.complete?'done':record.category==='active'?'working':'waiting';
const roleStatus=record=>`<span class="role-state ${roleStatusClass(record)}"><span></span>${esc(record.status)}</span>`;
function roleRecordCard(record){
  return `<button class="role-record" data-work-record="${esc(record.id)}"><span class="role-record-icon ${record.complete?'soft':'warm'}">${icon(record.glyph)}</span><span class="role-record-text"><strong>${esc(record.title)}</strong><small>${esc(record.id)} · ${esc(record.subtitle)}</small></span>${roleStatus(record)}${icon('chevron','chevron')}</button>`;
}
function roleMetrics(p,records){
  const categories=['new','active','complete'],counts=categories.map(category=>records.filter(r=>r.category===category).length);
  return `<div class="role-metrics" aria-label="Sample work overview">${p.metricNames.map((label,i)=>`<button class="role-metric" data-action="role-metric" data-id="${categories[i]}" aria-label="${counts[i]} ${esc(label)}. View records"><span class="role-metric-icon ${i===0?'orange':''}">${icon(['clock','track','check'][i])}</span><div><span>${esc(label)}</span><strong>${counts[i]}</strong></div>${icon('chevron','metric-chevron')}</button>`).join('')}</div>`;
}
function workOverview(p,records){
  const completed=records.filter(r=>r.complete).length,total=records.length;
  return `<section class="work-overview"><span class="work-overview-icon">${icon(p.icon)}</span><div class="work-overview-content"><h2>Workflow progress</h2><div class="work-progress-label"><span>${completed} of ${total} sample records complete</span><strong>${total?Math.round(completed/total*100):0}%</strong></div><progress class="work-progress" value="${completed}" max="${total||1}" aria-label="${completed} of ${total} sample records complete"></progress></div>${btn('View '+p.queue.toLowerCase(),'data-view="role-queue"','arrow','light')}</section>`;
}
const handoffLabel=status=>({booked:'Confirm collection',picked_up:'Confirm hub receipt',in_transit:'Confirm delivery'}[status]||'Complete');
function departmentBrief(model,role){
  const {spec,next,active,ready,waiting,weightKg,declaredCount,unknownWeight,routes}=model;
  const readyNote=next?btn('Open next assignment','data-action="ops-focus" data-id="'+esc(next.record.id)+'"','arrow','secondary'):'';
  const route=next?.record?.route||{};
  const source=route.pickup?pointLabel(route.pickup):route.origin,destination=route.dropoff?pointLabel(route.dropoff):route.destination;
  const shortRoute=next?`<div class="dept-route"><div><span>A</span><div><small>Pickup</small><strong>${esc(source)}</strong></div></div><div><span>B</span><div><small>Delivery</small><strong>${esc(destination)}</strong></div></div></div>`:'';
  const quiet='<p class="dept-quiet">Nothing is ready for you right now. Refresh after the preceding participant updates the shipment.</p>';
  const shortcut=(area,label,glyph)=>btn(label,'data-area="'+esc(area)+'"','arrow','secondary');
  switch(role){
    case 'customer':return `<div class="dept-brief dept-sender"><div><span class="dept-eyebrow">${icon('track')} YOUR PARCELS</span><h3>${active} active ${active===1?'shipment':'shipments'}</h3><p>${ready?ready+' ready for you to confirm preparation.':'Follow the shared handover record from preparation to delivery.'}</p></div><div class="dept-btn-pair">${readyNote||btn('Shipment activity','data-view="activity"','track','secondary')}</div></div>`;
    case 'merchant':return `<div class="dept-brief dept-fulfilment"><div><span class="dept-eyebrow">${icon('market')} FULFILMENT</span><h3>${ready} ${ready===1?'order':'orders'} ready to prepare</h3><p>Declare package contents, verify packing, then confirm readiness before collection.</p></div><div class="dept-btn-pair">${btn('Create shipment','data-view="send" data-reset="true"','package')}${shortcut('warehouse','Stock & packing preview','warehouse')}</div></div>`;
    case 'rider':return `<div class="dept-brief dept-dispatch"><div><span class="dept-eyebrow">${icon('bike')} NEXT ACTIONABLE JOB</span><h3>${next?esc(next.info.action):'No ready jobs'}</h3>${next?`<p>${esc(next.record.tracking)}</p>${shortRoute}${readyNote}`:quiet}</div><div class="dept-dispatch-count"><strong>${ready}</strong><span>Ready jobs</span><small>${waiting} waiting for a handover</small></div></div>`;
    case 'owner':return `<div class="dept-brief dept-fleet"><div><span class="dept-eyebrow">${icon('truck')} LOAD REQUIREMENTS</span><h3><strong>${declaredCount?esc(weightKg)+' kg':'—'}</strong></h3><p>Declared total for ${declaredCount} active ${declaredCount===1?'parcel':'parcels'}${unknownWeight?' · '+unknownWeight+' without a declared weight':''}. This is not vehicle capacity.</p></div><div class="dept-btn-pair">${readyNote||shortcut('fleet','Fleet records preview','bike')}${shortcut('agreements','Agreements preview','business')}</div></div>`;
    case 'outlet':return `<div class="dept-brief dept-custody"><div><span class="dept-eyebrow">${icon('warehouse')} INTAKE DESK</span><h3>${ready} ${ready===1?'parcel':'parcels'} ready for receipt</h3><p>Compare parcel description, handling and photo before recording custody.</p>${next?`<div class="dept-reference"><strong>${esc(next.record.tracking)}</strong><small>${esc(source)} → ${esc(destination)}</small></div>${readyNote}`:quiet}</div><div class="dept-custody-stamp">${icon('package')}<strong>Receipt</strong><small>Recorded by the assigned hub only</small></div></div>`;
    case 'carrier':{
      const record=next?.record||model.views.find(v=>v.record.status!=='delivered')?.record;
      const gates=(record?.tasks||[]).filter(t=>['customer','merchant','owner','carrier','transport_partner'].includes(t.role));
      return `<div class="dept-brief dept-coordination"><div><span class="dept-eyebrow">${icon('truck')} DISPATCH READINESS</span><h3>${ready} ${ready===1?'shipment needs':'shipments need'} acceptance</h3><p>${record?'Shared participant steps for '+esc(record.tracking):'No active assignment to coordinate.'}</p>${readyNote}</div>${gates.length?`<ul class="dept-gates">${gates.map(t=>`<li><span class="dept-gate-dot ${t.step===t.maxStep?'done':''}"></span><span>${esc(operationView(role).taskNames[t.role]||t.role)}</span><strong>${t.step===t.maxStep?'Done':'Pending'}</strong></li>`).join('')}</ul>`:''}</div>`;
    }
    case 'transport_partner':return `<div class="dept-brief dept-linehaul"><div><span class="dept-eyebrow">${icon('truck')} ASSIGNED ROUTES</span><h3>${routes.length} ${routes.length===1?'interstate lane':'interstate lanes'}</h3><p>Manifest confirmation precedes collection; arrival follows hub receipt.</p>${readyNote}</div>${routes.length?`<div class="dept-lanes">${routes.slice(0,5).map(r=>`<div><div><strong>${esc(r.origin)} → ${esc(r.destination)}</strong><small>${r.completed} of ${r.total} arrivals confirmed</small></div><progress aria-label="Confirmed arrivals" value="${r.completed}" max="${r.total}"></progress></div>`).join('')}</div>`:''}</div>`;
    case 'administrator':return `<div class="dept-brief dept-oversight"><div><span class="dept-eyebrow">${icon('shield')} REVIEW DESK</span><h3>${ready} ${ready===1?'delivery':'deliveries'} awaiting review</h3><p>${waiting} assigned journeys not yet ready for closing review. Waiting is not an exception or incident.</p>${readyNote}</div><div class="dept-review-count"><span>${icon('track')} In progress</span><strong>${active}</strong><span>${icon('check')} Reviewed</span><strong>${model.done}</strong></div></div>`;
    default:return '';
  }
}
function operationCardContext(role,record,info,lane){
  const r=record.route||{},p=r.parcelDetails,task=record.ownTask;
  const laneLabel=departmentSpec(role).lanes.find(x=>x[0]===lane)?.[1]||'Shipment';
  const pickup=r.pickup?pointLabel(r.pickup):r.origin,destination=r.dropoff?pointLabel(r.dropoff):r.destination;
  const context={
    customer:['Your shipment',info.done?'Parcel preparation recorded; track the journey.':'Confirm packing before the rider collects.'],
    merchant:['Order fulfilment',info.done?'Packing readiness recorded.':'Check packing and contents before marking ready.'],
    rider:[record.status==='booked'?'Pickup stop':record.status==='in_transit'?'Delivery stop':'Custody stage',record.status==='booked'?pickup:record.status==='in_transit'?destination:record.status==='delivered'?'Delivery recorded':'Awaiting the hub’s receipt'],
    owner:['Declared load',p?`${p.weightKg} kg · ${labelForSize(r.parcelType)}`:'Weight not declared on this earlier booking'],
    outlet:['Hub custody',record.status==='booked'?'Parcel is expected after collection.':record.status==='picked_up'?'Collection recorded; verify against parcel record.':'Hub receipt recorded.'],
    carrier:['Coordination',task&&task.step===task.maxStep?'Acceptance recorded.':'Review the shipment and accept when authorized.'],
    transport_partner:['Manifest / arrival',task?.step===0?'Confirm manifest after fleet and courier readiness.':task?.step===1?'Confirm arrival after hub receipt.':'Arrival recorded.'],
    administrator:['Review evidence',record.status==='delivered'?'Check participant steps and parcel declaration.':'Review available after confirmed delivery.']
  }[role];
  return `<div class="dept-card-context"><span class="dept-lane-tag">${esc(laneLabel)}</span><div><strong>${esc(context[0])}</strong><small>${esc(context[1])}</small></div></div>`;
}
// Connected operational tools; these controls are only rendered for the
// authenticated database pilot, and every change goes through the scoped RPC.
const networkEnabled=()=>databaseMode&&operationsSnapshot?.networkEnabled===true;
const networkItems=()=>operationsSnapshot?.items?.filter(r=>r.network)||[];
const networkRecord=id=>networkItems().find(r=>r.id===id);
const networkNotices=()=>operationsSnapshot?.notifications||[];
const readinessEnabled=()=>networkEnabled()&&operationsSnapshot?.readinessEnabled===true;
const foregroundLocation=createForegroundPositionSharing({
 geolocation:navigator.geolocation,
 canRun:id=>databaseMode&&store.role==='rider'&&!entryStage&&!document.hidden&&navigator.onLine!==false&&['picked_up','in_transit'].includes(networkRecord(id)?.status),
 publish:(id,data)=>store.networkAction('location',id,data),
 clearPosition:(id)=>store.networkAction('stop_location',id,{}),
 onError:()=>notify('Live location stopped or could not be cleared. Any last shared pin expires within five minutes.')
});
function stopForegroundLocation(){return foregroundLocation.stop().catch(()=>notify('Live sharing stopped on this device. Any last shared pin expires within five minutes.'));}

const supportCases=()=>operationsSnapshot?.supportCases||[];
const supportCategories={delivery_delay:'Delivery delay',parcel_condition:'Parcel condition',address_issue:'Address issue',payment_question:'Payment question',other:'Other'};
const caseStates={open:'Open',in_review:'In review',resolved:'Resolved'};
const readinessLabels={legacy:'No check on record',pending:'Check required',passed:'Self-check recorded',hold:'Maintenance hold'};
let networkTab='work',pinTarget=null,networkMapScene=[],proofDraft=null,stopDraft={enabled:false,pickup:null,dropoff:null};
const testAreaOptions=(chosen='abj-wuse')=>samplePoints.map(p=>'<option value="'+esc(p.id)+'" '+(chosen===p.id?'selected':'')+'>'+esc(p.area+', '+p.city)+'</option>').join('');
const networkBtn=(label,action,id='',glyph='arrow',variant='secondary')=>btn(label,'data-action="'+action+'" data-id="'+esc(id)+'"',glyph,variant);
function networkLaunch(){
  if(!databaseMode||!operationsSnapshot||!Object.hasOwn(operationsSnapshot,'networkEnabled'))return '';
  const unread=networkNotices().filter(n=>!n.read).length;
  return '<section class="network-launch" aria-label="Connected network tools">'+(store.role==='merchant'?'<button data-action="merchant-batches"><span class="network-launch-icon">'+icon('package')+'</span><span><strong>Merchant fulfilment</strong><small>Bulk orders & labels</small></span>'+icon('chevron')+'</button>':(['administrator','transport_partner'].includes(store.role)?'<button data-action="marketplace"><span class="network-launch-icon">'+icon('truck')+'</span><span><strong>Integration centre</strong><small>Partner company tools</small></span>'+icon('chevron')+'</button>':''))+'<button data-action="network-tab" data-id="work"><span class="network-launch-icon">'+icon(store.role==='owner'?'truck':store.role==='outlet'?'warehouse':store.role==='rider'?'bike':'grid')+'</span><span><strong>'+esc(({owner:'Fleet desk',outlet:'Hub inventory',rider:'Duty & tracking',carrier:'Allocation desk',transport_partner:'Route control',administrator:'Network oversight',merchant:'Fulfilment tools',customer:'Shipment tools'})[store.role])+'</strong><small>'+ (networkEnabled()?'Connected operations':'Setup pending')+'</small></span>'+icon('chevron')+'</button><button data-action="network-tab" data-id="alerts"><span class="network-launch-icon">'+icon('clock')+'</span><span><strong>Updates'+(unread?' · '+unread:'')+'</strong><small>Shipment alerts</small></span>'+icon('chevron')+'</button><button data-action="network-tab" data-id="finance"><span class="network-launch-icon">'+icon('chart')+'</span><span><strong>Test ledger</strong><small>No real funds</small></span>'+icon('chevron')+'</button></section>';
}
function vehicleDesk(){
  if(!['owner','carrier','administrator'].includes(store.role))return '';
  const fleet=operationsSnapshot?.fleet||[],capacitySummary=fleetCapacity(fleet),reserved=capacitySummary.reserved;
  return '<section class="network-section"><div class="network-section-head"><div><h2>Fleet & capacity</h2><p>'+fleet.length+' registered · '+reserved.toFixed(2)+' kg reserved</p></div>'+(store.role==='owner'&&networkEnabled()?networkBtn('Register vehicle','network-vehicle','','truck','primary'):'')+'</div><div class="network-metrics fleet-metrics"><div><span>Available</span><strong>'+capacitySummary.online+'/'+capacitySummary.total+'</strong></div><div><span>Free online capacity</span><strong>'+capacitySummary.available.toFixed(2)+' kg</strong></div><div><span>Reserved</span><strong>'+capacitySummary.utilization+'%</strong></div></div><div class="network-fleet">'+(fleet.length?fleet.map(v=>{
    const capacity=Number(v.capacityKg),load=Number(v.reservedKg);
    return '<article class="network-vehicle"><div class="network-vehicle-top"><span class="service-icon green">'+icon(v.kind==='bike'?'bike':'truck')+'</span><div><h3>'+esc(v.label)+'</h3><p>'+esc(v.kind+' · '+(getSamplePoint(v.areaId)?.label||v.areaId))+'</p></div><span class="net-chip '+(v.available?'net-green':'net-wait')+'">'+(v.available?'Available':'Offline')+'</span></div><div class="net-capacity"><strong>'+esc((capacity-load).toFixed(2))+' kg</strong><small>available of '+esc(capacity)+' kg</small><progress value="'+esc(load)+'" max="'+esc(capacity)+'" aria-label="Reserved capacity"></progress></div>'+(store.role==='owner'?btn(v.available?'Take offline':'Set available','data-action="network-vehicle-toggle" data-id="'+esc(v.id)+'" data-stage="'+(!v.available)+'"'+((v.available&&load>0)||(!v.available&&['pending','hold'].includes(v.readiness))?' disabled title="Complete active reservations or the readiness check first"':''),'check','secondary'):'')+(readinessEnabled()?'<p class="net-note">'+esc(readinessLabels[v.readiness]||'No check on record')+(v.checkedAt?' · '+esc(new Date(v.checkedAt).toLocaleDateString()):'')+'</p>'+(store.role==='owner'&&load===0?networkBtn('Readiness & maintenance','network-readiness',v.id,'shield'):''):'')+'</article>';
  }).join(''):'<div class="ops-empty"><strong>No pilot vehicles registered</strong><p>Register a test vehicle and capacity in the vehicle owner portal before allocation.</p></div>')+'</div></section>';
}
function riderDesk(){
 if(store.role!=='rider'&&store.role!=='carrier'&&store.role!=='administrator')return '';
 const p=operationsSnapshot?.presence,area=getSamplePoint(p?.areaId);
 return '<section class="network-section"><div class="network-section-head"><div><h2>'+(store.role==='rider'?'Your duty status':'Assigned pilot rider')+'</h2><p>'+(p?.available?'Available in '+esc(area?.label||p.areaId):'Not available for new allocations')+'</p></div><span class="net-chip '+(p?.available?'net-green':'net-wait')+'">'+(p?.available?'On duty':'Off duty')+'</span></div>'+
 (store.role==='rider'?'<form id="network-duty-form" class="network-form"><label for="network-duty-area">Current service area</label><select id="network-duty-area" name="areaId">'+testAreaOptions(p?.areaId)+'</select><div class="network-form-actions">'+btn('Confirm on duty','type="submit" name="available" value="true"','check')+btn('Go off duty','type="submit" name="available" value="false"','','secondary')+'</div><small>Duty availability lasts up to eight hours. Only the assigned pilot rider is eligible.</small></form>':'<p class="net-note">Allocation checks the authorized rider’s region, availability and a registered vehicle’s remaining capacity. The pilot has one enrolled rider; no additional rider is invented.</p>')+'</section>';
}
function hubDesk(){
 if(store.role!=='outlet')return '';
 const rows=networkItems(),expected=rows.filter(r=>['booked','picked_up'].includes(r.status)||(r.network.transfer?.arrivedAt&&!r.network.transfer.receivedAt)).length,held=rows.filter(r=>r.network.transfer?.arrivedAt?r.network.transfer.receivedAt&&!r.network.transfer.releasedAt:r.network.hubReceivedAt&&!r.network.hubReleasedAt).length,released=rows.filter(r=>r.network.transfer?.arrivedAt?r.network.transfer.releasedAt:r.network.hubReleasedAt).length;
 return '<section class="network-section"><div class="network-section-head"><div><h2>Hub inventory</h2><p>Assignment-scoped custody records</p></div>'+networkBtn('Find parcel','network-find','','package','primary')+'</div><div class="network-metrics"><div><span>Expected</span><strong>'+expected+'</strong></div><div><span>In custody</span><strong>'+held+'</strong></div><div><span>Released</span><strong>'+released+'</strong></div></div><p class="net-note">Scan or enter the parcel’s unique reference to receive it. Release separately before onward transport or final delivery.</p></section>';
}
function noticeTitle(n){
 const stage={booked:'Shipment booked',picked_up:'Collection recorded',in_transit:'Hub receipt recorded',delivered:'Delivery verified',vehicle_allocated:'Vehicle allocated',hub_released:'Released from origin hub',destination_arrived:'Linehaul arrival recorded',destination_received:'Destination hub receipt verified',destination_released:'Released to destination rider',simulated_settlement:'Test settlement recorded'};
 return stage[n.kind]|| (n.kind?.startsWith('step_')?portalTitle(n.role)+' · step '+n.kind.slice(5)+' recorded':'Shipment updated');
}
function networkAlerts(){
 const notices=networkNotices(),unread=notices.filter(n=>!n.read).length;
 return '<section class="network-section"><div class="network-section-head"><div><h2>Shipment updates</h2><p>'+unread+' unread · latest '+notices.length+' updates</p></div>'+(unread?networkBtn('Mark all read','network-read-all','','check'):'')+'</div>'+
 (notices.length?'<div class="network-alerts">'+notices.map(n=>'<article class="network-alert '+(n.read?'':'unread')+'"><span class="net-alert-icon">'+icon(n.kind==='delivered'?'check':'track')+'</span><div><h3>'+esc(noticeTitle(n))+'</h3><p>'+esc(n.tracking)+'</p><small>'+esc(new Date(n.at).toLocaleString())+'</small></div>'+(networkRecord(n.bookingId)?networkBtn('Open','network-job',n.bookingId,'chevron'):'')+'</article>').join('')+'</div>':'<div class="ops-empty"><strong>No connected updates yet</strong><p>Updates arrive automatically as assigned participants work.</p></div>')+'<p class="net-note">In-app alerts only. Email, SMS and push services are not connected.</p></section>';
}
function networkFinance(){
 const m=networkMoneySummary(networkItems(),store.role),role=store.role,sender=canBook(),label=sender?'Test delivery charges':role==='administrator'?'Test shipment value':'Test departmental share';
 const recon=role==='administrator'?ledgerReconciliation(networkItems()):null;
 return '<section class="network-section">'+(sender?'':networkBtn('Journey earnings','journey-earnings','','chart'))+(role==='administrator'?networkBtn('Journey pricing rules','journey-settings','','chart'):'')+'<div class="net-wallet"><span>'+esc(label)+'</span><h2>'+esc(money(m.pending+m.settled))+'</h2><div class="net-wallet-grid"><div><small>Pending test entries</small><strong>'+money(m.pending)+'</strong></div><div><small>Simulated settlement</small><strong>'+money(m.settled)+'</strong></div></div><p>Development ledger · ₦0 actually collected or paid</p></div><div class="network-section-head"><div><h2>Shipment ledger</h2><p>Amounts recorded from the server quote. No real balance or withdrawal.</p></div>'+networkBtn('Export test CSV','network-export','','chart')+'</div>'+(recon?'<div class="network-metrics"><div><span>Balanced allocations</span><strong>'+recon.balanced+'</strong></div><div><span>Exceptions</span><strong>'+recon.exceptions+'</strong></div></div>'+ (recon.exceptions?'<p class="entry-error">Review ledger exceptions before settling.</p>':''):'')+
 (m.rows.length?m.rows.map(r=>'<article class="network-ledger-row"><div><strong>'+esc(r.tracking)+'</strong><small>'+ (r.settled?'Simulated settled':'Pending test allocation')+'</small></div><strong>'+esc(money(r.amount))+'</strong>'+(role==='administrator'?'<details><summary>Breakdown</summary>'+r.shares.map(s=>'<p>'+esc(s.role==='platform'?'Platform':portalTitle(s.role))+' <strong>'+esc(money(s.amountMinor))+'</strong></p>').join('')+'</details>':'')+'</article>').join(''):'<div class="ops-empty"><strong>No enhanced shipment ledger yet</strong><p>New connected network bookings generate test entries automatically.</p></div>')+'</section>';
}
function networkSupport(){
 const cases=supportCases(),open=cases.filter(c=>c.status!=='resolved').length;
 return '<section class="network-section"><div class="network-section-head"><div><h2>Shipment support</h2><p>'+open+' active · '+cases.length+' recent cases</p></div></div>'+
 (cases.length?cases.map(c=>'<article class="network-case"><div class="network-section-head"><div><h3>'+esc(supportCategories[c.category]||c.category)+'</h3><p>'+esc(c.tracking)+' · '+esc(portalTitle(c.reporterRole))+'</p></div><span class="net-chip '+(c.status==='resolved'?'net-green':'net-wait')+'">'+esc(caseStates[c.status]||c.status)+'</span></div><p>'+esc(c.description)+'</p>'+(c.response?'<div class="network-case-response"><strong>Support response</strong><p>'+esc(c.response)+'</p></div>':'')+'<small>'+esc(new Date(c.updatedAt).toLocaleString())+'</small>'+(store.role==='administrator'&&c.status!=='resolved'&&!operationsError?networkBtn(c.status==='open'?'Start review':'Resolve case','network-support-update',c.id,'check','primary'):'')+'</article>').join(''):'<div class="ops-empty"><strong>No visible support cases</strong><p>'+(store.role==='administrator'?'Assigned shipment cases appear here.':'Open a shipment in Operations and select Report an issue.')+'</p></div>')+
 '<p class="net-note">Only the reporter and the assigned administrator can see a case. This private pilot does not issue refunds, send external messages or handle emergencies.</p></section>';
}
function dispatchDesk(){
 if(store.role!=='carrier'||!networkEnabled())return '';
 const q=dispatchQueue(networkItems(),operationsSnapshot?.fleet,operationsSnapshot?.presence,getSamplePoint,sampleAnchor);
 return '<section class="network-section"><div class="network-section-head"><div><h2>Allocation queue</h2><p>'+q.ready+' eligible now · '+q.blocked+' blocked</p></div></div>'+
 (q.rows.length?q.rows.map(({record,recommendation})=>'<article class="network-case"><div class="network-section-head"><div><h3>'+esc(record.tracking)+'</h3><p>'+esc(record.route.pickup.label||record.route.pickup.id)+' · '+esc(recommendation.choice?'Suggested: '+recommendation.choice.label:recommendation.blocker)+'</p></div><span class="net-chip '+(recommendation.choice?'net-green':'net-wait')+'">'+(recommendation.choice?'Eligible':'Blocked')+'</span></div>'+networkBtn('Open shipment','network-job',record.id,'chevron')+'</article>').join(''):'<p class="net-note">No accepted shipments are awaiting allocation.</p>')+'<p class="net-note">Oldest eligible requests first. Recommendations are not reservations; capacity is verified again on the server.</p></section>';
}
function networkPage(){
 if(!databaseMode)return home();
 const tabs=[['work','Operations','grid'],['alerts','Updates','clock'],['finance','Test ledger','chart'],...(readinessEnabled()?[['support','Support','shield']]:[])];
 if(networkTab==='support'&&!readinessEnabled())networkTab='work';
 return '<section class="page-heading"><div><h1>Network desk</h1><p>'+esc(portalTitle(store.role))+' · Connected development</p></div>'+btn('Dashboard','data-view="home"','home','secondary')+'</section><div class="network-tabs" role="group" aria-label="Network desk views">'+tabs.map(([id,label,glyph])=>'<button data-action="network-tab" data-id="'+id+'" aria-pressed="'+(networkTab===id)+'">'+icon(glyph)+esc(label)+'</button>').join('')+'</div>'+
 (networkTab==='alerts'?networkAlerts():networkTab==='finance'?networkFinance():networkTab==='support'?networkSupport():dispatchDesk()+vehicleDesk()+riderDesk()+hubDesk()+connectedOperations('all',true))+(networkEnabled()?'':'<p class="net-note">Enhanced enrollment is not yet enabled. Existing shipments retain their original workflow.</p>');
}
function dispatchAssessment(record){
 if(store.role!=='carrier'||record.status!=='booked'||record.network?.allocated||record.ownTask?.step!==1)return '';
 const p=dispatchRecommendation(record,operationsSnapshot?.fleet,operationsSnapshot?.presence,getSamplePoint,sampleAnchor);
 const choice=p.choice;
 return '<div class="dispatch-assessment"><div class="dispatch-heading"><span class="service-icon green">'+icon('truck')+'</span><div><strong>'+ (choice?'Recommended allocation':'Allocation blocked')+'</strong><small>'+esc(choice?'Nearest eligible area · capacity checked':p.blocker)+'</small></div></div>'+
 (choice?'<div class="dispatch-choice"><strong>'+esc(choice.label)+'</strong><div><span>'+esc(choice.free.toFixed(2))+' kg free</span><span>'+esc(choice.distanceKm.toFixed(2))+' km from area anchor</span></div></div>':'')+
 '<details><summary>'+p.eligible.length+' eligible / '+p.candidates.length+' registered vehicles</summary>'+p.candidates.map(v=>'<div class="dispatch-candidate"><span>'+esc(v.label)+'</span><small>'+esc(v.reason||'Eligible · '+v.free.toFixed(2)+' kg free')+'</small></div>').join('')+'</details><p class="net-note">Advisory preview. Server rechecks grants, duty, capacity and reservation conflicts at allocation. Distances are straight-line area estimates.</p></div>';
}
function networkJobControls(record){
 const n=record.network;if(!n)return '';
 const role=store.role,status=record.status,controls=[];
 const payment=n.financial?.payment;
 if(canBook()&&payment&&!payment.paid&&status==='booked'){controls.push(networkBtn('Pay securely ('+payment.mode+')','payment-start',record.id,'shield','primary'));controls.push(networkBtn('Verify payment','payment-verify',record.id,'check'));}

 if(canBook()&&status==='delivered'&&!operationsError)controls.push(networkBtn('Request return','return-request',record.id,'arrow'));
 if(canBook()&&status!=='delivered')controls.push(networkBtn('Delivery PIN','network-pin',record.id,'shield'));
 if(canBook()||role==='outlet'||role==='rider')controls.push(networkBtn('Parcel QR','network-qr',record.id,'package'));
 controls.push(networkBtn('Journey map','network-map',record.id,'pin'));
 if(readinessEnabled()&&role!=='administrator'&&!operationsError)controls.push(networkBtn('Report an issue','network-support-open',record.id,'shield'));
 if(role==='carrier'&&status==='booked'&&!n.allocated&&record.ownTask?.step===1&&!operationsError)controls.unshift(networkBtn('Allocate eligible vehicle','network-allocate',record.id,'truck','primary'));
 if(role==='outlet'&&!operationsError){
   if(n.transfer?.arrivedAt){
     if(n.transfer.receivedAt&&!n.transfer.releasedAt)controls.unshift(networkBtn('Release to destination rider','network-release',record.id,'check','primary'));
   }else if(n.hubReceivedAt&&!n.hubReleasedAt)controls.unshift(networkBtn('Release parcel','network-release',record.id,'check','primary'));
 }
 if(role==='rider'&&['picked_up','in_transit'].includes(status)&&!operationsError){
   controls.push(networkBtn('Share location','network-share',record.id,'pin'));if(n.location||foregroundLocation.id===record.id)controls.push(networkBtn('Stop sharing','network-stop-location',record.id,'close'));
 }
 if(n.hasProofPhoto&&['customer','merchant','rider','administrator'].includes(role))controls.push(networkBtn('Delivery evidence','network-proof',record.id,'package'));
 if(role==='administrator'&&status==='delivered'&&record.ownTask?.step===1&&!n.settledAt&&!n.financial?.allocationPending&&!(n.financial?.storage?.reviewRequired&&!n.financial?.storage?.reviewed)&&!record.settlementHold&&!operationsError)controls.unshift(networkBtn(payment?'Approve payout queue':'Record test settlement','network-settle',record.id,'check','primary'));
 const partner=n.partnerTrip?'<div class="interstate-steps"><strong>'+esc(n.partnerTrip.companyName)+' · Partner-reported tracking</strong><p class="net-note">'+esc(n.partnerTrip.reference||'Awaiting partner reference')+'</p><div class="net-job-states">'+[['Accepted',n.partnerTrip.acceptedAt],...(n.routeMode==='direct_partner'?[['Rider handoff',n.partnerTrip.riderHandoffAt],['Partner received',n.partnerTrip.directReceivedAt]]:[]),['Departed',n.partnerTrip.departedAt],['Arrived',n.partnerTrip.arrivedAt]].map(([label,done])=>'<span class="net-chip '+(done?'net-green':'net-wait')+'">'+esc(label)+'</span>').join('')+'</div></div>':'';
 const transfer=n.transfer?'<div class="interstate-steps"><strong>Interstate custody</strong><div class="net-job-states">'+[[n.routeMode==='direct_partner'?'Partner received':'Origin released',n.routeMode==='direct_partner'?n.partnerTrip?.directReceivedAt:n.hubReleasedAt],['Linehaul arrived',n.transfer.arrivedAt],['Destination received',n.transfer.receivedAt],['Last-mile released',n.transfer.releasedAt]].map(([label,done])=>'<span class="net-chip '+(done?'net-green':'net-wait')+'">'+esc(label)+'</span>').join('')+'</div></div>':'';
 return '<div class="net-job">'+(payment?'<p class="net-note">Collection: '+esc(payment.paid?'Verified ('+payment.mode+')':'Awaiting verified payment ('+payment.mode+')')+'</p>':'')+(payment?.settlements?.length?'<div class="net-note">'+payment.settlements.map(x=>'<p>'+esc(x.role)+' · '+money(x.amountMinor)+' · '+esc(x.state)+'</p>').join('')+'</div>':'')+partner+transfer+journeyStorageNote(record)+(n.financial?.allocationPending?'<p class="net-note">Departmental settlement pending approved allocation rules. No funds moved.</p>':'')+(record.settlementHold?'<p class="net-note" role="status">Test settlement blocked by an unresolved parcel or payment dispute.</p>':'')+dispatchAssessment(record)+'<div class="net-job-states"><span class="net-chip '+(n.allocated?'net-green':'net-wait')+'">'+(n.allocated?'Vehicle: '+esc((n.transfer?.releasedAt?n.transfer.destinationVehicle?.label:n.vehicle?.label)||'allocated'):'Awaiting allocation')+'</span><span class="net-chip '+(n.hubReleasedAt?'net-green':'net-wait')+'">'+(n.routeMode==='direct_delivery'?(n.directDepartedAt?'Direct delivery in progress':'Direct pickup — no hub'):n.hubReleasedAt?'Hub released':n.hubReceivedAt?'In hub custody':'Hub pending')+'</span><span class="net-chip '+(n.proofVerifiedAt?'net-green':'net-wait')+'">'+(n.proofVerifiedAt?'PIN verified':'Delivery PIN pending')+'</span></div>'+
 (n.location?'<p class="net-note">Last '+(n.location.source==='device'?'shared device location':'test pin')+' · '+esc(new Date(n.location.at).toLocaleTimeString())+'</p>':'')+'<div class="net-job-buttons">'+controls.join('')+'</div></div>';
}
function networkReadyAction(record,info){
 if(!record.network||operationsError)return null;
 const n=record.network;
 if(store.role==='rider'&&record.status==='picked_up'&&n.routeMode==='direct_partner')return n.partnerTrip?.riderHandoffAt?'<p class="ops-wait">Waiting for independent partner receipt.</p>':networkBtn('Scan partner handoff','partner-handoff',record.id,'package','primary');
 if(store.role==='rider'&&record.status==='picked_up'&&n.routeMode==='direct_delivery')return networkBtn('Begin direct delivery','direct-depart',record.id,'bike','primary');
 if(store.role==='transport_partner'&&n.partnerTrip){
  const p=n.partnerTrip;
  if(!p.acceptedAt&&info.ready&&record.status==='booked')return networkBtn('Accept & record partner reference','partner-accept',record.id,'check','primary');
  if(!p.acceptedAt)return '<p class="ops-wait">Awaiting preceding readiness before partner acceptance.</p>';
  if(n.routeMode==='direct_partner'&&record.status==='picked_up'&&p.riderHandoffAt&&!p.directReceivedAt)return networkBtn('Scan parcel receipt','partner-receive',record.id,'package','primary');
  if(!p.departedAt&&(n.hubReleasedAt||p.directReceivedAt)&&record.status==='in_transit')return networkBtn('Confirm linehaul departure','partner-depart',record.id,'truck','primary');
  if(p.departedAt&&!p.arrivedAt&&record.status==='in_transit')return networkBtn('Confirm destination arrival','partner-arrive',record.id,'pin','primary');
  return '<p class="ops-wait">'+(p.arrivedAt?'Partner arrival recorded.':'Awaiting origin hub release.')+'</p>';
 }
 if(store.role==='outlet'&&record.network.transfer?.arrivedAt&&!record.network.transfer.receivedAt)return networkBtn('Scan destination receipt','network-receive',record.id,'package','primary');
 if(!info.ready||info.done)return null;
 if(store.role==='outlet'&&record.status==='picked_up')return networkBtn('Scan & receive','network-receive',record.id,'package','primary');
 if(store.role==='rider'&&record.status==='in_transit'&&record.network.pinLockedUntil&&Date.parse(record.network.pinLockedUntil)>Date.now())return '<p class="net-note" role="status">PIN temporarily locked. Try after '+esc(new Date(record.network.pinLockedUntil).toLocaleTimeString())+'.</p>';
 if(store.role==='rider'&&record.status==='in_transit')return networkBtn('Verify delivery PIN' ,'network-deliver',record.id,'shield','primary');
 return null;
}
// Browser-native QR detection is optional. A pinned, same-origin JavaScript
// decoder keeps image-file scanning available on Safari and other browsers
// without BarcodeDetector. Parcel labels never leave this device for decoding.
let localQrDecoder;
function loadLocalQrDecoder(){
  if(typeof globalThis.jsQR==='function')return Promise.resolve(globalThis.jsQR);
  if(!localQrDecoder){
    localQrDecoder=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/jsQR.js?v=1.4.0';script.async=true;
      const timer=setTimeout(()=>failed(),10000);
      function failed(){clearTimeout(timer);script.remove();reject(Error('QR decoder unavailable. Enter the parcel reference manually.'));}
      script.onload=()=>{clearTimeout(timer);if(typeof globalThis.jsQR==='function')resolve(globalThis.jsQR);else failed();};script.onerror=failed;document.head.append(script);
    }).catch(error=>{localQrDecoder=null;throw error;});
  }
  return localQrDecoder;
}
const validQrReference=value=>typeof value==='string'&&/^PILOT-[A-Z0-9-]{1,58}$/.test(value.trim());
async function decodeParcelQr(file){
  if(!file||file.size>15*1024*1024||(file.type&&!file.type.startsWith('image/')))throw Error('Choose a parcel-label image up to 15 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Unable to open the image. Try JPEG or PNG.'));image.src=url;});
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>60000000)throw Error('Choose a smaller QR image.');
    const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    if(typeof globalThis.BarcodeDetector==='function'){
      try{const results=await new BarcodeDetector({formats:['qr_code']}).detect(canvas);const found=results.find(x=>validQrReference(x.rawValue));if(found)return found.rawValue.trim();}catch{/* Portable local decoder below. */}
    }
    const decoder=await loadLocalQrDecoder(),pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const result=decoder(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    if(!validQrReference(result?.data))throw Error('No Nearby parcel QR found. Enter the reference manually or try a clearer photo.');
    return result.data.trim();
  }finally{URL.revokeObjectURL(url);}
}
function qrLabel(reference){
 const matrix=trackingQrMatrix(reference),path=matrix.flatMap((row,y)=>row.map((on,x)=>on?'M'+(x+4)+' '+(y+4)+'h1v1h-1z':'')).join('');
 return '<svg class="network-qr" viewBox="0 0 37 37" role="img" aria-label="QR code for parcel tracking reference" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" d="M0 0h37v37H0z"/><path fill="#142f29" d="'+path+'"/></svg>';
}
function networkDialog(title,description,body){
 planDialog('<header class="plan-heading"><span class="service-icon green">'+icon('shield')+'</span><h2 id="dialog-title">'+esc(title)+'</h2><p id="dialog-description">'+esc(description)+'</p></header>'+body);
}
function networkModal(action,id){
 const r=networkRecord(id),n=r?.network;
 if(action==='find'){
   if(store.role!=='outlet')throw Error('Hub portal required.');
   networkDialog('Find assigned parcel','Scan a label or enter the full tracking reference. Only this hub’s assigned records will be returned.',
   '<form class="network-form" id="network-find-form"><label>Parcel reference<input name="tracking" id="network-find-reference" required maxlength="64" autocomplete="off" placeholder="PILOT-…"></label><label>Scan QR image<input id="network-find-file" type="file" accept="image/*"></label><p id="network-find-status" class="net-note">The QR is decoded on this device.</p>'+btn('Find parcel','type="submit"','search')+'</form>');return;
 }
 if(action==='vehicle'){
   networkDialog('Register a pilot vehicle',readinessEnabled()?'Use a fictional vehicle label. Complete the readiness check before setting it available.':'Use a fictional vehicle label. The declared capacity becomes available for allocation.', '<form class="network-form" id="network-vehicle-form"><label>Vehicle label<input name="label" minlength="2" maxlength="60" required placeholder="Test van 01"></label><label>Vehicle type<select name="kind"><option value="bike">Motorbike</option><option value="car">Car</option><option value="van">Van</option><option value="truck">Truck</option></select></label><label>Service area<select name="areaId">'+testAreaOptions()+'</select></label><label>Capacity (kg)<input type="number" name="capacityKg" min=".01" max="5000" step=".01" required placeholder="25"></label>'+btn('Register vehicle','type="submit"','check')+'</form>');return;
 }
 if(action==='readiness'){
   const vehicle=operationsSnapshot?.fleet?.find(v=>v.id===id);
   if(!readinessEnabled()||store.role!=='owner'||!vehicle||Number(vehicle.reservedKg)>0)throw Error('Vehicle readiness is unavailable for this record.');
   const checks=[['brakes','Brakes checked'],['tyres','Tyres checked'],['lights','Lights checked'],['loadSecurity','Parcel restraint checked']];
   const current=vehicle.readiness;
   networkDialog('Vehicle readiness',vehicle.label+' · Pilot self-check, not a certified inspection. Record maintenance honestly; a completed check does not set the vehicle online.',
    '<form class="network-form" id="network-readiness-form" data-id="'+esc(id)+'"><label>Record<select name="state">'+(current==='hold'?'<option value="pending">Maintenance completed — check pending</option>':'<option value="passed">Readiness self-check passed</option><option value="hold">Place on maintenance hold</option><option value="pending">Reset to check pending</option>')+'</select></label>'+(current!=='hold'?'<fieldset class="network-checklist"><legend>Confirm each item before passing</legend>'+checks.map(([name,label])=>'<label><input type="checkbox" name="'+name+'"> '+esc(label)+'</label>').join('')+'</fieldset>':'')+btn('Record readiness','type="submit"','check')+'</form>');return;
 }
 if(action==='support-update'){
   const c=supportCases().find(c=>c.id===id);
   if(!readinessEnabled()||store.role!=='administrator'||!c||c.status==='resolved')throw Error('Support case unavailable.');
   networkDialog(c.status==='open'?'Start case review':'Resolve support case',c.tracking+' · '+supportCategories[c.category],'<form class="network-form" id="network-support-update-form" data-id="'+esc(c.bookingId)+'" data-case="'+esc(c.id)+'" data-stage="'+(c.status==='open'?'in_review':'resolved')+'"><p>'+esc(c.description)+'</p><label>Response to reporter<textarea name="response" minlength="8" maxlength="500" required rows="4"></textarea></label>'+btn(c.status==='open'?'Start review':'Resolve case','type="submit"','check')+'</form>');return;
 }
 if(!r||!n)throw Error('Shipment not available. Refresh the network.');
 if(action==='support-open'){
   if(!readinessEnabled()||store.role==='administrator')throw Error('Support case unavailable.');
   networkDialog('Report a shipment issue',r.tracking+' · Visible only to you and the assigned administrator. Use synthetic information; do not enter passwords, PINs or bank details.',
    '<form class="network-form" id="network-support-open-form" data-id="'+esc(id)+'" data-case="'+crypto.randomUUID()+'"><label>Category<select name="category">'+Object.entries(supportCategories).map(([key,label])=>'<option value="'+key+'">'+esc(label)+'</option>').join('')+'</select></label><label>Describe the issue<textarea name="description" minlength="8" maxlength="500" required rows="4"></textarea></label>'+btn('Submit case','type="submit"','check')+'</form>');return;
 }
 if(action==='pin'){if(!canBook()||!n.pin)throw Error('PIN unavailable.');networkDialog('Delivery PIN','Share this code only with the intended recipient when they receive the parcel. Do not send it before handover.','<div class="net-pin" aria-label="Six-digit test PIN">'+esc(n.pin)+'</div>'+btn('Close','data-action="close-dialog"','','secondary'));return;}
 if(action==='qr'){networkDialog('Parcel tracking label','Show or print this label for hub intake. It contains the shipment reference only, never the delivery PIN.',qrLabel(r.tracking)+'<p class="net-reference">'+esc(r.tracking)+'</p>'+btn('Close','data-action="close-dialog"','','secondary'));return;}
 if(action==='receive'){
   networkDialog(n.transfer?.arrivedAt?'Verify destination hub receipt':'Verify hub receipt','Scan the label with a compatible scanner or enter its complete reference. Compare the uploaded parcel details before accepting custody.',
   '<form class="network-form" id="network-scan-form" data-id="'+esc(id)+'"><label for="network-scan">Parcel reference</label><input id="network-scan" name="tracking" required maxlength="64" autocomplete="off" placeholder="PILOT-…"><label for="network-scan-file">Scan QR image<input id="network-scan-file" type="file" accept="image/*"></label><p id="network-scan-status" class="net-note">Scan a parcel-label image locally, or enter its reference manually.</p>'+btn('Confirm hub receipt','type="submit"','check')+'</form>');return;
 }
 if(action==='deliver'){
   proofDraft=null;networkDialog('Proof of delivery','Request the six-digit code from the recipient. Five failed attempts lock verification temporarily. Optionally photograph the parcel, not the recipient or their documents.',
   '<form class="network-form" id="network-deliver-form" data-id="'+esc(id)+'"><label for="network-pin-input">Recipient delivery PIN</label><input id="network-pin-input" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="off"><label for="network-proof-file">Delivery parcel photo (optional)</label><input id="network-proof-file" type="file" accept="image/*"><p class="net-note" id="network-proof-status">No photo selected</p>'+btn('Verify & deliver','type="submit"','check')+'</form>');return;
 }
 if(action==='share'){
   networkDialog('Share your position','Share a test pin or consent to device location with assigned shipment participants. Foreground sharing sends updates at most every 15 seconds and stops when you hide the app. Any last pin expires within five minutes.',
   '<div class="network-form">'+btn('Start foreground live sharing','data-action="network-live-location" data-id="'+esc(id)+'"','pin')+btn('Share current device location once','data-action="network-device-location" data-id="'+esc(id)+'"','pin')+btn('Share sample pickup pin','data-action="network-test-location" data-id="'+esc(id)+'"','pin','secondary')+btn('Clear shared location','data-action="network-stop-location" data-id="'+esc(id)+'"','','secondary')+'</div>');return;
 }
 if(action==='map'){
   const route=r.route;networkMapScene=networkRouteScene(route,n.location);
   networkDialog('Journey map',n.location?'Last shared position: '+new Date(n.location.at).toLocaleString():'No current shared rider position. Pickup and delivery pins are shown.',
   '<div class="route-diagram network-dialog-map">'+mapSurface('route','data-network-map="true" data-precise="'+(!!route.stops)+'"')+mapProviderFooter()+'</div>'+networkStopSummary(route)+'<p class="net-note">Dashed line gives direction only, not road routing or ETA.</p>'+(operationsSnapshot?.roadRoutingAvailable&&route.stops?'<p class="net-note">Requesting an estimate shares only the two declared pins with the configured OSRM routing service, not addresses or account details.</p><div class="network-form">'+networkBtn('Share pins & estimate road journey','network-road-estimate',id,'pin')+'<p class="net-note" data-road-result role="status" aria-live="polite"></p></div>':''));
   ensureInteractiveMap($('[data-network-map]'),networkMapScene,{connectRoute:true});return;
 }
}
function networkRouteScene(r,position){
 const scene=mapScene([r.pickup,r.dropoff].filter(Boolean),{pickupId:r.pickup?.id,dropoffId:r.dropoff?.id});
 if(r.stops){
   const a=r.stops.pickup,b=r.stops.dropoff;scene.splice(0,scene.length,{id:'pickup-pin',label:a.address,number:'A',tone:'selected',precise:true,coordinates:[a.lng,a.lat]},{id:'delivery-pin',label:b.address,number:'B',tone:'delivery',precise:true,coordinates:[b.lng,b.lat]});
 }
 if(position)scene.push({id:'rider-position',label:position.source==='device'?'Shared rider location':'Test rider pin',number:'R',tone:'selected',precise:true,coordinates:[position.lng,position.lat]});return scene;
}
function networkStopSummary(r){
 return r.stops?'<div class="net-stops"><div><small>Pickup pin</small><strong>'+esc(r.stops.pickup.address)+'</strong></div><div><small>Delivery pin</small><strong>'+esc(r.stops.dropoff.address)+'</strong></div><small>'+esc(r.stops.straightLineKm)+' km straight-line · not a fare or road distance</small></div>':'';
}
async function performNetwork(action,id,data={},message='Network record updated.'){
 const result=await store.networkAction(action,id,data);
 if(action==='deliver'&&result.accepted&&foregroundLocation.id===id)await stopForegroundLocation();
 if(action==='deliver'&&!result.accepted){throw Error(result.lockedUntil?'PIN verification temporarily locked. Try after '+new Date(result.lockedUntil).toLocaleTimeString(): 'PIN did not match. '+result.remaining+' attempts remaining.');}
 if(dialog.open){dialogOpener=null;dialog.close();}await loadOperations();render();focusControl('[data-action="network-tab"][data-id="'+networkTab+'"]');notify(message);
 return result;
}

function connectedOperations(mode='all',full=false,onlyId=null){
  if(!databaseMode)return '';
  const role=store.role,spec=departmentSpec(role);
  const all=(operationsSnapshot?.items||[]).filter(r=>!onlyId||r.id===onlyId);
  const list=mode==='history'?all.filter(r=>operationView(role,r).done):all;
  const model=departmentModel(role,list);
  const {views,ready,waiting,done}=model;
  const term=operationsSearch.trim().toLowerCase();
  const selected=views.filter(v=>(onlyId||operationsFilter==='all'||operationsFilter==='ready'&&v.info.ready&&!v.info.done||operationsFilter==='complete'&&v.info.done||operationsFilter==='lane:'+v.lane)&&
    (onlyId||!term||[v.record.tracking,v.record.route?.origin,v.record.route?.destination,v.record.route?.pickup?.label,v.record.route?.dropoff?.label,v.record.route?.parcelDetails?.description].some(x=>String(x||'').toLowerCase().includes(term))));
  const visible=full?selected:selected.slice(0,3);
  const heading=operationTitle(role);
  const refresh=btn('Refresh','data-action="ops-refresh"','arrow','secondary');
  const cards=visible.map(({record:r,info:i,lane})=>{
    const route=r.route||{},source=route.pickup?pointLabel(route.pickup):route.origin,destination=route.dropoff?pointLabel(route.dropoff):route.destination;
    const own=r.ownTask,events=Array.isArray(r.events)?r.events:[];
    const tasks=Array.isArray(r.tasks)?r.tasks:[];
    const action=networkReadyAction(r,i)||(i.ready&&!i.done&&!operationsError?btn(i.action,own?'data-action="ops-advance" data-id="'+esc(r.id)+'" data-stage="'+esc(own.step)+'"':'data-action="ops-handoff" data-id="'+esc(r.id)+'" data-stage="'+esc(r.status)+'"','check'):'<p class="ops-wait">'+icon(i.done?'check':'clock')+esc(i.done?'Your assigned step is complete.':operationsError?'Refresh to confirm current readiness.':i.waiting)+'</p>');
    return `<article class="ops-card" data-operation-id="${esc(r.id)}" data-lane="${esc(lane)}" data-ready="${i.ready&&!i.done}"><div class="ops-card-top"><span class="ops-ref">${esc(r.tracking)}</span><span class="status-chip ${esc(r.status)}">${esc(statusText(r.status))}</span></div>
    <h3>${esc(source)} <span aria-hidden="true">→</span> ${esc(destination)}</h3><p class="ops-route-type">${esc(route.type==='interstate'?'Interstate':route.type==='intrastate'?'Within state':'Local delivery')} · Shared test shipment</p>
    ${operationCardContext(role,r,i,lane)}${networkStopSummary(route)}${parcelRecord(route,r.id)}
    ${action}${recipientButton(r.id,r)}${networkJobControls(r)}<div class="ops-progress"><span>Journey progress</span><strong>${i.completedSteps}/${i.totalSteps} steps</strong><progress value="${i.completedSteps}" max="${i.totalSteps}" aria-label="Journey progress"></progress></div>
    <details class="ops-details"><summary>Participant steps ${icon('chevron')}</summary><ol>${tasks.map(t=>`<li><span class="ops-task-state ${t.step===t.maxStep?'is-done':''}">${icon(t.step===t.maxStep?'check':'clock')}</span><span>${esc(i.taskNames[t.role]||t.role)}</span><strong>${t.step}/${t.maxStep}</strong></li>`).join('')}</ol>${events.length?`<h4>Recorded updates</h4><ul>${events.slice(-6).reverse().map(e=>`<li><span>${esc(i.taskNames[e.role]||e.role)} · step ${esc(e.step)}</span><small>${esc(new Date(e.at).toLocaleString())}</small></li>`).join('')}</ul>`:''}</details></article>`;
  }).join('');
  const lanes=`<div class="dept-metrics" role="group" aria-label="${esc(heading)} stages">${spec.lanes.map(([id,label,glyph])=>`<button class="dept-metric" data-action="ops-filter" data-id="lane:${id}" aria-pressed="${operationsFilter==='lane:'+id}"><span class="dept-metric-icon">${icon(glyph)}</span><strong>${model.counts[id]}</strong><small>${esc(label)}</small></button>`).join('')}</div>`;
  const filters=`<div class="ops-toolbar"><div class="ops-filter" role="group" aria-label="Filter connected shipments">${[['all','All '+views.length],['ready','Ready '+ready],['complete','My steps done '+done]].map(([k,label])=>`<button data-action="ops-filter" data-id="${k}" aria-pressed="${operationsFilter===k}">${label}</button>`).join('')}</div><small data-sync-status data-sync-state="${operationsError?'stale':'ok'}">${esc(syncStatusText())}</small></div>
    <form class="search-form dept-search" id="ops-search-form">${icon('search')}<input name="search" value="${esc(operationsSearch)}" placeholder="Tracking ID, area or contents" aria-label="Search assigned shipments"><button type="submit" class="text-btn">Search</button></form>`;
  return `<section class="ops-panel department-ops" data-department-layout="${spec.layout}" aria-label="Connected operations"><header class="ops-heading"><div><span class="dept-heading-icon">${icon(spec.icon)}</span><p class="ops-kicker"><span></span> CONNECTED PILOT</p><h2>${esc(heading)}</h2><p>${esc(spec.mission)}</p></div>${refresh}</header>
    ${operationsError?`<p class="ops-error" role="status">${esc(operationsError)} — refresh to retry. Shown records may be outdated.</p>`:''}
    ${!operationsSnapshot?.enabled?`<div class="ops-empty"><strong>${operationsError?'Connection needs attention':'Coordination not available'}</strong><p>Existing pilot records remain available where assigned.</p></div>`:''}
    ${operationsSnapshot?.enabled?`${!onlyId&&mode!=='history'?departmentBrief(model,role):''}${!onlyId?lanes+filters:''}
      <div class="dept-list-heading"><h3>${onlyId?'Shared shipment record':mode==='history'?'Completed steps':role==='rider'?'Assigned jobs':role==='outlet'?'Intake and receipts':role==='transport_partner'?'Manifest shipments':role==='administrator'?'Review queue':'Assigned shipments'}</h3><small>${selected.length} matching${!full&&selected.length>3?' · showing '+visible.length:''}</small></div>
      <div class="ops-list">${cards||'<div class="ops-empty"><strong>No matching shipments</strong><p>Try All or refresh after another participant updates the shipment.</p></div>'}</div>
      ${!full&&selected.length>3?btn('View all connected shipments','data-view="'+(canBook()?'activity':'role-queue')+'"','arrow','secondary'):''}
      ${!onlyId?`<details class="dept-connection"><summary>${icon('track')} How this department connects ${icon('chevron')}</summary><ol>${spec.handoff.map(x=>`<li>${esc(x)}</li>`).join('')}</ol><p>Progress is shared by shipment reference. Only assigned participants can record their own authorized step.</p></details>`:''}`:''
    }</section>`;
}
function pilotHandoffs(){
  if(!pilotMode||!['rider','outlet'].includes(store.role))return '';
  const ids=new Set((operationsSnapshot?.items||[]).map(x=>x.id));
  const remaining=pilotAssigned.filter(x=>!ids.has(x.id));
  if(operationsSnapshot?.enabled&&!remaining.length)return '';
  return `<section class="panel pilot-handoffs"><div class="role-panel-heading"><div><h2>${operationsSnapshot?.enabled?'Earlier pilot shipments':'Connected shipments'}</h2><p>Shared with the sender and other assigned tester.</p></div>${btn('Refresh','data-action="pilot-refresh-assigned"','','secondary')}</div>${remaining.length?remaining.map(b=>`<article class="pilot-shipment"><div><strong>${esc(b.tracking)}</strong><span class="status-chip ${esc(b.status)}">${esc(statusText(b.status))}</span></div>${routeSummaryFor(b.route,b.id)}${b.actionAllowed?btn(handoffLabel(b.status),'data-action="pilot-handoff" data-id="'+esc(b.id)+'" data-stage="'+esc(b.status)+'"'): '<p class="muted">'+(b.status==='delivered'?'Handoff complete.':'Waiting for the other tester to complete their stage.')+'</p>'}</article>`).join(''):'<p class="muted">No assigned test shipments yet. Ask the customer tester to book a parcel, then refresh this list.</p>'}</section>`;
}
function partnerHome(){
  const p=roleDefinition(store.role);
  if(!p)return home();
  const records=roleRecords(),open=records.filter(r=>!r.complete);
  const next=open[0];
  return `<section class="page-heading role-heading presentation-role" data-workspace-role="${esc(store.role)}"><div><span class="presentation-role-icon">${icon(p.icon)}</span><h1>${esc(p.title)}</h1><p>${esc(databaseMode?departmentSpec(store.role).mission:p.subtitle)}</p></div><span class="workspace-sample">${icon('info')} ${databaseMode?'Development workspace':'Sample workspace'}</span></section>
    ${freightLaunch()}${networkLaunch()}${connectedOperations()}
    ${pilotHandoffs()}
    ${databaseMode?practiceStart():''}
    ${roleMetrics(p,records)}
    ${workOverview(p,records)}
    <div class="role-columns"><section class="role-panel"><div class="role-panel-heading"><div><h2>${esc(p.queue)} needing attention</h2><p>Sample records · ${open.length} open</p></div><button class="text-btn" data-view="role-queue">View all ${icon('arrow')}</button></div>
      ${open.length?open.slice(0,3).map(roleRecordCard).join(''):`<div class="role-empty"><span class="service-icon green">${icon('check')}</span><h3>You're all caught up</h3><p>All sample workflows have been completed.</p>${btn('View completed records','data-view="role-history"','arrow','secondary')}</div>`}</section>
    <aside class="role-panel role-next"><div class="role-panel-heading"><div><h2>Next step</h2><p>Suggested sample action</p></div><span class="service-icon green">${icon(p.icon)}</span></div>
      ${next?`<div class="role-next-content"><span class="role-next-reference">${esc(next.id)}</span><h3>${esc(next.title)}</h3>${roleStatus(next)}<p>${esc(next.nextNote)}</p>${btn(next.nextAction,'data-work-record="'+esc(next.id)+'"')}</div>`:`<div class="role-next-content"><h3>No open records</h3><p>Review your completed sample work or switch workspace.</p>${btn('View history','data-view="role-history"','arrow','secondary')}</div>`}
    </aside></div>
    <div class="role-quick-actions">${store.role==='merchant'?roleQuick('package','Send a parcel','Compare sample delivery options','send')+roleQuick('track','Track shipments','View your sample bookings','activity')+roleQuick('clock','Order history','Review completed sample orders','role-history')+roleQuick('grid','Explore Nearby','Browse all services','explore'):roleQuick('clock',p.history,'Review completed sample records','role-history')+roleQuick('grid',store.role==='administrator'?'Module registry':'Explore Nearby','See the service catalogue and readiness','explore')+roleQuick('user',pilotMode?'Tester account':'Switch workspace',pilotMode?'Manage your test sign-in':'Explore another sample role','account')}</div>
    ${workspaceAreas()}
    ${store.role==='administrator'?adminModulesPreview()+(networkEnabled()?'':adminFinancePreview()):''}
    <p class="role-footnote">${icon('info')} Illustrative records only. No real work, payment, verification or delivery occurs.</p>${databaseMode?'</div></details>':''}`;
}
function roleQuick(glyph,title,text,destination){
  return `<button class="role-quick" data-view="${destination}" ${destination==='send'?'data-reset="true"':''}><span class="role-metric-icon">${icon(glyph)}</span><span><strong>${esc(title)}</strong><small>${esc(text)}</small></span>${icon('chevron','chevron')}</button>`;
}
function adminModulesPreview(){
  const working=modules.filter(m=>m.status==='internal_preview').length;
  return `<section class="role-panel module-summary"><div class="role-panel-heading"><div><h2>Module readiness</h2><p>Actual frontend preview states</p></div>${view==='explore'?'':'<button class="text-btn" data-view="explore">All modules '+icon('arrow')+'</button>'}</div><progress class="module-progress" value="${working}" max="${modules.length}" aria-label="${working} interactive preview, ${modules.length-working} coming soon"></progress><div class="module-legend"><span><i></i>${working} Interactive preview</span><span><i></i>${modules.length-working} Coming soon</span></div></section>`;
}
function adminFinancePreview(){
  return `<section class="role-panel admin-finance"><div class="role-panel-heading"><div><h2>Financial visibility</h2><p>Production finance services are not connected.</p></div><span class="service-icon green">${icon('chart')}</span></div><div class="admin-finance-grid">${[['Collections','No payments collected','Example payment workflows are not enabled.'],['Settlements','Not connected','No provider payouts or balances exist.'],['Ledger','Draft only','Review planned financial records after integration.']].map(([name,state,note])=>`<article><span>${name}</span><strong>${state}</strong><small>${note}</small></article>`).join('')}</div></section>`;
}
function roleQueue(history=false){
  const p=roleDefinition(store.role); if(!p)return home();
  const all=roleRecords();
  const filtered=all.filter(r=>(!history||r.complete)&&(history||roleQueueFilter==='all'||r.category===roleQueueFilter)&&[r.title,r.id,r.subtitle,r.status].some(t=>t.toLowerCase().includes(roleSearch.trim().toLowerCase())));
  const tabs=[['all','All'],['new','New'],['active','In progress'],['complete','Completed']];
  return `<section class="page-heading role-heading"><div><h1>${esc(history?p.history:p.queue)}</h1><p>${databaseMode?(history?'Review completed assigned steps and practice history.':'Work through your assigned shipments first; practice examples appear below.'):(history?'Completed sample workflows.':'Review and advance your sample '+p.queue.toLowerCase()+'.')}</p></div>${btn('Dashboard','data-view="home"','home','secondary')}</section>
    ${connectedOperations(history?'history':'all',true)}
    ${databaseMode?'<div class="dept-practice-heading"><h2>Practice records</h2><p>These examples are independent of the connected shipment queue.</p></div>':''}
    <section class="role-panel role-queue-panel"><div class="role-queue-toolbar">${history?'':`<div class="tabs" role="group" aria-label="Filter work records">${tabs.map(([id,label])=>`<button data-work-filter="${id}" class="${roleQueueFilter===id?'chosen':''}" aria-pressed="${roleQueueFilter===id}">${label}</button>`).join('')}</div>`}<form class="search-form role-search" id="role-search-form">${icon('search')}<input name="search" value="${esc(roleSearch)}" placeholder="Search reference or title" aria-label="Search sample work records"><button type="submit" class="text-btn">Search</button></form></div>
    <div class="role-results"><p class="results-count" id="result-count">${filtered.length} sample ${filtered.length===1?'record':'records'}</p>${filtered.length?filtered.map(roleRecordCard).join(''):`<div class="role-empty"><span class="service-icon green">${icon('search')}</span><h3>No matching sample records</h3><p>Try another search or clear the filter.</p>${btn('Clear filters','data-action="role-clear"','','secondary')}</div>`}</div></section>`;
}
function roleDetail(){
  const p=roleDefinition(store.role);
  const r=roleWorkspaceStore.get(store.role,roleRecordId);
  if(!r)return roleQueue();
  return `<button class="back-btn" data-action="role-back">${icon('back')} ${esc(roleReturnView==='home'?'Dashboard':roleReturnView==='role-history'?p.history:p.queue)}</button>
    <section class="page-heading role-heading"><div><h1>${esc(r.title)}</h1><p>${esc(r.id)} · Sample ${esc(p.singular)}</p></div>${roleStatus(r)}</section>
    <div class="role-columns role-detail-columns"><section class="role-panel"><div class="role-panel-heading"><div><h2>Record details</h2><p>Illustrative information</p></div><span class="service-icon green">${icon(r.glyph)}</span></div><dl class="record-fields">${r.fields.map(([label,val])=>`<div><dt>${esc(label)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>
    <h2 class="record-progress-title">Workflow progress</h2><ol class="timeline role-timeline">${p.flow.map((s,i)=>`<li class="${i<=r.stage?'complete':''} ${i===r.stage?'now':''}" ${i===r.stage?'aria-current="step"':''}><span class="timeline-node">${i<=r.stage?icon('check'):''}</span><div><strong>${esc(s.label)}</strong><small>${i<r.stage?'Sample stage completed':i===r.stage?'Current sample stage':'Not yet reached'}</small></div></li>`).join('')}</ol></section>
    <aside class="role-panel role-next"><div class="role-panel-heading"><div><h2>${r.complete?'Workflow complete':'Next action'}</h2><p>Preview only</p></div><span class="service-icon green">${icon(r.complete?'check':'track')}</span></div><div class="role-next-content"><h3>${esc(r.complete?r.status:r.nextAction)}</h3><p>${esc(r.nextNote)}</p>${r.complete?btn('Return to '+p.queue.toLowerCase(),'data-view="role-queue"','arrow','secondary'):btn(r.nextAction,'data-action="role-advance" data-id="'+esc(r.id)+'" data-stage="'+r.stage+'"')}<p class="role-action-note">${icon('shield')} This only changes example data in this browser session.</p></div></aside></div>`;
}

function workspaceOptions(name){
  return roles.map(([id,label])=>`<label class="role-option workspace-option"><input type="radio" name="${name}" value="${id}" ${store.role===id?'checked':''}><span class="service-icon green">${icon(id==='customer'?'user':roleDefinition(id)?.icon||'grid')}</span><span class="workspace-option-name"><strong>${esc(label)}</strong><small>${id==='customer'?'Send and track parcels':esc(roleDefinition(id)?.queue||'Workspace')}</small></span>${store.role===id?'<span class="status-chip delivered">Current</span>':''}</label>`).join('');
}
function openWorkspaceSwitcher(){
  if(pilotMode)return;
  planDialog(`<header class="plan-heading switch-heading"><h2 id="dialog-title">Switch workspace</h2><p id="dialog-description">Explore a different Nearby dashboard. Switching resets your local sample records.</p></header><div class="workspace-options-scroll"><fieldset class="roles workspace-options"><legend>Choose a workspace</legend>${workspaceOptions('dialog-role')}</fieldset></div><div class="workspace-switch-actions">${btn('Cancel','data-action="close-dialog"','','secondary')}${btn('Open workspace','data-action="apply-workspace"')}</div>`);
}
async function switchWorkspace(desired,closeSheet=false){
  if(pilotMode)throw new Error('Sign out before using another tester portal.');
  if(!roles.some(([id])=>id===desired))return;
  if(desired!==store.role){
    await store.setRole(desired);if(closeSheet){dialogOpener=null;dialog.close();}resetRoleWorkspace();route={...defaultLocationPair,parcelType:'small'};parcelDraft=emptyParcel();recipientDraft=emptyRecipient();step=1;quote=null;selected=null;activeBooking=null;bookingKey=null;quoteProblem='';
    navigate('home');notify('Viewing the '+roleName()+' workspace.');
  }else{if(closeSheet){dialogOpener=null;dialog.close();}navigate('home');}
}
function deviceReviewFields(){
  const draft=deviceReview.snapshot(),summary=reviewSummary(draft.results),enabled=!!draft.device;
  return `<div class="device-review-status"><div><strong id="device-review-count">${summary.checked} of ${summary.total} checked</strong><small id="device-review-breakdown">${summary.pass} passed · ${summary.issue} issues · ${summary.untested} not tested</small></div><progress id="device-review-progress" value="${summary.checked}" max="${summary.total}" aria-label="Device review progress"></progress></div>
  <fieldset class="device-review-checks" ${enabled?'':'disabled'}><legend>Review checklist</legend>${REVIEW_CHECKS.map(([id,label,detail])=>`<div class="device-check"><div><label for="review-${id}">${esc(label)}</label><p id="review-detail-${id}">${esc(detail)}</p></div><select id="review-${id}" data-review-check="${id}" aria-describedby="review-detail-${id}"><option value="untested" ${draft.results[id]==='untested'?'selected':''}>Not tested</option><option value="pass" ${draft.results[id]==='pass'?'selected':''}>Pass</option><option value="issue" ${draft.results[id]==='issue'?'selected':''}>Issue</option></select></div>`).join('')}</fieldset>
  <label for="device-review-notes" class="device-review-label">Issue details (optional)</label><textarea id="device-review-notes" rows="3" maxlength="1000" ${enabled?'':'disabled'} placeholder="Screen, steps and what happened. No personal details.">${esc(draft.notes)}</textarea>
  <label for="device-review-report" class="device-review-label">Your review report</label><textarea id="device-review-report" rows="5" readonly>${esc(deviceReview.report())}</textarea><div class="device-review-actions">${btn('Copy review report','data-action="copy-device-review"','copy')}${btn('Close and continue testing','data-action="close-dialog"','','secondary')}</div><p id="device-review-copy-status" class="device-review-note" role="status" aria-live="polite"></p><p class="device-review-note">This draft stays in this open tab until refresh. Nothing is sent automatically. Test each item yourself; production approval remains separate.</p>`;
}
function openDeviceReview(){
  const draft=deviceReview.snapshot();
  planDialog(`<header class="plan-heading switch-heading"><span class="service-icon green">${icon('check')}</span><h2 id="dialog-title">Review this device</h2><p id="dialog-description">Record what you actually test on your phone. Close the sheet to explore Nearby, then reopen it to continue.</p></header><div class="device-review"><label for="device-review-type" class="device-review-label">Device and browser</label><select id="device-review-type"><option value="">Choose your device</option>${REVIEW_DEVICES.map(([id,label])=>`<option value="${id}" ${draft.device===id?'selected':''}>${esc(label)}</option>`).join('')}</select><div id="device-review-fields">${deviceReviewFields()}</div></div>`);
}
function refreshDeviceReviewReport(){
  const draft=deviceReview.snapshot(),summary=reviewSummary(draft.results);
  $('#device-review-count').textContent=summary.checked+' of '+summary.total+' checked';
  $('#device-review-breakdown').textContent=summary.pass+' passed · '+summary.issue+' issues · '+summary.untested+' not tested';
  $('#device-review-progress').value=summary.checked;
  $('#device-review-report').value=deviceReview.report();
}
function copyDeviceReview(){
  const report=deviceReview.report(),status=message=>{const field=$('#device-review-copy-status');if(field)field.textContent=message;},fallback=()=>{const field=$('#device-review-report');if(field){field.focus();field.select();status('Report selected. Copy it manually.');}};
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(report).then(()=>status('Review report copied.')).catch(fallback);else fallback();
}
function account(){
  if(pilotMode)return `<section class="page-heading"><h1>${databaseMode?'Your development account':'Your tester account'}</h1></section><section class="panel"><div class="account-profile"><span class="avatar large">N</span><div><h2>${esc(portalTitle(store.role))}</h2><p>${databaseMode?'Supabase Auth · granted portal':'Role pilot · server-assigned access'}</p></div></div><p class="muted">${databaseMode?'Your authenticated identity has this portal grant. Sign out before using a different account. Shipments and rates are synthetic development data; no real delivery or payment.':'Your access code grants this role only. Sign out before using another test portal. This is an isolated, synthetic local exercise, not production authentication.'}</p>${databaseMode&&store.role==='administrator'?btn('Review access requests','data-action="onboarding-review"','arrow','secondary')+btn('Launch readiness','data-action="launch-readiness"','arrow','secondary')+btn('Manage delivery tariffs','data-action="tariff-settings"','arrow','secondary')+btn('Manage dispatch roster','data-action="dispatch-settings"','arrow','secondary')+btn('Workforce verification','data-action="workforce-review-list"','shield','secondary')+btn('Manage Nearby Points','data-action="point-manage"','arrow','secondary')+btn('Walking dispatch readiness','data-action="walking-preflight"','arrow','secondary'):''}${databaseMode&&['rider','owner','outlet'].includes(store.role)?btn('My workforce verification','data-action="workforce-review-list"','shield','secondary'):''}${databaseMode&&store.role==='outlet'?btn('Manage my Nearby Point','data-action="point-manage"','arrow','secondary'):''}${databaseMode&&['administrator','transport_partner'].includes(store.role)?btn('Logistics integration centre','data-action="marketplace"','arrow','secondary'):''}${databaseMode&&store.role==='merchant'?btn('Merchant fulfilment centre','data-action="merchant-batches"','package','secondary'):''}${databaseMode&&['administrator','customer','merchant'].includes(store.role)?btn('Returns and reverse logistics','data-action="returns"','arrow','secondary'):''}${btn('Sign out','data-entry="exit"','arrow','secondary')}</section>`;
  return `<section class="page-heading"><div><h1>Your account</h1><p>Choose a workspace to review the Nearby interface.</p></div></section><div class="flow-layout"><section class="panel"><div class="account-profile"><span class="avatar large">${demoProfile?'A':'N'}</span><div><h2>${demoProfile?'Ada · Demo account':'Guest preview'}</h2><p>${demoProfile?'Sample identity only':'Explore without creating an account'}</p></div></div><fieldset class="roles"><legend>Preview workspace</legend>${workspaceOptions('role')}</fieldset><p class="muted">${serverMode?'Switching creates a fresh demo API session. Prior shipments are no longer accessible from this workspace.':'Changing roles resets local sample shipments and workspace records. No records are sent to a server.'}</p>${btn('Switch workspace','data-action="switch-role"')}</section><aside class="flow-aside"><span class="service-icon blue">${icon('shield')}</span><h2>${demoProfile?'Your demo account':'Explore account setup'}</h2><p>${demoProfile?'This sample account is not authenticated. Sign out to return to the welcome screen.':'Preview registration and sign-in using a sample identity. No personal details are needed.'}</p>${demoProfile?btn('Sign out of demo','data-entry="exit"','arrow','secondary'):btn('Preview sign-in','data-entry="sign-in"')}<button class="text-btn" data-entry="exit">Return to welcome ${icon('arrow')}</button><button class="btn secondary device-review-launch" data-action="device-review">${icon('check')} Review this device</button><p class="muted"><strong>Platform Preview v1</strong> · ${serverMode?'API-connected logistics demo':'Local logistics demo'}. No real services connected.</p><button class="text-btn" data-action="about">About this preview ${icon('arrow')}</button></aside></div>`;
}
function render(){
  entryRoot.hidden=!entryStage;shell.hidden=!!entryStage;
  $('#skip-link').href=entryStage?'#entry':'#workspace';
  if(entryStage){maintainLiveSignal();pruneInteractiveMaps();entryRoot.innerHTML=entryScreen();document.title=pilotMode&&entryStage==='pilot-login'?portalTitle(demoRole)+' · '+(entryMode==='register'?'Request access':'Sign in')+' | Nearby':entryStage==='pilot-estimate'?'Prepare your delivery | Nearby':entryStage==='pilot-portals'?'Choose your workspace | Nearby':entryStage==='pilot-network'?'The Nearby delivery network | Nearby':entryStage==='pilot-join'?'Join the delivery network | Nearby':entryStage==='pilot-points'?'Nearby Points | Nearby':entryStage==='pilot-estimate'?'Get a delivery estimate | Nearby':entryStage==='pilot-track'?'Track your parcel | Nearby':'Nearby | Logistics, connected.';return;}
  document.title=portalTitle(store.role)+' | Nearby';
  document.body.dataset.role=store.role;
  renderNav();
  const views={home,send:flow,activity,explore,account,'role-queue':()=>roleQueue(),'role-history':()=>roleQueue(true),'role-detail':roleDetail,capability:capabilityPage,'capability-detail':capabilityDetail,network:networkPage};
  workspace.innerHTML=views[view]();
  maintainLiveSignal();drawRouteDiagrams();schedulePricePreview();
}
function practiceStart(){return `<details class="practice-drawer"><summary><span><strong>Practice & planned tools</strong><small>Sample workflows · separate from connected operations</small></span>${icon('chevron')}</summary><div class="practice-body">`;}
function practiceDrawer(content){return practiceStart()+content+'</div></details>';}
function workspaceAreas(){
  const areas=dashboardAreas[store.role]||[];
  const heading=store.role==='customer'?'More from Nearby':'Workspace tools & services';
  return `<section class="workspace-areas" aria-labelledby="areas-heading"><div class="section-heading"><div><h2 id="areas-heading">${heading}</h2><p class="areas-description">Explore sample workflows and planned capabilities for this workspace.</p></div></div><div class="areas-grid">${areas.map(a=>`<button class="area-card" data-area="${esc(a.id)}"><span class="area-top"><span class="service-icon ${a.previewView?'green':'sand'}">${icon(a.icon)}</span><span class="area-state ${a.previewView?'area-sample':''}">${a.previewView?'Sample workflow':'Sample records'}</span></span><strong>${esc(a.title)}</strong><small>${esc(a.summary)}</small><span class="area-link">${a.previewView?'View sample':'Explore sample'} ${icon('arrow')}</span></button>`).join('')}</div></section>`;
}
function planDialog(content){
  pickerField=null;dialog.classList.remove('location-dialog');dialog.classList.add('plan-dialog');
  $('#dialog-content').innerHTML=`<button class="dialog-close" data-action="close-dialog" aria-label="Close">${icon('close')}</button>${content}`;
  pruneInteractiveMaps();if(!dialog.open){dialogOpener=document.activeElement;dialog.showModal();}dialog.scrollTop=0;dialog.querySelector('.dialog-close').focus();
}
function planList(items,ordered=false){
  const tag=ordered?'ol':'ul';
  return `<${tag} class="${ordered?'plan-steps':'plan-capabilities'}">${items.map((item,i)=>`<li><span aria-hidden="true">${ordered?i+1:icon('check')}</span>${esc(item)}</li>`).join('')}</${tag}>`;
}
function openModule(id){
  const m=modules.find(x=>x.id===id),plan=servicePlans[id];
  if(!m||!plan)return;
  const isLogistics=id==='logistics';
  planDialog(`<header class="plan-heading"><span class="service-icon ${m.tone}">${icon(m.icon)}</span><span class="area-state ${isLogistics?'area-sample':''}">${isLogistics?'Interactive sample':'Coming soon'} · Stage ${plan.stage}</span><h2 id="dialog-title">Nearby ${esc(m.name)}</h2><p id="dialog-description">${esc(plan.summary)} This service is not live.</p></header>
    <section class="plan-section"><h3>Planned capabilities</h3>${planList(plan.capabilities)}</section>
    <section class="plan-section"><h3>How it will work</h3>${planList(plan.journey,true)}</section>
    <section class="plan-section"><h3>Participating workspaces</h3><div class="plan-roles">${plan.participants.map(id=>`<span>${esc(roles.find(([r])=>r===id)?.[1])}</span>`).join('')}</div></section>
    <section class="plan-gate"><h3>Before activation</h3><p>${esc(plan.gate)}</p></section>
    ${isLogistics&&canBook()?btn('Try sample booking','data-action="plan-preview" data-destination="send"'):btn('Back to Nearby','data-action="close-dialog"','')}`);
}
function openArea(id){
  const a=(dashboardAreas[store.role]||[]).find(x=>x.id===id);
  if(!a)return;
  const m=modules.find(x=>x.id===a.serviceId),plan=servicePlans[a.serviceId];
  planDialog(`<header class="plan-heading"><span class="service-icon ${m.tone}">${icon(a.icon)}</span><span class="area-state ${a.previewView?'area-sample':''}">${a.previewView?'Sample workflow':'Design concept · Not live'}</span><h2 id="dialog-title">${esc(a.title)}</h2><p id="dialog-description">${esc(a.summary)} ${a.previewView?'Local sample records only.':'This workflow is planned, not operational.'}</p></header>
    ${!a.previewView?btn('Open sample records','data-action="cap-open" data-id="'+esc(a.id)+'"'):''}
    <section class="plan-section"><h3>${esc(roleName())} capabilities</h3>${planList(a.tasks,true)}</section>
    <section class="plan-section"><h3>Connected service</h3><div class="plan-related"><span class="service-icon ${m.tone}">${icon(m.icon)}</span><div><strong>Nearby ${esc(m.name)}</strong><p>${esc(plan.summary)}</p></div></div></section>
    <section class="plan-gate"><h3>Before activation</h3><p>${esc(plan.gate)}</p></section>
    ${a.previewView?btn('Open sample workflow','data-action="plan-preview" data-destination="'+esc(a.previewView)+'"'):btn('Back to workspace','data-action="close-dialog"','','secondary')}`);
}
// Each capability opens a dedicated sample screen; no planned module becomes live.
const currentArea=()=>(dashboardAreas[store.role]||[]).find(a=>a.id===capabilityId);
const currentSample=()=>capabilitySamples[store.role]?.[capabilityId];
function openCapability(id){
  const area=(dashboardAreas[store.role]||[]).find(a=>a.id===id);
  if(!area||!capabilitySamples[store.role]?.[id])throw new Error('Sample area is unavailable.');
  dialogOpener=null;if(dialog.open)dialog.close();
  capabilityId=id;capRecordId=null;capFilter='all';capSearch='';view='capability';render();focusPage();
}
function capState(record){
  return `<span class="cap-state ${record.status==='reviewed'?'cap-done':'cap-ready'}">${icon(record.status==='reviewed'?'check':'clock')}${record.status==='reviewed'?'Sample reviewed':'Awaiting review'}</span>`;
}
function capRecordCard(r,a){
  const facts=r.details.slice(0,2);
  return `<button class="cap-record" data-cap-record="${esc(r.id)}"><span class="service-icon green">${icon(a.icon)}</span><span class="cap-record-info"><strong>${esc(r.title)}</strong><small>${esc(r.subtitle)}</small><span class="cap-record-facts">${facts.map(([k,v])=>`<span><small>${esc(k)}</small><strong>${esc(v)}</strong></span>`).join('')}</span></span>${capState(r)}${icon('chevron','chevron')}</button>`;
}
function capabilityPage(){
  const a=currentArea(),spec=currentSample();if(!a||!spec)return home();
  const all=capabilityStore.list(store.role,a.id),ready=all.filter(r=>r.status==='ready').length,reviewed=all.length-ready;
  const term=capSearch.trim().toLowerCase();
  const filtered=all.filter(r=>(capFilter==='all'||r.status===capFilter)&&[r.title,r.subtitle,r.id,...r.details.flat()].some(t=>t.toLowerCase().includes(term)));
  const module=modules.find(m=>m.id===a.serviceId),plan=servicePlans[a.serviceId];
  return `<section class="cap-page" data-service="${esc(a.serviceId)}"><button class="back-btn" data-action="cap-home">${icon('back')} Dashboard</button>
    <header class="page-heading cap-heading"><div><h1>${esc(a.title)}</h1><p>${esc(roleName())} workspace · Nearby ${esc(module.name)}</p></div><span class="workspace-sample">${icon('info')} Demo records only</span></header>
    <div class="cap-overview"><div class="cap-overview-copy"><span class="service-icon ${module.tone}">${icon(a.icon)}</span><div><h2>${esc(spec.kind)} workspace</h2><p>${esc(a.summary)}</p></div></div><button class="text-btn cap-plan-link" data-area="${esc(a.id)}">View service concept ${icon('arrow')}</button></div>
    <div class="cap-metrics"><article><span>Sample records</span><strong>${all.length}</strong></article><article><span>Awaiting review</span><strong>${ready}</strong></article><article><span>Sample reviewed</span><strong>${reviewed}</strong></article></div>
    <div class="cap-columns"><section class="role-panel cap-list"><div class="role-panel-heading"><div><h2>${esc(spec.kind)} records</h2><p>Review illustrative records</p></div><button class="text-btn" data-action="cap-reset">Reset sample</button></div>
    <div class="cap-toolbar"><div class="tabs" role="group" aria-label="Filter sample records">${[['all','All'],['ready','To review'],['reviewed','Reviewed']].map(([id,label])=>`<button data-cap-filter="${id}" aria-pressed="${capFilter===id}" class="${capFilter===id?'chosen':''}">${label}</button>`).join('')}</div><form class="search-form" id="cap-search-form" role="search">${icon('search')}<input name="search" value="${esc(capSearch)}" placeholder="Search sample records" aria-label="Search sample records"><button class="text-btn" type="submit">Search</button></form></div>
    <p class="results-count" id="result-count">${filtered.length} sample ${filtered.length===1?'record':'records'}</p>
    ${filtered.length?filtered.map(r=>capRecordCard(r,a)).join(''):`<div class="role-empty"><span class="service-icon sand">${icon('search')}</span><h3>No matching sample records</h3><p>Clear your search or filter.</p>${btn('Clear filters','data-action="cap-clear"','','secondary')}</div>`}
    </section><aside class="role-panel cap-aside"><div class="role-panel-heading"><div><h2>Planned capabilities</h2><p>Design scope · not operational</p></div><span class="service-icon sand">${icon('info')}</span></div>${planList(a.tasks,true)}<div class="cap-connected-roles"><h3>Connected departments</h3><div class="plan-roles">${plan.participants.map(id=>`<span>${esc(portalTitle(id))}</span>`).join('')}</div></div><div class="cap-notice">${icon('shield')}<p>Changes are local to this browser session. No payment, real record, verification or service is created.</p></div></aside></div>
  </section>`;
}
function capabilityDetail(){
  const a=currentArea(),spec=currentSample();if(!a||!spec)return home();
  const r=capabilityStore.get(store.role,a.id,capRecordId);
  const done=r.status==='reviewed';
  return `<section class="cap-page"><button class="back-btn" data-action="cap-list-back">${icon('back')} ${esc(a.title)}</button>
    <header class="page-heading cap-heading"><div><h1>${esc(r.title)}</h1><p>${esc(r.id)} · ${esc(r.subtitle)}</p></div>${capState(r)}</header>
    <div class="cap-columns"><section class="role-panel cap-details"><div class="role-panel-heading"><div><h2>${esc(spec.kind)} details</h2><p>Fictional example · no real record</p></div><span class="service-icon green">${icon(a.icon)}</span></div><dl class="record-fields">${r.details.map(([name,value])=>`<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><div class="cap-detail-progress"><h2>Sample review progress</h2><ol class="timeline role-timeline"><li class="complete"><span class="timeline-node">${icon('check')}</span><div><strong>Sample record prepared</strong><small>Illustrative details available</small></div></li><li class="${done?'complete':'now'}" ${done?'':'aria-current="step"'}><span class="timeline-node">${done?icon('check'):'2'}</span><div><strong>${done?'Sample review recorded':'Review sample details'}</strong><small>${done?'Local session only':'No real action or approval'}</small></div></li></ol></div></section>
    <aside class="role-panel cap-aside"><div class="role-panel-heading"><div><h2>${done?'Review complete':'Review and confirm'}</h2><p>Sample workflow</p></div><span class="service-icon green">${icon(done?'check':'shield')}</span></div><p class="cap-review-text">${esc(done?spec.outcome:spec.review)}</p>
    ${done?btn('Back to sample records','data-action="cap-list-back"','arrow','secondary'):btn(spec.action,'data-action="cap-review"','arrow','primary')}
    <div class="cap-notice">${icon('info')}<p>Only the sample review status changes. No real operation is performed.</p></div></aside></div></section>`;
}
function openCapReview(){
  const a=currentArea(),spec=currentSample();if(!a||!spec)throw new Error('Sample area unavailable.');
  const record=capabilityStore.get(store.role,a.id,capRecordId);
  if(record.status!=='ready')throw new Error('This example has already been reviewed.');
  planDialog(`<header class="plan-heading"><span class="service-icon green">${icon(a.icon)}</span><span class="area-state area-sample">Sample only</span><h2 id="dialog-title">${esc(spec.action)}</h2><p id="dialog-description">${esc(record.title)}. ${esc(spec.review)}</p></header><div class="plan-gate"><h3>Local example only</h3><p>${esc(spec.outcome)}</p></div>${btn('Confirm sample review','data-action="cap-confirm"','check')}${btn('Cancel','data-action="close-dialog"','','secondary')}`);
}
function announceResults(){announce($('#result-count')?.textContent||'Results updated.');}
function renderResults(nextFocus){render();focusControl(nextFocus);announceResults();}
function safeDo(fn){try{fn();}catch(e){notify(e.message||'Something went wrong. Try again.',true);}}
async function runStoreTask(button,fn){
  if(mutationPending)return;
  mutationPending=true;autoSync?.invalidate();
  const root=entryStage?entryRoot:workspace;
  if(serverMode){
    root.setAttribute('aria-busy','true');
    if(button){button.disabled=true;button.setAttribute('aria-busy','true');}
    announce('Working on your demo request.');
  }
  try{await fn();}
  catch(error){
    const message=error.message||'Something went wrong. Try again.';
    if(databaseMode&&['session_required','forbidden'].includes(error.code)&&!entryStage){
      if(dialog.open)dialog.close();
      demoRole=store.role;store=newStore();parcelDraft=emptyParcel();recipientDraft=emptyRecipient();pilotAssigned=[];resetOperations();quote=null;activeBooking=null;bookingKey=null;demoProfile=false;
      showEntry('pilot-login');
    }
    if(dialog.open){
      let inline=dialog.querySelector('.request-error');
      if(!inline){inline=document.createElement('p');inline.className='request-error entry-error';inline.setAttribute('role','alert');dialog.querySelector('#dialog-content').append(inline);}
      inline.textContent=message;
    }
    if(entryStage==='pilot-estimate'&&guestStep===4){const notice=$('#guest-checkout-error');if(notice)notice.textContent=message;}
    if(entryStage==='pilot-estimate'&&guestStep===1){const result=$('#guest-estimate-result');if(result)result.innerHTML='<h2>Estimate unavailable</h2><p class="entry-error" role="alert">'+esc(message)+'</p><p>Check the areas and weight, then try again.</p>'; }
    if(pilotMode&&entryStage==='pilot-login'){
      let inline=$('#pilot-login-error');if(!inline){inline=document.createElement('p');inline.id='pilot-login-error';inline.className='entry-error';inline.setAttribute('role','alert');($('#pilot-login-form')||$('#onboarding-request-form')||$('#customer-register-form')||$('#customer-verify-form'))?.append(inline);}inline.textContent=message;
    }
    notify(message,true);
  }finally{
    mutationPending=false;root.removeAttribute('aria-busy');autoSync?.wake();
    if(button?.isConnected){button.disabled=false;button.removeAttribute('aria-busy');}
  }
}
function saveRoute(form){
  if(!form)return;
  saveStopDraft(form);const data=new FormData(form);
  route={...route,pickupId:data.get('pickupId'),dropoffId:data.get('dropoffId'),parcelType:data.get('parcelType')};
  parcelDraft={...parcelDraft,weightKg:String(data.get('parcelWeight')||''),description:String(data.get('parcelDescription')||''),handling:String(data.get('parcelHandling')||'standard'),instructions:String(data.get('parcelInstructions')||'')};
}
window.addEventListener('resize',()=>requestAnimationFrame(drawRouteDiagrams));
function updateSheetViewport(){
  const vv=window.visualViewport,field=document.activeElement;
  const editing=dialog.open&&dialog.contains(field)&&field.matches('input:not([type=radio]):not([type=checkbox]),textarea')&&!field.readOnly;
  const gap=vv?Math.max(0,window.innerHeight-vv.height-vv.offsetTop):0;
  const contracted=editing&&vv&&Math.abs(vv.scale-1)<.05&&window.innerHeight-vv.height>100;
  dialog.classList.toggle('keyboard-contracted',!!contracted);
  if(contracted){
    dialog.style.setProperty('--sheet-height',Math.max(150,Math.floor(vv.height-12))+'px');
    dialog.style.setProperty('--sheet-bottom',Math.floor(gap)+'px');
  }else{dialog.style.removeProperty('--sheet-height');dialog.style.removeProperty('--sheet-bottom');}
}
if(window.visualViewport){
  let viewportFrame=0;
  const scheduleSheet=()=>{cancelAnimationFrame(viewportFrame);viewportFrame=requestAnimationFrame(updateSheetViewport);};
  window.visualViewport.addEventListener('resize',scheduleSheet);
  window.visualViewport.addEventListener('scroll',scheduleSheet);
  document.addEventListener('focusin',scheduleSheet);
  document.addEventListener('focusout',scheduleSheet);
  dialog.addEventListener('close',scheduleSheet);
}

document.addEventListener('input',e=>{
  if(e.target.closest('#guest-estimate-form')){guestSelection=null;guestResult=null;const r=$('#guest-estimate-result');if(r)r.innerHTML='<h2>Estimate your delivery</h2><p>Calculate again to see the updated price.</p>';return;}
  if(e.target.closest('#recipient-form')){saveRecipient();return;}
  if(e.target.id==='command-query'){commandResults();return;}
  if(e.target.closest('#route-form')&&e.target.id!=='parcel-image'){saveRoute(e.target.closest('#route-form'));if(!['parcelDescription','parcelInstructions','parcelHandling'].includes(e.target.name))schedulePricePreview();}
  if(e.target.id==='device-review-notes'){deviceReview.notes(e.target.value);refreshDeviceReviewReport();return;}
  if(e.target.id!=='picker-search'||!pickerField)return;
  pickerQuery=e.target.value;
  if(!pickerResults().displayed.some(p=>p.id===pickerSelection))pickerSelection=null;
  refreshPicker();
});
document.addEventListener('change',e=>{
 if(e.target.closest('#batch-book-form')){updateBatchTotal();return;}
  if(e.target.id==='portal-switch'){if(portalChoices.some(p=>p[0]===e.target.value))location.assign(entryUrl(e.target.value,entryMode==='register'));return;}
  if(e.target.id==='network-proof-file'){
    const file=e.target.files?.[0];if(file)runStoreTask($('#network-deliver-form button[type=submit]'),async()=>{proofDraft=await compressParcelPhoto(file);$('#network-proof-status').textContent='Photo ready for private delivery evidence.';});e.target.value='';return;
  }
  if(e.target.id==='network-find-file'){
    const file=e.target.files?.[0];if(file)runStoreTask($('#network-find-form button[type=submit]'),async()=>{const ref=await decodeParcelQr(file);$('#network-find-reference').value=ref;$('#network-find-status').textContent='QR decoded. Confirm the reference.';});e.target.value='';return;
  }
  if(e.target.id==='network-scan-file'){
    const file=e.target.files?.[0];if(!file)return;
    runStoreTask($('#network-scan-form button[type=submit]'),async()=>{const reference=await decodeParcelQr(file);$('#network-scan').value=reference;$('#network-scan-status').textContent='QR decoded. Confirm the reference.';});e.target.value='';return;
  }
  if(e.target.id==='parcel-image'){
    const file=e.target.files?.[0];if(!file)return;
    runStoreTask($('#route-form button[type=submit]')||$('#guest-parcel-form button[type=submit]'),async()=>{
      const photo=await compressParcelPhoto(file);parcelDraft.photo=photo;
      $('#parcel-photo-preview').innerHTML=parcelPhotoPreview();$('#parcel-photo-status').textContent=guestStep===2&&entryStage==='pilot-estimate'?'Photo ready · kept on this page until sign-in.':'Photo ready · submitted when you compare options.';announce('Parcel photo attached.');
    });
    e.target.value='';return;
  }
  if(e.target.id==='device-review-type'){deviceReview.select(e.target.value);$('#device-review-fields').innerHTML=deviceReviewFields();announce('Device review: '+(e.target.selectedOptions[0]?.textContent||'not selected'));return;}
  if(e.target.dataset.reviewCheck){deviceReview.result(e.target.dataset.reviewCheck,e.target.value);refreshDeviceReviewReport();announce($('#device-review-count').textContent);return;}
  if(e.target.closest('#route-form')){saveRoute(e.target.closest('#route-form'));if(e.target.name==='preciseStops'&&$('#network-stop-fields'))$('#network-stop-fields').hidden=!stopDraft.enabled;}
});
document.addEventListener('submit',e=>{
 const commissioningForm=e.target;
 if(commissioningForm.matches('.commissioning-review,.point-review,#point-profile-form,#walking-preflight-form')){
  e.preventDefault();if(!databaseMode)return;const f=new FormData(commissioningForm),d=commissioningForm.dataset;
  runStoreTask(e.submitter,async()=>{
   if(commissioningForm.matches('.commissioning-review')){
    if(!f.get('outcome'))throw Error('Choose a review outcome.');
    openWorkforceReview(await store.workforceReview({userId:d.user,role:d.role,expectedRevision:Number(d.revision),programme:f.get('programme'),outcome:f.get('outcome'),reference:f.get('reference'),days:Number(f.get('days')),attested:f.has('attested')}));
   }else if(commissioningForm.matches('.point-review')){
    const action=e.submitter?.value;if(!['approve','pause'].includes(action))return;
    openPointManage(await store.pointAction(action,{id:d.id,expectedRevision:Number(d.revision),...(action==='approve'?{attested:f.has('attested')}:{})}));
   }else if(commissioningForm.id==='point-profile-form'){
    openPointManage(await store.pointAction('submit',{expectedRevision:Number(d.revision),label:f.get('label'),kind:f.get('kind'),businessAddress:f.get('businessAddress'),hours:f.get('hours'),areaId:f.get('areaId'),maxKg:Number(f.get('maxKg')),slots:Number(f.get('slots')),consent:f.has('consent')}));
   }else{
    const result=await store.walkingPreflight({pickupId:f.get('pickupId'),dropoffId:f.get('dropoffId'),parcelType:f.get('parcelType'),weightKg:Number(f.get('weightKg'))});
    if(result?.bookingEnabled!==false||result.capacityReserved!==false)throw Error('Walking preflight could not be verified.');
    openWalkingPreflight(result);
   }
  });return;
 }

 if(e.target.id==='guest-estimate-form'){e.preventDefault();if(!databaseMode||databaseReady!==true)return;const form=e.target,fd=new FormData(form);
   runStoreTask(e.submitter,async()=>{guestSelection=null;guestResult=null;const data=validateGuestEstimate({pickupId:fd.get('pickupId'),dropoffId:fd.get('dropoffId'),parcelType:fd.get('parcelType'),weightKg:Number(fd.get('weightKg'))});const result=await store.guestEstimate(data);const current=new FormData(form);if(data.pickupId!==current.get('pickupId')||data.dropoffId!==current.get('dropoffId')||data.parcelType!==current.get('parcelType')||data.weightKg!==Number(current.get('weightKg')))return;guestSelection=data;guestResult=result;renderGuestEstimate(result);});return;}

 if(e.target.id==='guest-parcel-form'){e.preventDefault();runStoreTask(e.submitter,async()=>{saveGuestParcel(e.target);validateParcelDetails({...parcelDraft,weightKg:Number(parcelDraft.weightKg)});renderGuestStep(3);});return;}
 if(e.target.id==='guest-recipient-form'){e.preventDefault();runStoreTask(e.submitter,async()=>{recipientDraft=validateRecipient(Object.fromEntries(new FormData(e.target)));renderGuestStep(4);});return;}
 if(e.target.id==='guest-login-form'){e.preventDefault();if(databaseReady!==true)return;const d=new FormData(e.target);$('#pilot-code').value='';runStoreTask(e.submitter,()=>submitGuestLogin(d.get('email'),d.get('password')));return;}
 if(e.target.id==='customer-register-form'){e.preventDefault();if(!customerSignupEnabled)return;const d=new FormData(e.target);$('#customer-register-password').value='';runStoreTask(e.submitter,async()=>{await store.customerSignup(String(d.get('email')||''),String(d.get('password')||''),d.get('consent')==='on');registrationEmail=String(d.get('email')||'').trim().toLowerCase();if(entryStage==='pilot-estimate')renderGuestStep(4);else{render();focusPage(entryRoot);}});return;}
 if(e.target.id==='customer-verify-form'){e.preventDefault();if(!customerSignupEnabled||!registrationEmail)return;const d=new FormData(e.target);$('#customer-email-code').value='';runStoreTask(e.submitter,async()=>{await store.customerVerify(registrationEmail,String(d.get('code')||''));registrationVerified=true;registrationEmail='';if(entryStage==='pilot-estimate')renderGuestStep(4);else{render();focusPage(entryRoot);}});return;}
 if(e.target.id==='guest-invite-form'){e.preventDefault();if(databaseReady!==true)return;const d=new FormData(e.target);runStoreTask(e.submitter,async()=>{await store.requestAccess('customer',String(d.get('email')||''),d.get('consent')==='on');guestAccessRequested=true;renderGuestStep(4);});return;}
 if(e.target.id==='recipient-form'){e.preventDefault();$('[data-action=confirm]')?.click();return;}
 const marketForm=e.target,mid=marketForm.id;
 if(mid==='freight-recipient-form'){e.preventDefault();const fd=new FormData(marketForm);runStoreTask(e.submitter,async()=>{await store.freightAction('request',{quoteId:marketForm.dataset.id,recipient:readExtraReceiver(fd)});freightPanel(await store.freight());});return;}
 if(['freight-rate-form','freight-quote-form','freight-review-form'].includes(mid)){e.preventDefault();const fd=new FormData(marketForm);runStoreTask(e.submitter,async()=>{if(mid==='freight-quote-form'){freightOffers(await store.freightAction('quote',{rateId:fd.get('rateId'),grams:Math.round(Number(fd.get('kg'))*1000),lengthCm:Number(fd.get('lengthCm')),widthCm:Number(fd.get('widthCm')),heightCm:Number(fd.get('heightCm')),declaredMinor:Math.round(Number(fd.get('value'))*100),contents:fd.get('contents'),nonRestricted:fd.has('nonRestricted')}));}else if(mid==='freight-rate-form'){const data=Object.fromEntries(['providerId','mode','originCountry','originCity','originTerminal','destinationCountry','destinationCity','destinationTerminal'].map(k=>[k,fd.get(k)]));data.maxGrams=Math.round(Number(fd.get('maxKg'))*1000);data.divisor=Number(fd.get('divisor'));data.etaHours=Number(fd.get('etaHours'));data.fees=Object.fromEntries(Object.keys(freightFeeLabels).map(k=>[k,Math.round(Number(fd.get(k))*100)]));freightPanel(await store.freightAction('publish',data));}else{await store.freightAction(e.submitter.value,{quoteId:marketForm.dataset.id,note:fd.get('note')});freightPanel(await store.freight());}});return;}
 if(mid==='journey-form'){e.preventDefault();const fd=new FormData(marketForm);runStoreTask(e.submitter,async()=>{const rules={hubs:{}};for(const k of Object.keys(journeyMoneyFields))rules[k]=Math.round(Number(fd.get(k))*100);for(const k of Object.keys(journeySplitFields))rules[k]=Math.round(Number(fd.get(k))*100);for(const k of ['originNights','destinationNights'])rules[k]=Number(fd.get(k));for(const [k,v] of fd.entries())if(k.startsWith('hub:')&&v)rules.hubs[k.slice(4)]=String(v);openJourneySettings(await store.publishJourney(Number(marketForm.dataset.revision),rules));});return;}
 if(mid==='direct-partner-form'){e.preventDefault();const fd=new FormData(marketForm);runStoreTask(e.submitter,async()=>{const tracking=String(fd.get('tracking'));if(marketForm.dataset.action==='receive')await store.partnerProgress(marketForm.dataset.id,'receive',tracking);else await store.networkAction('partner_handoff',marketForm.dataset.id,{tracking});dialog.close();await loadOperations();render();notify('Custody scan recorded.');});return;}
 if(['market-apply-form','hybrid-rule-form','market-rate-form','batch-create-form','batch-book-form','partner-accept-form','return-request-form'].includes(mid)){
  e.preventDefault();const fd=new FormData(marketForm);
  runStoreTask(e.submitter,async()=>{
   if(mid==='market-apply-form')marketplacePanel(await store.marketplaceAction('apply',{companyName:String(fd.get('companyName'))}));
   else if(mid==='hybrid-rule-form')marketplacePanel(await store.marketplaceAction('hybrid',{expectedRevision:Number(marketForm.dataset.revision),directEnabled:fd.has('enabled'),maxKm:Number(fd.get('km')),maxKg:Number(fd.get('kg'))}));
   else if(mid==='market-rate-form')marketplacePanel(await store.marketplaceAction('rate',{providerId:marketForm.dataset.id,expectedRevision:Number(marketForm.dataset.revision),originArea:String(fd.get('origin')),destinationArea:String(fd.get('destination')),maxKg:Number(fd.get('kg')),etaHours:Number(fd.get('eta')),enabled:fd.has('enabled'),directOriginArea:String(fd.get('directOriginArea')||''),components:Object.fromEntries(Object.keys(partnerChargeLabels).filter(k=>!k.endsWith('Storage')).map(k=>[k,Math.round(Number(fd.get(k))*100)]))}));
   else if(mid==='batch-create-form'){
    const orders=[...marketForm.querySelectorAll('.merchant-order-row')].map(r=>{const read=k=>r.querySelector('[name="'+k+'"]').value;return {orderRef:read('orderRef'),pickupId:read('pickupId'),dropoffId:read('dropoffId'),parcelType:read('parcelType'),parcelDetails:{weightKg:Number(read('weightKg')),description:read('description'),handling:'standard',instructions:''}}});
    openBatch(await store.merchantBatchAction('create',{clientKey:batchDraftKey,orders}));
   }else if(mid==='batch-book-form'){
    const entries=[...marketForm.querySelectorAll('select')];const choices=Object.fromEntries(entries.map(x=>[x.name,x.value]));const recipients=Object.fromEntries(entries.map(x=>[x.name,readExtraReceiver(fd,x.name+':')]));const batch=await store.merchantBatchAction('book',{batchId:marketForm.dataset.id,choices,recipients});await store.refresh();await loadOperations();render();openBatch(batch);
   }else if(mid==='partner-accept-form'){await store.partnerProgress(marketForm.dataset.id,'accept',String(fd.get('reference')));dialog.close();await loadOperations();render();notify('Partner reference recorded.');}
   else{await store.returnAction('request',{bookingId:marketForm.dataset.id,reason:String(fd.get('reason'))});openReturns(await store.returns());}
  });return;
 }

  if(mutationPending){e.preventDefault();return;}
  if(e.target.id==='pilot-login-form'){
    e.preventDefault();const data=new FormData(e.target);
    const code=databaseMode?{email:data.get('email'),password:data.get('password')}:data.get('accessCode');
    if(databaseMode){if(databaseReady!==true)return;$('#pilot-code').value='';}
    runStoreTask(e.submitter,()=>enterWorkspace(true,code));
  }else if(e.target.id==='dispatch-form'){
    e.preventDefault();const form=e.target;runStoreTask(e.submitter,async()=>{const members=[...form.querySelectorAll('.roster-member')].filter(row=>row.querySelector('[name=include]').checked).map(row=>({userId:row.dataset.user,role:row.dataset.role,areaId:row.querySelector('[name=areaId]').value,maxJobs:Number(row.querySelector('[name=maxJobs]').value)}));const enabled=form.querySelector('[name=enabled]').checked;await store.updateDispatch(Number(form.dataset.revision),enabled,members);dialog.close();await loadOperations();render();notify('Test dispatch roster saved.');});
  }else if(e.target.id==='tariff-form'){
    e.preventDefault();const form=e.target;runStoreTask(e.submitter,async()=>{const rules=readTariffForm(form);const result=await store.publishTariff(Number(form.dataset.revision),rules);previewCache=null;dialog.close();notify('Test tariff version '+result.revision+' published.');});
  }else if(e.target.id==='onboarding-request-form'){
    e.preventDefault();if(!databaseMode||databaseReady!==true||demoRole==='administrator')return;const data=new FormData(e.target);
    runStoreTask(e.submitter,async()=>{await store.requestAccess(demoRole,String(data.get('email')||''),data.get('consent')==='on',String(data.get('providerTrack')||''));accessRequested=true;render();focusPage(entryRoot);});
  }else if(e.target.id==='demo-code-form'){
    e.preventDefault();
    if(new FormData(e.target).get('code')==='246810')runStoreTask(e.submitter,()=>enterWorkspace(true));
    else{codeError=true;render();$('#demo-code').focus();}
  }else if(e.target.id==='network-pin-form'){
    e.preventDefault();const fd=new FormData(e.target),key=pinTarget;if(!key)return;
    stopDraft[key]={...(stopDraft[key]||stopDefault(key)),lat:String(fd.get('lat')),lng:String(fd.get('lng'))};stopDraft.enabled=true;pinTarget=null;dialogOpener=null;dialog.close();render();focusControl('[data-action=network-pick-pin][data-id="'+key+'"]');
   }else if(e.target.id==='network-find-form'){
    e.preventDefault();runStoreTask(e.submitter,async()=>{
      const reference=String(new FormData(e.target).get('tracking')||'');await loadOperations();
      if(operationsError)throw Error('Unable to verify current hub records. Retry.');
      const found=hubLookup(networkItems(),reference);if(!found)throw Error('No assigned parcel matches that reference.');
      dialogOpener=null;dialog.close();
      if(found.status==='picked_up'||(found.network.transfer?.arrivedAt&&!found.network.transfer.receivedAt)){networkModal('receive',found.id);$('#network-scan').value=found.tracking;}
      else{operationsSearch=found.tracking;operationsFilter='all';networkTab='work';view='network';render();focusControl('[data-operation-id="'+CSS.escape(found.id)+'"] .btn');notify(found.network.hubReleasedAt?'Parcel already released.':found.network.hubReceivedAt?'Parcel in hub custody.':'Parcel expected; collection still pending.');}
    });
  }else if(['network-vehicle-form','network-duty-form' ,'network-scan-form','network-deliver-form','network-readiness-form','network-support-open-form','network-support-update-form'].includes(e.target.id)){
    e.preventDefault();const form=e.target,fd=new FormData(form),id=form.dataset.id||null;
    runStoreTask(e.submitter,async()=>{
      if(form.id==='network-vehicle-form')await performNetwork('register_vehicle',null,{label:String(fd.get('label')),kind:String(fd.get('kind')),areaId:String(fd.get('areaId')),capacityKg:Number(fd.get('capacityKg'))},readinessEnabled()?'Vehicle registered. Readiness check required.':'Pilot vehicle registered.');
      else if(form.id==='network-readiness-form'){
        const state=String(fd.get('state')),checks=Object.fromEntries(['brakes','tyres','lights','loadSecurity'].map(key=>[key,fd.has(key)]));
        if(state==='passed'&&Object.values(checks).some(v=>!v))throw Error('Confirm every checklist item before recording a pass.');
        await performNetwork('vehicle_readiness',null,{vehicleId:id,state,...checks},'Readiness saved. Vehicle remains offline until explicitly enabled.');
      }
      else if(form.id==='network-support-open-form'){networkTab='support';await performNetwork('support_open',id,{caseId:form.dataset.case,category:String(fd.get('category')),description:String(fd.get('description'))},'Support case submitted.');}
      else if(form.id==='network-support-update-form')await performNetwork('support_update',id,{caseId:form.dataset.case,status:form.dataset.stage,response:String(fd.get('response'))},'Support case updated.');
      else if(form.id==='network-duty-form')await performNetwork('rider_availability',null,{areaId:String(fd.get('areaId')),available:e.submitter?.value==='true'},'Duty status updated.');
      else if(form.id==='network-scan-form')await performNetwork('hub_receive',id,{tracking:String(fd.get('tracking'))},'Parcel receipt recorded.');
      else await performNetwork('deliver',id,{pin:String(fd.get('pin')),photo:proofDraft},'Delivery PIN verified. Parcel delivered.');
    });
  }else if(e.target.id==='route-form'){
    e.preventDefault();runStoreTask(e.submitter,async()=>{saveRoute(e.target);const details=validateParcelDetails({...parcelDraft,weightKg:Number(parcelDraft.weightKg)});const stops=declaredStops();quote=await store.quote({...route,parcelDetails:details,...(stops?{stops}:{})});quoteProblem='';selected=null;bookingKey=null;step=2;navigate('send');});
  }else if(e.target.id==='ops-search-form'){
    e.preventDefault();operationsSearch=String(new FormData(e.target).get('search')||'');render();focusControl('#ops-search-form input');announce('Matching connected shipments updated.');
  }else if(e.target.id==='role-search-form'){
    e.preventDefault();roleSearch=String(new FormData(e.target).get('search')||'');renderResults('#role-search-form input');
  }else if(e.target.id==='cap-search-form'){
    e.preventDefault();capSearch=String(new FormData(e.target).get('search')||'');renderResults('#cap-search-form input');
  }else if(e.target.id==='search-form'){
    e.preventDefault();searchText=new FormData(e.target).get('search')||'';renderResults('#search-form input');
  }
});
document.addEventListener('click',e=>{
  const reveal=e.target.closest('[data-entry-password]');if(reveal){const field=$('#pilot-code');if(field){const show=field.type==='password';field.type=show?'text':'password';reveal.textContent=show?'Hide':'Show';reveal.setAttribute('aria-label',show?'Hide password':'Show password');reveal.setAttribute('aria-pressed',String(show));}return;}
  const b=e.target.closest('button');if(!b)return;
  if(mutationPending){e.preventDefault();return;}
  const d=b.dataset;
  if(d.publicMode){const mode=publicModes.find(m=>m[0]===d.publicMode);if(mode){for(const item of document.querySelectorAll('[data-public-mode]'))item.setAttribute('aria-pressed',String(item===b));$('#service-explorer-detail').innerHTML=serviceDetail(mode);}return;}
  if(d.commandKey){chooseCommand(d.commandKey);return;}
  if(d.pilotPortal&&pilotMode){demoRole=d.pilotPortal;showEntry('pilot-login');return;}
  if(d.pickerPoint){choosePickerPoint(d.pickerPoint);return;}
  if(d.entry){if(['guest','exit'].includes(d.entry))runStoreTask(b,()=>handleEntry(d.entry));else handleEntry(d.entry);return;}
  if(d.view){navigate(d.view,d.reset==='true');return;}
  if(d.module){openModule(d.module);return;}
  if(d.area){openArea(d.area);return;}
  if(d.capRecord){safeDo(()=>{capabilityStore.get(store.role,capabilityId,d.capRecord);capRecordId=d.capRecord;view='capability-detail';render();focusPage();});return;}
  if(d.capFilter){capFilter=d.capFilter;renderResults('[data-cap-filter="'+CSS.escape(d.capFilter)+'"]');return;}
  if(d.workRecord){safeDo(()=>{if(!roleWorkspaceStore.get(store.role,d.workRecord))throw new Error('Sample record not found.');roleReturnView=view==='role-detail'?'role-queue':view;roleRecordId=d.workRecord;view='role-detail';render();focusPage();});return;}
  if(d.workFilter){roleQueueFilter=d.workFilter;renderResults('[data-work-filter="'+CSS.escape(d.workFilter)+'"]');return;}
  if(d.booking){activeBooking=d.booking;view='activity';render();focusPage();return;}
  if(d.filter){filter=d.filter;renderResults('[data-filter="'+CSS.escape(d.filter)+'"]');return;}
  if(!d.action)return;
  safeDo(()=>{
    switch(d.action){
      case 'receiver-share':openReceiverShare(d.id);break;
      case 'receiver-refresh':runStoreTask(b,showReceiverStatus);break;
      case 'receiver-create':runStoreTask(b,async()=>{const v=await store.receiverShare(d.id,'create');const link=location.origin+withPilotMode('/track')+'#'+v.token;networkDialog('Share receiver tracking','Anyone with this link can see only the shipment status until it expires. Do not post the link publicly. No SMS or WhatsApp notification has been sent.','<label for="receiver-share-url">Private link</label><input id="receiver-share-url" class="receiver-share-url" readonly value="'+esc(link)+'"><small>Expires '+esc(new Date(v.expiresAt).toLocaleString())+'</small>'+btn('Copy link','data-action="receiver-copy"')+(typeof navigator.share==='function'?btn('Share with receiver','data-action="receiver-native-share"','','secondary'):'')+btn('Revoke link','data-action="receiver-revoke" data-id="'+esc(d.id)+'"','','secondary'));});break;
      case 'receiver-revoke':runStoreTask(b,async()=>{await store.receiverShare(d.id,'revoke');dialog.close();notify('Receiver tracking link revoked.');});break;
      case 'receiver-native-share':{const field=$('#receiver-share-url');if(field&&typeof navigator.share==='function')navigator.share({title:'Nearby parcel tracking',text:'Track your parcel without creating an account.',url:field.value}).catch(error=>{if(error?.name!=='AbortError')notify('Sharing is unavailable. Copy the private link instead.');});break;}
      case 'receiver-copy':{const field=$('#receiver-share-url');if(field){field.select();if(navigator.clipboard?.writeText)navigator.clipboard.writeText(field.value).then(()=>notify('Tracking link copied.')).catch(()=>notify('Select and copy the link.'));else notify('Select and copy the link.');}break;}
      case 'command-open':openCommand();break;
      case 'recipient-details':runStoreTask(b,async()=>{
        const {recipient}=await store.recipient(d.id);
        networkDialog('Receiver details','Private contact for this assigned test shipment.',recipient?`<dl class="recipient-record"><div><dt>Name</dt><dd>${esc(recipient.name)}</dd></div><div><dt>Phone</dt><dd>${esc(recipient.phone)}</dd></div>${recipient.alternatePhone?`<div><dt>Alternative phone</dt><dd>${esc(recipient.alternatePhone)}</dd></div>`:''}<div><dt>Delivery address</dt><dd>${esc(recipient.address)}</dd></div>${recipient.instructions?`<div><dt>Instructions</dt><dd>${esc(recipient.instructions)}</dd></div>`:''}</dl>`:'<p>No receiver contact was recorded for this older shipment.</p>');
      });break;

      case 'journey-settings':runStoreTask(b,async()=>openJourneySettings(await store.journeySettings()));break;
      case 'journey-earnings':runStoreTask(b,async()=>openJourneyEarnings(await store.journeyEarnings()));break;
      case 'journey-review':runStoreTask(b,async()=>{await store.journeyReview(d.id);await loadOperations();render();notify('Storage variance reviewed. No actual money moved.');});break;
      case 'freight':runStoreTask(b,async()=>freightPanel(await store.freight()));break;
      case 'freight-pause':runStoreTask(b,async()=>freightPanel(await store.freightAction('pause',{rateId:d.id})));break;
      case 'freight-request':freightReceiverForm(d.id);break;
      case 'freight-recipient':runStoreTask(b,async()=>showFreightRecipient((await store.freightAction('recipient',{quoteId:d.id})).recipient));break;
      case 'freight-cancel':runStoreTask(b,async()=>{await store.freightAction('cancel',{quoteId:d.id});freightPanel(await store.freight());});break;
      case 'marketplace':runStoreTask(b,async()=>marketplacePanel(await store.marketplace()));break;
      case 'market-review':runStoreTask(b,async()=>{const p=marketplaceSnapshot.partners.find(x=>x.providerId===d.id);if(!p)throw Error('Refresh partner list.');marketplacePanel(await store.marketplaceAction('review',{providerId:d.id,expectedRevision:p.revision,state:d.stage}));});break;
      case 'market-rate':marketplaceRateForm(d.id,d.stage);break;
      case 'merchant-batches':runStoreTask(b,async()=>openMerchantBatches(await store.merchantBatches()));break;
      case 'batch-create':openBatchCreate();break;
      case 'batch-open':{const batch=merchantBatchSnapshot.find(x=>x.id===d.id);if(!batch)throw Error('Refresh batches.');openBatch(batch);break;}
      case 'batch-add':{const rows=$('#batch-order-rows');if(rows.children.length>=10)throw Error('Maximum ten orders.');rows.insertAdjacentHTML('beforeend',batchRow(rows.children.length));rows.lastElementChild.querySelector('input').focus();break;}
      case 'batch-remove':{const rows=$('#batch-order-rows');if(rows.children.length<=1)throw Error('At least one order required.');b.closest('.merchant-order-row').remove();break;}
      case 'batch-refresh':runStoreTask(b,async()=>openBatch(await store.merchantBatchAction('refresh',{batchId:d.id})));break;
      case 'batch-print':window.print();break;
      case 'batch-export':{const v=merchantBatchCurrent;if(!v?.bookedAt)throw Error('Batch not booked.');const rows=['order_reference,tracking,amount_kobo,status',...v.items.map(x=>[x.orderRef,x.booking.tracking,x.booking.offer.amount.minor,x.booking.status].join(','))];const url=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='nearby-merchant-shipments.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
      case 'direct-depart':runStoreTask(b,()=>performNetwork('direct_depart',d.id,{},'Direct delivery started.'));break;
      case 'partner-handoff':case 'partner-receive':networkDialog('Verify direct partner custody','Scan or enter the Nearby tracking reference on the parcel. Both assigned parties must independently confirm the physical handover.','<form id="direct-partner-form" class="network-form" data-id="'+esc(d.id)+'" data-action="'+(d.action==='partner-receive'?'receive':'handoff')+'"><label>Nearby parcel reference<input name="tracking" required maxlength="64"></label>'+btn('Confirm custody','type="submit"','check')+'</form>');break;
      case 'partner-accept':networkDialog('Accept partner booking','Enter the partner-issued test reference. This is reported by the partner operator, not verified by an external API.','<form id="partner-accept-form" class="network-form" data-id="'+esc(d.id)+'"><label>Test tracking reference<input required name="reference" minlength="4" maxlength="64" ></label>'+btn('Accept manifest','type="submit"','check')+'</form>');break;
      case 'payment-start':runStoreTask(b,async()=>{const p=await store.paymentStart(d.id);if(p.paid){await loadOperations();render();notify('Payment already verified.');return;}if(!/^https:\/\/checkout\.paystack\.com\/[A-Za-z0-9_-]+$/.test(p.authorizationUrl||''))throw Error('Invalid hosted checkout URL');location.assign(p.authorizationUrl);});break;
      case 'payment-verify':runStoreTask(b,async()=>{const p=await store.paymentVerify(d.id);await loadOperations();render();notify(p.paid?'Payment verified.':'Payment is not yet verified.');});break;
      case 'partner-depart':case 'partner-arrive':runStoreTask(b,async()=>{await store.partnerProgress(d.id,d.action==='partner-depart'?'depart':'arrive');await loadOperations();render();notify('Partner tracking updated.');});break;
      case 'returns':runStoreTask(b,async()=>openReturns(await store.returns()));break;
      case 'return-request':networkDialog('Request reverse shipment','A return needs review and a new delivery quotation. It does not issue a refund.','<form id="return-request-form" class="network-form" data-id="'+esc(d.id)+'"><label>Reason<textarea name="reason" minlength="5" maxlength="250" rows="3" required></textarea></label>'+btn('Submit return request','type="submit"','check')+'</form>');break;
      case 'return-review':runStoreTask(b,async()=>{await store.returnAction('review',{returnId:d.id,state:d.stage});openReturns(await store.returns());});break;
      case 'return-quote':runStoreTask(b,async()=>{quote=await store.returnAction('quote',{returnId:d.id});selected=null;bookingKey=null;step=2;dialog.close();navigate('send');});break;

      case 'network-pick-pin':precisePinDialog(d.id);break;
      case 'network-tab':{if(!databaseMode||!['work','alerts','finance',...(readinessEnabled()?['support']:[])].includes(d.id))break;networkTab=d.id;view='network';render();focusPage();break;}
      case 'network-job':{operationsFilter='all';operationsSearch='';networkTab='work';view='network';render();focusControl('[data-operation-id="'+CSS.escape(d.id)+'"] .btn', $('[data-operation-id="'+CSS.escape(d.id)+'"]')||workspace);break;}
      case 'network-vehicle':networkModal('vehicle');break;
      case 'network-readiness':networkModal('readiness',d.id);break;
      case 'point-directory':if(databaseMode)runStoreTask(b,showPointDirectory);break;
      case 'workforce-review-list':if(databaseMode&&['administrator','rider','owner','outlet'].includes(store.role))runStoreTask(b,async()=>openWorkforceReview(await store.workforceReviewList()));break;
      case 'point-manage':if(databaseMode&&['administrator','outlet'].includes(store.role))runStoreTask(b,async()=>openPointManage(await store.pointManage()));break;
      case 'point-withdraw':if(databaseMode&&store.role==='outlet')runStoreTask(b,async()=>openPointManage(await store.pointAction('withdraw',{expectedRevision:Number(d.stage)})));break;
      case 'walking-preflight':if(databaseMode&&store.role==='administrator')openWalkingPreflight();break;
      case 'launch-readiness':{if(databaseMode&&store.role==='administrator')runStoreTask(b,async()=>openLaunchReadiness(await store.launchReadiness()));break;}
      case 'dispatch-settings':{if(databaseMode&&store.role==='administrator')runStoreTask(b,async()=>openDispatchEditor(await store.dispatchSettings()));break;}
      case 'tariff-settings':{if(databaseMode&&store.role==='administrator')runStoreTask(b,async()=>openTariffEditor(await store.tariffSettings()));break;}
      case 'tariff-add':{const group=$('[data-tariff-group="'+CSS.escape(d.id)+'"]');if(group&&group.children.length<8){group.insertAdjacentHTML('beforeend',tariffBand(d.id,draftBand()));group.lastElementChild.querySelector('input').focus();}break;}
      case 'tariff-remove':{const band=b.closest('[data-band-route]');if(band&&band.parentElement.children.length>1)band.remove();break;}
      case 'onboarding-review':{if(databaseMode&&store.role==='administrator')runStoreTask(b,async()=>{const items=await store.onboardingRequests();if(!Array.isArray(items))throw new Error('Invitation queue unavailable.');planDialog('<header class="plan-heading"><span class="service-icon green">'+icon('user')+'</span><h2 id="dialog-title">Access requests</h2><p id="dialog-description">Review incoming workspace requests. Grant access only through Nearby’s authorized account provisioning process. Requests do not prove email ownership or create an account.</p></header><div class="onboarding-list">'+(items.length?items.map(x=>'<article><strong>'+esc(x.email)+'</strong><small>'+esc(portalTitle(x.role))+' · '+esc(providerProgrammes.find(p=>p.id===x.providerTrack&&p.role===x.role)?.label||'Programme unspecified')+' · '+esc(new Date(x.createdAt).toLocaleDateString())+'</small></article>').join(''):'<p>No active requests.</p>')+'</div>'+btn('Close','data-action="close-dialog"','','secondary'));});break;}
      case 'network-support-open':networkModal('support-open',d.id);break;
      case 'network-support-update':networkModal('support-update',d.id);break;
      case 'network-find':networkModal('find');break;
      case 'network-export':{const data=ledgerCsv(networkItems(),store.role),url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='nearby-'+store.role+'-test-ledger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Scoped test ledger exported. No real funds.');break;}
      case 'network-vehicle-toggle':runStoreTask(b,()=>performNetwork('vehicle_availability',null,{vehicleId:d.id,available:d.stage==='true'},'Vehicle availability saved.'));break;
      case 'network-allocate':runStoreTask(b,()=>performNetwork('allocate',d.id,{},'Eligible vehicle reserved. Owner can confirm readiness.'));break;
      case 'network-release':runStoreTask(b,()=>performNetwork('hub_release',d.id,{},'Hub release recorded.'));break;
      case 'network-settle':runStoreTask(b,()=>performNetwork('settle',d.id,{},networkRecord(d.id)?.network?.financial?.payment?'Settlement approval recorded; provider payout status is verified separately. No payout is implied.':'Simulated settlement recorded. No real funds moved.'));break;
      case 'network-read-all':runStoreTask(b,()=>performNetwork('read_notifications',null,{ids:networkNotices().filter(x=>!x.read).map(x=>x.id)},'Updates marked read.'));break;
      case 'network-pin':networkModal('pin',d.id);break;
      case 'network-qr':networkModal('qr',d.id);break;
      case 'network-map':networkModal('map',d.id);break;
      case 'network-road-estimate':runStoreTask(b,async()=>{
        const target=$('[data-road-result]');const estimate=await store.roadRoute(d.id);
        if(target?.isConnected&&dialog.open)target.textContent=(estimate.distanceMeters/1000).toFixed(1)+' km by road · about '+Math.max(1,Math.round(estimate.durationSeconds/60))+' min driving. OSRM estimate; not live traffic, a fare, a guaranteed arrival time or road geometry.';
      });break;
      case 'network-receive':networkModal('receive',d.id);break;
      case 'network-deliver':networkModal('deliver',d.id);break;
      case 'network-share':networkModal('share',d.id);break;
      case 'network-live-location':runStoreTask(b,async()=>{foregroundLocation.start(d.id);dialogOpener=null;dialog.close();render();notify('Foreground sharing started. Stop anytime in shipment controls.');});break;
      case 'network-stop-location':runStoreTask(b,async()=>{if(foregroundLocation.id===d.id)await foregroundLocation.stop();await performNetwork('stop_location',d.id,{},'Shared location cleared.');});break;
      case 'network-test-location':runStoreTask(b,()=>{const r=networkRecord(d.id);if(!r)throw Error('Shipment unavailable');const [lng,lat]=sampleAnchor(r.network?.transfer?.releasedAt?r.route.dropoff.id:r.route.pickup.id);return performNetwork('location',d.id,{lng,lat,source:'test_pin'},'Synthetic location shared for five minutes.');});break;
      case 'network-device-location':runStoreTask(b,async()=>{if(!navigator.geolocation)throw Error('Device location is unavailable. Use a test pin.');const p=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Location not shared. You may use a test pin.')),{enableHighAccuracy:true,timeout:12000,maximumAge:0}));await performNetwork('location',d.id,{lng:p.coords.longitude,lat:p.coords.latitude,source:'device'},'Device position shared for five minutes.');});break;
      case 'network-proof':runStoreTask(b,async()=>{const result=await store.networkAction('proof_photo',d.id,{});if(!isParcelPhoto(result.photo))throw Error('No delivery photo available.');networkDialog('Private delivery evidence','Optional photo captured with the verified handover. It is not independent proof of condition.','<img class="parcel-full-photo" src="'+esc(result.photo)+'" alt="Delivery parcel evidence">'+btn('Close','data-action="close-dialog"','','secondary'));});break;
      case 'ops-focus':{operationsFilter='all';operationsSearch='';render();const target='[data-operation-id="'+CSS.escape(d.id)+'"]';focusControl(target+' .btn.primary',$(target)||workspace);break;}
      case 'ops-filter':{operationsFilter=d.id;render();focusControl('[data-action="ops-filter"][data-id="'+CSS.escape(d.id)+'"]');break;}
      case 'ops-refresh':{runStoreTask(b,async()=>{await refreshConnected();render();focusControl('[data-action=ops-refresh]');notify(operationsError?'Unable to refresh all connected data.':'Connected data refreshed.',!!operationsError);});break;}
      case 'ops-advance':{runStoreTask(b,async()=>{const updated=await store.advanceOperation(d.id,Number(d.stage));operationsSnapshot.items=operationsSnapshot.items.map(x=>x.id===updated.id?updated:x);await loadOperations();render();focusControl('[data-action=ops-refresh]');notify('Participant step recorded.');});break;}
      case 'ops-handoff':{runStoreTask(b,async()=>{const updated=await store.handoff(d.id,d.stage);pilotAssigned=pilotAssigned.map(x=>x.id===updated.id?updated:x);await loadOperations();render();focusControl('[data-action=ops-refresh]');notify('Handoff recorded: '+statusText(updated.status));});break;}
      case 'pilot-refresh-bookings':{runStoreTask(b,async()=>{await store.refresh();await loadOperations();render();focusControl('[data-action=pilot-refresh-bookings]');notify('Shared shipment status updated.');});break;}
      case 'pilot-refresh-assigned':{runStoreTask(b,async()=>{pilotAssigned=await store.assigned();await loadOperations();render();focusControl('[data-action=pilot-refresh-assigned]');notify('Connected shipments updated.');});break;}
      case 'pilot-handoff':{runStoreTask(b,async()=>{const updated=await store.handoff(d.id,d.stage);pilotAssigned=pilotAssigned.map(x=>x.id===updated.id?updated:x);render();focusControl('[data-action=pilot-refresh-assigned]');notify('Handoff recorded: '+statusText(updated.status));});break;}
      case 'workspace-picker':openWorkspaceSwitcher();break;
      case 'device-review':openDeviceReview();break;
      case 'copy-device-review':copyDeviceReview();break;
      case 'apply-workspace':{const desired=$('input[name="dialog-role"]:checked')?.value;if(!desired)return;runStoreTask(b,()=>switchWorkspace(desired,true));break;}
      case 'shipments-filter':{activeBooking=null;filter=d.id;searchText='';view='activity';render();focusPage();announceResults();break;}
      case 'role-metric':{roleQueueFilter=d.id;roleSearch='';navigate('role-queue',false,true);announceResults();break;}
      case 'cap-open':openCapability(d.id);break;
      case 'cap-home':{const id=capabilityId;navigate('home');focusControl('[data-area="'+CSS.escape(id)+'"]');break;}
      case 'cap-list-back':{const id=capRecordId;view='capability';render();focusControl('[data-cap-record="'+CSS.escape(id)+'"]');break;}
      case 'cap-clear':capFilter='all';capSearch='';renderResults('#cap-search-form input');break;
      case 'cap-reset':capabilityStore.reset(store.role,capabilityId);capFilter='all';capSearch='';render();focusControl('[data-action=cap-reset]');notify('Sample records reset.');break;
      case 'cap-review':openCapReview();break;
      case 'cap-confirm':{const a=currentArea(),spec=currentSample();capabilityStore.review(store.role,a.id,capRecordId);dialogOpener=null;dialog.close();render();focusPage();notify(spec.outcome);break;}
      case 'role-clear':roleQueueFilter='all';roleSearch='';renderResults('#role-search-form input');break;
      case 'role-back':{const id=roleRecordId;const previous=roleReturnView;navigate(previous,false,true);if($('[data-work-record="'+CSS.escape(id)+'"]'))focusControl('[data-work-record="'+CSS.escape(id)+'"]');break;}
      case 'role-advance':{const r=roleWorkspaceStore.advance(store.role,d.id,Number(d.stage));render();focusControl('[data-action=role-advance]');notify('Sample status: '+r.status+'. No real action occurred.');break;}
      case 'remove-parcel-photo':parcelDraft.photo=null;$('#parcel-photo-preview').innerHTML='';$('#parcel-photo-status').textContent='Photo removed.';focusControl('#parcel-image');break;
      case 'view-parcel-photo':runStoreTask(b,async()=>{
        const result=await store.parcelPhoto(d.id);
        if(!isParcelPhoto(result?.photo))throw Error('No photo is available for this shipment.');
        planDialog(`<header class="plan-heading"><h2 id="dialog-title">Sender’s parcel photo</h2><p id="dialog-description">Photo provided with the booking, not independent proof of contents or condition.</p></header><img class="parcel-full-photo" src="${esc(result.photo)}" alt="Sender’s packed parcel photo">${btn('Close','data-action="close-dialog"','','secondary')}`);
      });break;
      case 'guest-continue':continueGuestEstimate();break;
      case 'guest-back':guestBack();break;
      case 'customer-registration-reset':if(!mutationPending){registrationEmail='';registrationVerified=false;if(entryStage==='pilot-estimate')renderGuestStep(4);else{render();focusPage(entryRoot);}}break;
      case 'guest-auth-signin':if(!mutationPending){guestAuth='signin';renderGuestStep(4);}break;
      case 'guest-auth-signup':if(!mutationPending){guestAuth='signup';renderGuestStep(4);}break;
      case 'pick-location':saveRoute($('#route-form'));openLocationPicker(d.field);break;
      case 'retry-live-map':{
        const surface=b.closest('.route-diagram,.picker-map-wrap')?.querySelector('.map-surface');
        if(!surface||surface.dataset.mapState!=='fallback')return;
        if(surface.dataset.networkPin){dialogOpener=null;dialog.close();precisePinDialog(pinTarget);return;}
        if(surface.dataset.networkMap){mountInteractiveMap(surface,networkMapScene,{connectRoute:true});return;}
        if(surface.classList.contains('picker-map-surface')){
          if(!pickerField||!dialog.open)return;
          const {displayed}=pickerResults();
          mountInteractiveMap(surface,mapScene(displayed,{activeId:pickerSelection,disabledId:networkEnabled()?null:route[pickerField==='pickupId'?'dropoffId':'pickupId']}),{choosePoint:choosePickerPoint});
        }else{
          const pickup=getSamplePoint(surface.dataset.pickup),dropoff=getSamplePoint(surface.dataset.dropoff);
          if(pickup&&dropoff){const r={pickup,dropoff,stops:surface.dataset.stops?JSON.parse(surface.dataset.stops):null};mountInteractiveMap(surface,networkRouteScene(r,null),{connectRoute:!!r.stops});}
        }
        break;
      }
      case 'picker-clear':pickerQuery='';pickerSelection=null;$('#picker-search').value='';refreshPicker();$('#picker-search').focus();break;
      case 'picker-confirm':{
        if(!pickerField||!pickerSelection)return;
        const field=pickerField,opposite=networkEnabled()?null:route[field==='pickupId'?'dropoffId':'pickupId'];
        if(pickerSelection===opposite)throw Error('Pickup and delivery addresses must differ.');
        route[field]=pickerSelection;stopDraft[field==='pickupId'?'pickup':'dropoff']=null;quote=null;selected=null;bookingKey=null;quoteProblem='';
        const selection=getSamplePoint(pickerSelection);dialogOpener=null;dialog.close();pickerField=null;render();focusControl('[data-field="'+field+'"]');announce('Selected '+selection.label+'.');break;
      }
      case 'swap':saveRoute($('#route-form'));[route.pickupId,route.dropoffId]=[route.dropoffId,route.pickupId];[stopDraft.pickup,stopDraft.dropoff]=[stopDraft.dropoff,stopDraft.pickup];quote=null;selected=null;bookingKey=null;render();focusControl('[data-action=swap]');announce('Pickup '+pointLabel(selectedRoute().pickup)+', delivery '+pointLabel(selectedRoute().dropoff)+'.');break;
      case 'back':if(step===2&&quote?.route?.returnId){quote=null;selected=null;bookingKey=null;step=1;navigate('home');}else if(step===1)navigate('home');else{step--;render();focusPage();}break;
      case 'edit-route':if(quote?.route?.returnId)break;step=1;render();focusPage();break;
      case 'edit-offer':step=2;render();focusPage();break;
      case 'select-offer':selected=d.id;bookingKey='review-'+quote.id+'-'+selected;step=3;render();focusPage();break;
      case 'confirm':{if(databaseMode&&!$('#recipient-form')?.reportValidity())return;runStoreTask(b,async()=>{
        const contact=databaseMode?validateRecipient(saveRecipient()):undefined;
        let result;try{result=await store.book(quote,selected,bookingKey,contact);}catch(error){if(!String(error.message).includes('expired'))throw error;quoteProblem='This sample quote expired. Compare delivery options again for a fresh quote.';step=1;quote=null;selected=null;bookingKey=null;render();focusPage();announce(quoteProblem,true);return;}await loadOperations();parcelDraft=emptyParcel();recipientDraft=emptyRecipient();stopDraft={enabled:false,pickup:null,dropoff:null};activeBooking=result.id;view='activity';quote=null;selected=null;bookingKey=null;step=1;render();focusPage();notify('Sample booking confirmed. No payment collected.');});break;
      }
      case 'advance':{if(pilotMode)break;runStoreTask(b,async()=>{const updated=await store.advance(activeBooking);render();focusControl('[data-action=advance]');notify('Sample tracking: '+statusText(updated.status)+'.');});break;}
      case 'activity-back':{const id=activeBooking;activeBooking=null;render();focusPage();if($('[data-booking="'+CSS.escape(id)+'"]'))focusControl('[data-booking="'+CSS.escape(id)+'"]');break;}
      case 'seed-booking':{
        if(serverMode)break;
        const q=store.quote({pickupId:'abj-wuse',dropoffId:'lag-ikeja',parcelType:'small'});
        const result=store.book(q,q.offers[1].providerId,'seed-'+q.id);store.advance(result.id);store.advance(result.id);activeBooking=result.id;render();focusPage();notify('Sample shipment added.');break;
      }
      case 'clear-filter':filter='all';searchText='';renderResults('#search-form input');break;
      case 'switch-role':{
        const desired=$('input[name="role"]:checked')?.value;
        if(desired)runStoreTask(b,()=>switchWorkspace(desired));break;
      }
      case 'close-dialog':dialog.close();break;
      case 'plan-preview':{dialog.close();navigate(d.destination,d.destination==='send');break;}
      case 'about':$('#dialog-content').innerHTML=`<button class="dialog-close" data-action="close-dialog" aria-label="Close">${icon('close')}</button><span class="service-icon green">${icon('info')}</span><h2 id="dialog-title">Nearby design preview</h2><p id="dialog-description">${serverMode?'Logistics uses the same-origin demo API and temporary server memory. Partner tools remain sample workflows. No real authentication, payments, deliveries or Supabase connection.':'The public design preview runs the shared logistics rules locally. All providers, prices and shipments are synthetic. Browser refresh clears sample state.'}</p>${btn('Close','data-action="close-dialog"','')}`;dialogOpener=document.activeElement;dialog.showModal();dialog.querySelector('.dialog-close').focus();break;
      case 'copy-tracking':{
        const tracking=store.get(activeBooking)?.tracking;
        if(navigator.clipboard?.writeText)navigator.clipboard.writeText(tracking).then(()=>notify('Reference copied.')).catch(()=>notify(tracking));
        else notify(tracking);
        break;
      }
    }
  });
});
let dialogOpener=null;
// Native close events can be queued until after a fresh sheet has been opened.
// Never clear the new sheet's picker state or opener on a stale close event.
dialog.addEventListener('close',()=>{if(dialog.open)return;proofDraft=null;dialog.classList.remove('plan-dialog','location-dialog');pruneInteractiveMaps();pickerField=null;if(dialogOpener?.isConnected)dialogOpener.focus({preventScroll:true});dialogOpener=null;autoSync?.wake();});
dialog.addEventListener('cancel',e=>{if(mutationPending)e.preventDefault();});
dialog.addEventListener('click',e=>{if(e.target===dialog&&!mutationPending)dialog.close();});
$('#skip-link').addEventListener('click',e=>{e.preventDefault();focusPage(entryStage?entryRoot:workspace);});
render();
// No credential entry on static hosting or when the database transport is absent.
if(databaseMode)(async()=>{
  try{
    const response=await fetch(hostedMode?'/api/v1/database/dispatch?nearby_route=availability':'/api/v1/database/availability',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});
    const config=await response.json();databaseReady=response.ok&&config.mode==='database_pilot'&&config.ready===true;realtimeEnabled=databaseReady&&config.realtime===true;customerSignupEnabled=databaseReady&&config.customerSignup===true;
  }catch{databaseReady=false;}
  if(!databaseReady){render();return;}
  try{
    const restored=await store.restore();
    if(restored&&knownPortal===restored&&entryMode==='sign-in'){demoRole=restored;await enterWorkspace(true,undefined,true);return;}
    if(pageRoute?.stage==='dashboard'){location.replace(entryUrl(pageRoute.role));return;}
  }catch(error){notify(error.message,true);}
  render();
  if(entryStage==='pilot-track'&&/^#[0-9a-f]{64}$/.test(location.hash))await showReceiverStatus();
})();
