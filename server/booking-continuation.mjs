import {randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {emptyDraft,patchDraft} from './assistant-domain.mjs';
import {validateStay} from '../public/domain.mjs';
import {validateInstallmentPolicy} from '../public/installments.mjs';

const hash=v=>createHash('sha256').update(v).digest('hex');
const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
const token=()=>randomBytes(32).toString('base64url');
const valid=v=>typeof v==='string'&&/^[\w-]{43}$/.test(v);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function continuationDraft(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>['stage','document','card','cvv'].includes(k)))throw fail('CONTINUATION_INVALID_DRAFT');
 const {stage,...draft}=patchDraft(emptyDraft(),value);return draft;
}
export function createContinuationStore(db,{now=Date.now}={}){
 const ref=id=>db.doc('bookingContinuations/'+id);
 return{
  async create(data){const access=token(),id=hash(access),record={...data,expiresAt:now()+30*60000,deleteAt:new Date(now()+30*60000),used:false,revision:0};await ref(id).create(record);return access;},
  async claim(access){if(!valid(access))throw fail('CONTINUATION_EXPIRED',410);const session=token();await db.runTransaction(async tx=>{const r=ref(hash(access)),value=(await tx.get(r)).data();if(!value||value.used||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);tx.set(r,{...value,used:true,sessionHash:hash(session)});});return hash(access)+'.'+session;},
  async get(cookie){const [id,secret,...extra]=(cookie||'').split('.');if(extra.length||!/^[a-f0-9]{64}$/.test(id)||!valid(secret))throw fail('CONTINUATION_SESSION_REQUIRED',401);const value=(await ref(id).get()).data();if(!value||!value.used||value.sessionHash!==hash(secret)||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);return{id,...value};},
  async update(cookie,revision,patch){const record=await this.get(cookie);return db.runTransaction(async tx=>{const r=ref(record.id),value=(await tx.get(r)).data();if(value.sessionHash!==record.sessionHash||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);if(value.revision!==revision)throw fail('CONTINUATION_CONFLICT',409);tx.set(r,{...value,...patch,revision:revision+1});});},
 };
}
export function createBookingContinuation({store,catalogue,readBilling,origin}){
 const base=new URL(origin).origin;
 return{
  async create({draft,selection=null,source='motor'}){
   if(!store)throw fail('CONTINUATION_UNAVAILABLE',503);
   const clean=continuationDraft(draft);
   if(!['motor','site','piria','whatsapp','simulation'].includes(source))throw fail('CONTINUATION_INVALID_SOURCE');
   if(selection!==null&&(!selection||Object.keys(selection).length!==2||!['roomTypeId','rateplanId'].every(k=>Number.isSafeInteger(selection[k])&&selection[k]>0)))throw fail('CONTINUATION_INVALID_SELECTION');
   const access=await store.create({draft:clean,selection,source,document:''});
   return{url:base+'/reserva#continuar='+access,expiresInMinutes:30,paymentMethod:clean.paymentMethod,reservationCreated:false,paymentCreated:false};
  },
  claim:access=>store.claim(access),
  async view(cookie){
   const record=await store.get(cookie),{draft,selection}=record;
   const stay=Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,draft[k]]));
   let availability=null,availabilityError=false;
   if(!validateStay(stay)){try{availability=await catalogue.availability(stay);}catch{availabilityError=true;}}
   const offer=availability?.offers.find(o=>String(o.roomTypeId)===String(selection?.roomTypeId)&&String(o.rateplanId)===String(selection?.rateplanId))||null;
   return{draft,document:record.document||'',selection,source:record.source,revision:record.revision,expiresAt:record.expiresAt,availability,availabilityError,offer,billing:validateInstallmentPolicy(await readBilling()),cardCollectionEnabled:false,bookingEnabled:false,paymentEnabled:false,reservationCreated:false};
  },
  async update(cookie,{draft,selection=null,document='',revision}){
   const clean=continuationDraft(draft);
   if(!Number.isSafeInteger(revision)||revision<0||typeof document!=='string'||document.length>25||!/^[\d.\-/ ]*$/.test(document))throw fail('CONTINUATION_INVALID_DRAFT');
   if(selection!==null&&(!selection||Object.keys(selection).length!==2||!['roomTypeId','rateplanId'].every(k=>Number.isSafeInteger(selection[k])&&selection[k]>0)))throw fail('CONTINUATION_INVALID_SELECTION');
   await store.update(cookie,revision,{draft:clean,selection,document:document.trim()});return this.view(cookie);
  },
 };
}
export function createContinuationRoutes({continuation,env,readBody,checkOrigin}){
 const secure=env.NODE_ENV==='production',name=secure?'__Host-sj_booking':'sj_booking',key=randomBytes(32),windows=new Map();
 const csrf=c=>createHmac('sha256',key).update(c).digest('hex');
 const cookie=req=>(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
 return async(req,res,path,json)=>{
  if(!path.startsWith('/api/booking/continuation')&&path!=='/api/booking/piria-handoff')return false;
  try{
   const at=Date.now();for(const[k,v]of windows)if(v.until<at)windows.delete(k);const ip=req.socket.remoteAddress,w=windows.get(ip)||{count:0,until:at+60000};if(++w.count>40)throw fail('CONTINUATION_RATE_LIMIT',429);windows.set(ip,w);
   if(path==='/api/booking/piria-handoff'){
    if(req.method!=='POST')throw fail('METHOD_NOT_ALLOWED',405);
    const secret=env.PIRIA_ASSISTANT_SECRET;
    if(!secret||!same(req.headers.authorization,'Bearer '+secret))throw fail('PIRIA_UNAUTHORIZED',401);
    const data=await readBody(req,6000);if(Object.keys(data).some(k=>!['draft','source'].includes(k))||!['piria','whatsapp','simulation'].includes(data.source))throw fail('CONTINUATION_INVALID_REQUEST');
    return json(req,res,201,await continuation.create(data)),true;
   }
   if(req.method!=='GET')checkOrigin(req);
   if(path==='/api/booking/continuations'&&req.method==='POST'){
    const data=await readBody(req,6000);if(Object.keys(data).some(k=>!['draft','selection'].includes(k)))throw fail('CONTINUATION_INVALID_REQUEST');return json(req,res,201,await continuation.create(data)),true;
   }
   if(path==='/api/booking/continuation/claim'&&req.method==='POST'){
    const data=await readBody(req,1000);if(Object.keys(data).length!==1||!valid(data.token))throw fail('CONTINUATION_INVALID_REQUEST');
    const c=await continuation.claim(data.token);res.setHeader('Set-Cookie',`${name}=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800${secure?'; Secure':''}`);return json(req,res,200,{ready:true,csrf:csrf(c)}),true;
   }
   const c=cookie(req);
   if(path==='/api/booking/continuation'&&req.method==='GET')return json(req,res,200,{...await continuation.view(c),csrf:csrf(c)}),true;
   if(path==='/api/booking/continuation'&&req.method==='PATCH'){
    if(!same(req.headers['x-booking-csrf'],csrf(c||'')))throw fail('INVALID_CSRF',403);
    const data=await readBody(req,6000);if(Object.keys(data).some(k=>!['draft','selection','document','revision'].includes(k)))throw fail('CONTINUATION_INVALID_REQUEST');return json(req,res,200,{...await continuation.update(c,data),csrf:csrf(c)}),true;
   }
   throw fail('METHOD_NOT_ALLOWED',405);
  }catch(e){return json(req,res,e.status||503,{error:/^(CONTINUATION_|ASSISTANT_INVALID_|PIRIA_|INVALID_|METHOD_)/.test(e.code||e.message)?e.code||e.message:'CONTINUATION_UNAVAILABLE'}),true;}
 };
}
