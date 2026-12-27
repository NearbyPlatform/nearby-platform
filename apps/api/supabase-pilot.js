import {validateParcelDetails,validateRecipient,validateGuestEstimate,validProviderTrack,publicCheckpoints} from '../web/logistics-contract.js';
import {DomainError} from '../../packages/core/logistics.js';
import {DEMO_ROLES} from '../../packages/core/modules.js';

const fail=(status,code,message)=>{throw new DomainError(status,code,message);};
// Public pricing projection: no IDs, roster, availability, contracts or precise
// locations. Revalidate amounts from the database before returning them.
const guestChargeKeys=new Set(['base','route','parcel','pickup','originHub','originStorage','linehaul','destinationHub','destinationStorage','lastMile','platform']);
function publicGuestOptions(v){
 if(v.options===undefined)return undefined; // additive migration rollout
 if(!Array.isArray(v.options)||v.options.length<1||v.options.length>20)fail(502,'database_response','The estimate service returned an unexpected response.');
 return v.options.map(o=>{
  const amountMinor=o?.amountMinor,charges=o?.charges;
  if(!Number.isSafeInteger(amountMinor)||amountMinor<v.minMinor||amountMinor>v.maxMinor||!charges||typeof charges!=='object'||Array.isArray(charges))fail(502,'database_response','The estimate service returned an unexpected response.');
  const entries=Object.entries(charges).filter(([key])=>guestChargeKeys.has(key));
  if(!entries.length||entries.some(([,amount])=>!Number.isSafeInteger(amount)||amount<0)||entries.reduce((n,[,amount])=>n+amount,0)!==amountMinor)fail(502,'database_response','The estimate service returned an unexpected response.');
  return {amountMinor,charges:Object.fromEntries(entries)};
 });
}

