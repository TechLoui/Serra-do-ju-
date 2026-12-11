import {createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {validateStay} from '../public/domain.mjs';

const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
export const signPiriaValue=(secret,context,value)=>createHmac('sha256',secret).update(context+'|'+value).digest('base64url');
export function verifyPiriaTicket(ticket,secret,now=Date.now()){
 if(typeof ticket!=='string'||ticket.length>1500)throw fail('PIRIA_TICKET_INVALID',403);
 const [encoded,signature,...extra]=ticket.split('.');if(extra.length||!encoded||!same(signature,signPiriaValue(secret,'ticket',encoded)))throw fail('PIRIA_TICKET_INVALID',403);
 let value;try{value=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));}catch{throw fail('PIRIA_TICKET_INVALID',403);}
 if(!value||Object.keys(value).some(k=>!['v','nonce','aud','stay','issuedAt','expiresAt'].includes(k))||value.v!==1||value.aud!=='serra-piria'||!uuid(value.nonce)||!Number.isSafeInteger(value.issuedAt)||!Number.isSafeInteger(value.expiresAt)||value.issuedAt>now+5000||value.expiresAt<=now||value.expiresAt-value.issuedAt>300000||value.expiresAt<=value.issuedAt)throw fail('PIRIA_TICKET_EXPIRED',403);
 const stay=value.stay,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 if(!stay||Object.keys(stay).length!==5||Object.keys(stay).some(k=>!['arrival','departure','adults','kids','ages'].includes(k))||validateStay(stay,today)||stay.adults!==1||stay.kids!==0||!Array.isArray(stay.ages)||stay.ages.length)throw fail('CHECKOUT_TEST_PARTY');
 return value;
}
export function createPiriaTicketStore(db,{now=Date.now}={}){
 const ref=nonce=>{if(!uuid(nonce))throw fail('PIRIA_SESSION_INVALID',403);return db.doc('piriaCheckoutTickets/'+nonce);};
 return{
  async claim(value,ticketHash){return db.runTransaction(async tx=>{const r=ref(value.nonce),previous=(await tx.get(r)).data();if(previous){if(previous.ticketHash!==ticketHash||previous.until<=now())throw fail('PIRIA_SESSION_EXPIRED',403);return{run:false,value:previous};}const record={owner:'piria-'+value.nonce,ticketHash,stay:value.stay,state:'creating',createdAt:now(),until:now()+30*60000};tx.create(r,record);return{run:true,value:record};});},
  async finish(nonce,flowId){await ref(nonce).update({state:'ready',flowId,updatedAt:now()});},
  async get(nonce){const value=(await ref(nonce).get()).data();if(!value||value.until<=now()||value.state!=='ready')throw fail('PIRIA_SESSION_EXPIRED',403);return value;},
 };
}
export function createPiriaCheckoutRoutes({checkout,store,env=process.env,readBody,now=Date.now}){
 const secret=env.PIRIA_CHECKOUT_SECRET,secure=env.NODE_ENV==='production',cookieName=secure?'__Host-sj_piria_checkout':'sj_piria_checkout';
 const enabled=()=>{if(env.PIRIA_CHECKOUT_ENABLED!=='true'||typeof secret!=='string'||!/^[A-Za-z0-9_-]{48,128}$/.test(secret)||!checkout||!store)throw fail('PIRIA_CHECKOUT_DISABLED',503);};
 const cookieValue=nonce=>nonce+'.'+signPiriaValue(secret,'cookie',nonce);
 const csrf=nonce=>signPiriaValue(secret,'csrf',nonce);
 const origin=req=>{if(!env.APP_ORIGIN||req.headers.origin!==env.APP_ORIGIN||req.headers['sec-fetch-site']==='cross-site')throw fail('INVALID_ORIGIN',403);};
 const cookie=req=>{const value=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);const[nonce,signature,...extra]=(value||'').split('.');if(extra.length||!uuid(nonce)||!same(signature,signPiriaValue(secret,'cookie',nonce)))throw fail('PIRIA_SESSION_REQUIRED',401);return nonce;};
 const windows=new Map();
 const limit=(key,max)=>{const at=now();for(const[k,v]of windows)if(v.until<=at)windows.delete(k);const window=windows.get(key)||{count:0,until:at+60000};if(++window.count>max)throw fail('PIRIA_CHECKOUT_RATE_LIMIT',429);windows.set(key,window);};
 return async(req,res,pathname,json)=>{
  if(!pathname.startsWith('/api/piria-checkout'))return false;
  try{
   enabled();res.setHeader('Referrer-Policy','no-referrer');
   const path=pathname.slice('/api/piria-checkout'.length);
   if(path==='/readiness'&&req.method==='GET'){
    if(!same(req.headers.authorization,'Bearer '+secret))throw fail('PIRIA_UNAUTHORIZED',401);limit('readiness',15);
    return json(req,res,200,await checkout.readiness()),true;
   }
   if(path==='/availability'&&req.method==='POST'){
    if(!same(req.headers.authorization,'Bearer '+secret))throw fail('PIRIA_UNAUTHORIZED',401);limit('availability',30);
    const body=await readBody(req,2000);if(Object.keys(body).some(k=>k!=='stay'))throw fail('CHECKOUT_INVALID_REQUEST');
    return json(req,res,200,await checkout.preview(body.stay)),true;
   }
   if(path==='/start'&&req.method==='POST'){
    origin(req);limit('start:'+req.socket.remoteAddress,8);const body=await readBody(req,2000);if(Object.keys(body).some(k=>k!=='ticket'))throw fail('CHECKOUT_INVALID_REQUEST');
    const value=verifyPiriaTicket(body.ticket,secret,now()),claim=await store.claim(value,digest(body.ticket));let record=claim.value;
    if(claim.run){const flow=await checkout.quote(value.stay,{uid:record.owner});await store.finish(value.nonce,flow.id);record={...record,flowId:flow.id,state:'ready'};}
    if(record.state!=='ready')throw fail('PIRIA_CHECKOUT_START_PENDING',409);
    res.setHeader('Set-Cookie',`${cookieName}=${cookieValue(value.nonce)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800${secure?'; Secure':''}`);
    return json(req,res,200,{id:record.flowId,csrf:csrf(value.nonce)}),true;
   }
   const nonce=cookie(req),session=await store.get(nonce),user={uid:session.owner};limit('session:'+nonce,30);
   if(req.method!=='GET'){origin(req);if(!same(req.headers['x-csrf-token'],csrf(nonce)))throw fail('INVALID_CSRF',403);}
   if(path==='/session'&&req.method==='GET')return json(req,res,200,{csrf:csrf(nonce),flowId:session.flowId}),true;
   if(!path&&req.method==='GET')return json(req,res,200,await checkout.config()),true;
   const parts=path.split('/').filter(Boolean);
   if(parts[0]!=='flow'||parts[1]!==session.flowId)throw fail('CHECKOUT_NOT_FOUND',404);
   if(parts.length===2&&req.method==='GET')return json(req,res,200,await checkout.get(session.flowId,user)),true;
   if(parts.length===3&&req.method==='POST'){
    const body=await readBody(req,4000);
    if(parts[2]==='reserve'){if(Object.keys(body).some(k=>k!=='guest'))throw fail('CHECKOUT_INVALID_REQUEST');return json(req,res,200,await checkout.reserve(session.flowId,body.guest,user)),true;}
    if(parts[2]==='pix'){if(Object.keys(body).length)throw fail('CHECKOUT_INVALID_REQUEST');return json(req,res,200,await checkout.generatePix(session.flowId,user)),true;}
   }
   throw fail('NOT_FOUND',404);
  }catch(error){return json(req,res,error.status||503,{error:/^(?:PIRIA_|CHECKOUT_|ARTAX_|CIELO_|INVALID_|NOT_FOUND)/.test(error.code||error.message)?error.code||error.message:'CHECKOUT_UNAVAILABLE'}),true;}
 };
}
