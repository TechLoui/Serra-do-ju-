import {randomUUID,randomBytes} from 'node:crypto';
import QRCode from 'qrcode';
import {validCPF} from './pix-client.mjs';
import {decimalCents} from './checkout-test.mjs';
import {validateBirthDate} from './customers.mjs';
import {validateHolderAddress} from './booking-address.mjs';
import {businessToday,validateStay,addDays} from '../public/domain.mjs';
import {groupOffer,publicRoomOffer,validateRoomSelection} from './booking-room-selection.mjs';
import {createBookingSettlement} from './booking-settlement.mjs';
import {promotionCategoryPrices} from './site-promotions.mjs';
import {applyBookingCoupon,normalizeCouponCode} from './booking-coupons.mjs';
import {installmentPlan} from '../public/installments.mjs';
import {validateCardAuthorization} from './cielo-client.mjs';
import {bookingIdentity,safelyUnregistered} from './booking-identity.mjs';
const fail=(code,status=409)=>Object.assign(Error(code),{code,status});
const fold=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const roomUnits = offer => offer.units || [{roomTypeId:offer.roomTypeId,quantity:1,availableUnits:offer.availableUnits,allowedUnits:offer.allowedUnits}];
export function createRealBookingStore(db,{now=Date.now}={}){
 const ref=id=>{if(!uuid(id))throw fail('BOOKING_NOT_FOUND',404);return db.doc('realBookingFlows/'+id);};
 const owned=(r,owner)=>{if(!r||r.owner!==owner)throw fail('BOOKING_NOT_FOUND',404);return r;};
 const project=(tx,flow)=>{
  if(!flow.pmsBookingId&&!flow.paymentId&&flow.state!=='card_review')return;
  const row={id:flow.reference,guestName:flow.guest.name,guestEmail:flow.guest.email,guestPhone:flow.guest.phone,
   category:flow.offer.name,arrival:flow.stay.arrival,departure:flow.stay.departure,adults:flow.stay.adults,kids:flow.stay.kids,
   amountCents:flow.offer.amountCents,method:flow.method,source:flow.source,pmsId:flow.pmsBookingId||null,paymentId:flow.paymentId||null,
   createdAt:new Date(flow.createdAt).toISOString(),updatedAt:new Date(now()).toISOString(),
   syncState:flow.pmsSettlementError||(flow.pmsPaymentRecorded?'artax_payment_recorded':flow.paymentReceived?'awaiting_pms':flow.state)};
  if(flow.pmsBookingId)tx.set(db.doc('bookings/'+flow.reference),{...row,state:flow.reservationConfirmed?'confirmed':'pending',registrationState:flow.reservationConfirmed?'confirmed':'registered'});
  if(flow.paymentId||flow.state==='card_review')tx.set(db.doc('payments/'+flow.reference),{
   ...row,amountCents:flow.paymentAmountCents??row.amountCents,
   state:flow.paymentReceived?'paid':flow.state==='card_declined'?'payment_failed':'payment_pending',
  });
 };
 return{
  async create(value,owner){const id=value.id||randomUUID(),record={...value,id,owner,bookingKey:bookingIdentity(value),reference:'SJREAL'+randomBytes(9).toString('hex').toUpperCase(),state:'quoted',createdAt:now(),updatedAt:now()};await ref(id).create(record);return record;},
  async get(id,owner){return owned((await ref(id).get()).data(),owner);},
  async holderAddressForReservation(bookingId) {
   if(!Number.isSafeInteger(bookingId)||bookingId<1)return null;
   const rows=await db.collection('realBookingFlows').where('pmsBookingId','==',bookingId).limit(2).get();
   const flow=rows.docs.length===1?rows.docs[0].data():null;
   return flow?.pmsVerified&&flow.pmsBookingId===bookingId?flow.holderAddress||null:null;
  },
  async getForPayment(payment) {
   if (!uuid(payment.quoteId)) return null;
   const flow = (await ref(payment.quoteId).get()).data();
   return flow?.pmsVerified && flow.paymentId === payment.paymentId && flow.reference === payment.reference &&
    flow.pmsBookingId === payment.pmsId && (flow.paymentAmountCents ?? flow.offer.amountCents) === payment.paymentAmountCents ? flow : null;
  },
  async claimSettlement(id, owner) {
   return db.runTransaction(async tx => {
    const record = ref(id), flow = owned((await tx.get(record)).data(), owner);
    if (flow.pmsSettlementAttemptedAt || flow.pmsPaymentRecorded) return false;
    tx.set(record, { ...flow, pmsSettlementAttemptedAt: now() });
    return true;
   });
  },
  async markSettlementError(id, owner, code) {
   return db.runTransaction(async tx => {
    const record = ref(id), flow = owned((await tx.get(record)).data(), owner);
    if (flow.pmsPaymentRecorded && flow.inventoryReserved) return;
    const updated = {...flow, paymentReceived:true, observedStatus:2, pmsSettlementError:code, updatedAt:now()};
    tx.set(record, updated);
    project(tx, updated);
   });
  },
  async claim(id,owner,from,next,patch={},sessionId){
   return db.runTransaction(async tx=>{
    const r=ref(id),current=owned((await tx.get(r)).data(),owner);
    if(!from.includes(current.state))return{run:false,flow:current};
    if(current.state==='quoted'&&current.expiresAt<=now())throw fail('BOOKING_QUOTE_EXPIRED');
    if(sessionId && (current.cardSession?.id !== sessionId || current.cardSession.expiresAt <= now()))
     throw fail('BOOKING_CARD_SESSION_EXPIRED');
    const flow={...current,...patch,state:next,updatedAt:now()}, guards=[];
    let duplicateRef;
    if(next==='booking_creating'||next==='card_authorizing'){
     const key=current.bookingKey||bookingIdentity(current);
     if(key){
      duplicateRef=db.doc('realBookingIdentities/'+key);
      const existing=(await tx.get(duplicateRef)).data();
      if(existing?.flowId&&existing.flowId!==id){
       const previous=(await tx.get(ref(existing.flowId))).data();
       if(!safelyUnregistered(previous))throw fail('BOOKING_DUPLICATE_ACTIVE');
      }
      flow.bookingKey=key;
     }
     for(const unit of roomUnits(flow.offer)){
      for(let day=flow.stay.arrival;day<flow.stay.departure;day=addDays(day,1)){
       const guard=db.doc('realBookingGuards/'+unit.roomTypeId+'_'+day);
       const old=(await tx.get(guard)).data();
       const holders=(old?.holders||[]).filter(holder=>holder.until>now()&&holder.id!==id);
       const held=holders.reduce((quantity,holder)=>quantity+(holder.quantity??1),0);
       if(held+unit.quantity>unit.availableUnits)throw fail('BOOKING_INVENTORY_BUSY');
       guards.push({guard,holders:[...holders,{id,quantity:unit.quantity,until:now()+300000}]});
      }
     }
    }
    if(duplicateRef)tx.set(duplicateRef,{flowId:id,updatedAt:now()});
    for(const {guard,holders} of guards)tx.set(guard,{holders});
    tx.set(r,flow);
    return{run:true,flow};
   });
  },
  async update(id,owner,patch){return db.runTransaction(async tx=>{const r=ref(id),current=owned((await tx.get(r)).data(),owner),flow={...current,...patch,updatedAt:now()};tx.set(r,flow);project(tx,flow);return flow;});},
  async release(id, owner, changes) {
   return db.runTransaction(async tx => {
    const record = ref(id), flow = owned((await tx.get(record)).data(), owner);
    const guards = [];
    for (const unit of roomUnits(flow.offer)) {
     for (let day = flow.stay.arrival; day < flow.stay.departure; day = addDays(day, 1)) {
      const guard = db.doc('realBookingGuards/' + unit.roomTypeId + '_' + day);
      const existing = (await tx.get(guard)).data();
      if (existing) guards.push({ guard, holders: existing.holders.filter(holder => holder.id !== id) });
     }
    }
    const rejected = { ...flow, ...changes, updatedAt: now() };
    const key=flow.bookingKey||bookingIdentity(flow);
    let duplicateRef,releaseDuplicate=false;
    if(key&&safelyUnregistered(rejected)){
     duplicateRef=db.doc('realBookingIdentities/'+key);
     releaseDuplicate=(await tx.get(duplicateRef)).data()?.flowId===id;
    }
    for (const { guard, holders } of guards) tx.set(guard, { holders });
    if(releaseDuplicate)tx.set(duplicateRef,{flowId:null,updatedAt:now()});
    tx.set(record, rejected);
    project(tx, rejected);
    return rejected;
   });
  },
  async rejectCoupon(id, owner) {
   return this.release(id, owner, { state: 'booking_failed', lastError: 'ARTAX_COUPON_REJECTED' });
  },
 };
}
export function createRealBooking({store,payments,customers,catalogue,bookings,pix,cielo,readBilling,env=process.env,now=Date.now}){
 const maximum=Number(env.BOOKING_REAL_MAX_AMOUNT_CENTS||0);
 const confirmCardOnCreate=env.ARTAX_CARD_CREATE_CONFIRMED==='true';
 const enabled=()=>{if(env.BOOKING_REAL_ENABLED!=='true'||!store||!payments)throw fail('BOOKING_NOT_ENABLED',503);};
 const stayOf=d=>Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,d[k]]));
 function guestOf(d,document){const value={name:[d.first_name,d.last_name].filter(Boolean).join(' ').trim(),email:d.email,phone:d.phone.replace(/\D/g,''),document:String(document||'').replace(/\D/g,'')};if(value.name.length<4||value.name.length>140||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)||!/^\d{8,15}$/.test(value.phone)||!validCPF(value.document))throw fail('BOOKING_GUEST_INCOMPLETE',400);return value;}
 async function fresh(stay,selection,source,paymentMethod,couponCode){
  const options={fresh:true,sitePromotions:source==='motor',paymentMethod};
  let offer;
  if(selection?.rooms){
   validateRoomSelection(selection,stay);
   if(selection.rooms.some(room=>room.roomTypeId===null))throw fail('BOOKING_ROOMS_INCOMPLETE',400);
   offer=groupOffer(selection,await catalogue.availabilityByRoom(stay,selection.rooms,options));
  }else{
   const data=await catalogue.availability(stay,options);
   offer=data.offers.find(item=>Number(item.roomTypeId)===selection?.roomTypeId&&Number(item.rateplanId)===selection?.rateplanId);
   if(!offer)throw fail('BOOKING_NO_AVAILABILITY');
   const category=data.categories.find(item=>item.id===offer.categoryId);
   if(!category?.units.length)throw fail('BOOKING_INVALID_CATEGORY');
   offer={...offer,allowedUnits:category.units.map(unit=>String(unit.id)),
    inventoryBefore:offer.inventoryBefore??Math.max(...data.offers.filter(item=>item.categoryId===offer.categoryId).map(item=>item.availableUnits))};
  }
  offer=await applyBookingCoupon({code:couponCode,stay,selection,offer,readCoupons:catalogue.readCoupons,fresh:true});
  if(!Number.isSafeInteger(offer.amountCents)||!Number.isSafeInteger(maximum)||maximum<0||(maximum>0&&offer.amountCents>maximum))throw fail('BOOKING_AMOUNT_LIMIT');
  return offer;
 }
 function verify(detail,flow,{allowRecordedPayment=false}={}){
  const actual=Array.isArray(detail.rooms)?detail.rooms.map(room=>String(room.unit_id)):[];
  const expected=roomUnits(flow.offer);
  const correctUnits=actual.length===expected.reduce((count,unit)=>count+unit.quantity,0)&&
   new Set(actual).size===actual.length&&
   expected.every(unit=>actual.filter(id=>unit.allowedUnits.includes(id)).length===unit.quantity);
  if(detail.booking_id!==flow.pmsBookingId||detail.checkin?.slice(0,10)!==flow.stay.arrival||detail.checkout?.slice(0,10)!==flow.stay.departure||decimalCents(detail.total_reservation)!==flow.offer.amountCents||!(decimalCents(detail.total_paid)===0||allowRecordedPayment&&decimalCents(detail.total_paid)===flow.offer.amountCents)||fold(detail.holder_guest?.name)!==fold(flow.guest.name)||!String(detail.comment||'').includes(flow.reference)||!correctUnits)throw fail('ARTAX_BOOKING_MISMATCH');
 }
 const settlement = store && payments && bookings.addPayment && bookings.paymentMethods
  ? createBookingSettlement({ store, payments, bookings, catalogue, verify, env }) : null;
 const cardReady = Boolean(env.BOOKING_CARD_ENABLED === 'true' && settlement && cielo?.authorizeCredit &&
  ['CIELO_MERCHANT_ID','CIELO_MERCHANT_KEY','CIELO_SOP_CLIENT_ID','CIELO_SOP_CLIENT_SECRET',
   'CIELO_3DS_CLIENT_ID','CIELO_3DS_CLIENT_SECRET','CIELO_ESTABLISHMENT_CODE','CIELO_MERCHANT_NAME','CIELO_MCC'].every(k=>env[k]?.trim()));
 const amexEstablishmentCode=/^\d{10}$/.test(env.CIELO_AMEX_ESTABLISHMENT_CODE||'')?env.CIELO_AMEX_ESTABLISHMENT_CODE:null;
 function allowsCard(offer,stay,selection) {
  if(!cardReady || !offer) return false;
  const test = env.BOOKING_CARD_TEST_STAY;
  if(!test) return true;
  const [arrival,departure,roomTypeId,cents] = test.split(',');
  const units=offer.units??selection?.rooms?.map(room=>({roomTypeId:room.roomTypeId,quantity:1}))??roomUnits(offer);
  return stay.arrival===arrival && stay.departure===departure && offer.amountCents===Number(cents) &&
   units.length===1 && units.every(room=>room.quantity===1&&String(room.roomTypeId)===roomTypeId);
 }
 async function currentOffer(flow) {
  const offer=await fresh(flow.stay,flow.selection,flow.source,flow.method,flow.offer.couponCode);
  if(offer.cancellationPolicy!==flow.offer.cancellationPolicy||offer.prepaymentPolicy!==flow.offer.prepaymentPolicy||
     (offer.additionalTerms||'')!==(flow.offer.additionalTerms||'')||(offer.termsRevision||0)!==(flow.offer.termsRevision||0))
   throw fail('BOOKING_TERMS_CHANGED');
  if(offer.amountCents!==flow.offer.amountCents||JSON.stringify(offer.rooms||null)!==JSON.stringify(flow.offer.rooms||null))
   throw fail('BOOKING_PRICE_CHANGED');
  return offer;
 }
 async function register(flow, {confirmed=false}={}) {
  const {couponCode}=flow.offer;
  const pmsBookingId=await bookings.create({
   stay:flow.stay,selection:flow.selection,guest:flow.guest,reference:flow.reference,
   ...(couponCode?{couponCode}:{categoryPrices:promotionCategoryPrices(flow.offer)}),
   ...(confirmed?{confirmed:true}:{}),
   comment:'Reserva online Serra do Juá. Referência '+flow.reference,
  });
  const registered=await store.update(flow.id,flow.owner,{pmsBookingId,state:'booking_verifying'});
  await payments.update(flow.reference,{pmsId:pmsBookingId});
  const detail=await bookings.detail(pmsBookingId);
  verify(detail,registered);
  const pmsStatus=Number(detail.status);
  if(confirmed&&pmsStatus!==2)throw fail('ARTAX_BOOKING_NOT_CONFIRMED');
  if(flow.method==='credit'&&![1,2].includes(pmsStatus))throw fail('ARTAX_BOOKING_NOT_ACTIVE');
  return store.update(flow.id,flow.owner,{state:'booking_registered',pmsVerified:true,...(Number.isInteger(pmsStatus)?{pmsStatus}:{})});
 }
 async function observe(flow) {
  const payment=await cielo.query(flow.paymentId);
  if(payment.reference!==flow.reference||payment.amountCents!==(flow.paymentAmountCents ?? flow.offer.amountCents)||payment.currency!=='BRL')
   throw fail('BOOKING_PAYMENT_MISMATCH');
  const observation=await payments.observePayment(payment);
  if(observation.syncState==='awaiting_pms') {
   try{await settlement?.synchronize(payment.id);}catch{/* O webhook pode consultar a confirmação novamente. */}
  }
  return payment;
 }
 async function rememberGuest(flow) {
   if (!customers || !flow.pmsVerified || flow.customerSaved || flow.source === 'simulation') return;
   const {name, email, phone} = flow.guest;
   try {
     await customers.capture({name, email, phone, birthDate:flow.birthDate || ''}, [flow.pmsBookingId]);
     await store.update(flow.id, flow.owner, {customerSaved:true});
   } catch {
     // A consulta seguinte repete o cadastro sem duplicar a reserva ou a cobrança.
   }
 }
 async function view(flow){await rememberGuest(flow);const payment=flow.paymentId?await payments.findPayment(flow.paymentId):null;const total=flow.paymentAmountCents??flow.offer.amountCents;const received=payment?.gatewayStatus===2&&payment?.paymentAmountCents===total&&payment?.syncState!=='manual_review';if(payment&&payment.gatewayStatus!==undefined&&(flow.observedStatus!==payment.gatewayStatus||flow.paymentReceived!==received))await store.update(flow.id,flow.owner,{observedStatus:payment.gatewayStatus,paymentReceived:received});const pixExpired=!received&&Number.isFinite(flow.pixExpiresAt)&&flow.pixExpiresAt<=now();return{id:flow.id,state:flow.state,reference:flow.reference,stay:flow.stay,offer:publicRoomOffer(flow.offer),pmsBookingId:flow.pmsBookingId||null,amountCents:flow.offer.amountCents,paymentAmountCents:total,paymentId:flow.paymentId||null,paymentMethod:flow.method,gatewayStatus:payment?.gatewayStatus??null,paymentReceived:received,reservationConfirmed:flow.reservationConfirmed===true,pmsPaymentRecorded:flow.pmsPaymentRecorded===true,inventoryReserved:flow.inventoryReserved===true,observedAt:payment?.observedAt??null,pixExpired,pix:pixExpired?null:flow.pix||null,qrImage:flow.pix&&!pixExpired?await QRCode.toDataURL(flow.pix,{width:360,margin:2}):null,pixExpiresAt:flow.pixExpiresAt||null,lastError:flow.lastError||null};}
 return{
  readiness(){return{enabled:env.BOOKING_REAL_ENABLED==='true'&&!!store&&!!payments,pixReady:!!env.CIELO_MERCHANT_ID&&!!env.CIELO_MERCHANT_KEY,maxAmountCents:maximum||null,cardReady,amexReady:!!amexEstablishmentCode};},
  allowsCard,
  async quote({draft,selection,document,birthDate='',holderAddress,owner,source='site',expectedAmountCents,couponCode}){
   enabled();
   const stay=stayOf(draft);
   if(validateStay(stay,businessToday(new Date(now()))))throw fail('BOOKING_INVALID_STAY',400);
   const guest=guestOf(draft,document),birthDateValue=validateBirthDate(birthDate),address=validateHolderAddress(holderAddress);
   const offer=await fresh(stay,selection,source,draft.paymentMethod,normalizeCouponCode(couponCode));
   if(expectedAmountCents!==undefined&&expectedAmountCents!==offer.amountCents)throw fail('BOOKING_PRICE_CHANGED');
   const billing=await readBilling();
   const q=await payments.createQuote({totalCents:offer.amountCents,depositCents:offer.amountCents,currency:'BRL',expiresAt:now()+300000,stay,category:selection,billingPolicy:billing});
   return view(await store.create({id:q.id,stay,selection,offer,guest,birthDate:birthDateValue,
    ...(address?{holderAddress:address}:{}),expiresAt:q.expiresAt,billing,method:draft.paymentMethod,source},owner));
  },
  syncPaidPayment: paymentId => settlement?.synchronize(paymentId),
  async get(id,owner){enabled();return view(await store.get(id,owner));},
  async cardSession(id, owner, installments) {
   enabled();
   const flow=await store.get(id,owner);
   if(flow.method!=='credit'||flow.source==='simulation'||!allowsCard(flow.offer,flow.stay))
    throw fail('BOOKING_CARD_NOT_READY',503);
   if(flow.state!=='quoted'||flow.expiresAt<=now()) throw fail('BOOKING_QUOTE_EXPIRED');
   let plan;
   try { plan=installmentPlan(flow.offer.amountCents,installments,flow.billing); }
   catch { throw fail('BOOKING_INSTALLMENTS_INVALID',400); }
   if(maximum>0&&plan.totalCents>maximum)throw fail('BOOKING_AMOUNT_LIMIT');
   await currentOffer(flow);
   const [sop,mpi]=await Promise.all([cielo.sopSession(),cielo.mpiSession()]);
   const session={id:randomUUID(),expiresAt:flow.expiresAt,plan};
   const updated=await store.claim(id,owner,['quoted'],'quoted',{cardSession:session,cardDiagnostic:null});
   if(!updated.run) throw fail('BOOKING_CARD_ALREADY_STARTED');
   return {id:session.id,reference:flow.reference,plan,sopToken:sop.accessToken,mpiToken:mpi.accessToken,amexEstablishmentCode};
  },
  async recordCardDiagnostic(id, owner, {sessionId, gatewayStatus, gatewayCode}) {
   if(!uuid(sessionId)||
      (gatewayStatus!==null&&(!Number.isInteger(gatewayStatus)||gatewayStatus<0||gatewayStatus>599))||
      (gatewayCode!==null&&(!Number.isInteger(gatewayCode)||gatewayCode<0||gatewayCode>99999)))
    throw fail('CIELO_CARD_DIAGNOSTIC_INVALID',400);
   await store.claim(id,owner,['quoted'],'quoted',{cardDiagnostic:{gatewayStatus,gatewayCode,at:now()}},sessionId);
  },
  async payCredit(id, owner, { acceptedTerms, sessionId, authorization }) {
   enabled();
   if(acceptedTerms!==true) throw fail('BOOKING_TERMS_REQUIRED',400);
   let flow=await store.get(id,owner);
   if(flow.method!=='credit'||flow.source==='simulation'||!allowsCard(flow.offer,flow.stay))
    throw fail('BOOKING_CARD_NOT_READY',503);
   if(flow.state!=='quoted') return view(flow);
   const card=validateCardAuthorization(authorization);
   if(card.brand==='Amex'&&!amexEstablishmentCode)throw fail('CIELO_CARD_AMEX_UNAVAILABLE',409);
   if(!uuid(sessionId)||flow.cardSession?.id!==sessionId||flow.cardSession.expiresAt<=now())
    throw fail('BOOKING_CARD_SESSION_EXPIRED');
   const {plan}=flow.cardSession;
   const offer=await currentOffer(flow);
   const pmsPaymentMethodId=await settlement.creditMethod(card.brand);
   const claim=await store.claim(id,owner,['quoted'],'card_authorizing',{
    acceptedAt:now(),offer,pmsPaymentMethodId,cardBrand:card.brand,paymentAmountCents:plan.totalCents,
    cardRequestId:randomUUID(),cardSession:null,
   },sessionId);
   if(!claim.run) return view(claim.flow);
   flow=claim.flow;
   let authorizationStatus;
   let captureStarted=false;
   try {
    await payments.acquire(flow.reference,id,{
     depositCents:offer.amountCents,paymentAmountCents:plan.totalCents,interestCents:plan.interestCents,
     installments:plan.installments,paymentMethod:'credit',currency:'BRL',billingPolicy:flow.billing,
    });
    const authorized=await cielo.authorizeCredit({
     reference:flow.reference,requestId:flow.cardRequestId,amountCents:plan.totalCents,
     installments:plan.installments,guest:flow.guest,authorization:card,
    });
    authorizationStatus=authorized.status;
    flow=await store.update(id,owner,{paymentId:authorized.id});
    await payments.update(flow.reference,{paymentId:authorized.id,state:'payment_pending'});
    if(authorized.status===3) {
     await payments.update(flow.reference,{state:'payment_failed'});
     return view(await store.release(id,owner,{state:'card_declined',lastError:'CIELO_CARD_DECLINED'}));
    }
    if(authorized.status!==1||!authorized.authenticationAccepted) throw fail('CIELO_CARD_AUTHORIZATION_REVIEW');
    flow=await register(flow,{confirmed:confirmCardOnCreate});
    if(catalogue.inventoryReserved && !await catalogue.inventoryReserved(flow)) throw fail('ARTAX_INVENTORY_NOT_VERIFIED');
    const captureRequestId=randomUUID();
    flow=await store.update(id,owner,{state:'card_capturing',inventoryReserved:true,captureRequestId});
    captureStarted=true;
    try{await cielo.captureCredit(flow.paymentId,captureRequestId);}catch{/* Consulta antes de qualquer decisão após erro de captura. */}
    const observed=await observe(flow);
    if(observed.status!==2||observed.capturedCents!==null&&observed.capturedCents!==plan.totalCents)
     throw fail('CIELO_CARD_CAPTURE_PENDING');
    return view(await store.update(id,owner,{state:'card_captured',lastError:null}));
   } catch(error) {
    if(authorizationStatus===1&&!captureStarted&&flow.paymentId) {
     try {
      await cielo.voidCredit(flow.paymentId,randomUUID());
      const voided=await cielo.query(flow.paymentId);
      if(voided.reference===flow.reference&&voided.amountCents===plan.totalCents&&voided.status===10) {
       await payments.observePayment(voided);
       const latest=await store.get(id,owner);
       if(!latest.pmsBookingId&&['ARTAX_BOOKING_REJECTED','ARTAX_COUPON_REJECTED','CIELO_CARD_AUTHORIZATION_REVIEW'].includes(error.code||error.message)) {
        const lastError=error.code||error.message;
        const state=lastError==='ARTAX_COUPON_REJECTED'?'booking_failed':'card_declined';
        await payments.update(flow.reference,{state:'payment_failed'});
        return view(await store.release(id,owner,{state,lastError}));
       }
      }
     } catch {/* Mantém a referência e o pagamento para conciliação. */}
    }
    await payments.update(flow.reference,{state:'reconciliation_required'}).catch(()=>{});
    const candidate=error.code||error.message;
    const lastError=/^(ARTAX|BOOKING|CIELO)_[A-Z0-9_]+$/.test(candidate)?candidate:'CIELO_CARD_FLOW_REVIEW';
    return view(await store.update(id,owner,{state:'card_review',lastError}));
   }
  },
  async reserve(id,owner,{acceptedTerms=false}={}){enabled();if(acceptedTerms!==true)throw fail('BOOKING_TERMS_REQUIRED',400);let current=await store.get(id,owner);if(current.method!=='pix')throw fail('BOOKING_CARD_NOT_READY',503);if(!this.readiness().pixReady)throw fail('CIELO_CREDENTIALS_MISSING',503);if(current.state!=='quoted')return view(current);const offer=await currentOffer(current);const pmsPaymentMethodId=settlement?await settlement.pixMethod():null;await payments.acquire(current.reference,id,{depositCents:offer.amountCents,paymentAmountCents:offer.amountCents,interestCents:0,installments:1,paymentMethod:current.method,currency:'BRL',billingPolicy:current.billing});const claim=await store.claim(id,owner,['quoted'],'booking_creating',{acceptedAt:now(),offer,pmsPaymentMethodId});if(!claim.run)return view(claim.flow);current=claim.flow;
   try{
    return view(await register(current));
   }catch(e){
    current=await store.get(id,owner);
    if(!current.pmsBookingId&&e.code==='ARTAX_COUPON_REJECTED'){
     const rejected=await store.rejectCoupon(id,owner);
     await payments.update(current.reference,{state:'payment_failed'});
     return view(rejected);
    }
    return view(await store.update(id,owner,{state:current.pmsBookingId?'booking_review':e.code==='ARTAX_BOOKING_REJECTED'?'booking_failed':'booking_uncertain',lastError:e.code||'ARTAX_BOOKING_UNCERTAIN'}));
   }
  },
  async generatePix(id,owner) {
   enabled();
   let current = await store.get(id, owner);
   if (current.method !== "pix") throw fail("BOOKING_PAYMENT_METHOD");
   if (current.state !== "booking_registered") return view(current);

   let reserved;
   let methodId;
   try {
    const detail = await bookings.detail(current.pmsBookingId);
    verify(detail, current);
    if (catalogue.inventoryReserved && ![1, 2].includes(Number(detail.status)))
     throw fail("ARTAX_BOOKING_NOT_ACTIVE");
    reserved = !catalogue.inventoryReserved || await catalogue.inventoryReserved(current);
    if (!reserved) throw fail("ARTAX_INVENTORY_NOT_VERIFIED");
    methodId = current.pmsPaymentMethodId || (settlement ? await settlement.pixMethod() : null);
   } catch (error) {
    return view(await store.update(id, owner, { lastError: error.code || "ARTAX_INVENTORY_CHECK_PENDING" }));
   }

   const claim = await store.claim(id, owner, ["booking_registered"], "pix_creating", {
    pixRequestId: randomUUID(), inventoryReserved: reserved, pmsPaymentMethodId: methodId, lastError: null,
   });
   if (!claim.run) return view(claim.flow);
   current = claim.flow;
   try {
    const payment = await pix.create({ reference: current.reference, requestId: current.pixRequestId, amountCents: current.offer.amountCents, guest: current.guest });
    current = await store.update(id, owner, { paymentId: payment.id, pix: payment.pix, pixExpiresAt: payment.expiresAt, state: "pix_recording" });
    await payments.update(current.reference, { paymentId: payment.id, state: "payment_pending" });
    return view(await store.update(id, owner, { state: "pix_ready" }));
   } catch (error) {
    return view(await store.update(id, owner, {
     state: error.code === "CIELO_PIX_REJECTED" ? "pix_failed" : "pix_uncertain",
     lastError: error.code || "CIELO_PIX_UNCERTAIN",
    }));
   }
  },
  async confirmation(id,owner){enabled();let flow=await store.get(id,owner);const value=await view(flow);if(!value.paymentReceived)return{...value,reservationConfirmed:false};const detail=await bookings.detail(flow.pmsBookingId);verify(detail,flow,{allowRecordedPayment:true});const reservationConfirmed=[2,3,4].includes(Number(detail.status))&&(!settlement||(flow.pmsPaymentRecorded===true&&flow.inventoryReserved===true));flow=await store.update(id,owner,{pmsStatus:detail.status??null,reservationConfirmed});return{...await view(flow),reservationConfirmed};},
  async refresh(id,owner){enabled();const current=await store.get(id,owner);if(current.paymentId&&current.state!=='card_declined')await observe(current);return view(await store.get(id,owner));},
 };
}