const jwtPattern=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const errors={
  invalid_workforce_review:[400,'Enter an externally reviewed verification reference, programme, outcome and valid review period.'],
  invalid_point:[400,'Enter a business point, approved area, opening hours, capacity and publication consent.'],
  review_conflict:[409,'This record changed. Reload it before trying again.'],
  point_unverified:[409,'The point requires a current matching workforce review and site verification.'],
  invalid_walk:[400,'Select valid pickup and delivery areas, parcel size and weight.'],
  invalid_freight:[400,'Enter a valid freight route, dimensions and tariff.'],
  freight_unavailable:[409,'This freight estimate or service is no longer eligible. Refresh the freight desk.'],
  freight_limit:[429,'Too many freight estimates requested. Try again later.'],
  payment_required:[409,'Verified payment is required before parcel collection.'],
  payment_unavailable:[503,'No approved payable journey is available.'],
  payment_settlement_hold:[409,'Settlement held: verify collection, storage, provider fees and disputes.'],
  forbidden:[403,'This account does not have permission for that portal or action.'],
  session_required:[401,'Your sign-in expired. Sign in again.'],
  pilot_disabled:[503,'The development database pilot has not been enabled.'],
  invalid_route:[400,'Select two different available sample locations and a parcel size.'],
  invalid_parcel:[400,'Enter valid parcel weight, contents and handling information.'],
  invalid_parcel_photo:[400,'Choose a valid compressed JPEG parcel photo.'],
  invalid_tracking_link:[400,'Invalid receiver tracking request.'],
  invalid_recipient:[400,'Enter a valid recipient name, phone and delivery address.'],
  invalid_booking:[400,'Select a valid quote and delivery option.'],
  not_found:[404,'That shipment or quote is not available to this account.'],
  idempotency_conflict:[409,'This request reference was already used for another booking.'],
  already_booked:[409,'This quote was already booked. Refresh your shipments.'],
  quote_expired:[409,'Quote expired. Request a new comparison.'],
  invalid_provider:[400,'That delivery option is no longer available.'],
  assignment_unavailable:[503,'No eligible dispatch team is available for the pickup or destination region. Try again when the team is ready.'],
  provider_unavailable:[503,'No development providers are enabled.'],
  invalid_status:[400,'Select a valid tracking stage.'],
  tracking_conflict:[409,'Tracking has changed. Refresh the shipment.'],
  invalid_operation:[400,'Select a valid coordination step.'],
  operation_conflict:[409,'This step has changed. Refresh the connected shipment.'],
  operation_blocked:[409,'Another participant must complete their step first. Refresh and try again.'],
  ledger_unbalanced:[409,'The test allocations do not balance. Review the ledger before settling.'],
  sync_disabled:[503,'Live relay is not enabled.'],
  network_unavailable:[503,'Enhanced network operations are not enabled yet.'],
  network_gate:[409,'Complete the required allocation, custody release or delivery verification first.'],
  invalid_network:[400,'Enter valid network operation details.'],
  invalid_stops:[400,'Choose distinct pins within 25 km of each selected service area and enter test addresses.'],
  vehicle_unavailable:[409,'No available vehicle in the pickup region has enough unreserved capacity.'],
  rider_unavailable:[409,'The assigned pilot rider must confirm availability in the pickup region.'],
  vehicle_conflict:[409,'A vehicle with this name already has different details.'],
  vehicle_check_required:[409,'Complete the vehicle readiness check or clear a maintenance hold first.'],
  settlement_disputed:[409,'Resolve open disputes and any pending interstate allocation rules before recording a test settlement.'],
  support_limit:[429,'The daily support case limit has been reached.'],
  support_conflict:[409,'This support case has changed or must be reviewed before resolution.'],
  vehicle_reserved:[409,'This vehicle has active reserved parcels. Complete those journeys before taking it offline.'],
  network_capacity:[429,'The pilot fleet registration limit has been reached.'],
  invalid_scan:[400,'The scanned or entered reference does not match this shipment.'],
  invalid_pin:[400,'Enter the six-digit delivery PIN.'],
  quote_capacity:[429,'Too many recent quote requests. Try again shortly.'],
  invalid_tariff:[400,'Enter valid, ordered distance bands covering 0–3000 km with non-negative integer-kobo rates.'],
  tariff_conflict:[409,'Someone changed the tariff. Reload current rates before publishing again.'],
  tariff_unavailable:[503,'No matching tariff is available. Contact Nearby.'],
  invalid_journey:[400,'Enter valid journey tariffs, hub references and allocation percentages.'],
  journey_unavailable:[503,'No approved journey tariff or hub reference is available for this route.'],
  journey_conflict:[409,'Journey allocation or storage reconciliation requires review.'],
  invalid_partner:[400,'Enter a valid company, approved corridor or routing configuration.'],
  partner_conflict:[409,'Partner configuration or tracking reference changed. Refresh and try again.'],
  invalid_batch:[400,'Enter valid, distinct order references and parcel details (up to ten orders).'],
  batch_conflict:[409,'This order already exists or requires a fresh batch quote.'],
  invalid_return:[400,'Enter a valid return request.'],
  return_conflict:[409,'Return is not eligible, already processed or requires a fresh quote.'],
  invalid_dispatch:[400,'Choose an existing approved operational member, valid service area and capacity.'],
  dispatch_conflict:[409,'The roster was changed. Reload and retry.'],
  invalid_onboarding:[400,'Choose an eligible workspace, enter a valid email and confirm consent.'],
  customer_signup_disabled:[503,'Customer registration is not open yet. Request an invitation instead.'],
  onboarding_disabled:[503,'Invitation requests are not open yet. Contact your Nearby onboarding representative.'],
  onboarding_capacity:[429,'The invitation request queue is currently full. Please try again later.'],
  routing_capacity:[429,'The pilot road estimate budget has been reached. Try again later.'],
  routing_disabled:[503,'Road estimates have not been enabled.'],
  routing_stops:[400,'Distinct declared pickup and delivery pins are required.']
};
function isPublishable(key){
  if(typeof key!=='string'||key.length>2048)return false;
  if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return true;
  if(!jwtPattern.test(key))return false;
  try{return JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString('utf8')).role==='anon';}catch{return false;}
}
export function validateSupabaseConfig({url,publishableKey}={}){
  let parsed;
  try{parsed=new URL(url);}catch{throw new Error('Set SUPABASE_URL to the dedicated development project URL.');}
  const local=parsed.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(parsed.hostname);
  const hosted=parsed.protocol==='https:'&&/^[a-z0-9-]+\.supabase\.co$/.test(parsed.hostname)&&!parsed.port;
  if((!local&&!hosted)||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)throw new Error('Use a Supabase project HTTPS origin or local loopback API origin.');
  if(!isPublishable(publishableKey))throw new Error('SUPABASE_PUBLISHABLE_KEY must be a publishable or legacy anon key, never a secret/service-role key.');
  return {url:parsed.origin,publishableKey};
}

