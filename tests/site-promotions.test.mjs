import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { addDays } from "../public/domain.mjs";
import { DEFAULT_INSTALLMENT_POLICY } from "../public/installments.mjs";
import { businessToday } from "../server/assistant-domain.mjs";
import { createApp } from "../server/app.mjs";
import { createArtaxBookingClient } from "../server/artax-booking.mjs";
import { createBookingCatalogue } from "../server/booking-catalogue.mjs";
import { createBookingContinuation, createContinuationStore } from "../server/booking-continuation.mjs";
import { createPaymentStore } from "../server/payment-store.mjs";
import { createRealBooking, createRealBookingStore } from "../server/real-booking.mjs";
import { applySitePromotions, validatePromotions } from "../server/site-promotions.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";
import { memoryServices } from "./helpers/memory.mjs";

const allDays = [0,1,2,3,4,5,6];
const stay = { arrival:addDays(businessToday(),2), departure:addDays(businessToday(),5), adults:1,kids:0,ages:[] };
const template = {
  id:"promo-period", name:"Temporada", start:stay.arrival, end:addDays(stay.departure,-1),
  weekdays:allDays, exceptions:[], discountBps:2500, active:true,
};
const settings = (...items) => validatePromotions({ revision:0,items });
const raw = (price, allots=2) => ({8055:{2:{
  room_type_id:8055,rateplan_id:2,rateplan_name:"Flexível",price,allots,taxes:[],
}}});
function fakeArtax() {
  let stock=2;
  const rates = new Map([[stay.arrival,500],[addDays(stay.arrival,1),800],[addDays(stay.arrival,2),450]]);
  return {
    setStock: value => { stock=value; },
    roomTypes:async()=>[{id:8055,name:"Varanda",adults_max:2,kids_max:1,party_max:2,units:[{id:101,name:"Varanda (1)"},{id:102,name:"Varanda (2)"}]}],
    rateplans:async()=>[{id:2,name:"Flexível"}],
    async availability({arrival,departure}) {
      if(!stock)return {};
      let amount=0;
      for(let day=arrival;day<departure;day=addDays(day,1))amount+=rates.get(day)||500;
      return raw(amount,stock);
    },
  };
}

test("Promoções validam período, percentual, dias da semana e exceções", () => {
  for(const invalid of [
    {discountBps:10000},{weekdays:[]},{weekdays:[7]},{exceptions:[stay.departure]},{paymentMethod:"cash"},
    {end:addDays(stay.arrival,-1)},{end:""},{start:"2027-02-29"},{sameDayOnly:"true"},
  ]) assert.throws(()=>settings({...template,...invalid}),/INVALID_PROMOTION/);
  assert.deepEqual(settings({...template,weekdays:[2,1,2]}).items[0].weekdays,[1,2]);
  assert.equal(settings(template).items[0].paymentMethod,"all");
  assert.equal(settings({...template,sameDayOnly:true,end:"",exceptions:[stay.departure]}).items[0].end,"");
});

test("A última hora permanente desconta só a noite de hoje e avança à meia-noite da pousada", async () => {
  const arrival = "2028-02-01";
  const departure = "2028-02-02";
  const dates = {...stay,arrival,departure};
  let clock = Date.parse("2028-02-01T02:59:00Z");
  const rule = {...template,start:arrival,end:departure};
  const lastMinute = {...rule,id:"promo-ultima-hora",discountBps:1000,sameDayOnly:true,end:""};
  const pix = {...rule,id:"promo-pix",discountBps:500,paymentMethod:"pix"};
  const catalogue = createBookingCatalogue({
    artax:fakeArtax(),
    readSite:async()=>({rooms:{items:[]}}),
    readPromotions:async()=>settings(lastMinute,pix),
    now:()=>clock,
  });
  const price = async (period,paymentMethod) => (await catalogue.availability(
    period,{sitePromotions:true,paymentMethod},
  )).offers[0].amountCents;
  assert.equal(await price(dates,"pix"),47500);
  assert.equal(await price(dates,"credit"),50000);
  clock = Date.parse("2028-02-01T03:00:00Z");
  assert.equal(await price(dates,"pix"),45000);
  assert.equal(await price(dates,"credit"),45000);
  assert.equal(await price({...dates,departure:"2028-02-03"},"credit"),95000);
  assert.equal(await price({...dates,departure:"2028-02-03"},"pix"),92500);
  assert.equal(await price({...dates,arrival:departure,departure:"2028-02-03"},"pix"),47500);
  clock = Date.parse("2028-02-02T02:59:00Z");
  assert.equal(await price(dates,"pix"),45000);
  const db = fakeFirestore(), now = () => clock;
  const motor = createRealBooking({
    store:createRealBookingStore(db,{now}), payments:createPaymentStore(db,{now}), catalogue, now,
    bookings:{}, env:{BOOKING_REAL_ENABLED:"true"}, readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,
  });
  const draft = {...dates,first_name:"Pessoa",last_name:"Teste",email:"qa@example.com",phone:"62900000000",paymentMethod:"pix"};
  const quote = await motor.quote({
    draft,selection:{roomTypeId:8055,rateplanId:2},document:"12345678909",owner:"visitor",source:"motor",expectedAmountCents:45000,
  });
  assert.equal(quote.amountCents,45000);
  clock = Date.parse("2028-02-02T03:00:00Z");
  await assert.rejects(price(dates,"pix"),{code:"BOOKING_INVALID_STAY"});
  assert.equal(await price({...dates,arrival:departure,departure:"2028-02-03"},"credit"),45000);
  clock = Date.parse("2028-02-09T03:00:00Z");
  assert.equal(await price({...dates,arrival:"2028-02-09",departure:"2028-02-10"},"credit"),45000);
});

