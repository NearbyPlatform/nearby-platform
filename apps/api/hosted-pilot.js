import { createPaymentService } from './payments.js';
import { createHash } from 'node:crypto';
import { createRoadRouting } from './road-routing.js';
import { createSupabasePilot, validateSupabaseConfig } from './supabase-pilot.js';
import { privateSyncStream } from './private-sync.js';
import { DomainError } from '../../packages/core/logistics.js';

const base = '/api/v1/database/';
const maxBody = route => ['quotes','network-action','tariff-publish','merchant-batch-action'].includes(route) ? 132000 : 8192;
const security = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const fail = (status, code, message) => { throw new DomainError(status, code, message); };
function response(status, data, headers = new Headers(security)) {
  return new Response(JSON.stringify(data), { status, headers });
}
function originFor(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      value === u.origin && u.hostname.includes('.') ? u.origin : null;
  } catch { return null; }
}
function routeFor(url) {
  let route;
  const keys = [...url.searchParams.keys()];
  // A real file-based function inside the cookie scope avoids Vercel wildcard
  // rewrite semantics entirely. Require a single, exact, allowlisted selector.
  if (url.pathname === base + 'dispatch' && keys.length === 1 && keys[0] === 'nearby_route') {
    route = url.searchParams.get('nearby_route');
  } else if (url.pathname.startsWith(base) && !url.search) {
    route = url.pathname.slice(base.length);
  }
  if (typeof route !== 'string' || !/^(?:availability|session|login|logout|quotes|bookings|shipments|operations|network|network-action|road-route|onboarding-request|customer-signup|customer-verify|guest-estimate|receiver-status|receiver-share|onboarding|point-directory|point-manage|point-action|workforce-review-list|workforce-review|walking-preflight|tariff-settings|launch-readiness|tariff-publish|price-preview|dispatch-settings|dispatch-update|journey-settings|journey-publish|journey-earnings|journey-review|freight|freight-action|marketplace|marketplace-action|partner-progress|payment-start|payment-verify|payment-webhook|payment-worker|merchant-batches|merchant-batch-action|returns|return-action|sync-stream|(?:parcel-photo|recipient)\/[0-9a-fA-F-]{36}|(?:shipments|operations)\/[0-9a-fA-F-]{36}\/advance)$/.test(route)) return null;
  return route;
}
function allowed(method, route) {
  return method === 'GET' && (['availability', 'session', 'bookings', 'shipments', 'operations','network','onboarding','point-directory','point-manage','workforce-review-list','tariff-settings','dispatch-settings','launch-readiness','journey-settings','journey-earnings','freight','marketplace','merchant-batches','returns','sync-stream'].includes(route)||(route.startsWith('parcel-photo/')||route.startsWith('recipient/'))) ||
    method === 'POST' && ['login', 'logout', 'quotes', 'bookings','network-action','road-route','onboarding-request','customer-signup','customer-verify','guest-estimate','receiver-status','receiver-share','point-action','workforce-review','walking-preflight','tariff-publish','price-preview','dispatch-update','journey-publish','journey-review','freight-action','marketplace-action','partner-progress','payment-start','payment-verify','payment-webhook','payment-worker','merchant-batch-action','return-action'].includes(route) ||
    method === 'POST' && /^(?:shipments|operations)\//.test(route);
}
async function readJson(request,route) {
  const max = maxBody(route);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    fail(415, 'unsupported_media_type', 'Use application/json.');
  }
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > max)) fail(413, 'body_too_large', 'Request is too large.');
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  try {
    if (reader) {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > max) {
          await reader.cancel();
          fail(413, 'body_too_large', 'Request is too large.');
        }
        parts.push(Buffer.from(value));
      }
    }
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    fail(400, 'invalid_json', 'Expected a JSON object.');
  } finally { reader?.releaseLock(); }
}

