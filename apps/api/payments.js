import {createHmac,timingSafeEqual} from 'node:crypto';
import {DomainError} from '../../packages/core/logistics.js';
const fail=(status=503)=>{throw new DomainError(status,'payment_unavailable','Payment service could not verify this operation. No payment status has been assumed.');};
const ref=/^nearby-[0-9a-f-]{36}$/;
const payoutRef=/^nearby-payout-[0-9a-f-]{36}$/;
const checkout=/^https:\/\/checkout\.paystack\.com\/[A-Za-z0-9_-]+$/;
const exact=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function verifyPaymentSignature(raw,headers,secret,signingSecret,now=Date.now()){
 if(signingSecret){
  const parts=(headers.get('paystack-signature')||'').split(',').map(x=>x.trim());
  const stamp=parts.find(x=>x.startsWith('t='))?.slice(2);
  if(!/^\d{10}$/.test(stamp||'')||Math.abs(now/1000-Number(stamp))>300)return false;
  const digest=createHmac('sha512',signingSecret).update(stamp+'.').update(raw).digest('hex');
  return parts.filter(x=>x.startsWith('v1=')).some(x=>/^v1=whk_[^:]+:[a-f0-9]{128}$/.test(x)&&exact(x.split(':')[1],digest));
 }
 return exact(headers.get('x-paystack-signature'),createHmac('sha512',secret).update(raw).digest('hex'));
}
export function createPaymentService(env,fetcher=globalThis.fetch,now=Date.now){
 const mode=env.NEARBY_PAYMENT_MODE,key=env.PAYSTACK_SECRET_KEY,service=env.SUPABASE_PAYMENT_SERVICE_ROLE_KEY,url=env.SUPABASE_URL;
 let role;
 try{role=JSON.parse(Buffer.from(service.split('.')[1],'base64url')).role;}catch{}
 if(env.NEARBY_PAYMENT_ENABLE!=='true'||!['test','live'].includes(mode)||typeof key!=='string'||!key.startsWith('sk_'+mode+'_')||role!=='service_role'||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url||'')||(mode==='live'&&env.NEARBY_PAYMENT_LIVE_APPROVED!=='true'))return null;
 async function call(endpoint,body,isDb=false){
  const base=isDb?url.replace(/\/$/,'')+'/rest/v1/rpc/':'https://api.paystack.co';
  let r,data;
  try{r=await fetcher(base+endpoint,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+(isDb?service:key),...(isDb?{apikey:service}:{}),'Content-Type':'application/json',Accept:'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});data=await r.json();}catch{return fail();}
  if(!r.ok)return fail();
  if(isDb)return data;
  if(data?.status!==true||!data.data)return fail();
  return data.data;
 }
 const db=(name,body)=>call('nearby_payment_'+name,body,true);
 async function verify(reference){
  if(!ref.test(reference))return fail(400);
  const d=await call('/transaction/verify/'+encodeURIComponent(reference));
  if(d.reference!==reference||d.domain!==mode||d.currency!=='NGN'||!Number.isSafeInteger(d.amount)||d.amount<=0)return fail();
  if(d.status!=='success')return {paid:false,mode};
  if(!Number.isSafeInteger(d.id)||!Number.isSafeInteger(d.fees))return fail();
  return db('confirm',{p_reference:reference,p_provider_id:String(d.id),p_amount:d.amount,p_currency:d.currency,p_mode:mode,p_fee:d.fees});
 }
 async function transferVerify(reference){
  const d=await call('/transfer/verify/'+encodeURIComponent(reference));
  if(d.reference!==reference||d.domain!==mode||d.currency!=='NGN'||!Number.isSafeInteger(d.id)||!Number.isSafeInteger(d.amount)||typeof d.recipient?.recipient_code!=='string')return fail();
  const state=({success:'success',failed:'failed',reversed:'reversed',pending:'submitted',processing:'submitted',queued:'submitted',otp:'review',received:'submitted'})[d.status];
  if(!state)return fail();
  return db('transfer_result',{p_reference:reference,p_provider_id:String(d.id),p_amount:d.amount,p_recipient:d.recipient.recipient_code,p_mode:mode,p_state:state});
 }
 return {
  async start(p,role){
   if(p?.mode!==mode||!ref.test(p.reference)||!Number.isSafeInteger(p.amountMinor)||p.amountMinor<=0||p.currency!=='NGN'||typeof p.email!=='string')return fail();
   if(p.paid)return {paid:true,mode};
   if(p.authorizationUrl){if(!checkout.test(p.authorizationUrl))return fail();return {authorizationUrl:p.authorizationUrl,paid:false,mode};}
   const d=await call('/transaction/initialize',{email:p.email,amount:p.amountMinor,currency:'NGN',reference:p.reference,callback_url:env.NEARBY_HOSTED_ORIGIN+'/portal/'+(role==='merchant'?'merchant':'customer')+'/dashboard'});
   if(d.reference!==p.reference||!checkout.test(d.authorization_url))return fail();
   return {...await db('checkout',{p_reference:p.reference,p_url:d.authorization_url}),mode};
  },
  async verify(p){if(p?.mode!==mode)return fail();return verify(p.reference);},
  async webhook(raw,headers){
   if(!verifyPaymentSignature(raw,headers,key,env.PAYSTACK_WEBHOOK_SECRET,now()))return fail(403);
   let e;try{e=JSON.parse(raw.toString('utf8'));}catch{return fail(400);}
   const r=e?.data?.reference;
   if(e.event==='charge.success'&&ref.test(r||'')){const v=await verify(r);if(!v.paid)return fail();}
   else if(['transfer.success','transfer.failed','transfer.reversed'].includes(e.event)&&payoutRef.test(r||''))await transferVerify(r);
   return {accepted:true};
  },
  async runWorker(auth){
   if(!env.NEARBY_SETTLEMENT_WORKER_SECRET||env.NEARBY_SETTLEMENT_WORKER_SECRET.length<32||!exact(auth,'Bearer '+env.NEARBY_SETTLEMENT_WORKER_SECRET))return fail(403);
   if(env.NEARBY_PAYOUT_ENABLE!=='true')return fail();
   const p=await db('claim',{p_mode:mode});
   if(!p)return {processed:false};
   if(!payoutRef.test(p.reference)||!Number.isSafeInteger(p.amountMinor)||p.amountMinor<=0||!/^RCP_[A-Za-z0-9_]+$/.test(p.recipient))return fail();
   if(p.initialize)await call('/transfer',{source:'balance',amount:p.amountMinor,recipient:p.recipient,reference:p.reference,reason:'Nearby verified delivery'});
   return {processed:true,...await transferVerify(p.reference)};
  }
 };
}
