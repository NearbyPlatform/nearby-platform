import { createSupabasePilot, validateSupabaseConfig } from './supabase-pilot.js';
import { DomainError } from '../../packages/core/logistics.js';

const base = '/api/v1/database/';
const maxBody = 8192;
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
  const rewritten = keys.length === 1 && keys[0] === 'nearby_route';
  if (url.pathname.startsWith(base)) {
    const canonical = url.pathname.slice(base.length);
    // Vercel may preserve the public pathname while injecting the rewrite
    // query. Accept only a single identical route, never a query override.
    if (!url.search || (rewritten && url.searchParams.get('nearby_route') === canonical)) route = canonical;
  } else if (url.pathname === '/api/nearby' && rewritten) {
    route = url.searchParams.get('nearby_route');
  }
  if (typeof route !== 'string' || !/^(?:availability|session|login|logout|quotes|bookings|shipments|shipments\/[0-9a-fA-F-]{36}\/advance)$/.test(route)) return null;
  return route;
}
function allowed(method, route) {
  return method === 'GET' && ['availability', 'session', 'bookings', 'shipments'].includes(route) ||
    method === 'POST' && ['login', 'logout', 'quotes', 'bookings'].includes(route) ||
    method === 'POST' && /^shipments\//.test(route);
}
async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    fail(415, 'unsupported_media_type', 'Use application/json.');
  }
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBody)) fail(413, 'body_too_large', 'Request is too large.');
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  try {
    if (reader) {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBody) {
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
export function createHostedPilotHandler({ env = process.env, fetcher = globalThis.fetch, now = Date.now, limits = { login: 20, api: 240 } } = {}) {
  const origin = originFor(env.NEARBY_HOSTED_ORIGIN);
  let config = null;
  if (origin && env.NEARBY_HOSTED_ENABLE === 'true') {
    try {
      const settings = validateSupabaseConfig({ url: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY });
      if (settings.url.startsWith('https://')) config = settings;
    } catch { /* Fail closed; never expose configuration or secrets. */ }
  }
  const handle = createSupabasePilot(config, true, fetcher);
  let windowStart = -1, attempts = { login: 0, api: 0 };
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
        if (minute !== windowStart) { windowStart = minute; attempts = { login: 0, api: 0 }; }
        const bucket = route === 'login' ? 'login' : 'api';
        if (++attempts[bucket] > limits[bucket]) {
          headers.set('Retry-After', String(Math.max(1, Math.ceil((60000 - now() % 60000) / 1000))));
          fail(429, 'request_capacity', 'Too many requests. Try again shortly.');
        }
      }
      let result;
      const req = { method: request.method, headers: Object.fromEntries(request.headers) };
      const res = { setHeader };
      await handle(req, res, base + route, (_res, status, data, extra = {}) => {
        Object.entries(extra).forEach(([key, value]) => setHeader(key, value));
        result = response(status, data, headers);
      }, () => readJson(request));
      return result || response(404, { error: { code: 'not_found', message: 'Database pilot endpoint not found.' } }, headers);
    } catch (error) {
      return error instanceof DomainError
        ? response(error.status, { error: { code: error.code, message: error.message } }, headers)
        : response(500, { error: { code: 'internal_error', message: 'The development service could not complete the request.' } }, headers);
    }
  };
}