test("A regra usa as diárias elegíveis, preserva a exceção e aplica o maior desconto sem somar percentuais", async () => {
  const monday="2027-01-04", tuesday="2027-01-05", wednesday="2027-01-06", thursday="2027-01-07";
  const dates={...stay,arrival:monday,departure:thursday};
  const rates=new Map([[monday,500],[tuesday,800],[wednesday,450]]);
  const rules=settings(
    {...template,start:monday,end:wednesday,weekdays:[1,2],exceptions:[tuesday]},
    {...template,id:"promo-extra",start:wednesday,end:thursday,discountBps:1000},
    {...template,id:"promo-overlap",start:monday,end:monday,discountBps:2000},
  );
  const offer={id:"8055:2",amountCents:175000};
  const readAvailability=({arrival})=>Promise.resolve(raw(rates.get(arrival)));
  const [discounted]=await applySitePromotions({offers:[offer],stay:dates,settings:rules,readAvailability});
  assert.equal(discounted.amountCents,158000);
  assert.equal(discounted.discountCents,17000);
  const [inconsistent]=await applySitePromotions({
    offers:[offer],stay:dates,settings:rules,readAvailability:async()=>raw(1),
  });
  assert.deepEqual(inconsistent,offer);
});

test("O período completo usa a tarifa integral e arredonda apenas ao enviar reais inteiros ao Artax", async () => {
  const [offer]=await applySitePromotions({offers:[{id:"8055:2",amountCents:175099}],stay,
    settings:settings(template),readAvailability:async()=>assert.fail("não precisa cotar diárias")});
  assert.equal(offer.amountCents,131400);
  assert.equal(offer.discountCents,43699);
});

test("Valor fixo só é oferecido para o quarto, as datas exatas e o pagamento configurados", async () => {
  const rule={...template,type:"fixed",roomTypeId:8055,fixedAmountCents:500,start:stay.arrival,end:stay.departure,paymentMethod:"credit"};
  const offers=[{id:"8055:2",roomTypeId:8055,amountCents:46500},{id:"8056:2",roomTypeId:8056,amountCents:54000}];
  const quote=(paymentMethod, dates=stay, available=offers)=>applySitePromotions({
    offers:available, stay:dates, settings:settings(rule), paymentMethod,
    readAvailability:async()=>assert.fail("O preço fixo usa apenas a disponibilidade do período"),
  });
  const [promo,other]=await quote("credit");
  assert.equal(promo.amountCents,500);
  assert.equal(promo.discountCents,46000);
  assert.deepEqual(other,offers[1]);
  assert.deepEqual(await quote("pix"),offers);
  assert.deepEqual(await quote(undefined),offers);
  assert.deepEqual(await quote("credit",{...stay,departure:addDays(stay.departure,1)}),offers);
  assert.deepEqual(await quote("credit",stay,[]),[]);
  assert.throws(()=>settings({...rule,fixedAmountCents:505}),/INVALID_PROMOTION/);
});

