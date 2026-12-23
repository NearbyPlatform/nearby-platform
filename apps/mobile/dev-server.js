import {createServer} from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {DEMO_ROLES} from '../../packages/core/modules.js';
import {departmentModel} from '../web/connected-operations.js';

const roles=Object.keys(DEMO_ROLES),hash=value=>createHash('sha256').update(value).digest();
const validRole=role=>typeof role==='string'&&Object.hasOwn(DEMO_ROLES,role);
const validCode=code=>typeof code==='string'&&/^[A-Za-z0-9_-]{24,128}$/.test(code);
const statuses=['booked','picked_up','in_transit','delivered'];
const safeText=(value,max=100)=>typeof value==='string'?value.slice(0,max):'';
// The projection is reusable by a future authorized production native API.
// Only call it with records already authorized for this authenticated role.
export function projectMobileWorkspace(role,records){
  if(!validRole(role)||!Array.isArray(records))throw Error('Authorized role and records required');
  const model=departmentModel(role,records.slice(0,100));
  return {
    role,heading:model.spec.heading,mission:model.spec.mission,active:model.active,completed:model.done,
    lanes:model.spec.lanes.map(([id,label])=>({id,label,count:model.counts[id]??0})),
    items:model.views.map(({record,info,lane})=>({
      id:safeText(record.id,64),tracking:safeText(record.tracking,64),status:statuses.includes(record.status)?record.status:'unknown',
      origin:safeText(record.route?.origin||record.route?.pickup?.city),destination:safeText(record.route?.destination||record.route?.dropoff?.city),
      weightKg:Number.isFinite(record.route?.parcelDetails?.weightKg)?record.route.parcelDetails.weightKg:null,
      lane,action:safeText(info.action),ready:info.ready,done:info.done,completedSteps:info.completedSteps,totalSteps:info.totalSteps
    }))
  };
}
function developmentRecords(role){
  return ['booked','in_transit','delivered'].map((status,i)=>({
    id:'fixture-'+role+'-'+i,tracking:'DEV-'+role.replace('_','-').toUpperCase()+'-'+(i+1),
    status,route:{origin:'Synthetic pickup area',destination:'Synthetic delivery area',parcelDetails:{weightKg:1+i}},
    ownTask:{role,step:i===0?0:1,maxStep:1,actionAllowed:i===0},
    tasks:[{role,step:i===0?0:1,maxStep:1}],handoffAllowed:i===0,
    network:{allocated:i>0,hubReleasedAt:i>0?'fixture':null}
  }));
}
export function makeMobileDevelopmentServer({codes,clock=Date.now,ttlMs=30*60*1000}={}){
  if(!codes||roles.some(r=>!validCode(codes[r]))||new Set(roles.map(r=>codes[r])).size!==roles.length)throw Error('Unique synthetic access codes are required for all roles');
  if(!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>3600000)throw Error('Invalid development session lifetime');
  const digests=Object.fromEntries(roles.map(r=>[r,hash(codes[r])])),sessions=new Map();
  let loginWindow=-1,attempts=0;
  const reply=(res,status,body)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(JSON.stringify(body));
  };
  const error=(res,status,code)=>reply(res,status,{error:code});
  async function body(req){
    if(req.headers['content-type']?.split(';')[0]!=='application/json')throw Error('content_type');
    const chunks=[];let length=0;
    for await(const chunk of req){length+=chunk.length;if(length>2048)throw Error('body_too_large');chunks.push(chunk);}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('invalid_body');return data;
  }
  const server=createServer(async(req,res)=>{
    try{
      // This is a localhost-only synthetic native development fixture, not a
      // hosted API, browser API, identity provider or real account endpoint.
      if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!req.headers.host||
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host)||req.headers.origin||req.headers.cookie||req.headers['sec-fetch-site'])return error(res,403,'native_fixture_only');
      if(req.headers['x-nearby-development']!=='native-fixture-v1')return error(res,403,'native_fixture_only');
      const now=clock();for(const [key,s] of sessions)if(s.expiresAt<=now)sessions.delete(key);
      if(req.url==='/login'&&req.method==='POST'){
        if(Math.floor(now/60000)!==loginWindow){loginWindow=Math.floor(now/60000);attempts=0;}
        if(++attempts>20)return error(res,429,'retry_later');
        const {role,code,...extra}=await body(req);
        if(Object.keys(extra).length||!validRole(role)||!validCode(code)||!timingSafeEqual(hash(code),digests[role]))return error(res,401,'invalid_fixture_code');
        if(sessions.size>=64)return error(res,429,'session_capacity');
        const token=randomBytes(32).toString('base64url');const expiresAt=now+ttlMs;
        sessions.set(hash(token).toString('hex'),{role,expiresAt});
        return reply(res,201,{mode:'synthetic_native_development',token,role,expiresIn:Math.floor(ttlMs/1000)});
      }
      if(!['/workspace','/logout'].includes(req.url)||!(req.url==='/workspace'?req.method==='GET':req.method==='POST'))return error(res,404,'not_found');
      const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
      const key=token&&hash(token).toString('hex'),session=key&&sessions.get(key);
      if(!session)return error(res,401,'session_required');
      if(req.url==='/logout'){sessions.delete(key);return reply(res,200,{ok:true});}
      return reply(res,200,{mode:'synthetic_native_development',...projectMobileWorkspace(session.role,developmentRecords(session.role))});
    }catch(e){if(!res.headersSent&&!res.destroyed)error(res,e.message==='body_too_large'?413:400,'invalid_request');}
  });
  // Override caller-supplied binding: accepting connections beyond this host
  // would invalidate the synthetic native development threat model.
  return {listen(port=8765){if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');return server.listen(port,'127.0.0.1');},server};
}
