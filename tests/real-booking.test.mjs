import test from 'node:test';import assert from 'node:assert/strict';
import {createRealBooking,createRealBookingStore} from '../server/real-booking.mjs';
import {createPaymentStore} from '../server/payment-store.mjs';
import {fakeFirestore} from './helpers/firestore.mjs';
import {DEFAULT_INSTALLMENT_POLICY} from '../public/installments.mjs';
import {businessToday} from '../server/assistant-domain.mjs';import {addDays} from '../public/domain.mjs';
import http from 'node:http';import {once} from 'node:events';
import {createContinuationStore,createBookingContinuation,createContinuationRoutes} from '../server/booking-continuation.mjs';
import {artaxBookingPayload} from '../server/artax-contract.mjs';
import {resizeRooms,collectRoomParty,groupOptions} from '../public/booking-rooms.mjs';
import {roomPhotosMarkup} from '../public/room-photos.mjs';
const draft={arrival:addDays(businessToday(),2),departure:addDays(businessToday(),4),adults:2,kids:1,ages:[1],first_name:'Pessoa',last_name:'de Teste',email:'teste@example.com',phone:'62900000000',paymentMethod:'pix'};
const owner='visitor-a',selection={roomTypeId:8055,rateplanId:5088},document='12345678909';
test('Mudança das condições exige novo aceite antes de criar reserva ou cobrar',async()=>{
 const f=fixture(),quoted=await f.quote(),availability=f.catalogue.availability;
 f.catalogue.availability=async(...args)=>{const data=await availability(...args);data.offers[0].additionalTerms='Nova condição publicada';data.offers[0].termsRevision=1;return data;};
 await assert.rejects(f.service.reserve(quoted.id,owner,{acceptedTerms:true}),{code:'BOOKING_TERMS_CHANGED'});
 assert.deepEqual(f.counts(),{createCount:0,pixCount:0});
});
function fixture({limit='500'}={}){const db=fakeFirestore();let price=500,available=true,createCount=0,pixCount=0,reference='',mismatch=false,uncertain=false,status=12,pixAmount=null;const catalogue={availability:async()=>({categories:[{id:'8055',units:[{id:'40615'}]}],offers:available?[{...selection,categoryId:'8055',amountCents:price,availableUnits:1,name:'Quarto confortável',rateplanName:'Teste',cancellationPolicy:'Cancelamento mediante consulta',prepaymentPolicy:'Pagamento integral'}]:[]})};
 const service=createRealBooking({store:createRealBookingStore(db),payments:createPaymentStore(db),catalogue,readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,env:{BOOKING_REAL_ENABLED:'true',BOOKING_REAL_MAX_AMOUNT_CENTS:limit,CIELO_MERCHANT_ID:'fixture',CIELO_MERCHANT_KEY:'fixture'},bookings:{create:async p=>{createCount++;reference=p.reference;if(uncertain)throw Object.assign(Error(),{code:'ARTAX_BOOKING_UNCERTAIN'});return 1234;},detail:async()=>({booking_id:1234,checkin:draft.arrival,checkout:draft.departure,total_reservation:mismatch?6:price/100,total_paid:0,holder_guest:{name:'Pessoa de Teste'},comment:reference,rooms:[{unit_id:40615}]})},pix:{create:async p=>{pixCount++;pixAmount=p.amountCents;return{id:'11111111-1111-4111-8111-111111111111',pix:'mock-payment-payload',expiresAt:Date.now()+1800000};}},cielo:{query:async()=>({id:'11111111-1111-4111-8111-111111111111',reference,amountCents:price,currency:'BRL',status,capturedCents:status===2?price:null,voidedCents:null})}});
 return{db,service,catalogue,quote:()=>service.quote({draft,selection,document,owner}),counts:()=>({createCount,pixCount}),pixAmount:()=>pixAmount,setPrice:v=>price=v,noAvailability:()=>available=false,mismatch:()=>mismatch=true,uncertain:()=>uncertain=true,paid:()=>status=2};}
