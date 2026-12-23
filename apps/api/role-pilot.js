import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {DEMO_ROLES, can} from '../../packages/core/modules.js';
import {createLogisticsStore, DomainError} from '../../packages/core/logistics.js';

// Local, synthetic multi-user exercise; distinct from unrestricted visual demo.
// Test codes are injected at runtime and never shipped to the browser.
const digest=value=>createHash('sha256').update(value).digest();
const err=(status,code,message)=>{throw new DomainError(status,code,message);};
const stages={booked:'rider',picked_up:'outlet',in_transit:'rider'};
const ttl=8*60*60*1000;
export function createRolePilot(accounts={},secureCookies=false){
  const registry=new Map(), sessions=new Map(), assigned=new Map(), store=createLogisticsStore();
  const codes=new Set();
  for(const [role,code] of Object.entries(accounts)){
    if(!Object.hasOwn(DEMO_ROLES,role)||typeof code!=='string'||code.length<24||codes.has(code))throw new Error('Role pilot requires unique access codes of at least 24 characters.');
    codes.add(code);registry.set(role,digest(code));
  }
  const cookie=(value,age)=>({ 'Set-Cookie': 'nearby_pilot='+value+'; Path=/api/v1/pilot; HttpOnly; SameSite=Strict; Max-Age='+age+(secureCookies?'; Secure':'') });
  const session=req=>{
    const token=(req.headers.cookie||'').match(/(?:^|;\s*)nearby_pilot=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1],s=sessions.get(token);
    if(!s||s.expiresAt<=Date.now()){if(token)sessions.delete(token);return null;}return {token,...s};
  };
  const requireSession=req=>{const s=session(req);if(!s)err(401,'pilot_login_required','Sign in to your tester portal.');return s;};
  const permit=(s,permission)=>{if(!can(s.role,permission))err(403,'forbidden','Your tester role cannot perform this action.');};
  const recordFor=(s,id)=>{
    const assignment=assigned.get(id);
    if(!assignment||!['rider','outlet'].includes(s.role))err(404,'not_found','Assigned shipment not found.');
    const booking=store.get(assignment.owner,id);
    return {id:booking.id,tracking:booking.tracking,route:booking.route,status:booking.status,events:booking.events,actionAllowed:stages[booking.status]===s.role,mode:'role_pilot'};
  };
  return async function handle(req,res,path,json,readJson){
    if(!path.startsWith('/api/v1/pilot/'))return false;
    if(!registry.size)err(503,'pilot_disabled','The local role pilot is not enabled.');
    const method=req.method,route=path.slice('/api/v1/pilot'.length);
    if(method==='POST'&&route==='/login'){
      const {role,accessCode}=await readJson(req);
      const expected=registry.get(role);
      if(typeof accessCode!=='string'||accessCode.length>256||!expected||!timingSafeEqual(expected,digest(accessCode)))err(401,'invalid_login','That tester access code does not match this portal.');
      for(const [key,s] of sessions)if(s.expiresAt<=Date.now())sessions.delete(key);
      const old=session(req);if(old)sessions.delete(old.token);
      if(sessions.size>=100)err(503,'pilot_capacity','Tester session capacity reached.');
      const token=randomBytes(32).toString('base64url');
      sessions.set(token,{role,owner:'pilot:'+role,expiresAt:Date.now()+ttl});
      json(res,201,{role,mode:'role_pilot'},cookie(token,28800));return true;
    }
    if(method==='POST'&&route==='/logout'){await readJson(req);const s=session(req);if(s)sessions.delete(s.token);json(res,200,{mode:'role_pilot'},cookie('',0));return true;}
    const s=requireSession(req);
    if(method==='POST'&&route==='/quotes'){permit(s,'quote:create');json(res,201,store.quote(s.owner,await readJson(req)));return true;}
    if(method==='POST'&&route==='/bookings'){
      permit(s,'booking:create');
      if(!registry.has('rider')||!registry.has('outlet'))err(503,'pilot_assignment_unavailable','The local rider and hub tester accounts must be configured.');
      const booking=store.book(s.owner,await readJson(req),req.headers['idempotency-key']);
      if(!assigned.has(booking.id))assigned.set(booking.id,{owner:s.owner});
      json(res,201,booking);return true;
    }
    if(method==='GET'&&route==='/bookings'){permit(s,'booking:read');json(res,200,store.list(s.owner));return true;}
    if(method==='GET'&&route==='/shipments'){
      if(!['rider','outlet'].includes(s.role))err(403,'forbidden','Only the assigned rider and hub can view the handoff queue.');
      json(res,200,[...assigned.keys()].reverse().map(id=>recordFor(s,id)));return true;
    }
    const match=route.match(/^\/shipments\/([a-zA-Z0-9-]+)\/advance$/);
    if(method==='POST'&&match){
      const {expectedStatus}=await readJson(req);
      const current=recordFor(s,match[1]),assignment=assigned.get(match[1]);
      if(stages[expectedStatus]!==s.role)err(403,'forbidden','The next handoff belongs to another role.');
      // Shared engine enforces ordering and idempotent retries after response loss.
      store.advance(assignment.owner,current.id,expectedStatus);
      json(res,200,recordFor(s,current.id));return true;
    }
    err(404,'not_found','Pilot endpoint not found.');
  };
}
