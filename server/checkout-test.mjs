import {randomBytes,randomUUID} from "node:crypto";
import QRCode from "qrcode";
import {validateStay} from "../public/domain.mjs";
import {businessToday} from "./assistant-domain.mjs";
import {validCPF} from "./pix-client.mjs";
const failure=(code,status=400)=>Object.assign(new Error(code),{code,status});
export function decimalCents(value) {
  const text=String(value);if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(text))throw failure("CHECKOUT_INVALID_AMOUNT");
  const [whole,fraction=""]=text.split(".");return +whole*100+ +(fraction.padEnd(2,"0"));
}
const fold=name=>String(name).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
export function createCheckoutTestStore({db,now=Date.now}) {
  const ref=id=>{if(!/^[a-f0-9-]{36}$/.test(id))throw failure("CHECKOUT_NOT_FOUND",404);return db.doc("checkoutTestFlows/"+id);};
  const owner=(s,user)=>{if(!s||s.owner!==user.uid)throw failure("CHECKOUT_NOT_FOUND",404);return s;};
  return {
    async create(id,value,user){const s={...value,id,owner:user.uid,reference:"SJTEST"+randomBytes(9).toString("hex").toUpperCase(),state:"quoted",createdAt:now(),updatedAt:now(),lastError:null};await ref(id).create(s);return s;},
    async get(id,user){return owner((await ref(id).get()).data(),user);},
    subscribe(id,user,onChange,onError){return ref(id).onSnapshot(s=>{try{onChange(owner(s.data(),user));}catch(e){onError(e);}},onError);},
    async claim(id,user,from,next,extra={}) {
      return db.runTransaction(async tx=>{const r=ref(id),s=owner((await tx.get(r)).data(),user);if(!from.includes(s.state))return {run:false,flow:s};if(s.state==="quoted"&&s.expiresAt<=now())throw failure("CHECKOUT_QUOTE_EXPIRED",409);if(next==="booking_creating"){const gate=db.doc("checkoutTestReservations/"+s.offer.roomTypeId+"_"+s.stay.arrival+"_"+s.stay.departure),active=(await tx.get(gate)).data();if(active&&active.flowId!==id)return {run:false,flow:owner((await tx.get(ref(active.flowId))).data(),user)};tx.set(gate,{flowId:id,owner:user.uid});}const flow={...s,...extra,state:next,updatedAt:now(),lastError:null};tx.set(r,flow);return {run:true,flow};});
    },
    async update(id,user,changes){return db.runTransaction(async tx=>{const r=ref(id),s=owner((await tx.get(r)).data(),user),next={...s,...changes,updatedAt:now()};tx.set(r,next);return next;});},
  };
}
export function createControlledCheckout({store,payments,artax,bookings,pix,env,readSection,now=Date.now}) {
  const roomId=Number(env.CHECKOUT_TEST_ROOM_TYPE_ID),rateplanId=Number(env.CHECKOUT_TEST_RATEPLAN_ID),max=500;
  function enabled(){if(env.CHECKOUT_TEST_ENABLED!=="true"||!store||!payments||!Number.isSafeInteger(roomId)||!Number.isSafeInteger(rateplanId))throw failure("CHECKOUT_TEST_DISABLED",503);}
  function guestValue(value) {
    if(!value||Object.keys(value).some(k=>!["name","email","phone","document"].includes(k))||typeof value.name!=="string"||value.name.trim().length<4||value.name.length>140||typeof value.email!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)||value.email.length>150||typeof value.phone!=="string"||!/^\+?[\d ()-]{8,25}$/.test(value.phone)||typeof value.document!=="string")throw failure("CHECKOUT_INVALID_GUEST");
    const document=value.document.replace(/\D/g,"");if(!validCPF(document))throw failure("CHECKOUT_INVALID_CPF");
    return {name:value.name.trim(),email:value.email.trim(),phone:value.phone.replace(/\D/g,""),document};
  }
  async function offer(stay) {
    if(validateStay(stay,businessToday())||stay.adults!==1||stay.kids!==0)throw failure("CHECKOUT_TEST_PARTY");
    const [data,categories]=await Promise.all([artax.availability(stay),artax.roomTypes()]),r=data?.[String(roomId)]?.[String(rateplanId)],category=categories.find(r=>r.id===roomId);
    if(!category||category.units?.length!==1||category.adults_max!==1||category.kids_max!==0)throw failure("CHECKOUT_TEST_CONFIGURATION_CHANGED",409);
    if(!r||r.allots<1)throw failure("CHECKOUT_NO_AVAILABILITY",409);
    const amountCents=decimalCents(r.price);
    if(amountCents!==max||r.room_type_id!==roomId||r.rateplan_id!==rateplanId||!Array.isArray(r.taxes)||r.taxes.length)throw failure("CHECKOUT_TEST_PRICE_CHANGED",409);
    return {roomTypeId:roomId,rateplanId,unitId:category.units[0].id,unitName:category.units[0].name,name:String(r.room_name).trim(),rateplanName:String(r.rateplan_name).trim(),amountCents,currency:"BRL",cancellationPolicy:String(r.cancellation_policy||""),prepaymentPolicy:String(r.prepayment_policy||""),prepaymentPercent:100};
  }
  function verifyBooking(detail,current,guest,pmsBookingId) {
    if(detail.booking_id!==pmsBookingId||detail.checkin?.slice(0,10)!==current.stay.arrival||detail.checkout?.slice(0,10)!==current.stay.departure||decimalCents(detail.total_reservation)!==current.offer.amountCents||decimalCents(detail.total_paid)!==0||fold(detail.holder_guest?.name)!==fold(guest.name)||!String(detail.comment||"").includes(current.reference)||!Array.isArray(detail.rooms)||detail.rooms.length!==1||String(detail.rooms[0].unit_id)!==String(current.offer.unitId))throw failure("ARTAX_BOOKING_MISMATCH",409);
  }
  async function publicFlow(s) {
    const payment=s.paymentId?await payments.findPayment(s.paymentId):null;
    return {id:s.id,state:s.state,reference:s.reference,stay:s.stay,offer:s.offer,pmsBookingId:s.pmsBookingId||null,paymentId:s.paymentId||null,gatewayStatus:payment?.gatewayStatus??null,syncState:payment?.syncState??null,observedAt:payment?.observedAt??null,pix:s.pix||null,qrImage:s.pix?await QRCode.toDataURL(s.pix,{width:320,margin:2}):null,pixExpiresAt:s.pixExpiresAt||null,guest:s.guest?{name:s.guest.name,email:s.guest.email,phone:s.guest.phone,documentMasked:"***.***.***-"+s.guest.document.slice(-2)}:null,lastError:s.lastError||null};
  }
  return {
    async readiness(){
      enabled();const [rooms,plans]=await Promise.all([artax.roomTypes(),artax.rateplans()]);
      const commercial=rows=>rows.filter(row=>!/(?:^|\s)(?:teste?|test|ensaio)(?:\s|$)/i.test(fold(row.name)));
      return {provider:'artax',mode:'technical_only',canBook:false,commercialRoomCount:commercial(rooms).length,commercialRateplanCount:commercial(plans).length,checkedAt:now()};
    },
    async config(){enabled();const settings=await readSection("settings");return {enabled:true,testOnly:true,maxAmountCents:max,adults:1,kids:0,contact:{email:settings.email,phone:settings.whatsapp},currency:"BRL"};},
    async preview(stay){enabled();return {stay,offer:await offer(stay),testOnly:true,checkedAt:now(),expiresAt:now()+60000};},
    async quote(stay,user){enabled();const value=await offer(stay);const billing=await readSection("billing");const q=await payments.createQuote({totalCents:value.amountCents,depositCents:value.amountCents,currency:"BRL",expiresAt:now()+10*60000,stay,category:{roomTypeId:roomId,rateplanId},billingPolicy:billing});return publicFlow(await store.create(q.id,{stay,offer:value,expiresAt:q.expiresAt},user));},
    async get(id,user){enabled();return publicFlow(await store.get(id,user));},
    async watch(id,user,onChange,onError){
      enabled();let current=await store.get(id,user),payment=current.paymentId?await payments.findPayment(current.paymentId):null;
      const emit=()=>{const matches=payment?.paymentId===current.paymentId&&payment?.paymentAmountCents===current.offer.amountCents&&payment?.currency==='BRL';onChange({id:current.id,state:current.state,gatewayStatus:matches?payment.gatewayStatus??null:null,syncState:matches?payment.syncState??null:null,observedAt:matches?payment.observedAt??null:null});};
      const stops=[];try{stops.push(store.subscribe(id,user,s=>{current=s;emit();},onError));stops.push(payments.subscribe(current.reference,p=>{payment=p;emit();},onError));emit();return ()=>stops.forEach(stop=>stop());}catch(e){stops.forEach(stop=>stop());throw e;}
    },
    async reserve(id,guest,user) {
      enabled();guest=guestValue(guest);
      const current=await store.get(id,user);
      if(current.state!=="quoted")return publicFlow(current);
      await offer(current.stay);
      await payments.acquire(current.reference,id,{depositCents:current.offer.amountCents,paymentAmountCents:current.offer.amountCents,interestCents:0,installments:1,paymentMethod:"pix",currency:"BRL",billingPolicy:await readSection("billing")});
      const claim=await store.claim(id,user,["quoted"],"booking_creating",{guest});
      if(!claim.run)return publicFlow(claim.flow);
      let pmsBookingId;
      try {
        pmsBookingId=await bookings.create({stay:current.stay,selection:{roomTypeId:roomId,rateplanId},guest,reference:current.reference});
        await store.update(id,user,{pmsBookingId,state:"booking_verifying"});
        await payments.update(current.reference,{pmsId:pmsBookingId});
        const detail=await bookings.detail(pmsBookingId);
        verifyBooking(detail,current,guest,pmsBookingId);
        return publicFlow(await store.update(id,user,{state:"booking_registered",pmsStatus:detail.status}));
      } catch(e) {
        const known=e.code==="ARTAX_BOOKING_REJECTED";
        return publicFlow(await store.update(id,user,{state:known?"booking_failed":pmsBookingId?"booking_review":"booking_uncertain",...(pmsBookingId?{pmsBookingId}:{}),lastError:{code:e.code||"ARTAX_BOOKING_UNCERTAIN",httpStatus:e.httpStatus||0,fields:e.fields||[],service:"artax"}}));
      }
    },
    async generatePix(id,user,{retry=false}={}) {
      enabled();const current=await store.get(id,user);
      const allowed=["booking_registered",...(retry?["pix_failed"]:[])];
      const claim=await store.claim(id,user,allowed,"pix_creating",{pixRequestId:current.pixRequestId||randomUUID()});
      if(!claim.run)return publicFlow(claim.flow);
      try {
        verifyBooking(await bookings.detail(current.pmsBookingId),current,current.guest,current.pmsBookingId);
        const result=await pix.create({reference:current.reference,requestId:claim.flow.pixRequestId,amountCents:current.offer.amountCents,guest:current.guest});
        await store.update(id,user,{paymentId:result.id,pix:result.pix,pixExpiresAt:result.expiresAt,state:"pix_recording"});
        await payments.update(current.reference,{state:"payment_pending",paymentId:result.id});
        return publicFlow(await store.update(id,user,{state:"pix_ready"}));
      } catch(e) {
        return publicFlow(await store.update(id,user,{state:e.code==="ARTAX_BOOKING_MISMATCH"?"booking_review":e.code==="CIELO_PIX_REJECTED"?"pix_failed":"pix_uncertain",lastError:{code:e.code||"CIELO_PIX_UNCERTAIN",httpStatus:e.httpStatus||0,providerCode:e.providerCode||null,service:e.code==="ARTAX_BOOKING_MISMATCH"?"artax":"cielo"}}));
      }
    },
  };
}
