const $ = selector => document.querySelector(selector);
const workspace = $('#workspace'), roleInput = $('#role'), status = $('#status');
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt = minor => new Intl.NumberFormat('en-NG', { style:'currency', currency:'NGN', maximumFractionDigits: 2 }).format(minor / 100);
const titleCase = value => String(value).replaceAll('_',' ').replace(/^./, c => c.toUpperCase());
const cities = ['Lagos','Abuja','Ibadan','Port Harcourt','Enugu','Benin City'];
let currentRole, currentQuote, busy = false, keys = new Map();
function feedback(message = '', error = false) {
  status.className = message ? (error ? 'error' : 'success') : '';
  status.textContent = message;
}
async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch('/api/v1' + path, { method, headers: { ...(body === undefined ? {} : {'Content-Type':'application/json'}), ...headers }, ...(body === undefined ? {} : {body: JSON.stringify(body)}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Request failed.');
  return data;
}
async function run(task) {
  if (busy) return;
  busy = true;
  roleInput.disabled = true;
  workspace.querySelectorAll('button').forEach(b => b.disabled = true);
  feedback();
  try { await task(); } catch (error) { feedback(error.message || 'Something went wrong.', true); }
  finally { busy = false; roleInput.disabled = false; workspace.querySelectorAll('button').forEach(b => b.disabled = false); }
}
function options(selected) { return cities.map(c => `<option ${c===selected?'selected':''}>${esc(c)}</option>`).join(''); }
async function renderModules() {
  const modules = await api('/modules');
  $('#modules').innerHTML = modules.map(m => `<article class="module"><div class="module-symbol" aria-hidden="true">${esc(m.name.slice(0,2).toUpperCase())}</div><h3>${esc(m.name)}</h3><p>${esc(m.description)}</p><span class="tag ${m.status==='internal_preview'?'active':''}">${m.status==='internal_preview'?'Demo available':'Coming soon'}</span></article>`).join('');
}
function renderCustomer() {
  workspace.innerHTML = `<div class="hero"><div><div class="hero-label">NEARBY LOGISTICS · SAMPLE JOURNEY</div><h1>Send it. Track it. Stay nearby.</h1><p>Compare example delivery options and follow a simulated parcel from booking to delivery.</p></div>
    <form class="quote-form" id="quote-form"><h2>Get a sample quote</h2><div class="route-row"><label>From<select name="origin">${options('Lagos')}</select></label><label>To<select name="destination">${options('Abuja')}</select></label></div>
    <label>Parcel size<select name="parcelType"><option value="documents">Documents</option><option value="small" selected>Small parcel</option><option value="medium">Medium parcel</option></select></label><button class="primary">Compare sample providers</button></form></div>
    <div id="offers" aria-live="polite"></div><div class="section-head"><h2>My demo shipments</h2><p>View simulated tracking events. No real shipments are created.</p></div><div id="bookings" class="booking-list"><p class="empty">Loading shipments…</p></div>`;
  $('#quote-form').addEventListener('submit', e => {
    e.preventDefault(); const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      currentQuote = await api('/quotes', {method:'POST',body});
      keys = new Map(); renderOffers();
    });
  });
}
function renderOffers() {
  const quote = currentQuote;
  $('#offers').innerHTML = `<div class="section-head"><h2>Compare sample providers</h2><p>${esc(quote.route.origin)} to ${esc(quote.route.destination)} · Expires ${esc(new Date(quote.expiresAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}))}</p></div><div class="grid">${quote.offers.map(o => `<article class="card offer"><span class="tag">Simulated rate</span><h3>${esc(o.provider)}</h3><span class="muted">${esc(o.service)} · ${esc(o.estimate)}</span><div class="price">${esc(fmt(o.amount.minor))}</div><div class="muted">Base ${esc(fmt(o.breakdown.base))} · Route ${esc(fmt(o.breakdown.route))} · Parcel ${esc(fmt(o.breakdown.parcel))}</div><button class="primary" data-provider="${esc(o.providerId)}">Book sample delivery</button></article>`).join('')}</div>`;
  $('#offers').querySelectorAll('button').forEach(button => button.addEventListener('click', () => run(async () => {
    const providerId = button.dataset.provider;
    if (!keys.has(providerId)) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      keys.set(providerId, Array.from(bytes, n => n.toString(16).padStart(2,'0')).join(''));
    }
    await api('/bookings', {method:'POST',body:{quoteId:quote.id,providerId},headers:{'Idempotency-Key':keys.get(providerId)}});
    await renderBookings(); feedback('Sample booking created. No payment collected.');
  })));
}
async function renderBookings() {
  const bookings = await api('/bookings');
  $('#bookings').innerHTML = bookings.length ? bookings.map(b => `<article class="card booking"><div><span class="tag active">${esc(titleCase(b.status))}</span><h3>${esc(b.route.origin)} → ${esc(b.route.destination)}</h3><div class="muted">${esc(b.tracking)} · ${esc(b.offer.provider)}</div><div class="price">${esc(fmt(b.offer.amount.minor))}</div><div class="muted">Sample amount • Not collected</div></div><div><strong>Tracking timeline</strong><ul class="events">${b.events.map(e => `<li><span class="event-dot"></span>${esc(titleCase(e.status))} <span class="muted">${esc(new Date(e.at).toLocaleString())}</span></li>`).join('')}</ul>${b.status!=='delivered'?`<button class="secondary" data-advance="${esc(b.id)}">Simulate next tracking event</button>`:'<span class="status-text">Sample delivery complete</span>'}</div></article>`).join('') : '<p class="empty">No demo shipments yet. Get a sample quote to start.</p>';
  $('#bookings').querySelectorAll('button').forEach(button => button.addEventListener('click', () => run(async () => {
    await api('/demo/bookings/'+encodeURIComponent(button.dataset.advance)+'/advance',{method:'POST',body:{}});
    await renderBookings();
  })));
}
const partnerViews = {
  rider:['Dispatch overview','Future assigned deliveries, collection scans and proof of delivery.'],
  owner:['Vehicle owner overview','Future motorcycle registration, inspections, agreements and handovers.'],
  outlet:['Outlet overview','Future parcel intake, storage, secure release and returns.'],
  carrier:['Carrier overview','Future service coverage, rates, dispatch and delivery events.'],
  transport_partner:['Transport partner overview','Future routes, manifests, custody transfers and capacity.']
};
async function renderWorkspace() {
  if (['customer','merchant'].includes(currentRole)) {
    if (currentRole === 'merchant') await api('/partner/overview');
    renderCustomer(); await renderBookings();
  } else if (currentRole === 'administrator') {
    const a = await api('/admin/summary');
    workspace.innerHTML = `<div class="section-head"><h2>Administration preview</h2><p>Illustrative operations metrics across current demo sessions. No real financial activity.</p></div><div class="grid">${[['Sample quotes',a.quotes],['Sample bookings',a.bookings],['Sample delivered',a.delivered],['Payments collected',fmt(a.paymentsCollectedMinor)],['Modules',a.modules.length],['Sample providers',a.providers.length]].map(([label,value])=>`<article class="card"><div class="muted">${esc(label)}</div><div class="metric">${esc(value)}</div></article>`).join('')}</div><div class="section-head"><h2>Provider registry</h2></div><div class="grid">${a.providers.map(p=>`<article class="card"><h3>${esc(p.name)}</h3><p class="muted">${esc(p.service)}</p><span class="tag">Sample only</span></article>`).join('')}</div>`;
  } else {
    const p = await api('/partner/overview');
    const [heading,description] = partnerViews[p.role] || ['Partner overview','Future partner tools.'];
    workspace.innerHTML = `<div class="section-head"><h2>${esc(heading)}</h2><p>${esc(description)}</p></div><article class="card"><span class="tag">Coming soon</span><h3>No active assignments</h3><p class="muted">This workspace represents the future role. Onboarding, verification, operational permissions and live assignments are not implemented.</p></article>`;
  }
}
async function switchRole(role) {
  await api('/demo/session',{method:'POST',body:{role}});
  currentRole=role; currentQuote=null; keys=new Map(); await renderWorkspace();
}
roleInput.addEventListener('change', () => run(async () => {
  const desired = roleInput.value;
  try { await switchRole(desired); } catch (e) { if (currentRole) roleInput.value=currentRole; throw e; }
}));
run(async () => {
  const existing=await api('/demo/session');
  if (existing.role) { currentRole=existing.role; roleInput.value=currentRole; await renderWorkspace(); }
  else await switchRole(roleInput.value);
  await renderModules();
});
