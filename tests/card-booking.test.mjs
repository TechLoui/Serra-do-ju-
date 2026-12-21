import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.mjs';
import { createArtaxBookingClient } from '../server/artax-booking.mjs';
import { createCieloClient } from '../server/cielo-client.mjs';
import { createRealBooking, createRealBookingStore } from '../server/real-booking.mjs';
import { createPaymentStore } from '../server/payment-store.mjs';
import { fakeFirestore } from './helpers/firestore.mjs';
import { DEFAULT_INSTALLMENT_POLICY, installmentPlan } from '../public/installments.mjs';
import { addDays } from '../public/domain.mjs';
import { businessToday } from '../server/assistant-domain.mjs';
import { once } from 'node:events';

const paymentId = '11111111-1111-4111-8111-111111111111';
const token = '22222222-2222-4222-8222-222222222222';
const authorization = { token, brand: 'Visa', cavv: 'cielotest=', eci: '05', version: '2.2.0' };
const document = '12345678909';
const owner = 'visitor';
const selection = { roomTypeId: 8055, rateplanId: 5091 };
const draft = {
  arrival: addDays(businessToday(),2), departure: addDays(businessToday(),3), adults: 1, kids:0, ages:[],
  first_name:'Pessoa',last_name:'de Teste',email:'test@example.com',phone:'62999990000',paymentMethod:'credit',
};
const env = {
  BOOKING_REAL_ENABLED:'true', BOOKING_CARD_ENABLED:'true', CIELO_MERCHANT_ID:'mock-id', CIELO_MERCHANT_KEY:'mock-key',
  CIELO_SOP_CLIENT_ID:'mock-sop-id',CIELO_SOP_CLIENT_SECRET:'mock-sop-key',
  CIELO_3DS_CLIENT_ID:'mock-3ds-id',CIELO_3DS_CLIENT_SECRET:'mock-3ds-key',
  CIELO_ESTABLISHMENT_CODE:'1234567890',CIELO_MERCHANT_NAME:'Pousada Teste',CIELO_MCC:'7011',
};

