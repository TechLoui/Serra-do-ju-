import {randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {emptyDraft,patchDraft} from './assistant-domain.mjs';
import {validateBirthDate} from './customers.mjs';
import {validateHolderAddress} from './booking-address.mjs';
import {businessToday,validateStay} from '../public/domain.mjs';
import {validateInstallmentPolicy} from '../public/installments.mjs';
import {groupOffer,publicRoomOffer,validateRoomSelection} from './booking-room-selection.mjs';
import {applyBookingCoupon,normalizeCouponCode} from './booking-coupons.mjs';
import {bookingIdentity} from './booking-identity.mjs';

const hash=v=>createHash('sha256').update(v).digest('hex');
const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
const token=()=>randomBytes(32).toString('base64url');
const valid=v=>typeof v==='string'&&/^[\w-]{43}$/.test(v);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const couponRefused=flow=>flow?.state==='booking_failed'&&flow.lastError==='ARTAX_COUPON_REJECTED'&&!flow.pmsBookingId;
const canReplaceFlow=flow=>!!flow&&!flow.pmsBookingId&&!flow.paymentReceived&&(['quoted','card_declined'].includes(flow.state)||couponRefused(flow));
export function continuationDraft(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>['stage','document','card','cvv'].includes(k)))throw fail('CONTINUATION_INVALID_DRAFT');
 const {stage,...draft}=patchDraft(emptyDraft(),value);return draft;
}
export function createContinuationStore(db,{now=Date.now}={}){
 const ref=id=>db.doc('bookingContinuations/'+id);
 return{
  async create(data){const access=token(),id=hash(access),record={...data,createdAt:now(),expiresAt:now()+30*60000,deleteAt:new Date(now()+30*60000),used:false,revision:0};await ref(id).create(record);return access;},
  async latestFlow(sessionId){if(!/^[a-f0-9-]{36}$/.test(sessionId))return null;const rows=await db.collection('bookingContinuations').where('assistantSessionId','==',sessionId).limit(30).get();return rows.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.flowId).sort((a,b)=>b.createdAt-a.createdAt)[0]||null;},
  async claim(access){if(!valid(access))throw fail('CONTINUATION_EXPIRED',410);const session=token();await db.runTransaction(async tx=>{const r=ref(hash(access)),value=(await tx.get(r)).data();if(!value||value.used||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);tx.set(r,{...value,used:true,sessionHash:hash(session)});});return hash(access)+'.'+session;},
  async get(cookie){const [id,secret,...extra]=(cookie||'').split('.');if(extra.length||!/^[a-f0-9]{64}$/.test(id)||!valid(secret))throw fail('CONTINUATION_SESSION_REQUIRED',401);const value=(await ref(id).get()).data();if(!value||!value.used||value.sessionHash!==hash(secret)||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);return{id,...value};},
  async update(cookie,revision,patch){
   const record=await this.get(cookie);
   return db.runTransaction(async tx=>{
    const r=ref(record.id),value=(await tx.get(r)).data();
    if(value.sessionHash!==record.sessionHash||value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);
    if(value.revision!==revision)throw fail('CONTINUATION_CONFLICT',409);
    if(value.flowId&&patch.flowId===null){
     const previous=db.doc('realBookingFlows/'+value.flowId),flow=(await tx.get(previous)).data();
     if(flow&&!canReplaceFlow(flow))throw fail('BOOKING_ALREADY_REGISTERED',409);
     if(flow?.state==='quoted')tx.set(previous,{...flow,state:'superseded'});
    }
    tx.set(r,{...value,...patch,revision:revision+1});
   });
  },
  async attachFlow(cookie,flowId,revision){const record=await this.get(cookie);return db.runTransaction(async tx=>{const r=ref(record.id),value=(await tx.get(r)).data();if(value.expiresAt<=now())throw fail('CONTINUATION_EXPIRED',410);if(value.flowId)return value.flowId;if(value.revision!==revision)throw fail('CONTINUATION_CONFLICT',409);tx.set(r,{...value,flowId,expiresAt:now()+7200000,deleteAt:new Date(now()+7200000),revision:value.revision+1});return flowId;});},
 };
}
export function createBookingContinuation({store,catalogue,readBilling,realBooking,origin}){
 const base=new URL(origin).origin;
 const canPreviewCard=(offer,stay)=>{
  const ready=realBooking?.readiness();
  return !!ready?.enabled&&!!ready.cardReady&&!!realBooking.allowsCard?.(offer,stay);
 };
 return{
  readiness:()=>realBooking?.readiness()||{enabled:false,pixReady:false,cardReady:false},
  canPreviewCard,
  async create({draft,selection=null,source='motor',assistantSessionId,priceForPayment=false},cookie){
   if(!store)throw fail('CONTINUATION_UNAVAILABLE',503);
   const clean=continuationDraft(draft);
   const validStay=!validateStay(clean,businessToday());
   if(assistantSessionId!==undefined&&!/^[a-f0-9-]{36}$/.test(assistantSessionId))throw fail('CONTINUATION_INVALID_REQUEST');
   if(!selection&&clean.categoryPreference&&validStay){try{const stay=Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,clean[k]])),data=await catalogue.availability(stay),fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bquarto\b/g,'').replace(/[^a-z0-9]+/g,' ').trim(),matches=data.offers.filter(o=>fold(o.name)===fold(clean.categoryPreference));if(matches.length===1)selection={roomTypeId:Number(matches[0].roomTypeId),rateplanId:Number(matches[0].rateplanId)};}catch{}}
   if(!['motor','site','piria','whatsapp','simulation'].includes(source))throw fail('CONTINUATION_INVALID_SOURCE');
   validateRoomSelection(selection,clean);
   if(typeof priceForPayment!=='boolean')throw fail('CONTINUATION_INVALID_DRAFT');
   if(cookie&&realBooking?.get&&source==='motor'&&selection&&validStay){
    let previous;try{previous=await store.get(cookie);}catch{/* Uma sessão vencida não autentica o pedido anterior. */}
    if(previous?.flowId&&previous.document){
     const guest={document:previous.document};
     const expected=bookingIdentity({guest,stay:previous.draft,selection:previous.selection});
     const requested=bookingIdentity({guest,stay:clean,selection});
     if(expected&&requested===expected){
      const flow=await realBooking.get(previous.flowId,previous.id);
      if(flow.pmsBookingId||flow.paymentId||!['quoted','card_declined','booking_failed','superseded'].includes(flow.state))
       return{url:base+'/reserva',resumed:true,paymentMethod:flow.paymentMethod,reservationCreated:!!flow.pmsBookingId,paymentCreated:false};
     }
    }
   }
   priceForPayment=priceForPayment&&source==='motor'&&!!selection&&validStay;
   if(!priceForPayment&&source==='motor'&&selection&&!selection.rooms&&validStay){
    const stay=Object.fromEntries(['arrival','departure','adults','kids','ages'].map(key=>[key,clean[key]]));
    try{
     const preview=await catalogue.availability(stay,{sitePromotions:true,allowCreditPreview:canPreviewCard,
      ...(clean.paymentMethod==='credit'?{paymentMethod:'credit'}:{})});
     const chosen=preview.offers.find(offer=>offer.roomTypeId===selection.roomTypeId&&offer.rateplanId===selection.rateplanId);
     if(chosen?.promotionPaymentMethod){clean.paymentMethod=chosen.promotionPaymentMethod;priceForPayment=true;}
    }catch{/* A próxima etapa pode repetir a consulta ao Artax. */}
   }
   const access=await store.create({draft:clean,selection,source,priceForPayment,document:'',birthDate:'',...(assistantSessionId?{assistantSessionId}:{})});
   return{url:base+'/reserva#continuar='+access,expiresInMinutes:30,paymentMethod:clean.paymentMethod,reservationCreated:false,paymentCreated:false};
  },
  claim:access=>store.claim(access),
  async status(sessionId){const record=await store.latestFlow?.(sessionId);if(!record||!realBooking)return null;const flow=record.flowId?await realBooking.get(record.flowId,record.id):null;return flow?{state:flow.state,pmsBookingId:flow.pmsBookingId,paymentReceived:flow.paymentReceived,amountCents:flow.amountCents,reference:flow.reference}:null;},
  async view(cookie){
   const record=await store.get(cookie),{draft,selection,couponCode='',priceForPayment=false}=record;
   const stay=Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,draft[k]]));
   const flow=record.flowId&&realBooking?await realBooking.get(record.flowId,record.id):null,ready=realBooking?.readiness();
   const refused=couponRefused(flow);
   let availability=null,availabilityError=false,couponError=refused?'ARTAX_COUPON_REJECTED':'';
   if((!flow||refused)&&!validateStay(stay,businessToday())){
    const options={sitePromotions:record.source==='motor',paymentMethod:priceForPayment?draft.paymentMethod:undefined,
     allowCreditPreview:priceForPayment&&selection?canPreviewCard:undefined};
    try{availability=selection?.rooms?await catalogue.availabilityByRoom(stay,selection.rooms,options):await catalogue.availability(stay,options);}
    catch{availabilityError=true;}
   }
   let offer=(!refused&&flow?.offer)||availability?.offers.find(o=>String(o.roomTypeId)===String(selection?.roomTypeId)&&String(o.rateplanId)===String(selection?.rateplanId))||null;
   if(availability&&selection?.rooms?.every(room=>room.roomTypeId!==null)){
    try{offer=publicRoomOffer(groupOffer(selection,availability));}
    catch(e){if(!['BOOKING_NO_AVAILABILITY','BOOKING_INVENTORY_BUSY'].includes(e.code))throw e;}
   }
   if(!flow&&offer&&couponCode){
    try{offer=await applyBookingCoupon({code:couponCode,stay,selection,offer,readCoupons:catalogue.readCoupons});}
    catch(e){couponError=e.code||'BOOKING_COUPON_UNAVAILABLE';}
   }
   return{draft,document:record.document||'',birthDate:record.birthDate||'',holderAddress:record.holderAddress||null,
    selection,couponCode,couponError,priceForPayment,source:record.source,revision:record.revision,expiresAt:record.expiresAt,availability,availabilityError,offer,flow,billing:validateInstallmentPolicy(await readBilling()),cardCollectionEnabled:record.source!=='simulation'&&!!ready?.enabled&&!!ready.cardReady&&(realBooking.allowsCard?.(offer,stay,selection)??true),cardAmexEnabled:!!ready?.amexReady,bookingEnabled:!!ready?.enabled,paymentEnabled:!!ready?.pixReady,maxAmountCents:ready?.maxAmountCents??null,reservationCreated:!!flow?.pmsBookingId};
  },
  async update(cookie,{draft,selection=null,document='',birthDate,holderAddress,couponCode,priceForPayment,revision}){
   const clean=continuationDraft(draft);
   const record=await store.get(cookie);if(record.flowId&&realBooking){const flow=await realBooking.get(record.flowId,record.id);if(!canReplaceFlow(flow))throw fail('BOOKING_ALREADY_REGISTERED',409);}
   if(!Number.isSafeInteger(revision)||revision<0||typeof document!=='string'||document.length>25||!/^[\d.\-/ ]*$/.test(document))throw fail('CONTINUATION_INVALID_DRAFT');
   if(priceForPayment!==undefined&&typeof priceForPayment!=='boolean')throw fail('CONTINUATION_INVALID_DRAFT');
   validateRoomSelection(selection,clean);
   await store.update(cookie,revision,{draft:clean,selection,document:document.trim(),
    birthDate:birthDate===undefined?(record.birthDate||''):validateBirthDate(birthDate),
    holderAddress:holderAddress===undefined?(record.holderAddress||null):validateHolderAddress(holderAddress),
    couponCode:normalizeCouponCode(couponCode===undefined?record.couponCode:couponCode),priceForPayment:priceForPayment??record.priceForPayment??false,flowId:null});return this.view(cookie);
  },
  async quote(cookie,{expectedAmountCents}={}){
   if(!realBooking)throw fail('BOOKING_NOT_ENABLED',503);
   const record=await store.get(cookie);
   if(!record.flowId){
    const flow=await realBooking.quote({
     draft:record.draft,document:record.document,birthDate:record.birthDate||'',holderAddress:record.holderAddress,
     selection:record.selection,owner:record.id,source:record.source,couponCode:record.couponCode,expectedAmountCents,
    });
    await store.attachFlow(cookie,flow.id,record.revision);
   }
   return this.view(cookie);
  },
  async pay(cookie,{acceptedTerms}){if(!realBooking)throw fail('BOOKING_NOT_ENABLED',503);const record=await store.get(cookie);if(!record.flowId)throw fail('BOOKING_QUOTE_REQUIRED',409);let flow=await realBooking.reserve(record.flowId,record.id,{acceptedTerms});if(flow.state==='booking_registered'&&record.draft.paymentMethod==='pix')flow=await realBooking.generatePix(record.flowId,record.id);return this.view(cookie);},
  async cardSession(cookie,installments){
   const record=await store.get(cookie);
   if(!realBooking?.cardSession||!record.flowId)throw fail('BOOKING_QUOTE_REQUIRED',409);
   return realBooking.cardSession(record.flowId,record.id,installments);
  },
  async recordCardDiagnostic(cookie,data){
   const record=await store.get(cookie);
   if(!realBooking?.recordCardDiagnostic||!record.flowId)throw fail('BOOKING_QUOTE_REQUIRED',409);
   await realBooking.recordCardDiagnostic(record.flowId,record.id,data);
  },
  async payCredit(cookie,data){
   const record=await store.get(cookie);
   if(!realBooking?.payCredit||!record.flowId)throw fail('BOOKING_QUOTE_REQUIRED',409);
   await realBooking.payCredit(record.flowId,record.id,data);
   return this.view(cookie);
  },
  async refresh(cookie){const record=await store.get(cookie);if(record.flowId&&realBooking)await realBooking.refresh(record.flowId,record.id);return this.view(cookie);},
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
    const data=await readBody(req,6000);if(Object.keys(data).some(k=>!['draft','selection','priceForPayment'].includes(k)))throw fail('CONTINUATION_INVALID_REQUEST');return json(req,res,201,await continuation.create(data,cookie(req))),true;
   }
   if(path==='/api/booking/continuation/claim'&&req.method==='POST'){
    const data=await readBody(req,1000);if(Object.keys(data).length!==1||!valid(data.token))throw fail('CONTINUATION_INVALID_REQUEST');
    const c=await continuation.claim(data.token);res.setHeader('Set-Cookie',`${name}=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1800${secure?'; Secure':''}`);return json(req,res,200,{ready:true,csrf:csrf(c)}),true;
   }
   const c=cookie(req);
   if(path==='/api/booking/continuation'&&req.method==='GET')return json(req,res,200,{...await continuation.view(c),csrf:csrf(c)}),true;
   if(path==='/api/booking/continuation'&&req.method==='PATCH'){
    if(!same(req.headers['x-booking-csrf'],csrf(c||'')))throw fail('INVALID_CSRF',403);
    const data=await readBody(req,8500);if(Object.keys(data).some(k=>!['draft','selection','document','birthDate','holderAddress','couponCode','priceForPayment','revision'].includes(k)))throw fail('CONTINUATION_INVALID_REQUEST');return json(req,res,200,{...await continuation.update(c,data),csrf:csrf(c)}),true;
   }
   if(['/api/booking/continuation/card-session','/api/booking/continuation/card-pay','/api/booking/continuation/card-diagnostic'].includes(path)&&req.method==='POST'){
    if(!same(req.headers['x-booking-csrf'],csrf(c||'')))throw fail('INVALID_CSRF',403);
    const data=await readBody(req,1600);
    if(path.endsWith('/card-session')){
     if(Object.keys(data).length!==1||!Number.isInteger(data.installments))throw fail('CONTINUATION_INVALID_REQUEST');
     const forwarded=String(req.headers['x-forwarded-for']||'').split(',').at(-1)?.trim();
     const clientIp=String(req.headers['x-serra-card-client-ip']||'').trim();
     const ip=isIP(clientIp)?clientIp:isIP(forwarded||'')?forwarded:req.socket.remoteAddress;
     return json(req,res,200,{...await continuation.cardSession(c,data.installments),ip}),true;
    }
    if(path.endsWith('/card-diagnostic')){
     if(Object.keys(data).length!==3||!['sessionId','gatewayStatus','gatewayCode'].every(key=>Object.hasOwn(data,key)))
      throw fail('CONTINUATION_INVALID_REQUEST');
     await continuation.recordCardDiagnostic(c,data);
     return json(req,res,200,{recorded:true}),true;
    }
    if(Object.keys(data).length!==3||!Object.hasOwn(data,'authorization')||!Object.hasOwn(data,'acceptedTerms')||!Object.hasOwn(data,'sessionId'))
     throw fail('CONTINUATION_INVALID_REQUEST');
    res.setHeader('Set-Cookie',`${name}=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200${secure?'; Secure':''}`);
    return json(req,res,200,{...await continuation.payCredit(c,data),csrf:csrf(c)}),true;
   }
   if(['/api/booking/continuation/quote','/api/booking/continuation/pay','/api/booking/continuation/refresh'].includes(path)&&req.method==='POST'){
    if(!same(req.headers['x-booking-csrf'],csrf(c||'')))throw fail('INVALID_CSRF',403);
    const data=await readBody(req,1000);
    const allowed=path.endsWith('/pay')?['acceptedTerms']:path.endsWith('/quote')?['expectedAmountCents']:[];
    if(Object.keys(data).some(key=>!allowed.includes(key))||
      (Object.hasOwn(data,'expectedAmountCents')&&(!Number.isSafeInteger(data.expectedAmountCents)||data.expectedAmountCents<1)))throw fail('CONTINUATION_INVALID_REQUEST');
    const result=path.endsWith('/quote')?await continuation.quote(c,data):path.endsWith('/pay')?await continuation.pay(c,data):await continuation.refresh(c);
    res.setHeader('Set-Cookie',`${name}=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200${secure?'; Secure':''}`);
    return json(req,res,200,{...result,csrf:csrf(c)}),true;
   }
   throw fail('METHOD_NOT_ALLOWED',405);
  }catch(e){return json(req,res,e.status||503,{error:/^(BOOKING_|ARTAX_|CIELO_|CONTINUATION_|CUSTOMER_BIRTH_DATE_INVALID|ASSISTANT_INVALID_|PIRIA_|INVALID_|METHOD_)/.test(e.code||e.message)?e.code||e.message:'CONTINUATION_UNAVAILABLE'}),true;}
 };
}
