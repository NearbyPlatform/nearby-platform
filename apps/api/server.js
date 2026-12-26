import { publicPortalPages } from '../web/portal-routes.js';
import { createSupabasePilot } from './supabase-pilot.js';
import { createRolePilot } from './role-pilot.js';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MODULES, DEMO_ROLES, can } from '../../packages/core/modules.js';
import { createLogisticsStore, DomainError, PROVIDERS } from '../../packages/core/logistics.js';

const web = new URL('../web/', import.meta.url);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/role-pilot-v1.html', ['role-pilot-v1.html', 'text/html; charset=utf-8']],
  ['/platform-v1.html', ['platform-v1.html', 'text/html; charset=utf-8']],
  ['/logistics-contract.js', ['logistics-contract.js', 'text/javascript; charset=utf-8']],
  ['/logistics-client.js', ['logistics-client.js', 'text/javascript; charset=utf-8']],
  ['/connected-operations.js', ['connected-operations.js', 'text/javascript; charset=utf-8']],
  ['/glass-v31.html', ['glass-v31.html', 'text/html; charset=utf-8']],
  ['/device-review.js', ['device-review.js', 'text/javascript; charset=utf-8']],
  ['/glass-v3.html', ['glass-v3.html', 'text/html; charset=utf-8']],
  ['/jsQR.js', ['../../node_modules/jsqr/dist/jsQR.js', 'text/javascript; charset=utf-8']],
  ['/jsQR-LICENSE.txt', ['../../node_modules/jsqr/LICENSE', 'text/plain; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/install-icon-192.png', ['install-icon-192.png', 'image/png']],
  ['/install-icon-512.png', ['install-icon-512.png', 'image/png']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/preview-data.js', ['preview-data.js', 'text/javascript; charset=utf-8']],
  ['/role-workspaces.js', ['role-workspaces.js', 'text/javascript; charset=utf-8']],
  ['/ecosystem-plan.js', ['ecosystem-plan.js', 'text/javascript; charset=utf-8']],
  ['/capability-samples.js', ['capability-samples.js', 'text/javascript; charset=utf-8']],
  ['/location-preview.js', ['location-preview.js', 'text/javascript; charset=utf-8']],
  ['/map-provider.js', ['map-provider.js', 'text/javascript; charset=utf-8']],
  ['/icons.js', ['icons.js', 'text/javascript; charset=utf-8']],
  ['/portal-routes.js', ['portal-routes.js', 'text/javascript; charset=utf-8']],
  ['/network-hub.jpg', ['network-hub.jpg', 'image/jpeg']],
  ['/courier.jpg', ['courier.jpg', 'image/jpeg']],
  ['/merchant.jpg', ['merchant.jpg', 'image/jpeg']],
  ['/brand-reference.jpg', ['brand-reference.jpg', 'image/jpeg']]
]);
const portalPages=new Map(publicPortalPages().flatMap(p=>[[p.path,p],[p.path+'.html',p],[p.path+'/',p]]));
const SESSION_TTL = 8 * 60 * 60 * 1000;
export function makeServer({ logistics = createLogisticsStore(), secureCookies = false, pilotAccounts = {}, supabaseConfig, supabaseFetch, roadRouting = null, customerSignup = false } = {}) {
  const handleSupabasePilot=createSupabasePilot(supabaseConfig,secureCookies,supabaseFetch,roadRouting,null,customerSignup);
  const handleRolePilot=createRolePilot(pilotAccounts,secureCookies);
  const sessions = new Map();
  function json(res, status, data, extra = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(JSON.stringify(data));
  }
  function session(req) {
    const match = (req.headers.cookie || '').match(/(?:^|;\s*)nearby_demo=([A-Za-z0-9_-]{43})(?:;|$)/);
    const token = match?.[1], value = sessions.get(token);
    if (!value || value.expiresAt <= Date.now()) { if (token) sessions.delete(token); return null; }
    return { token, ...value };
  }
  function requirePermission(req, p) {
    const s = session(req);
    if (!s) throw new DomainError(401, 'session_required', 'Start a demo session.');
    if (!can(s.role, p)) throw new DomainError(403, 'forbidden', 'This demo role cannot perform that action.');
    return s;
  }
  async function readJson(req) {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw new DomainError(415, 'unsupported_media_type', 'Use application/json.');
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new DomainError(403, 'cross_site', 'Cross-site requests are not accepted.');
    const origin = req.headers.origin;
    if (origin && origin !== (secureCookies ? 'https://' : 'http://') + req.headers.host) throw new DomainError(403, 'cross_site', 'Origin does not match.');
    let size = 0; const parts = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > (/\/(quotes|network-action|tariff-publish)$/.test(new URL(req.url,'http://localhost').pathname) ? 132000 : 8192)) throw new DomainError(413, 'body_too_large', 'Request is too large.');
      parts.push(chunk);
    }
    try {
      const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
      return body;
    } catch { throw new DomainError(400, 'invalid_json', 'Expected a JSON object.'); }
  }
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://unpkg.com https://cdn.jsdelivr.net; style-src 'self' https://unpkg.com https://cdn.jsdelivr.net; img-src 'self' data: blob: https://tiles.openfreemap.org; connect-src 'self' https://unpkg.com https://cdn.jsdelivr.net https://tiles.openfreemap.org; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      const method = req.method;
      if(await handleSupabasePilot(req,res,pathname,json,readJson))return;
      if(await handleRolePilot(req,res,pathname,json,readJson))return;
      if(method==='GET'&&portalPages.has(pathname)){
        const page=portalPages.get(pathname);
        const html=(await readFile(new URL('index.html',web),'utf8')).replaceAll('href="./','href="/').replaceAll('src="./','src="/').replace(/<title>[^<]*<\/title>/,'<title>'+page.title+'</title>');
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(html);
      }
      if (method === 'GET' && assets.has(pathname)) {
        const [file, contentType] = assets.get(pathname);
        const body = await readFile(new URL(file, web));
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }); return res.end(body);
      }
      if (method === 'GET' && pathname === '/api/v1/health') return json(res, 200, { status: 'ok', mode: 'demo', persistence: 'memory', integrations: 'not_connected' });
      if (method === 'GET' && pathname === '/api/v1/modules') return json(res, 200, MODULES);
      if (method === 'POST' && pathname === '/api/v1/demo/session') {
        const { role } = await readJson(req);
        if (!Object.hasOwn(DEMO_ROLES, role)) throw new DomainError(400, 'invalid_role', 'Unknown demonstration role.');
        const old = session(req);
        if (old) sessions.delete(old.token);
        for (const [key, value] of sessions) if (value.expiresAt <= Date.now()) sessions.delete(key);
        if (sessions.size >= 1000) throw new DomainError(503, 'demo_capacity', 'Demo capacity reached.');
        const token = randomBytes(32).toString('base64url');
        sessions.set(token, { id: randomBytes(16).toString('hex'), role, expiresAt: Date.now() + SESSION_TTL });
        return json(res, 201, { role, mode: 'demo' }, { 'Set-Cookie': `nearby_demo=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secureCookies ? '; Secure' : ''}` });
      }
      if (method === 'GET' && pathname === '/api/v1/demo/session') {
        const s = session(req);
        return json(res, 200, { role: s?.role ?? null, mode: 'demo' });
      }
      if (method === 'POST' && pathname === '/api/v1/demo/logout') {
        await readJson(req); const s = session(req); if (s) sessions.delete(s.token);
        return json(res, 200, { mode: 'demo' }, { 'Set-Cookie': `nearby_demo=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookies ? '; Secure' : ''}` });
      }
      if (method === 'POST' && pathname === '/api/v1/quotes') {
        const s = requirePermission(req, 'quote:create'); return json(res, 201, logistics.quote(s.id, await readJson(req)));
      }
      if (method === 'POST' && pathname === '/api/v1/bookings') {
        const s = requirePermission(req, 'booking:create'); return json(res, 201, logistics.book(s.id, await readJson(req), req.headers['idempotency-key']));
      }
      if (method === 'GET' && pathname === '/api/v1/bookings') {
        const s = requirePermission(req, 'booking:read'); return json(res, 200, logistics.list(s.id));
      }
      const booking = pathname.match(/^\/api\/v1\/bookings\/([a-zA-Z0-9-]+)$/);
      if (method === 'GET' && booking) {
        const s = requirePermission(req, 'booking:read'); return json(res, 200, logistics.get(s.id, booking[1]));
      }
      const advance = pathname.match(/^\/api\/v1\/demo\/bookings\/([a-zA-Z0-9-]+)\/advance$/);
      if (method === 'POST' && advance) {
        const s = requirePermission(req, 'booking:read'); const { expectedStatus } = await readJson(req); return json(res, 200, logistics.advance(s.id, advance[1], expectedStatus));
      }
      if (method === 'GET' && pathname === '/api/v1/admin/summary') {
        requirePermission(req, 'admin:view'); return json(res, 200, { ...logistics.summary(), modules: MODULES, providers: PROVIDERS.map(({ id, name, service }) => ({ id, name, service, status: 'sample_only' })) });
      }
      if (method === 'GET' && pathname === '/api/v1/partner/overview') {
        const s = requirePermission(req, 'partner:view'); return json(res, 200, { role: s.role, mode: 'demo', status: 'concept_only', liveAssignments: false });
      }
      return json(res, 404, { error: { code: 'not_found', message: 'Endpoint not found.' } });
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof DomainError) return json(res, error.status, { error: { code: error.code, message: error.message } });
      console.error('Unexpected demo API error:', error.name);
      return json(res, 500, { error: { code: 'internal_error', message: 'Unexpected server error.' } });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.env.NEARBY_MODE || 'demo';
  if (!['demo','database'].includes(mode)) throw new Error('This build supports demo and controlled development database mode only.');
  const host = process.env.HOST || '127.0.0.1';
  if (mode==='database'&&!['127.0.0.1','localhost','::1'].includes(host)) throw new Error('Database development pilot is loopback-only until hosted security review.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host) && process.env.ALLOW_PUBLIC_DEMO !== 'true') throw new Error('Public demo requires explicit ALLOW_PUBLIC_DEMO=true. No real data allowed.');
  const port = Number(process.env.PORT || 3000);
  const supabaseConfig=mode==='database'?{url:process.env.SUPABASE_URL,publishableKey:process.env.SUPABASE_PUBLISHABLE_KEY}:undefined;
  makeServer({supabaseConfig,secureCookies:process.env.SECURE_COOKIES==='true'}).listen(port,host,()=>console.log('Nearby '+mode+' listening on port '+port));
}