test("A busca mostra o desconto comum e o checkout recalcula ao alternar Pix e cartão", async () => {
  const db=fakeFirestore(),artax=fakeArtax(),readBilling=async()=>DEFAULT_INSTALLMENT_POLICY;
  const catalogue=createBookingCatalogue({
    artax, readSite:async()=>({rooms:{items:[]}}),
    readPromotions:async()=>settings(
      {...template,discountBps:1000},
      {...template,id:"promo-pix",discountBps:2000,paymentMethod:"pix"},
      {...template,id:"promo-card",discountBps:1500,paymentMethod:"credit"},
    ),
  });
  const env={BOOKING_REAL_ENABLED:"true"};
  const realBooking=createRealBooking({
    store:createRealBookingStore(db),payments:createPaymentStore(db),env,catalogue,readBilling,bookings:{},
  });
  const continuation=createBookingContinuation({
    store:createContinuationStore(db),catalogue,readBilling,realBooking,origin:"https://serra.example",
  });
  const draft={...stay,first_name:"Pessoa",last_name:"de Teste",email:"qa@example.com",phone:"62900000000",paymentMethod:"pix"};
  const selection={roomTypeId:8055,rateplanId:2};
  const created=await continuation.create({draft,selection});
  const session=await continuation.claim(new URL(created.url).hash.slice("#continuar=".length));
  assert.equal((await catalogue.availability(stay,{sitePromotions:true})).offers[0].amountCents,157500);
  assert.equal((await continuation.view(session)).offer.amountCents,140000);
  const pix=await continuation.update(session,{draft,selection,document:"12345678909",revision:0,priceForPayment:true});
  assert.equal(pix.offer.amountCents,140000);
  const credit=await continuation.update(session,{
    draft:{...draft,paymentMethod:"credit"},selection,document:"12345678909",revision:pix.revision,priceForPayment:true,
  });
  assert.equal(credit.offer.amountCents,148800);
  await assert.rejects(continuation.quote(session,{expectedAmountCents:140000}),{code:"BOOKING_PRICE_CHANGED"});
  assert.equal((await continuation.quote(session,{expectedAmountCents:148800})).flow.amountCents,148800);
});

test('A oferta de cartão de R$ 5 aparece nos quartos e é mantida ao abrir os dados do hóspede', async () => {
  const settingsForCard=settings({ ...template, type:'fixed', paymentMethod:'credit', end:stay.departure,
    roomTypeId:8055, fixedAmountCents:500 });
  const catalogue=createBookingCatalogue({artax:fakeArtax(),readSite:async()=>({rooms:{items:[]}}),
    readPromotions:async()=>settingsForCard});
  const allowsCard=offer=>offer.amountCents===500&&offer.roomTypeId===8055;
  const realBooking={readiness:()=>({enabled:true,cardReady:true}),allowsCard};
  const continuation=createBookingContinuation({store:createContinuationStore(fakeFirestore()),catalogue,
    readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,realBooking,origin:'https://serra.example'});
  const search=options=>catalogue.availability(stay,{sitePromotions:true,allowCreditPreview:continuation.canPreviewCard,...options});
  const [offer]= (await search()).offers;
  assert.equal(offer.amountCents,500);
  assert.equal(offer.baseAmountCents,175000);
  assert.equal(offer.promotionPaymentMethod,'credit');
  assert.equal((await search({paymentMethod:'pix'})).offers[0].amountCents,175000);
  assert.equal((await search({allowCreditPreview:()=>false})).offers[0].amountCents,175000);
  const selection={roomTypeId:8055,rateplanId:2};
  const {url}=await continuation.create({draft:{...stay,paymentMethod:'pix'},selection});
  const session=await continuation.claim(new URLSearchParams(new URL(url).hash.slice(1)).get('continuar'));
  const view=await continuation.view(session);
  assert.equal(view.draft.paymentMethod,'credit');
  assert.equal(view.offer.amountCents,500);
  assert.equal(view.cardCollectionEnabled,true);
});