function fixture({ status=1, eci='05', reserveInventory=true, loseCaptureResponse=false, amountCents=500,
                   installments=1, enabled=true, testStay='', confirmOnCreate=false, artaxHonorsStatus=true }={}) {
  const db=fakeFirestore(),calls=[];
  let reference, gatewayStatus=status, cardTotal, posted=0, requestedStatus;
  const billing={ ...DEFAULT_INSTALLMENT_POLICY, interestEnabled:true, interestFrom:2, monthlyInterestBps:250 };
  const plan=installmentPlan(amountCents,installments,billing);
  const payments=createPaymentStore(db);
  const artax=createArtaxBookingClient({env:{ARTAX_PRIVATE_API_KEY:'fixture'},async fetchImpl(url,options){
    assert.ok(url.endsWith('/booking/create'));
    const booking=JSON.parse(options.body);
    calls.push('book');
    assert.match(booking.comment,new RegExp(reference+'$'));
    assert.equal(booking.status,confirmOnCreate?2:undefined);
    assert.equal(booking.room_units[8055].quantity,1);
    requestedStatus=booking.status;
    return Response.json({ booking_id:1234 });
  }});
  const cielo=createCieloClient({env,async fetchImpl(url,options){
    if(url.includes('/oauth2/token'))return Response.json({ access_token:'sop-auth-fixture' });
    if(url.includes('/post/api/public/v2/accesstoken'))return Response.json({ MerchantId:env.CIELO_MERCHANT_ID,AccessToken:'sop-session-fixture' });
    if(url.includes('/v2/auth/token'))return Response.json({ access_token:'mpi-session-fixture' });
    if(url.endsWith('/1/sales')&&options.method==='POST'){
      calls.push('authorize');
      const {MerchantOrderId,Payment}=JSON.parse(options.body);
      reference=MerchantOrderId;
      cardTotal=Payment.Amount;
      assert.equal(Payment.Amount,plan.totalCents);
      assert.equal(Payment.Installments,installments);
      assert.equal(Payment.Authenticate,true);
      assert.equal(Payment.Capture,false);
      assert.deepEqual(Payment.CreditCard,{ PaymentToken:token,Brand:'Visa' });
      assert.deepEqual(Payment.ExternalAuthentication,{ Cavv:authorization.cavv,Eci:'5',Version:'2.2.0' });
      return Response.json({MerchantOrderId,Payment:{Amount:cardTotal,PaymentId:paymentId,Type:'CreditCard',Status:status,Eci:eci}});
    }
    if(url.endsWith('/capture')) {
      calls.push('capture');gatewayStatus=2;
      if(loseCaptureResponse)throw Error('resposta perdida');
      return Response.json({Status:2});
    }
    if(url.endsWith('/void')) {calls.push('void');gatewayStatus=10;return Response.json({Status:10});}
    assert.ok(url.endsWith('/1/sales/'+paymentId));
    return Response.json({MerchantOrderId:reference,Payment:{PaymentId:paymentId,Amount:cardTotal,Status:gatewayStatus,
      ...(gatewayStatus===2?{CapturedAmount:cardTotal}:{})}});
  }});
  const realBooking=createRealBooking({
    store:createRealBookingStore(db),payments,cielo,readBilling:async()=>billing,
    env:{...env,BOOKING_CARD_ENABLED:String(enabled),BOOKING_CARD_TEST_STAY:testStay,ARTAX_CARD_CREATE_CONFIRMED:String(confirmOnCreate)},
    catalogue:{
      availability:async()=>({ categories:[{id:'8055',units:[{id:'40615'}]}],offers:[{
        ...selection,categoryId:'8055',amountCents,availableUnits:1,name:'Quarto Conforto',rateplanName:'NET',
      }] }),
      inventoryReserved:async()=>reserveInventory,
    },
    bookings:{
      async paymentMethods(){return [{id:8968,name:'Crédito Visa',type:'in'}];},
      create:artax.create,
      async detail(){return {booking_id:1234,checkin:draft.arrival,checkout:draft.departure,total_reservation:amountCents/100,
        total_paid:posted/100,status:posted||artaxHonorsStatus&&requestedStatus===2?2:1,
        holder_guest:{name:'Pessoa de Teste'},rooms:[{unit_id:40615}],comment:reference};},
      async addPayment(posting){
        calls.push('settle');
        assert.equal(posting.methodId,8968);
        assert.equal(posting.method,'credit');
        assert.equal(posting.installments,installments);
        assert.equal(posting.amountCents,amountCents);
        posted+=posting.amountCents;
        return {billId:555};
      },
    },
  });
  return {db,realBooking,calls,plan,quote:holderAddress=>realBooking.quote({draft,selection,document,holderAddress,owner,source:'motor'})};
}

test('Falha na tokenização registra apenas os códigos na sessão atual e não gera cobrança',async()=>{
  const f=fixture();
  const quote=await f.quote();
  const first=await f.realBooking.cardSession(quote.id,owner,1);
  const current=await f.realBooking.cardSession(quote.id,owner,1);
  const report={sessionId:current.id,gatewayStatus:400,gatewayCode:323};
  await assert.rejects(f.realBooking.recordCardDiagnostic(quote.id,owner,{...report,sessionId:first.id}),{code:'BOOKING_CARD_SESSION_EXPIRED'});
  await assert.rejects(f.realBooking.recordCardDiagnostic(quote.id,owner,{...report,gatewayCode:'unexpected'}),{code:'CIELO_CARD_DIAGNOSTIC_INVALID'});
  await f.realBooking.recordCardDiagnostic(quote.id,owner,report);
  const {cardDiagnostic,paymentId,pmsBookingId,state}=await createRealBookingStore(f.db).get(quote.id,owner);
  assert.deepEqual(Object.keys(cardDiagnostic).sort(),['at','gatewayCode','gatewayStatus']);
  assert.equal(cardDiagnostic.gatewayCode,323);
  assert.equal(state,'quoted');
  assert.equal(paymentId,undefined);
  assert.equal(pmsBookingId,undefined);
  assert.deepEqual(f.calls,[]);
});

