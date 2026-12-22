import { cities, sizes, modules, roles, statuses, statusText, money, createPreviewStore } from './preview-data.js';
import { icon } from './icons.js';

const $=selector=>document.querySelector(selector);
const workspace=$('#workspace'), dialog=$('#detail-dialog'), feedback=$('#feedback');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
let store=createPreviewStore({id:makeId});
const nav=[['home','Home','home'],['send','Send parcel','package'],['activity','Activity','track'],['explore','Explore','grid'],['account','Account','user']];
let view='home',step=1,quote=null,selected=null,activeBooking=null,bookingKey=null,filter='all',searchText='',notificationTimer;
let route={origin:'Lagos',destination:'Abuja',parcelType:'small'};
const canBook=()=>['customer','merchant'].includes(store.role);
const roleName=()=>roles.find(r=>r[0]===store.role)?.[1]||'Customer';
const labelForSize=id=>sizes.find(s=>s.id===id)?.name||'Parcel';
const shortId=id=>id.replace('DEMO-','').slice(0,8);
function notify(message,isError=false){
  clearTimeout(notificationTimer);
  feedback.hidden=false;
  feedback.className='toast'+(isError?' toast-error':'');
  feedback.textContent=message;
  notificationTimer=setTimeout(()=>{feedback.hidden=true;},4200);
}
const entryRoot=$('#entry'), shell=$('.app-shell');
let entryStage='welcome', demoProfile=false, demoRole='customer', entryMode='register', codeError=false;
const entryBrand=()=>'<button class="brand entry-brand" data-entry="welcome" aria-label="Nearby welcome"><span class="brand-symbol" aria-hidden="true"></span><span class="brand-wordmark" aria-hidden="true"></span></button>';
const feature=(glyph,title,description)=>`<div class="entry-feature"><span class="service-icon green">${icon(glyph)}</span><div><strong>${title}</strong><p>${description}</p></div></div>`;
function entryScreen(){
  const welcome=entryStage==='welcome', intro=entryStage==='intro', verify=entryStage==='verify';
  const signIn=entryMode==='sign-in';
  const art=welcome||verify?'merchant':'courier';
  const heroTitle=welcome?'Good things<br>are closer.':intro?'From here<br>to anywhere.':'Your next move<br>starts here.';
  return `<div class="entry-layout">
    <section class="entry-content">
      <header class="entry-header">${entryBrand()}<span class="entry-preview"><span></span> Design preview</span></header>
      <div class="entry-main">
        ${welcome?`<div class="entry-welcome"><div class="entry-tag"><span></span> Built for everyday life in Nigeria</div><h1>Your world.<br><em>Within reach.</em></h1><p class="entry-lead">Send parcels, discover local services and keep your world moving. All from one place.</p>
          <div class="entry-features">${feature('package','Send with confidence','Compare delivery options in seconds.')}${feature('track','Stay in the know','Follow a parcel from pickup to delivery.')}${feature('grid','Discover more','A growing ecosystem of everyday services.')}</div>
          <div class="entry-actions">${btn('Get started','data-entry="intro"')}${btn('Explore the demo','data-entry="guest"','arrow','secondary')}</div>
          <p class="entry-small">Already familiar? <button class="text-btn" data-entry="sign-in">Preview sign-in</button></p></div>`:
        intro?`<div class="entry-step"><button class="back-btn" data-entry="welcome">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 1 of 3"><span class="filled"></span><span></span><span></span></div><h1>Make Nearby<br><em>your own.</em></h1><p class="entry-lead">Choose how you would like to use Nearby. You can explore any workspace later.</p><fieldset class="entry-roles"><legend>Start as</legend>${[['customer','For myself','Send and track everyday parcels','user'],['merchant','For my business','Manage sample orders and deliveries','business'],['rider','As a delivery partner','Explore the rider workspace','bike']].map(([id,title,desc,glyph])=>`<label class="entry-role"><input name="entry-role" type="radio" value="${id}" ${demoRole===id?'checked':''}><span class="service-icon green">${icon(glyph)}</span><span><strong>${title}</strong><small>${desc}</small></span><span class="role-indicator"></span></label>`).join('')}</fieldset><div class="entry-actions">${btn('Continue','data-entry="register"')}<button class="text-btn" data-entry="guest">Skip and explore the demo</button></div></div>`:
        verify?`<div class="entry-step"><button class="back-btn" data-entry="auth-back">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 3 of 3"><span class="filled"></span><span class="filled"></span><span class="filled"></span></div><span class="entry-auth-icon">${icon('shield')}</span><h1>Check your<br><em>sample code.</em></h1><p class="entry-lead">This is a local verification preview. No message is sent and no real account is created.</p><form id="demo-code-form"><label for="demo-code">Demo verification code</label><input id="demo-code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="000000" aria-describedby="demo-code-hint" ${codeError?'aria-invalid="true"':''} required><p id="demo-code-hint" class="demo-code-hint">Use the sample code <strong>246810</strong>.</p>${codeError?'<p class="entry-error" role="alert">That is not the sample code. Try 246810.</p>':''}${btn('Verify and continue','type="submit"')}</form><button class="text-btn" data-entry="guest">Continue as a guest instead</button></div>`:
        `<div class="entry-step"><button class="back-btn" data-entry="${signIn?'welcome':'intro'}">${icon('back')} Back</button><div class="entry-progress" aria-label="Step 2 of 3"><span class="filled"></span><span class="filled"></span><span></span></div><h1>${signIn?'Welcome<br><em>back.</em>':'Let’s get<br><em>you started.</em>'}</h1><p class="entry-lead">${signIn?'Preview the sign-in experience.':'Preview creating a Nearby account.'} Use the provided sample identity; no personal details are needed.</p><div class="sample-identity"><span class="avatar large">A</span><div><strong>Ada · demo account</strong><small>ada@example.com</small></div><span class="status-chip">Sample</span></div><div class="entry-actions">${btn('Continue with sample account','data-entry="verify"')}${btn('Explore as a guest','data-entry="guest"','','secondary')}</div><p class="entry-small">${signIn?'New to Nearby?':'Already have an account?'} <button class="text-btn" data-entry="${signIn?'intro':'sign-in'}">${signIn?'Get started':'Preview sign-in'}</button></p></div>`}
      </div>
      <footer class="entry-footer"><span>${icon('shield')} No real account, payment or delivery</span><span>Nearby · Nigeria</span></footer>
    </section>
    <aside class="entry-art ${art}" aria-label="${art==='merchant'?'Illustrative local merchant preparing a parcel':'Illustrative courier holding a parcel'}"><div class="entry-art-shade"></div><div class="entry-art-copy"><div class="entry-art-mark" aria-hidden="true"><span class="brand-symbol"></span></div><h2>${heroTitle}</h2><p>${welcome?'Connecting people, businesses and the places between.':'Simple journeys. Thoughtfully connected.'}</p></div></aside>
  </div>`;
}
function showEntry(stage){
  entryStage=stage;codeError=false;render();entryRoot.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function enterWorkspace(profile){
  demoProfile=profile;
  store.setRole(profile?demoRole:'customer');
  entryStage=null;step=1;quote=null;selected=null;activeBooking=null;bookingKey=null;
  navigate('home');
}
function handleEntry(action){
  if(action==='guest'){enterWorkspace(false);return;}
  if(action==='sign-in'){entryMode='sign-in';demoRole='customer';showEntry('auth');return;}
  if(action==='register'){demoRole=$('input[name="entry-role"]:checked')?.value||demoRole;entryMode='register';showEntry('auth');return;}
  if(action==='auth-back'){showEntry('auth');return;}
  if(action==='exit'){demoProfile=false;store=createPreviewStore({id:makeId});demoRole='customer';showEntry('welcome');return;}
  if(['welcome','intro','verify'].includes(action))showEntry(action);
}

function renderNav(){
  const items=nav.map(([id,label,glyph])=>`<button class="nav-link ${id===view?'active':''}" data-view="${id}" ${id===view?'aria-current="page"':''}>${icon(glyph)}<span>${id==='send'?'Send parcel':label}</span></button>`).join('');
  $('#desktop-nav').innerHTML=items;
  $('#mobile-nav').innerHTML=nav.map(([id,label,glyph])=>`<button class="mobile-link ${id===view?'active':''}" data-view="${id}" ${id===view?'aria-current="page"':''}>${icon(glyph)}<span>${id==='send'?'Send':label}</span></button>`).join('');
  $('#header-role').textContent=roleName();
  $('#sidebar-profile').textContent=demoProfile?'Ada · Demo':'Guest preview';
  $('#sidebar-role').textContent=roleName();
  $('#breadcrumb').textContent=nav.find(n=>n[0]===view)?.[1]||'Overview';
}
function navigate(next,reset=false){
  if(!nav.some(n=>n[0]===next))return;
  if(next==='send'&&!canBook()){notify('Choose the customer or merchant workspace to send a sample parcel.',true);next='account';}
  if(reset&&next==='send'){step=1;quote=null;selected=null;bookingKey=null;}
  if(next==='activity'){activeBooking=null;filter='all';searchText='';}
  view=next;render();
  workspace.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
function btn(label,attrs='',glyph='arrow',variant='primary'){
  return `<button class="btn ${variant}" ${attrs}>${esc(label)}${glyph?icon(glyph):''}</button>`;
}
const cityOptions=selectedCity=>cities.map(c=>`<option value="${esc(c)}" ${c===selectedCity?'selected':''}>${esc(c)}</option>`).join('');
function routeForm(compact=false){
  return `<form id="route-form" class="route-form ${compact?'compact':''}">
    <div class="route-fields">
      <div class="route-line" aria-hidden="true"><span></span><i></i><span></span></div>
      <div class="route-selects">
        <label class="field"><span>Pickup city</span><select name="origin" aria-label="Pickup city">${cityOptions(route.origin)}</select></label>
        <label class="field"><span>Destination city</span><select name="destination" aria-label="Destination city">${cityOptions(route.destination)}</select></label>
      </div>
      <button class="swap" type="button" data-action="swap" aria-label="Swap pickup and destination">${icon('swap')}</button>
    </div>
    <fieldset class="size-options"><legend>Parcel size</legend><div class="size-grid">${sizes.map(s=>`<label class="size-option"><input type="radio" name="parcelType" value="${s.id}" ${s.id===route.parcelType?'checked':''}><span class="size-content">${icon(s.id==='documents'?'box':'package')}<strong>${esc(s.name)}</strong>${compact?'':`<small>${esc(s.detail)}</small>`}</span></label>`).join('')}</div></fieldset>
    ${btn('Compare delivery options','type="submit"')}
  </form>`;
}
function sectionTitle(title,action=''){return `<div class="section-heading"><h2>${esc(title)}</h2>${action}</div>`;}
function serviceCard(m){
  return `<button class="service-card" data-module="${m.id}"><span class="service-icon ${m.tone}">${icon(m.icon)}</span><span class="service-copy"><strong>${esc(m.name)}</strong><small>${esc(m.description)}</small></span>${m.status==='coming_soon'?'<span class="coming-dot" title="Coming soon" aria-label="Coming soon">Soon</span>':icon('chevron','chevron')}</button>`;
}
function home(){
  if(!canBook())return partnerHome();
  const list=store.list(),latest=list[0];
  return `<section class="page-heading"><div><h1>Good to see you${demoProfile?', Ada': ''}.</h1><p>Send, discover and connect — all in one place.</p></div><div class="city-chip">${icon('pin')}<span>Sample cities · Nigeria</span></div></section>
    <div class="home-grid">
      <div class="home-primary">
        <section class="hero"><div class="hero-copy"><span class="hero-kicker">NEARBY LOGISTICS</span><h2>Send it.<br>Stay close.</h2><p>Compare rates. Send simply. Track every step.</p>${btn('Send a parcel','data-view="send" data-reset="true"','arrow','light')}</div><div class="hero-photo" role="img" aria-label="Illustrative courier with a parcel"></div><div class="hero-noise" aria-hidden="true"></div></section>
        <section class="service-section">${sectionTitle('Explore Nearby','<button class="text-btn" data-view="explore">View all '+icon('arrow')+'</button>')}<div class="service-grid">${modules.slice(0,4).map(serviceCard).join('')}</div></section>
        <section class="activity-section">${sectionTitle('Recent activity','<button class="text-btn" data-view="activity">See all '+icon('arrow')+'</button>')}${latest?shipmentCard(latest):`<div class="empty-card"><span class="service-icon green">${icon('track')}</span><div><h3>Your deliveries live here</h3><p>Book a sample parcel to see its progress.</p></div><button class="text-btn" data-view="activity">View activity ${icon('arrow')}</button></div>`}</section>
      </div>
      <section class="quick-card"><div class="quick-head"><span class="service-icon green">${icon('package')}</span><div><h2>Send a parcel</h2><p>Get a sample delivery quote</p></div></div>${routeForm(true)}<div class="quick-foot">${icon('info')} <span>Sample prices only. No payment will be collected.</span></div></section>
    </div>`;
}
function steps(){
  return `<ol class="steps" aria-label="Booking progress">${['Route & parcel','Compare','Review'].map((s,i)=>`<li class="${i+1===step?'current':i+1<step?'done':''}" ${i+1===step?'aria-current="step"':''}><span class="step-dot">${i+1<step?icon('check'):i+1}</span><span>${s}</span></li>`).join('')}</ol>`;
}
function routeSummary(){
  return `<div class="route-summary"><div><span class="summary-label">Pickup</span><strong>${esc(route.origin)}</strong></div>${icon('arrow')}<div><span class="summary-label">Destination</span><strong>${esc(route.destination)}</strong></div><span class="summary-parcel">${icon('package')}${esc(labelForSize(route.parcelType))}</span></div>`;
}
function flow(){
  if(!canBook())return partnerHome();
  const headings={1:['Where are we sending it?','Choose the cities and parcel type.'],2:['Choose your delivery','Compare sample prices, options and estimated delivery times.'],3:['Review your shipment','Check the details before confirming your sample booking.']};
  const [heading,sub]=headings[step];
  return `<div class="flow-container"><div class="flow-top"><button class="back-btn" data-action="back">${icon('back')} ${step===1?'Home':'Back'}</button>${steps()}</div><section class="page-heading"><div><h1>${heading}</h1><p>${sub}</p></div></section>
  ${step===1?`<div class="flow-layout"><section class="panel"><h2>Parcel details</h2>${routeForm()}</section><aside class="flow-aside"><span class="service-icon green">${icon('package')}</span><h2>Made for everyday sending.</h2><p>Compare multiple delivery options in one place, then follow the parcel’s sample journey.</p><div class="aside-tip">${icon('shield')}<span>Nothing is sent and no payment is collected in this preview.</span></div></aside></div>`:step===2?compare():review()}</div>`;
}
function compare(){
  if(!quote)return '<p>No quote. Return to parcel details.</p>';
  return `<div class="flow-layout"><section>${routeSummary()}<div class="offer-list">${quote.offers.map((o,i)=>`<article class="offer-card ${selected===o.providerId?'selected':''}"><div class="offer-leading"><span class="service-icon ${i===0?'green':i===1?'blue':'sand'}">${icon(o.icon)}</span><div><h3>${esc(o.provider)}</h3><p>${esc(o.service)} · Sample provider</p></div></div><div class="offer-meta"><span>${icon('clock')}${esc(o.estimate)}</span><strong>${money(o.amount.minor)}</strong></div>${i===0?'<span class="offer-note">Lowest sample price</span>':''}<button class="btn ${selected===o.providerId?'primary':'secondary'}" data-action="select-offer" data-id="${esc(o.providerId)}">Choose ${esc(o.service)} ${icon('arrow')}</button></article>`).join('')}</div></section><aside class="flow-aside"><span class="service-icon sand">${icon('info')}</span><h2>Compare at a glance</h2><p>Each example includes base, route and parcel charges. All options and arrival estimates are illustrative.</p><button class="text-btn" data-action="edit-route">Edit parcel details ${icon('arrow')}</button></aside></div>`;
}
function review(){
  const offer=quote?.offers.find(o=>o.providerId===selected);
  if(!offer)return '<p>Choose a delivery option first.</p>';
  return `<div class="flow-layout"><section class="panel"><h2>Shipment details</h2>${routeSummary()}<div class="review-provider"><span class="service-icon green">${icon(offer.icon)}</span><div><h3>${esc(offer.provider)}</h3><p>${esc(offer.service)} · ${esc(offer.estimate)} · Sample</p></div><button class="text-btn" data-action="edit-offer">Change</button></div><div class="price-breakdown"><h3>Price breakdown</h3>${[['Base delivery',offer.breakdown.base],['Route charge',offer.breakdown.route],['Parcel charge',offer.breakdown.parcel]].map(([label,amount])=>`<div><span>${label}</span><strong>${money(amount)}</strong></div>`).join('')}<div class="total"><span>Total sample amount</span><strong>${money(offer.amount.minor)}</strong></div></div></section><aside class="flow-aside review-aside"><span class="service-icon green">${icon('shield')}</span><h2>Ready to book?</h2><p>This confirms a sample shipment in your current browser session. No payment or real pickup will occur.</p>${btn('Confirm sample booking','data-action="confirm"')}<button class="text-btn" data-action="edit-offer">Choose a different option</button></aside></div>`;
}
function shipmentCard(b){
  return `<button class="shipment-card" data-booking="${esc(b.id)}"><span class="service-icon ${b.status==='delivered'?'blue':'green'}">${icon(b.status==='delivered'?'check':'package')}</span><span class="shipment-info"><strong>${esc(b.route.origin)} → ${esc(b.route.destination)}</strong><small>${esc(b.offer.provider)} · ${esc(shortId(b.tracking))}</small></span><span class="shipment-status"><span class="status-chip ${esc(b.status)}">${esc(statusText(b.status))}</span><small>${money(b.offer.amount.minor)}</small></span>${icon('chevron','chevron')}</button>`;
}
function activity(){
  if(!canBook())return partnerHome();
  if(activeBooking)return tracking(activeBooking);
  const all=store.list();
  const filtered=all.filter(b=>(filter==='all'||(filter==='active'&&b.status!=='delivered')||(filter==='delivered'&&b.status==='delivered'))&&[b.tracking,b.route.origin,b.route.destination,b.offer.provider].some(v=>v.toLowerCase().includes(searchText.trim().toLowerCase())));
  return `<section class="page-heading"><div><h1>Your activity</h1><p>Manage your sample shipments and track their progress.</p></div>${btn('Send a parcel','data-view="send" data-reset="true"','arrow')}</section><section class="panel activity-panel"><div class="activity-tools"><div class="tabs" aria-label="Filter shipments">${[['all','All'],['active','In progress'],['delivered','Delivered']].map(([id,label])=>`<button class="${filter===id?'chosen':''}" data-filter="${id}" aria-pressed="${filter===id}">${label}</button>`).join('')}</div><form class="search-form" id="search-form">${icon('search')}<input name="search" value="${esc(searchText)}" placeholder="Search by tracking ID or city" aria-label="Search shipments"><button type="submit" class="text-btn">Search</button></form></div><div class="shipments">${filtered.length?filtered.map(shipmentCard).join(''):`<div class="large-empty"><span class="service-icon green">${icon('track')}</span><h2>${all.length?'No matching shipments':'No shipments yet'}</h2><p>${all.length?'Try another filter or tracking reference.':'Book your first sample delivery and follow its journey here.'}</p>${all.length?btn('Clear filters','data-action="clear-filter"','', 'secondary'):btn('Try a sample shipment','data-action="seed-booking"','arrow')}</div>`}</div></section>`;
}
function tracking(id){
  const b=store.get(id);
  if(!b){activeBooking=null;return activity();}
  const current=statuses.findIndex(s=>s[0]===b.status);
  return `<button class="back-btn" data-action="activity-back">${icon('back')} All shipments</button><section class="page-heading"><div><h1>Track shipment</h1><p>${esc(b.tracking)} · Sample shipment</p></div><span class="status-chip ${esc(b.status)}">${esc(statusText(b.status))}</span></section><div class="flow-layout"><section class="panel"><div class="tracking-hero"><div><span class="summary-label">${b.status==='delivered'?'Delivery status':'Estimated delivery'}</span><div class="tracking-estimate">${b.status==='delivered'?'Delivered':esc(b.offer.estimate)}</div><p>${esc(b.offer.provider)} · simulated</p></div><span class="tracking-illustration">${icon('truck')}</span></div>${routeSummaryFor(b.route)}<h2>Delivery progress</h2><ol class="timeline">${statuses.map(([sid,label],i)=>{const event=b.events.find(e=>e.status===sid);return `<li class="${i<=current?'complete':''} ${i===current?'now':''}"><span class="timeline-node">${i<=current?icon('check'):''}</span><div><strong>${esc(label)}</strong><small>${event?esc(new Date(event.at).toLocaleString()):'Not yet reached'}</small></div></li>`;}).join('')}</ol></section><aside class="flow-aside"><span class="service-icon green">${icon('info')}</span><h2>Demo tracking</h2><p>${b.status==='delivered'?'The simulated parcel has completed its journey. No real delivery took place.':'Advance the sample parcel through each delivery stage. This does not represent a real courier location.'}</p>${b.status!=='delivered'?btn('Simulate next event','data-action="advance"','arrow'):'<span class="status-chip delivered">'+icon('check')+' Sample delivery complete</span>'}<button class="text-btn" data-action="copy-tracking">Copy tracking reference</button></aside></div>`;
}
function routeSummaryFor(r){return `<div class="route-summary"><div><span class="summary-label">Pickup</span><strong>${esc(r.origin)}</strong></div>${icon('arrow')}<div><span class="summary-label">Destination</span><strong>${esc(r.destination)}</strong></div><span class="summary-parcel">${icon('package')}${esc(labelForSize(r.parcelType))}</span></div>`;}
function explore(){
  return `<section class="page-heading"><div><h1>More ways to move.</h1><p>Discover the services that will make up the Nearby ecosystem.</p></div></section><div class="explore-feature"><div class="service-icon green">${icon('package')}</div><div><span class="status-chip delivered">Interactive preview</span><h2>Nearby Logistics</h2><p>Compare sample rates, book a parcel and track its journey.</p></div>${btn('Explore Logistics','data-view="send" data-reset="true"')}</div><section class="service-section">${sectionTitle('All services')}<div class="explore-grid">${modules.map(serviceCard).join('')}</div></section>`;
}
const partnerConcepts={
  rider:['Rider workspace','Assignments, collection and delivery proof',['Assigned deliveries','Pickup & handover','Delivery proof']],
  owner:['Vehicle owner workspace','Motorcycle registrations, inspections and agreements',['My vehicles','Inspections','Agreements']],
  outlet:['Space partner workspace','Parcel collection, safe storage and release',['Parcel intake','Storage inventory','Customer collection']],
  carrier:['Carrier workspace','Service coverage, rates and dispatch',['Service coverage','Rate cards','Dispatch assignments']],
  transport_partner:['Transport partner workspace','Routes, manifests and custody handovers',['Routes & schedules','Manifests','Custody transfers']],
  administrator:['Administration workspace','Review the module and partner structure',['Module management','Partner registry','Operations overview']]
};
function partnerHome(){
  const p=partnerConcepts[store.role]||partnerConcepts.administrator;
  return `<section class="page-heading"><div><p class="eyebrow">WORKSPACE CONCEPT</p><h1>${esc(p[0])}</h1><p>${esc(p[1])}</p></div><span class="preview-pill"><span></span> Preview only</span></section><div class="partner-hero"><span class="service-icon green">${icon('business')}</span><div><h2>Designed for your role.</h2><p>These panels show the intended workspace structure. Live operations are not enabled.</p></div></div><div class="partner-grid">${p[2].map((name,i)=>`<article class="panel"><span class="service-icon ${['green','blue','sand'][i]}">${icon(['package','track','business'][i])}</span><h3>${esc(name)}</h3><p>Coming soon</p></article>`).join('')}</div>${store.role==='administrator'?`<section class="service-section">${sectionTitle('Module registry')}<div class="explore-grid">${modules.map(serviceCard).join('')}</div></section>`:''}`;
}
function account(){
  return `<section class="page-heading"><div><h1>Your account</h1><p>Choose a workspace to review the Nearby interface.</p></div></section><div class="flow-layout"><section class="panel"><div class="account-profile"><span class="avatar large">${demoProfile?'A':'N'}</span><div><h2>${demoProfile?'Ada · Demo account':'Guest preview'}</h2><p>${demoProfile?'Sample identity only':'Explore without creating an account'}</p></div></div><fieldset class="roles"><legend>Preview workspace</legend>${roles.map(([id,label])=>`<label class="role-option"><input type="radio" name="role" value="${id}" ${store.role===id?'checked':''}><span>${esc(label)}</span>${store.role===id?'<span class="status-chip delivered">Current</span>':''}</label>`).join('')}</fieldset><p class="muted">Changing roles resets the current local sample shipments. No information is sent to a server.</p>${btn('Switch workspace','data-action="switch-role"')}</section><aside class="flow-aside"><span class="service-icon blue">${icon('shield')}</span><h2>${demoProfile?'Your demo account':'Explore account setup'}</h2><p>${demoProfile?'This sample account is not authenticated. Sign out to return to the welcome screen.':'Preview registration and sign-in using a sample identity. No personal details are needed.'}</p>${demoProfile?btn('Sign out of demo','data-entry="exit"','arrow','secondary'):btn('Preview sign-in','data-entry="sign-in"')}<button class="text-btn" data-entry="exit">Return to welcome ${icon('arrow')}</button><button class="text-btn" data-action="about">About this preview ${icon('arrow')}</button></aside></div>`;
}
function render(){
  entryRoot.hidden=!entryStage;shell.hidden=!!entryStage;
  $('#skip-link').href=entryStage?'#entry':'#workspace';
  if(entryStage){entryRoot.innerHTML=entryScreen();return;}
  renderNav();
  const views={home,send:flow,activity,explore,account};
  workspace.innerHTML=views[view]();
}
function openModule(id){
  const m=modules.find(x=>x.id===id);
  if(!m)return;
  if(m.id==='logistics'&&canBook()){navigate('send',true);return;}
  $('#dialog-content').innerHTML=`<button class="dialog-close" data-action="close-dialog" aria-label="Close">${icon('close')}</button><span class="service-icon ${m.tone}">${icon(m.icon)}</span><span class="status-chip">${m.status==='coming_soon'?'Coming soon':'Preview available in customer workspace'}</span><h2>Nearby ${esc(m.name)}</h2><p>${esc(m.description)}. This service is not live.</p>${btn('Back to Nearby','data-action="close-dialog"','', 'primary')}`;
  dialog.showModal();
}
function safeDo(fn){try{fn();}catch(e){notify(e.message||'Something went wrong. Try again.',true);}}
function saveRoute(form){if(form)route={...route,...Object.fromEntries(new FormData(form))};}
document.addEventListener('change',e=>{if(e.target.closest('#route-form'))saveRoute(e.target.closest('#route-form'));});
document.addEventListener('submit',e=>{
  if(e.target.id==='demo-code-form'){
    e.preventDefault();
    if(new FormData(e.target).get('code')==='246810')enterWorkspace(true);
    else{codeError=true;render();$('#demo-code').focus();}
  }else if(e.target.id==='route-form'){
    e.preventDefault();safeDo(()=>{saveRoute(e.target);quote=store.quote(route);selected=null;bookingKey=null;step=2;navigate('send');});
  }else if(e.target.id==='search-form'){
    e.preventDefault();searchText=new FormData(e.target).get('search')||'';render();
  }
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.entry){handleEntry(d.entry);return;}
  if(d.view){navigate(d.view,d.reset==='true');return;}
  if(d.module){openModule(d.module);return;}
  if(d.booking){activeBooking=d.booking;view='activity';render();window.scrollTo({top:0,behavior:'instant'});return;}
  if(d.filter){filter=d.filter;render();return;}
  if(!d.action)return;
  safeDo(()=>{
    switch(d.action){
      case 'swap':saveRoute($('#route-form'));[route.origin,route.destination]=[route.destination,route.origin];render();break;
      case 'back':if(step===1)navigate('home');else{step--;render();workspace.focus();}break;
      case 'edit-route':step=1;render();workspace.focus();break;
      case 'edit-offer':step=2;render();workspace.focus();break;
      case 'select-offer':selected=d.id;bookingKey='review-'+quote.id+'-'+selected;step=3;render();window.scrollTo({top:0,behavior:'instant'});workspace.focus();break;
      case 'confirm':{
        const result=store.book(quote,selected,bookingKey);activeBooking=result.id;view='activity';quote=null;selected=null;bookingKey=null;step=1;render();window.scrollTo({top:0,behavior:'instant'});notify('Sample booking confirmed. No payment collected.');break;
      }
      case 'advance':store.advance(activeBooking);render();notify('Updated sample tracking event.');break;
      case 'activity-back':activeBooking=null;render();break;
      case 'seed-booking':{
        const q=store.quote({origin:'Lagos',destination:'Abuja',parcelType:'small'});
        const result=store.book(q,q.offers[1].providerId,'seed-'+q.id);store.advance(result.id);store.advance(result.id);activeBooking=result.id;render();notify('Sample shipment added.');break;
      }
      case 'clear-filter':filter='all';searchText='';render();break;
      case 'switch-role':{
        const desired=$('input[name="role"]:checked')?.value;
        if(!desired)return;
        store.setRole(desired);step=1;quote=null;selected=null;activeBooking=null;bookingKey=null;navigate('home');notify('Viewing the '+roleName()+' workspace.');break;
      }
      case 'close-dialog':dialog.close();break;
      case 'about':$('#dialog-content').innerHTML=`<button class="dialog-close" data-action="close-dialog" aria-label="Close">${icon('close')}</button><span class="service-icon green">${icon('info')}</span><h2>Nearby design preview</h2><p>All prices, providers and shipments are synthetic. This interface is deliberately independent of Supabase while we review the look and user journeys. Browser refresh clears sample state.</p>${btn('Close','data-action="close-dialog"','')}`;dialog.showModal();break;
      case 'copy-tracking':{
        const tracking=store.get(activeBooking)?.tracking;
        if(navigator.clipboard?.writeText)navigator.clipboard.writeText(tracking).then(()=>notify('Reference copied.')).catch(()=>notify(tracking));
        else notify(tracking);
        break;
      }
    }
  });
});
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
render();