// This lightweight warm-instance budget is defense in depth, not a distributed
// rate limiter. Enable the pilot only after configuring platform-wide WAF limits.
export function createHostedPilotHandler({ env = process.env, fetcher = globalThis.fetch, now = Date.now, limits = { login: 20, api: 720, mutation: 120, session: 60, sync: 120, perSessionApi: 120, perSessionSync: 15, anonymousApi: 30 }, socketFactory } = {}) {
  const origin = originFor(env.NEARBY_HOSTED_ORIGIN);
  let config = null;
  if (origin && env.NEARBY_HOSTED_ENABLE === 'true') {
    try {
      const settings = validateSupabaseConfig({ url: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY });
      if (settings.url.startsWith('https://')) config = settings;
    } catch { /* Fail closed; never expose configuration or secrets. */ }
  }
  const realtime = env.NEARBY_REALTIME_ENABLE === 'true';
  const payments = config ? createPaymentService(env,fetcher,now) : null;
  const handle = createSupabasePilot(config, true, fetcher, createRoadRouting(env, fetcher),payments,env.NEARBY_CUSTOMER_SIGNUP_ENABLE==='true');
  let windowStart = -1, attempts = { login: 0, api: 0, mutation: 0, session: 0, sync: 0 };
  const sessionAttempts = new Map();
  return async request => {
    const headers = new Headers(security);
    const setHeader = (key, values) => {
      headers.delete(key);
      for (const value of Array.isArray(values) ? values : [values]) headers.append(key, value);
    };
    try {
      const url = new URL(request.url);
      const host = request.headers.get('host');
      if (!origin || url.origin !== origin || (host && host !== url.host)) {
        fail(403, 'host_not_approved', 'This host is not the approved Nearby development deployment.');
      }
      const external = routeFor(url);
      if (request.method==='POST' && ['payment-webhook','payment-worker'].includes(external)) {
        if(!payments)fail(503,'payment_unavailable','Payments are not enabled.');
        if(external==='payment-worker')return response(200,await payments.runWorker(request.headers.get('authorization')),headers);
        const reader=request.body?.getReader();const chunks=[];let size=0;
        try{if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();fail(413,'body_too_large','Request is too large.');}chunks.push(Buffer.from(value));}}
        finally{reader?.releaseLock();}
        return response(200,await payments.webhook(Buffer.concat(chunks),request.headers),headers);
      }
      const source = request.headers.get('origin');
      const site = request.headers.get('sec-fetch-site');
      if ((source !== null && source !== origin) || ['cross-site', 'same-site'].includes(site) || (request.method === 'POST' && source !== origin)) {
        fail(403, 'cross_site', 'Cross-site requests are not accepted.');
      }
      const route = routeFor(url);
      if (!route || !allowed(request.method, route)) fail(404, 'not_found', 'Database pilot endpoint not found.');
      if (route !== 'availability') {
        if (!config) fail(503, 'pilot_disabled', 'The development database pilot is not enabled.');
        const minute = Math.floor(now() / 60000);
        if (minute !== windowStart) { windowStart = minute; attempts = { login: 0, api: 0, mutation: 0, session: 0, sync: 0 }; sessionAttempts.clear(); }
        // Independent, bounded mutation, restore and live-connection budgets.
        // Partition reads by a one-minute token digest, never by raw JWT.
        // A global ceiling still bounds forged-token or multi-account bursts.
        const bucket = ['login','onboarding-request','customer-signup','customer-verify'].includes(route) ? 'login' : route==='session' ? 'session' : route==='sync-stream' ? 'sync' : request.method==='POST'&&!['price-preview','guest-estimate','receiver-status'].includes(route) ? 'mutation' : 'api';
        // Count global attempts first. A cookie's shape is NOT authentication;
        // the underlying Supabase RPC still verifies every token and role.
        let limited=++attempts[bucket] > (limits[bucket]??limits.api);
        if(!limited&&['api','sync'].includes(bucket)){
          const raw=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('nearby_sb_access='))?.slice(17)||'';
          const shaped=raw.length<=3500&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw);
          const key=bucket+':'+(shaped?createHash('sha256').update(raw).digest('hex'):'anonymous');
          const count=(sessionAttempts.get(key)||0)+1;sessionAttempts.set(key,count);
          limited=count>(shaped?(bucket==='sync'?(limits.perSessionSync??15):(limits.perSessionApi??120)):(limits.anonymousApi??30));
        }
        if (limited) {
          headers.set('Retry-After', String(Math.max(1, Math.ceil((60000 - now() % 60000) / 1000))));
          fail(429, 'request_capacity', 'Too many requests. Try again shortly.');
        }
      }
      let result;
      // The relay is deliberately opt-in and bounded by the function duration.
      // Availability remains backward-compatible when the relay is disabled.
      if (route === 'availability' && realtime && config && env.NEARBY_CUSTOMER_SIGNUP_ENABLE!=='true') return response(200,{mode:'database_pilot',ready:true,realtime:true},headers);
      if (route === 'sync-stream') {
        if (!realtime) fail(503,'sync_disabled','Live relay is not enabled.');
        if (request.headers.get('accept') !== 'text/event-stream') fail(406,'invalid_stream','Use the Nearby live connection.');
        const req = {method:'GET',headers:Object.fromEntries(request.headers)};
        // Reuse exactly the existing cookie parsing and authenticated RPC.
        let credentials;
        await handle(req,{setHeader},base+'sync-stream',(_res,status,data)=>{if(status===200)credentials=data;},()=>{}, {serverOnly:true});
        if(!credentials || !/^nearby-sync:[a-f0-9-]{36}:(customer|merchant|rider|owner|outlet|carrier|transport_partner|administrator)$/.test(credentials.topic)) fail(503,'sync_unavailable','Live relay could not be opened.');
        headers.set('Content-Type','text/event-stream; charset=utf-8');
        headers.set('X-Accel-Buffering','no');
        return new Response(privateSyncStream({...config,...credentials,signal:request.signal,socketFactory}),{status:200,headers});
      }
      const req = { method: request.method, headers: Object.fromEntries(request.headers) };
      const res = { setHeader };
      await handle(req, res, base + route, (_res, status, data, extra = {}) => {
        Object.entries(extra).forEach(([key, value]) => setHeader(key, value));
        result = response(status, data, headers);
      }, () => readJson(request,route), {realtime:realtime&&!!config});
      return result || response(404, { error: { code: 'not_found', message: 'Database pilot endpoint not found.' } }, headers);
    } catch (error) {
      return error instanceof DomainError
        ? response(error.status, { error: { code: error.code, message: error.message } }, headers)
        : response(500, { error: { code: 'internal_error', message: 'The development service could not complete the request.' } }, headers);
    }
  };
}