test('Reserva real percorre cotação, confirmação, Artax, QR Pix e recebimento sem duplicar efeitos',async()=>{const f=fixture(),q=await f.quote();await assert.rejects(f.service.reserve(q.id,owner),{code:'BOOKING_TERMS_REQUIRED'});await Promise.all([f.service.reserve(q.id,owner,{acceptedTerms:true}),f.service.reserve(q.id,owner,{acceptedTerms:true})]);assert.equal((await f.service.get(q.id,owner)).state,'booking_registered');await Promise.all([f.service.generatePix(q.id,owner),f.service.generatePix(q.id,owner)]);const pix=await f.service.get(q.id,owner);assert.match(pix.qrImage,/^data:image\/png;base64,/);assert.equal(pix.pmsBookingId,1234);assert.equal(JSON.stringify(pix).includes(document),false);assert.deepEqual(f.counts(),{createCount:1,pixCount:1});f.paid();const paid=await f.service.refresh(q.id,owner);assert.equal(paid.paymentReceived,true);await assert.rejects(f.service.get(q.id,'other'),{code:'BOOKING_NOT_FOUND'});const row=(await f.db.doc('payments/'+paid.reference).get()).data();assert.equal(row.state,'paid');assert.equal(row.document,undefined);});
test('Oferta ausente, limite configurado, CPF e alteração de preço impedem criação',async()=>{const f=fixture();await assert.rejects(f.service.quote({draft,selection,owner,document:'00000000000'}),{code:'BOOKING_GUEST_INCOMPLETE'});f.setPrice(501);await assert.rejects(f.quote(),{code:'BOOKING_AMOUNT_LIMIT'});f.setPrice(500);const q=await f.quote();f.setPrice(499);await assert.rejects(f.service.reserve(q.id,owner,{acceptedTerms:true}),{code:'BOOKING_PRICE_CHANGED'});f.noAvailability();await assert.rejects(f.quote(),{code:'BOOKING_NO_AVAILABILITY'});assert.equal(f.counts().createCount,0);});

test('Pix cobra o total integral da tarifa Artax e não um valor fixo de teste',async()=>{const f=fixture({limit:'0'});f.setPrice(54000);const q=await f.quote();assert.equal(q.amountCents,54000);await f.service.reserve(q.id,owner,{acceptedTerms:true});await f.service.generatePix(q.id,owner);assert.equal(f.pixAmount(),54000);f.paid();assert.equal((await f.service.refresh(q.id,owner)).paymentReceived,true);});
test('Divergência no Artax ou criação incerta bloqueiam Pix e repetição automática',async()=>{for(const mode of ['mismatch','uncertain']){const f=fixture(),q=await f.quote();f[mode]();const flow=await f.service.reserve(q.id,owner,{acceptedTerms:true});assert.equal(flow.state,mode==='mismatch'?'booking_review':'booking_uncertain');await f.service.reserve(q.id,owner,{acceptedTerms:true});await f.service.generatePix(q.id,owner);assert.equal(f.counts().createCount,1);assert.equal(f.counts().pixCount,0);}});
test('Cotações de titulares diferentes para a última unidade não criam uma segunda reserva',async()=>{const f=fixture(),a=await f.quote(),b=await f.service.quote({draft,selection,owner:'other',document:'11144477735'});await f.service.reserve(a.id,owner,{acceptedTerms:true});await assert.rejects(f.service.reserve(b.id,'other',{acceptedTerms:true}),{code:'BOOKING_INVENTORY_BUSY'});assert.equal(f.counts().createCount,1);});

test('Cartão não homologado não registra hospedagem por chamada direta',async()=>{const f=fixture(),q=await f.service.quote({draft:{...draft,paymentMethod:'credit'},selection,document,owner});await assert.rejects(f.service.reserve(q.id,owner,{acceptedTerms:true}),{code:'BOOKING_CARD_NOT_READY'});assert.deepEqual(f.counts(),{createCount:0,pixCount:0});});