test("O painel publica com revisão e a consulta com promoção fica restrita ao motor", async () => {
  const artax=fakeArtax(), services=memoryServices(), env={NODE_ENV:"test"};
  const server=await createApp({services,artaxClient:artax,env});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  env.APP_ORIGIN=origin;
  let cookie="",csrf="";
  const request=(path,method="GET",payload)=>fetch(origin+path,{method,
    headers:{Origin:origin,Cookie:cookie,"X-CSRF-Token":csrf,"Content-Type":"application/json"},
    ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
  });
  try{
    assert.equal((await request("/api/admin/promotions")).status,401);
    const auth=await request("/api/auth/session","POST",{idToken:"test-id-token"});
    cookie=auth.headers.get("set-cookie").split(";")[0];
    csrf=(await (await request("/api/auth/session")).json()).csrf;
    const input={revision:0,items:[template,{...template,id:"promo-ultima-hora",sameDayOnly:true,end:"",discountBps:3000}]};
    assert.equal((await request("/api/admin/promotions","PUT",input)).status,200);
    const saved=await (await request("/api/admin/promotions")).json();
    const lastMinute=saved.items.find(p=>p.id==="promo-ultima-hora");
    assert.equal(lastMinute.sameDayOnly,true);
    assert.equal(lastMinute.end,"");
    assert.equal((await request("/api/admin/promotions","PUT",input)).status,409);
    const [site,base]=await Promise.all([{}, {sitePromotions:false}].map(async options=>
      (await request("/api/booking/availability","POST",{stay,...options})).json()));
    assert.equal(site.offers[0].amountCents,131300);
    assert.equal(base.offers[0].amountCents,175000);
    services.user.role="editor";
    assert.equal((await request("/api/admin/promotions")).status,403);
  }finally{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
});

test("Duas unidades compartilham o total promocional correto no Artax e no Pix", async () => {
  const db=fakeFirestore(),artax=fakeArtax();
  let promotions=settings({...template,paymentMethod:"pix",exceptions:[addDays(stay.arrival,1)]});
  const catalogue=createBookingCatalogue({artax,readSite:async()=>({rooms:{items:[]}}),
    readPromotions:async()=>promotions});
  const selected={rooms:Array.from({length:2},()=>({adults:1,kids:0,ages:[],roomTypeId:8055,rateplanId:2}))};
  const draft={...stay,adults:2,first_name:"Pessoa",last_name:"de Teste",email:"qa@example.com",phone:"62900000000",paymentMethod:"pix"};
  const env={BOOKING_REAL_ENABLED:"true",CIELO_MERCHANT_ID:"test",CIELO_MERCHANT_KEY:"test",ARTAX_PRIVATE_API_KEY:"test"};
  let booking, pixCents;
  const client=createArtaxBookingClient({env,fetchImpl:async(url,init)=>{
    if(url.endsWith("/booking/create")){
      booking=JSON.parse(init.body);
      artax.setStock(0);
      return Response.json({booking_id:90});
    }
    return Response.json({booking_id:90,status:1,checkin:stay.arrival,checkout:stay.departure,total_reservation:booking.room_units[8055].price,
      total_paid:0,holder_guest:{name:"Pessoa de Teste"},comment:booking.comment,rooms:[{unit_id:101},{unit_id:102}]});
  }});
  const motor=createRealBooking({
    store:createRealBookingStore(db),payments:createPaymentStore(db),env,catalogue,
    bookings:{create:client.create, detail:client.detail},readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,
    pix:{async create(request){
      pixCents=request.amountCents;
      return {id:"11111111-1111-4111-8111-111111111111",pix:"SIMULADO",expiresAt:Date.now()+1800000};
    }},
  });
  const quote=(source,expectedAmountCents)=>motor.quote({source,expectedAmountCents,draft,selection:selected,document:"12345678909",owner:"test"});
  assert.equal((await quote("whatsapp")).amountCents,350000);
  await assert.rejects(quote("motor",350000),{code:"BOOKING_PRICE_CHANGED"});
  const stale=await quote("motor",302600);
  const activePromotions=promotions;
  promotions=settings({...template,active:false});
  await assert.rejects(motor.reserve(stale.id,"test",{acceptedTerms:true}),{code:"BOOKING_PRICE_CHANGED"});
  assert.equal(booking,undefined);
  assert.equal(pixCents,undefined);
  promotions=activePromotions;
  const flow=await quote("motor",302600);
  assert.equal(flow.offer.discountCents,47400);
  assert.equal((await motor.reserve(flow.id,"test",{acceptedTerms:true})).state,"booking_registered");
  assert.deepEqual(booking.room_units, {8055:{quantity:2,adults:1,kids:0,ages:[],price:3026}});
  assert.equal((await motor.generatePix(flow.id,"test")).state,"pix_ready");
  assert.equal(pixCents,302600);
});