test('Cartão captura uma única vez após reservar e baixa no Artax o principal sem os juros',async()=>{
  const f=fixture({amountCents:154000,installments:3,loseCaptureResponse:true});
  const address={street:'Rua Exemplo',street_number:'10',neighborhood:'Centro',city:'Pirenópolis',zip_code:'72980000',state:'GO',country:'BRA'};
  const q=await f.quote(address),session=await f.realBooking.cardSession(q.id,owner,3);
  assert.deepEqual(session.plan,f.plan);
  assert.equal(session.sopToken,'sop-session-fixture');
  assert.equal(session.mpiToken,'mpi-session-fixture');
  const payload={acceptedTerms:true,sessionId:session.id,authorization};
  await Promise.all([f.realBooking.payCredit(q.id,owner,payload),f.realBooking.payCredit(q.id,owner,payload)]);
  const paid=await f.realBooking.refresh(q.id,owner);
  assert.deepEqual(f.calls,['authorize','book','capture','settle']);
  assert.equal(paid.amountCents,154000);
  assert.equal(paid.paymentAmountCents,f.plan.totalCents);
  assert.equal(paid.reservationConfirmed,true);
  assert.equal(paid.inventoryReserved,true);
  assert.equal(paid.paymentReceived,true);
  assert.equal(paid.holderAddress,undefined);
  const store=createRealBookingStore(f.db);
  assert.deepEqual(await store.holderAddressForReservation(1234),address);
  assert.equal(await store.holderAddressForReservation(5678),null);
  assert.ok(!JSON.stringify(await f.db.doc('bookings/'+paid.reference).get().then(doc=>doc.data())).includes(address.street));
  const stored=JSON.stringify([...f.db.records.values()]);
  for(const privateField of [token,authorization.cavv,session.sopToken,session.mpiToken])assert.ok(!stored.includes(privateField));
});

test('Recusa e 3DS não aceito não reservam quarto nem capturam pagamento',async()=>{
  for(const [configuration,expected] of [[{status:3},['authorize']],[{eci:'07'},['authorize','void']]]){
    const f=fixture(configuration),q=await f.quote(),session=await f.realBooking.cardSession(q.id,owner,1);
    const flow=await f.realBooking.payCredit(q.id,owner,{acceptedTerms:true,sessionId:session.id,authorization});
    assert.deepEqual(f.calls,expected);
    assert.equal(flow.state,'card_declined');
    assert.equal(flow.paymentReceived,false);
    assert.equal(flow.pmsBookingId,null);
    assert.ok([...f.db.records.values()].filter(r=>r.holders).every(r=>r.holders.length===0));
  }
});

test('Solicita a confirmação após autorizar o cartão e só captura quando o Artax retorna status 2',async()=>{
  for(const artaxHonorsStatus of [true,false]){
    const f=fixture({confirmOnCreate:true,artaxHonorsStatus});
    const quote=await f.quote(),session=await f.realBooking.cardSession(quote.id,owner,1);
    const flow=await f.realBooking.payCredit(quote.id,owner,{acceptedTerms:true,sessionId:session.id,authorization});
    if(artaxHonorsStatus){
      assert.deepEqual(f.calls,['authorize','book','capture','settle']);
      assert.equal(flow.paymentReceived,true);
      assert.equal(flow.reservationConfirmed,true);
    }else{
      assert.deepEqual(f.calls,['authorize','book','void']);
      assert.equal(flow.state,'card_review');
      assert.equal(flow.lastError,'ARTAX_BOOKING_NOT_CONFIRMED');
      assert.equal(flow.paymentReceived,false);
      assert.equal(flow.reservationConfirmed,false);
      assert.equal(flow.pmsBookingId,1234);
    }
  }
});

