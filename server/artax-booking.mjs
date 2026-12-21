import {ARTAX_BASE,artaxBookingPayload} from "./artax-contract.mjs";
import {isPaymentId} from "./cielo-client.mjs";
const fail=(code,httpStatus=0,extra={})=>Object.assign(new Error(code),{code,httpStatus,...extra});
export function createArtaxBookingClient({env=process.env,fetchImpl=fetch,budget}={}) {
  async function request(path,payload) {
    if(!env.ARTAX_PRIVATE_API_KEY)throw fail("ARTAX_CREDENTIALS_MISSING");
    if(budget&&!budget.take())throw fail("ARTAX_LOCAL_RATE_LIMIT");
    let r;
    try {r=await fetchImpl(ARTAX_BASE+path,{method:payload?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+env.ARTAX_PRIVATE_API_KEY.trim(),Accept:"application/json",...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});}
    catch{throw fail(payload?"ARTAX_BOOKING_UNCERTAIN":"ARTAX_QUERY_FAILED");}
    if(r.status===429)budget?.pause();
    let data;try{data=await r.json();}catch{throw fail(payload?"ARTAX_BOOKING_UNCERTAIN":"ARTAX_INVALID_RESPONSE",r.status);}
    if(!r.ok){
      const fields=data?.details&&typeof data.details==="object"?Object.keys(data.details).filter(k=>/^[\w.\[\]-]{1,80}$/.test(k)):[];
      if(path==="/booking/create"&&payload?.coupon_code&&r.status===422&&
        [data?.error,data?.message,...fields].some(value=>/coupon|cupom/i.test(typeof value==="string"?value:"")))
        throw fail("ARTAX_COUPON_REJECTED",422);
      throw fail(payload?(r.status>=500?"ARTAX_BOOKING_UNCERTAIN":"ARTAX_BOOKING_REJECTED"):"ARTAX_QUERY_FAILED",r.status,{fields});
    }
    return data;
  }
  return {
    async create({stay,selection,guest,reference,comment,categoryPrices,couponCode,confirmed=false}) {
      const parts=guest.name.trim().split(/\s+/);
      const payload=artaxBookingPayload({stay,selection,categoryPrices,couponCode,guest:{first_name:parts.shift(),last_name:parts.join(" "),email:guest.email,phone:guest.phone,document:guest.document,document_type:"cpf",type:"guest"},comment:comment||"TESTE TÉCNICO AUTORIZADO — NÃO É UMA ESTADIA COMERCIAL. Referência "+reference});
      if(confirmed) payload.status=2;
      const data=await request("/booking/create",payload);
      if(!Number.isSafeInteger(data.booking_id)||data.booking_id<1)throw fail("ARTAX_BOOKING_UNCERTAIN");
      return data.booking_id;
    },
    async detail(id) {if(!Number.isSafeInteger(id)||id<1)throw fail("ARTAX_INVALID_BOOKING_ID");return request("/booking/"+id);},
    async paymentMethods(){const data=await request('/payment-methods');if(!Array.isArray(data.payment_methods))throw fail('ARTAX_INVALID_PAYMENT_METHODS');return data.payment_methods;},
    async addPayment({bookingId,methodId,amountCents,dueDate,reference,paymentId,method='pix',installments=1}){
      if(!Number.isSafeInteger(bookingId)||bookingId<1||!Number.isSafeInteger(methodId)||methodId<1||!Number.isSafeInteger(amountCents)||amountCents<1||!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)||!/^SJ(?:TEST|REAL)[A-F0-9]{18}$/.test(reference)||!isPaymentId(paymentId))throw fail('ARTAX_INVALID_PAYMENT');
      if(!['pix','credit'].includes(method)||!Number.isSafeInteger(installments)||installments<1||installments>12||method==='pix'&&installments!==1)throw fail('ARTAX_INVALID_PAYMENT');
      const description=method==='credit'?'Crédito Cielo':'Pix Cielo';
      let data;try{data=await request('/booking/'+bookingId+'/payments',{payments:[{payment_method_id:methodId,gross_amount:amountCents/100,installments,due_date:dueDate,obs:description+' '+paymentId+' | '+reference,confirmed:true}]});}catch(e){throw fail(e.code==='ARTAX_BOOKING_REJECTED'?'ARTAX_PAYMENT_REJECTED':'ARTAX_PAYMENT_UNCERTAIN',e.httpStatus,{fields:e.fields||[]});}
      if(!Array.isArray(data.bills)||data.bills.length!==1||!Number.isSafeInteger(data.bills[0].bill_id)||data.bills[0].bill_id<1||Math.round(Number(data.bills[0].gross_amount)*100)!==amountCents||Number(data.bills[0].installments)!==installments)throw fail('ARTAX_PAYMENT_UNCERTAIN');
      return {billId:data.bills[0].bill_id};
    },
  };
}