test('Vários quartos conservam a ocupação, geram uma reserva Artax e cobram o total verificado', async () => {
 async function run(invalidAssignment){
  const db = fakeFirestore();
  const stay = { ...draft, adults: 2, kids: 0, ages: [] };
  const rooms = resizeRooms([stay], 2);
  collectRoomParty(stay, rooms);
  assert.deepEqual(rooms.map(room => ({ ...room })), [1, 1].map(adults => ({
    adults, kids: 0, ages: [], roomTypeId: null, rateplanId: null,
  })));
  const selected = { rooms: rooms.map(room => ({ ...room, ...selection })) };
  const category = { id: '8055', units: [{ id: '40615' }, { id: '40616' }], name: 'Confortável' };
  let availableUnits = 1;
  let booked = 0;
  let charged = 0;
  let currentReference;
  let secondUnit = invalidAssignment?40615:40616;
  let time = Date.now();
  const now = () => time;
  const catalogue = {
    availabilityByRoom: async () => {
      const rate = { ...selection, categoryId: category.id, amountCents: 54000, availableUnits, name: category.name, rateplanName: 'Padrão' };
      return { categories: [category], offers: [], roomOffers: [[rate], [rate]] };
    },
  };
  const service = createRealBooking({
    store: createRealBookingStore(db, { now }), payments: createPaymentStore(db, { now }), catalogue, now,
    readBilling: async () => DEFAULT_INSTALLMENT_POLICY,
    env: { BOOKING_REAL_ENABLED: 'true', CIELO_MERCHANT_ID: 'fixture', CIELO_MERCHANT_KEY: 'fixture' },
    bookings: {
      async create(input) {
        booked++;
        currentReference = input.reference;
        const payload = artaxBookingPayload({ ...input, guest: { first_name: input.guest.name } });
        assert.deepEqual(payload.room_units, { 8055: { quantity: 2, adults: 1, kids: 0, ages: [] } });
        return 1234;
      },
      async detail() {
        return { booking_id: 1234, checkin: stay.arrival, checkout: stay.departure, total_reservation: 1080,
          total_paid: 0, holder_guest: { name: 'Pessoa de Teste' }, comment: currentReference,
          rooms: [{ unit_id: 40615 }, { unit_id: secondUnit }] };
      },
    },
    pix: { async create({ amountCents }) {
      charged = amountCents;
      return { id: '11111111-1111-4111-8111-111111111111', pix: 'mock-payment-payload', expiresAt: now() + 1800000 };
    } },
  });
  const quote = chosen => service.quote({ draft: stay, selection: chosen, document, owner });
  await assert.rejects(quote({ rooms }), { code: 'BOOKING_ROOMS_INCOMPLETE' });
  await assert.rejects(quote({ rooms: [selected.rooms[0], { ...selected.rooms[1], rateplanId: 5099 }] }), { code: 'BOOKING_ROOM_RATEPLAN_MISMATCH' });
  await assert.rejects(quote(selected), { code: 'BOOKING_INVENTORY_BUSY' });
  assert.equal(booked, 0);
  availableUnits = 2;
  if(invalidAssignment){
  const rejected = await quote(selected);
  assert.equal((await service.reserve(rejected.id, owner, { acceptedTerms: true })).state, 'booking_review');
  await service.generatePix(rejected.id, owner);
  assert.equal(charged, 0);
  // A reserva já criada continua protegida mesmo quando a janela de estoque vence.
  const concurrent = await quote(selected);
  await assert.rejects(service.reserve(concurrent.id, owner, { acceptedTerms: true }), { code: 'BOOKING_DUPLICATE_ACTIVE' });
  time += 310000;
  const again=await quote(selected);
  await assert.rejects(service.reserve(again.id,owner,{acceptedTerms:true}),{code:'BOOKING_DUPLICATE_ACTIVE'});
  assert.equal(booked,1);return;
  }
  const approved = await quote(selected);
  assert.equal(approved.amountCents, 108000);
  assert.equal(approved.offer.rooms.length, 2);
  assert.equal(approved.offer.units, undefined);
  assert.equal((await service.reserve(approved.id, owner, { acceptedTerms: true })).state, 'booking_registered');
  assert.equal((await service.generatePix(approved.id, owner)).state, 'pix_ready');
  assert.equal(charged, 108000);
  assert.equal(booked, 1);
  assert.ok(groupOptions({ availability: await catalogue.availabilityByRoom(), selection: selected, offer: approved.offer }).includes('2 de 2 quartos selecionados'));
  assert.equal(roomPhotosMarkup(category), '');
  assert.match(roomPhotosMarkup({ ...category, photos: [1, 2].map(id => ({ src: 'https://images.example/' + id, alt: 'Quarto' })) }), /Ver todas as 2 fotos/);
 }
 await run(true);await run(false);
});