test('Bloqueia a captura quando o estoque não baixa e impede cartão fora da oferta configurada',async()=>{
  const f=fixture({reserveInventory:false}),q=await f.quote(),session=await f.realBooking.cardSession(q.id,owner,1);
  const flow=await f.realBooking.payCredit(q.id,owner,{acceptedTerms:true,sessionId:session.id,authorization});
  assert.deepEqual(f.calls,['authorize','book','void']);
  assert.equal(flow.state,'card_review');
  assert.equal(flow.lastError,'ARTAX_INVENTORY_NOT_VERIFIED');
  const limited=fixture({testStay:[draft.arrival,draft.departure,8055,499].join(',')});
  await assert.rejects(limited.realBooking.cardSession((await limited.quote()).id,owner,1),{code:'BOOKING_CARD_NOT_READY'});
});

test('Rejeita sessão antiga e campos de cartão sem tentar autorização',async()=>{
  const f=fixture(),q=await f.quote(),old=await f.realBooking.cardSession(q.id,owner,1);
  const refreshed=await f.realBooking.cardSession(q.id,owner,1);
  await assert.rejects(f.realBooking.payCredit(q.id,owner,{ acceptedTerms:true,sessionId:old.id,authorization }),{code:'BOOKING_CARD_SESSION_EXPIRED'});
  await assert.rejects(f.realBooking.payCredit(q.id,owner,{ acceptedTerms:true,sessionId:refreshed.id,
    authorization:{...authorization,cardNumber:'dummy'} }),{message:'CIELO_CARD_AUTHENTICATION_INVALID'});
  assert.deepEqual(f.calls,[]);
});

test('Oferta pública agrupada permite o teste somente para uma unidade da categoria de R$ 5',()=>{
  const f=fixture({testStay:[draft.arrival,draft.departure,8055,500].join(',')});
  const publicOffer={amountCents:500,rooms:[{name:'Quarto Conforto'}]};
  assert.equal(f.realBooking.allowsCard(publicOffer,draft,{rooms:[selection]}),true);
  assert.equal(f.realBooking.allowsCard(publicOffer,draft,{rooms:[selection,selection]}),false);
  assert.equal(f.realBooking.allowsCard(publicOffer,draft,{rooms:[{...selection,roomTypeId:8054}]}),false);
});

test('Somente a página do motor permite o desafio HTTPS do banco emissor',async()=>{
  const app=await createApp({services:null,env:{BOOKING_CARD_ENABLED:'true'}});
  app.listen(0,'127.0.0.1');await once(app,'listening');
  try {
    const origin='http://127.0.0.1:'+app.address().port;
    const csp=async path=>(await fetch(origin+path)).headers.get('content-security-policy');
    const checkoutPolicy=await csp('/reserva');
    const relayed=await fetch(origin+'/reserva',{headers:{'X-Serra-Checkout-Proxy':'hostinger'}});
    const relayedHtml=await relayed.text();
    assert.match(relayedHtml,/href="\/__serra_checkout\/room-picker\.css\?/);
    assert.match(checkoutPolicy,/; frame-src https:$/);
    assert.match(checkoutPolicy,/; form-action 'self' https:;/);
    assert.match(checkoutPolicy,/script-src 'self' https:\/\/mpi\.braspag\.com\.br https:\/\/www\.pagador\.com\.br/);
    const adminPolicy=await csp('/admin');
    assert.match(adminPolicy,/; form-action 'self'$/);
    assert.doesNotMatch(adminPolicy,/frame-src|braspag\.com\.br|pagador\.com\.br/);
  } finally { app.closeAllConnections(); await new Promise(resolve=>app.close(resolve)); }
});