// Uses the individual user's Auth JWT and a low-privilege application key.
// Every read/write is an authorized RPC; no service role or privileged DB connection.
export function createSupabasePilot(config,secureCookies=false,fetcher=globalThis.fetch,roadRouting=null,payments=null,customerSignup=false){
  const settings=config?validateSupabaseConfig(config):null;
  const path='/api/v1/database';
  const cookie=(name,value,age)=>name+'='+value+'; Path='+path+'; HttpOnly; SameSite=Strict; Max-Age='+age+(secureCookies?'; Secure':'');
  const cookies=(access='',role='',age=0)=>({'Set-Cookie':[cookie('nearby_sb_access',access,age),cookie('nearby_sb_portal',role,age)]});
  const readCookie=(req,name)=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
  const session=req=>{
    const token=readCookie(req,'nearby_sb_access'),role=readCookie(req,'nearby_sb_portal');
    return token.length<=3500&&jwtPattern.test(token)&&Object.hasOwn(DEMO_ROLES,role)?{token,role}:null;
  };
  async function upstream(endpoint,{token,body,auth=false,signup=false}={}){
    let response;
    try{
      response=await fetcher(settings.url+endpoint,{method:'POST',headers:{apikey:settings.publishableKey,'Content-Type':'application/json',Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body??{}),redirect:'error',signal:AbortSignal.timeout(9000)});
    }catch{fail(503,'database_unavailable','The development database is unavailable. Retry the same request.');}
    if(response.status===204)return null;
    let data;
    try{data=await response.json();}catch{fail(502,'database_response','The database returned an unexpected response.');}
    if(!response.ok){
      if(signup){if(response.status===429)fail(429,'login_capacity','Too many registration attempts. Try again later.');if(response.status>=500)fail(503,'database_unavailable','Registration is temporarily unavailable.');if(endpoint==='/auth/v1/signup'&&['user_already_exists','email_exists'].includes(data?.code))return {};fail(400,'invalid_verification','Registration or verification could not be completed. Check your details and try again.');}
      if(auth){if(response.status===429)fail(429,'login_capacity','Too many sign-in attempts. Try again later.');
        if(response.status>=500)fail(503,'database_unavailable','Sign-in is temporarily unavailable.');
        fail(401,'invalid_login','The email or password is incorrect, or this account is not confirmed.');}
      if(data?.code==='PGRST202'&&endpoint.includes('/nearby_pilot_network'))fail(503,'network_unavailable',errors.network_unavailable[1]);
      const known=typeof data?.message==='string'&&Object.hasOwn(errors,data.message)?errors[data.message]:null;
      if(known)fail(known[0],data.message,known[1]);
      if(response.status===401)fail(401,'session_required','Your sign-in expired. Sign in again.');
      if(response.status===403)fail(403,'forbidden','This account does not have permission.');
      if(response.status===429)fail(429,'database_capacity','Too many requests. Try again shortly.');
      fail(502,'database_request','The database could not complete the request. Verify migrations and configuration.');
    }
    return data;
  }
  const rpc=(name,token,body)=>upstream('/rest/v1/rpc/nearby_pilot_'+name,{token,body});
  const signupEnabled=async()=>customerSignup&&!!settings&&(await rpc('customer_signup_status',null,{}))?.enabled===true;
  return async function handle(req,res,pathname,json,readJson,internal={}){
    if(!pathname.startsWith(path+'/'))return false;
    const route=pathname.slice(path.length),method=req.method;
    if(method==='GET'&&route==='/availability'){json(res,200,{mode:'database_pilot',ready:!!settings,...(customerSignup?{customerSignup:await signupEnabled().catch(()=>false)}:{}),...(internal.realtime?{realtime:true}:{})});return true;}
    if(!settings)fail(503,'pilot_disabled','The development database connection is not configured.');
    if(method==='GET'&&route==='/point-directory'){
      const v=await rpc('point_directory',null,{});
      if(!v||!Array.isArray(v.items)||v.items.length>200||v.bookingEnabled!==false)fail(502,'database_response','Point directory is unavailable.');
      const items=v.items.map(p=>{
        if(!p||typeof p.id!=='string'||!uuidPattern.test(p.id)||!['point','distribution','terminal'].includes(p.kind)||typeof p.label!=='string'||p.label.length>80||typeof p.businessAddress!=='string'||p.businessAddress.length>180||typeof p.hours!=='string'||p.hours.length>100||typeof p.areaId!=='string'||!Number.isFinite(p.maxKg)||p.maxKg<=0||p.maxKg>25)fail(502,'database_response','Point directory is unavailable.');
        return {id:p.id,label:p.label,kind:p.kind,businessAddress:p.businessAddress,hours:p.hours,areaId:p.areaId,maxKg:p.maxKg};
      });
      json(res,200,{items,bookingEnabled:false,pilotOnly:true});return true;
    }
    if(method==='POST'&&route==='/receiver-status'){
      const d=await readJson(req);if(!d||Object.keys(d).length!==1||typeof d.token!=='string'||! /^[0-9a-f]{64}$/.test(d.token))fail(404,'not_found',errors.not_found[1]);
      const v=await rpc('receiver_status',null,{p_token:d.token});
      if(!v||!['booked','picked_up','in_transit','delivered','cancelled','exception'].includes(v.status)||typeof v.updatedAt!=='string'||!Number.isFinite(Date.parse(v.updatedAt)))fail(502,'database_response','Unable to verify receiver status.');
      const checkpoints=publicCheckpoints(v.checkpoints);if(checkpoints===null)fail(502,'database_response','Unable to verify receiver checkpoints.');
      json(res,200,{status:v.status,updatedAt:v.updatedAt,pilotOnly:true,...(checkpoints!==undefined?{checkpoints}:{})});return true;
    }
    if(method==='POST'&&route==='/guest-estimate'){
      const {pickupId,dropoffId,parcelType,weightKg}=validateGuestEstimate(await readJson(req));
      const v=await rpc('guest_estimate',null,{p_pickup_id:pickupId,p_dropoff_id:dropoffId,p_parcel_type:parcelType,p_weight_kg:weightKg});
      if(!v||!['local','intrastate','interstate'].includes(v.type)||!Number.isSafeInteger(v.minMinor)||!Number.isSafeInteger(v.maxMinor)||v.minMinor<0||v.maxMinor<v.minMinor||!Number.isFinite(v.distanceKm)||v.distanceKm<=0||v.distanceKm>3000)fail(502,'database_response','The estimate service returned an unexpected response.');
      const options=publicGuestOptions(v);
      json(res,200,{type:v.type,minMinor:v.minMinor,maxMinor:v.maxMinor,distanceKm:v.distanceKm,managed:v.managed===true,pilotOnly:true,...(options?{options}:{})});return true;
    }
    if(method==='POST'&&['/customer-signup','/customer-verify'].includes(route)){
      if(!await signupEnabled())fail(503,'customer_signup_disabled',errors.customer_signup_disabled[1]);
      const d=await readJson(req),email=typeof d?.email==='string'?d.email.trim().toLowerCase():'';
      if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'invalid_onboarding',errors.invalid_onboarding[1]);
      if(route==='/customer-signup'){
        if(Object.keys(d).some(k=>!['email','password','consent'].includes(k))||d.consent!==true||typeof d.password!=='string'||d.password.length<12||d.password.length>128)fail(400,'invalid_onboarding','Enter your email, a password of 12–128 characters and consent.');
        const intent=await rpc('customer_signup_intent',null,{p_email:email,p_consent:true});
        if(intent?.accepted!==true)fail(502,'database_response','Registration could not be started.');
        const result=await upstream('/auth/v1/signup',{signup:true,body:{email,password:d.password}});
        if(result?.access_token||result?.session){if(result.access_token)try{await upstream('/auth/v1/logout?scope=local',{token:result.access_token});}catch{}fail(503,'customer_signup_disabled','Email confirmation must be enabled before registering.');}
      }else{
        if(Object.keys(d).some(k=>!['email','code'].includes(k))||typeof d.code!=='string'||!/^\d{6,10}$/.test(d.code))fail(400,'invalid_verification','Enter the verification code from your email.');
        const result=await upstream('/auth/v1/verify',{signup:true,body:{email,token:d.code,type:'signup'}});
        if(!result?.access_token)fail(502,'database_response','Could not confirm email verification.');
        try{await upstream('/auth/v1/logout?scope=local',{token:result.access_token});}catch{}
      }
      json(res,202,{accepted:true});return true;
    }
    if(method==='POST'&&route==='/onboarding-request'){
      const data=await readJson(req),{role,email,consent,providerTrack}=data||{};
      if(!data||Object.keys(data).some(k=>!['role','email','consent','providerTrack'].includes(k))||typeof role!=='string'||!Object.hasOwn(DEMO_ROLES,role)||role==='administrator'||typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())||consent!==true)fail(400,'invalid_onboarding',errors.invalid_onboarding[1]);
      if(providerTrack!==undefined&&!validProviderTrack(role,providerTrack))fail(400,'invalid_onboarding',errors.invalid_onboarding[1]);
      const result=await rpc(providerTrack===undefined?'request_access':'request_provider_access',null,{p_role:role,p_email:email.trim(),p_consent:true,...(providerTrack===undefined?{}:{p_track:providerTrack})});
      if(result?.accepted!==true)fail(502,'database_response','The invitation service returned an unexpected response.');
      json(res,202,{accepted:true});return true;
    }
    if(method==='POST'&&route==='/login'){
      const {role,email,password}=await readJson(req);
      if(typeof role!=='string'||!Object.hasOwn(DEMO_ROLES,role)||typeof email!=='string'||email.length>254||!email.includes('@')||typeof password!=='string'||!password||password.length>256)fail(400,'invalid_login','Enter your invited account email and password.');
      res.setHeader('Set-Cookie',cookies()['Set-Cookie']);
      const auth=await upstream('/auth/v1/token?grant_type=password',{auth:true,body:{email:email.trim(),password}});
      const token=auth?.access_token,expiry=Math.min(3600,Math.floor(Number(auth?.expires_in)||0));
      if(typeof token!=='string'||token.length>3500||!jwtPattern.test(token)||expiry<1)fail(502,'database_response','Sign-in returned an unsupported session.');
      // Never accept role from user metadata or the URL. Check the database grant
      // before setting any cookie. Refresh tokens are intentionally not retained.
      let access;
      try{try{access=await rpc('access',token,{p_role:role});}catch(error){if(role!=='customer'||error.status!==403||!await signupEnabled())throw error;await rpc('customer_activate',token,{});access=await rpc('access',token,{p_role:role});}}
      catch(error){try{await upstream('/auth/v1/logout?scope=local',{token});}catch{}throw error;}
      if(access?.role!==role||access?.mode!=='database_pilot')fail(403,'forbidden','This account does not have permission for that portal.');
      json(res,201,{role,mode:'database_pilot',expiresIn:expiry},cookies(token,role,expiry));
      return true;
    }
    const s=session(req);
    if(method==='POST'&&route==='/logout'){
      await readJson(req);
      // Sign out just this device, and always remove the client cookies. Access
      // JWTs already issued by Supabase remain valid until their expiry.
      if(s)try{await upstream('/auth/v1/logout?scope=local',{token:s.token});}catch{}
      json(res,200,{mode:'database_pilot'},cookies());return true;
    }
    if(method==='GET'&&route==='/session'){
      if(!s){json(res,200,{role:null,mode:'database_pilot'},cookies());return true;}
      try{const access=await rpc('access',s.token,{p_role:s.role});json(res,200,access);return true;}
      catch(error){if(error.status===401||error.status===403){json(res,200,{role:null,mode:'database_pilot'},cookies());return true;}throw error;}
    }
    if(!s)fail(401,'session_required','Sign in to your invited account.');
    if(method==='GET'&&route==='/onboarding'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await rpc('onboarding_list',s.token,{p_role:s.role}));return true;
    }
    const invoke=(name,args={})=>rpc(name,s.token,{p_role:s.role,...args});
    // Never expose token/topic through the ordinary JSON or local HTTP adapter.
    if(method==='GET'&&route==='/sync-stream'&&internal.serverOnly===true){
      const result=await invoke('sync_topic');
      json(res,200,{topic:result.topic,token:s.token});return true;
    }
    if(method==='GET'&&['/workforce-review-list','/point-manage'].includes(route)){
      const roles=route==='/point-manage'?['administrator','outlet']:['administrator','rider','owner','outlet'];
      if(!roles.includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke(route.slice(1).replaceAll('-','_')));return true;
    }
    if(method==='POST'&&route==='/workforce-review'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const d=await readJson(req),keys=['userId','role','outcome','reference','days','expectedRevision','attested','programme'];
      if(!d||Object.keys(d).some(k=>!keys.includes(k))||typeof d.userId!=='string'||!uuidPattern.test(d.userId)||typeof d.reference!=='string'||!uuidPattern.test(d.reference)||!['rider','owner','outlet'].includes(d.role)||!validProviderTrack(d.role,d.programme)||!['approved','rejected','suspended'].includes(d.outcome)||!Number.isInteger(d.days)||d.days<1||d.days>365||!Number.isSafeInteger(d.expectedRevision)||d.expectedRevision<0||d.attested!==true)fail(400,'invalid_workforce_review',errors.invalid_workforce_review[1]);
      json(res,200,await invoke('workforce_review',{p_user:d.userId,p_target_role:d.role,p_outcome:d.outcome,p_reference:d.reference,p_days:d.days,p_expected:d.expectedRevision,p_attested:true,p_programme:d.programme}));return true;
    }
    if(method==='POST'&&route==='/point-action'){
      const d=await readJson(req),a=d?.action,x=d?.data;
      if(!['submit','withdraw','approve','pause'].includes(a)||!x||typeof x!=='object'||Array.isArray(x)||Object.keys(d).some(k=>!['action','data'].includes(k))||!Number.isSafeInteger(x.expectedRevision)||x.expectedRevision<0)fail(400,'invalid_point',errors.invalid_point[1]);
      if((['submit','withdraw'].includes(a)?'outlet':'administrator')!==s.role)fail(403,'forbidden',errors.forbidden[1]);
      const keys=a==='submit'?['expectedRevision','label','kind','businessAddress','hours','areaId','maxKg','slots','consent']:a==='withdraw'?['expectedRevision']:['expectedRevision','id',...(a==='approve'?['attested']:[])];
      if(Object.keys(x).some(k=>!keys.includes(k)))fail(400,'invalid_point',errors.invalid_point[1]);
      if(a==='submit'&&(!['point','distribution','terminal'].includes(x.kind)||[['label',2,80],['businessAddress',5,180],['hours',3,100],['areaId',1,64]].some(([k,min,max])=>typeof x[k]!=='string'||x[k].trim().length<min||x[k].trim().length>max)||!Number.isFinite(x.maxKg)||x.maxKg<.01||x.maxKg>25||!Number.isInteger(x.slots)||x.slots<1||x.slots>500||x.consent!==true))fail(400,'invalid_point',errors.invalid_point[1]);
      if(['approve','pause'].includes(a)&&(typeof x.id!=='string'||!uuidPattern.test(x.id)||a==='approve'&&x.attested!==true))fail(400,'invalid_point',errors.invalid_point[1]);
      json(res,200,await invoke('point_action',{p_action:a,p_data:x}));return true;
    }
    if(method==='POST'&&route==='/walking-preflight'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const d=await readJson(req);
      if(!d||Object.keys(d).some(k=>!['pickupId','dropoffId','weightKg','parcelType'].includes(k))||typeof d.pickupId!=='string'||typeof d.dropoffId!=='string'||d.pickupId.length>64||d.dropoffId.length>64||!Number.isFinite(d.weightKg)||d.weightKg<.01||d.weightKg>25||!['documents','small','medium'].includes(d.parcelType))fail(400,'invalid_walk',errors.invalid_walk[1]);
      json(res,200,await invoke('walking_preflight',{p_pickup:d.pickupId,p_dropoff:d.dropoffId,p_weight:d.weightKg,p_size:d.parcelType}));return true;
    }
    if(method==='GET'&&['/tariff-settings','/dispatch-settings','/launch-readiness','/journey-settings'].includes(route)){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke(route.slice(1).replaceAll('-','_')));return true;
    }
    if(method==='GET'&&route==='/journey-earnings'){
      if(!['administrator','rider','owner','carrier','outlet','transport_partner'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke('journey_earnings'));return true;
    }
    if(method==='POST'&&route==='/journey-publish'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const {expectedRevision,rules}=await readJson(req);
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!rules||typeof rules!=='object'||Array.isArray(rules))fail(400,'invalid_journey',errors.invalid_journey[1]);
      json(res,200,await invoke('journey_publish',{p_expected_revision:expectedRevision,p_rules:rules}));return true;
    }
    if(method==='POST'&&route==='/journey-review'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const {bookingId}=await readJson(req);
      if(typeof bookingId!=='string'||!uuidPattern.test(bookingId))fail(400,'invalid_journey',errors.invalid_journey[1]);
      json(res,200,await invoke('journey_review',{p_booking_id:bookingId}));return true;
    }
    if(method==='GET'&&['/freight','/marketplace','/merchant-batches','/returns'].includes(route)){
      const grants={'/freight':['customer','merchant','administrator','transport_partner'],'/marketplace':['administrator','transport_partner'],'/merchant-batches':['merchant'],'/returns':['administrator','customer','merchant']};
      if(!grants[route].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke(route.slice(1).replaceAll('-','_')));return true;
    }
    if(method==='POST'&&['/freight-action','/marketplace-action','/merchant-batch-action','/return-action'].includes(route)){
      const grants={'/freight-action':{publish:['administrator'],pause:['administrator'],quote:['customer','merchant'],request:['customer','merchant'],recipient:['customer','merchant','transport_partner'],cancel:['customer','merchant'],review:['transport_partner'],decline:['transport_partner']},'/marketplace-action':{apply:['transport_partner'],review:['administrator'],rate:['administrator'],hybrid:['administrator']},'/merchant-batch-action':{create:['merchant'],refresh:['merchant'],book:['merchant']},'/return-action':{request:['customer','merchant'],review:['administrator'],quote:['customer','merchant']}};
      const {action,data}=await readJson(req),p=grants[route];
      if(typeof action!=='string'||!Object.hasOwn(p,action)||!data||typeof data!=='object'||Array.isArray(data))fail(400,'invalid_network',errors.invalid_network[1]);
      if(!p[action].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      let validated=data;
      if(route==='/freight-action'&&action==='request')validated={quoteId:data.quoteId,recipient:validateRecipient(data.recipient)};
      if(route==='/merchant-batch-action'&&action==='book'){
        if(!data.recipients||typeof data.recipients!=='object'||Array.isArray(data.recipients)||Object.keys(data.recipients).length<1||Object.keys(data.recipients).length>10||Object.keys(data.recipients).some(k=>!uuidPattern.test(k)))fail(400,'invalid_recipient',errors.invalid_recipient[1]);
        validated={batchId:data.batchId,choices:data.choices,recipients:Object.fromEntries(Object.entries(data.recipients).map(([k,v])=>[k,validateRecipient(v)]))};
      }
      json(res,200,await invoke(route.slice(1).replaceAll('-','_'),{p_action:action,p_data:validated}));return true;
    }
    if(method==='POST'&&['/payment-start','/payment-verify'].includes(route)){
      if(!['customer','merchant'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      if(!payments)fail(503,'payment_unavailable',errors.payment_unavailable[1]);
      const data=await readJson(req);
      if(Object.keys(data).length!==1||!uuidPattern.test(data.bookingId||''))fail(400,'invalid_booking',errors.invalid_booking[1]);
      const prepared=await invoke('payment_prepare',{p_booking_id:data.bookingId});
      json(res,200,route==='/payment-start'?await payments.start(prepared,s.role):await payments.verify(prepared));return true;
    }
    if(method==='POST'&&route==='/partner-progress'){
      if(s.role!=='transport_partner')fail(403,'forbidden',errors.forbidden[1]);
      const {bookingId,action,reference=null}=await readJson(req);
      if(typeof bookingId!=='string'||!uuidPattern.test(bookingId)||!['accept','receive','depart','arrive'].includes(action)||(reference!==null&&(typeof reference!=='string'||reference.length>64)))fail(400,'invalid_partner',errors.invalid_partner[1]);
      json(res,200,await invoke('partner_progress',{p_booking_id:bookingId,p_action:action,p_reference:reference}));return true;
    }
    if(method==='POST'&&route==='/tariff-publish'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const {expectedRevision,rules}=await readJson(req);
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!rules||typeof rules!=='object'||Array.isArray(rules))fail(400,'invalid_tariff',errors.invalid_tariff[1]);
      json(res,200,await invoke('tariff_publish',{p_expected_revision:expectedRevision,p_rules:rules}));return true;
    }
    if(method==='POST'&&route==='/dispatch-update'){
      if(s.role!=='administrator')fail(403,'forbidden',errors.forbidden[1]);
      const {expectedRevision,enabled,members}=await readJson(req);
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||typeof enabled!=='boolean'||!Array.isArray(members)||members.length>60)fail(400,'invalid_dispatch',errors.invalid_dispatch[1]);
      json(res,200,await invoke('dispatch_update',{p_expected_revision:expectedRevision,p_enabled:enabled,p_members:members}));return true;
    }
    if(method==='POST'&&route==='/receiver-share'){
      if(!['customer','merchant'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      const d=await readJson(req);if(!d||Object.keys(d).some(k=>!['bookingId','action'].includes(k))||typeof d.bookingId!=='string'||!uuidPattern.test(d.bookingId)||!['create','revoke'].includes(d.action))fail(400,'invalid_tracking_link',errors.invalid_tracking_link[1]);
      const v=await invoke('receiver_share',{p_booking_id:d.bookingId,p_action:d.action});
      if(d.action==='revoke'){if(v?.revoked!==true)fail(502,'database_response','Unable to revoke receiver link.');json(res,200,{revoked:true});return true;}
      if(typeof v?.token!=='string'||! /^[0-9a-f]{64}$/.test(v.token)||!Number.isFinite(Date.parse(v.expiresAt)))fail(502,'database_response','Unable to create receiver link.');
      json(res,200,{token:v.token,expiresAt:v.expiresAt});return true;
    }
    if(method==='POST'&&route==='/price-preview'){
      if(!['customer','merchant'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      const {pickupId,dropoffId,parcelType,weightKg,stops}=await readJson(req);
      if(![pickupId,dropoffId,parcelType].every(x=>typeof x==='string'&&x.length<=100)||!Number.isFinite(weightKg)||weightKg<0.01||weightKg>25)fail(400,'invalid_parcel',errors.invalid_parcel[1]);
      if(stops!=null&&(!stops||typeof stops!=='object'||Array.isArray(stops)||!['pickup','dropoff'].every(k=>typeof stops[k]?.address==='string'&&stops[k].address.length<=160&&Number.isFinite(stops[k].lng)&&Number.isFinite(stops[k].lat))))fail(400,'invalid_stops',errors.invalid_stops[1]);
      json(res,200,await invoke('price_preview',{p_pickup_id:pickupId,p_dropoff_id:dropoffId,p_parcel_type:parcelType,p_weight_kg:weightKg,p_stops:stops==null?null:{pickup:stops.pickup,dropoff:stops.dropoff}}));return true;
    }
    if(method==='POST'&&route==='/quotes'){
      const {pickupId,dropoffId,parcelType,parcelDetails,stops}=await readJson(req);
      if(![pickupId,dropoffId,parcelType].every(x=>typeof x==='string'&&x.length<=100))fail(400,'invalid_route',errors.invalid_route[1]);
      const {hasPhoto,...details}=validateParcelDetails(parcelDetails);
      const args={p_pickup_id:pickupId,p_dropoff_id:dropoffId,p_parcel_type:parcelType,p_details:details};
      if(stops!==undefined&&stops!==null){
        if(!stops||typeof stops!=='object'||Array.isArray(stops)||!['pickup','dropoff'].every(k=>typeof stops[k]?.address==='string'&&stops[k].address.length<=160&&Number.isFinite(stops[k].lng)&&Number.isFinite(stops[k].lat)))fail(400,'invalid_stops',errors.invalid_stops[1]);
        json(res,201,await invoke('quote_network',{...args,p_stops:{pickup:stops.pickup,dropoff:stops.dropoff}}));return true;
      }
      json(res,201,await invoke('quote_details',args));return true;
    }
    if(method==='POST'&&route==='/bookings'){
      const {quoteId,providerId,recipient}=await readJson(req),key=req.headers['idempotency-key'];
      if(![quoteId,providerId].every(x=>typeof x==='string'&&uuidPattern.test(x))||typeof key!=='string'||! /^[A-Za-z0-9_-]{8,100}$/.test(key))fail(400,'invalid_booking',errors.invalid_booking[1]);
      if(!['customer','merchant'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,201,await invoke('book_recipient',{p_request_id:quoteId,p_provider_id:providerId,p_idempotency_key:key,p_recipient:validateRecipient(recipient)}));return true;
    }
    if(method==='GET'&&route==='/bookings'){
      if(!['customer','merchant'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke('list'));return true;
    }
    if(method==='GET'&&route==='/shipments'){
      if(!['rider','outlet'].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      json(res,200,await invoke('list'));return true;
    }
    if(method==='GET'&&route==='/network'){
      const snapshot=await invoke('network');
      json(res,200,roadRouting?{...snapshot,roadRoutingAvailable:true}:snapshot);return true;
    }
    if(method==='POST'&&route==='/road-route'){
      if(!roadRouting)fail(503,'routing_disabled','Road estimates have not been enabled.');
      const body=await readJson(req);
      if(!body||Object.keys(body).some(k=>!['bookingId','consent'].includes(k))||typeof body.bookingId!=='string'||!uuidPattern.test(body.bookingId)||body.consent!==true)fail(400,'routing_consent','Confirm permission to request an estimate using the declared pickup and delivery pins.');
      // The database checks visibility and atomically reserves a shared quota
      // before any provider contact. A missing migration is fail-closed.
      const pins=await invoke('road_attempt',{p_booking_id:body.bookingId});
      json(res,200,await roadRouting(pins));return true;
    }
    if(method==='POST'&&route==='/network-action'){
      const {action,bookingId=null,data={}}=await readJson(req);
      const roles={
        register_vehicle:['owner'],vehicle_availability:['owner'],vehicle_readiness:['owner'],support_open:Object.keys(DEMO_ROLES).filter(role=>role!=='administrator'),support_update:['administrator'],rider_availability:['rider'],allocate:['carrier'],
        direct_depart:['rider'],partner_handoff:['rider'],hub_receive:['outlet'],hub_release:['outlet'],deliver:['rider'],proof_photo:['customer','merchant','rider','administrator'],
        location:['rider'],stop_location:['rider'],settle:['administrator'],read_notifications:Object.keys(DEMO_ROLES)
      };
      if(typeof action!=='string'||!Object.hasOwn(roles,action)||!data||typeof data!=='object'||Array.isArray(data))fail(400,'invalid_network',errors.invalid_network[1]);
      if(!roles[action].includes(s.role))fail(403,'forbidden',errors.forbidden[1]);
      const global=['register_vehicle','vehicle_availability','vehicle_readiness','rider_availability','read_notifications'].includes(action);
      if(global?bookingId!==null:typeof bookingId!=='string'||!uuidPattern.test(bookingId))fail(400,'invalid_network',errors.invalid_network[1]);
      json(res,200,await invoke('network_action',{p_action:action,p_booking_id:bookingId,p_data:data}));return true;
    }
    if(method==='GET'&&route==='/operations'){
      json(res,200,await invoke('operations'));return true;
    }
    const recipientMatch=route.match(/^\/recipient\/([a-fA-F0-9-]+)$/);
    if(method==='GET'&&recipientMatch){
      if(!['customer','merchant','rider','outlet'].includes(s.role)||!uuidPattern.test(recipientMatch[1]))fail(404,'not_found',errors.not_found[1]);
      json(res,200,await invoke('recipient',{p_booking_id:recipientMatch[1]}));return true;
    }
    const photo=route.match(/^\/parcel-photo\/([a-fA-F0-9-]+)$/);
    if(method==='GET'&&photo){
      if(!uuidPattern.test(photo[1]))fail(404,'not_found',errors.not_found[1]);
      json(res,200,await invoke('parcel_photo',{p_booking_id:photo[1]}));return true;
    }
    const operation=route.match(/^\/operations\/([a-fA-F0-9-]+)\/advance$/);
    if(method==='POST'&&operation){
      const {expectedStep}=await readJson(req);
      if(!uuidPattern.test(operation[1])||![0,1].includes(expectedStep))fail(400,'invalid_operation',errors.invalid_operation[1]);
      json(res,200,await invoke('operation_advance',{p_booking_id:operation[1],p_expected_step:expectedStep}));return true;
    }
    const match=route.match(/^\/shipments\/([a-fA-F0-9-]+)\/advance$/);
    if(method==='POST'&&match){
      const {expectedStatus}=await readJson(req);
      if(!uuidPattern.test(match[1])||!['booked','picked_up','in_transit'].includes(expectedStatus))fail(400,'invalid_status',errors.invalid_status[1]);
      json(res,200,await invoke('advance',{p_booking_id:match[1],p_expected_status:expectedStatus}));return true;
    }
    fail(404,'not_found','Database pilot endpoint not found.');
  };
}