test('HTTP continua o planejamento até Pix e recebimento, exige consentimento e isola sessões',async()=>{
 const f=fixture(),service=createBookingContinuation({store:createContinuationStore(f.db),catalogue:f.catalogue,readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,realBooking:f.service,origin:'https://serra.example'});
 let host;const routes=createContinuationRoutes({continuation:service,env:{},readBody:async req=>{const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks));},checkOrigin:req=>{if(req.headers.origin!==host)throw Object.assign(Error('INVALID_ORIGIN'),{status:403});}});
 const server=http.createServer(async(req,res)=>{await routes(req,res,new URL(req.url,host).pathname,(q,r,status,value)=>{r.writeHead(status,{'Content-Type':'application/json'});r.end(JSON.stringify(value));});});server.listen(0,'127.0.0.1');await once(server,'listening');host='http://127.0.0.1:'+server.address().port;
 let cookie='',csrf='';const request=(path='',method='GET',data,extra={})=>fetch(host+'/api/booking/continuation'+path,{method,headers:{Origin:host,Cookie:cookie,'X-Booking-CSRF':csrf,'Content-Type':'application/json',...extra},...(data?{body:JSON.stringify(data)}:{})});
 try{
  const link=await service.create({draft,selection,source:'whatsapp',assistantSessionId:'22222222-2222-4222-8222-222222222222'});
  const claim=await request('/claim','POST',{token:new URL(link.url).hash.split('=')[1]});assert.equal(claim.status,200);cookie=claim.headers.get('set-cookie').split(';')[0];csrf=(await claim.json()).csrf;
  let view=await(await request()).json();assert.equal(view.bookingEnabled,true);assert.equal(view.paymentEnabled,true);assert.equal(view.cardCollectionEnabled,false);
  assert.equal((await request('/quote','POST',{}, {'X-Booking-CSRF':'wrong'})).status,403);
  assert.equal((await request('','PATCH',{draft,selection,document,revision:view.revision})).status,200);
  const quote=await request('/quote','POST',{});assert.equal(quote.status,200);assert.match(quote.headers.get('set-cookie'),/Max-Age=7200/);
  assert.equal((await request('/pay','POST',{acceptedTerms:false})).status,400);assert.deepEqual(f.counts(),{createCount:0,pixCount:0});
  view=await(await request('/pay','POST',{acceptedTerms:true})).json();assert.equal(view.flow.state,'pix_ready');assert.equal(view.flow.paymentReceived,false);assert.equal(view.reservationCreated,true);
  await request('/pay','POST',{acceptedTerms:true});assert.deepEqual(f.counts(),{createCount:1,pixCount:1});
  f.paid();view=await(await request('/refresh','POST',{})).json();assert.equal(view.flow.paymentReceived,true);assert.equal((await service.status('22222222-2222-4222-8222-222222222222')).paymentReceived,true);
  const resume=await service.create({draft,selection},decodeURIComponent(cookie.split('=').slice(1).join('=')));
  assert.equal(resume.resumed,true);assert.equal(resume.url,'https://serra.example/reserva');assert.equal(resume.paymentCreated,false);
  assert.deepEqual(f.counts(),{createCount:1,pixCount:1});
  const other=await service.create({draft,selection});cookie='sj_booking='+await service.claim(new URL(other.url).hash.split('=')[1]);assert.equal((await(await request()).json()).flow,null);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
