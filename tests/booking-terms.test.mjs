import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/app.mjs';
import {memoryServices} from './helpers/memory.mjs';
import {createBookingCatalogue} from '../server/booking-catalogue.mjs';
import {groupOffer} from '../server/booking-room-selection.mjs';
import {emptyBookingTerms,applyBookingTerms,translateArtaxPolicy,validateBookingTerms,bookingTermsMarkup} from '../public/booking-terms.mjs';
import {bookingTermsEditor} from '../public/admin-booking-terms.mjs';
import {businessToday,addDays} from '../public/domain.mjs';

const cancellation=(days,percent)=>`The guest can cancel free of charge ${days} days before arrival The guest must pay ${percent}% the total price in case of cancellation in ${days} days prior to arrival.`;
const prepayment=percent=>`You will need to make a prepayment of  ${percent}% the total price  after booking. This prepayment can be charged at any time before the end of the free cancellation period`;

test('Tradução do Artax conserva prazos e percentuais variáveis',()=>{
 for(const [days,percent] of [[7,50],[14,30],[1,100]]) {
  const cancel=translateArtaxPolicy(cancellation(days,percent)),pay=translateArtaxPolicy(prepayment(percent));
  assert.match(cancel,new RegExp('até '+days+' dia'));
  assert.match(cancel,new RegExp(percent+'% do valor total'));
  assert.match(pay,new RegExp('pré-pagamento de '+percent+'%'));
  assert.doesNotMatch(cancel+' '+pay,/The guest|You will need|This prepayment|free cancellation/);
 }
 assert.equal(translateArtaxPolicy('Texto em português.\nOutro parágrafo.'),'Texto em português.\nOutro parágrafo.');
});

test('Texto próprio preserva preço e parágrafos, escapa HTML e valida limites',()=>{
 const offer={amountCents:54000,cancellationPolicy:cancellation(7,50),prepaymentPolicy:prepayment(50)};
 assert.equal(applyBookingTerms(offer).amountCents,54000);
 const custom={...emptyBookingTerms(),revision:2,cancellationText:'Texto da pousada.\nSegunda linha.',additionalText:'<script>alert(1)</script>'};
 const result=applyBookingTerms(offer,custom),markup=bookingTermsMarkup(result);
 assert.equal(result.cancellationPolicy,custom.cancellationText);
 assert.equal(result.amountCents,54000);assert.equal(result.termsRevision,2);
 assert.match(markup,/&lt;script&gt;/);assert.doesNotMatch(markup,/<script>/);
 assert.match(markup,/valor integral apresentado/);
 for(const invalid of [{...custom,revision:-1},{...custom,paymentText:4},{...custom,cancellationText:'x'.repeat(2001)}])assert.throws(()=>validateBookingTerms(invalid));
 assert.match(bookingTermsEditor(custom,''),/data-terms-panel="Cancelamento"/);
});

test('Ofertas e agrupamento de quartos recebem os termos publicados sem mudar a tarifa',async()=>{
 let terms=emptyBookingTerms();
 const room={id:10,name:'Confortável',adults_max:2,kids_max:0,party_max:2,units:[{id:20,name:'Quarto(1)'},{id:21,name:'Quarto(2)'}]};
 const rate={room_type_id:10,rateplan_id:30,rateplan_name:'Básico',price:540,allots:2,taxes:[],cancellation_policy:cancellation(7,50),prepayment_policy:prepayment(50)};
 const cat=createBookingCatalogue({artax:{roomTypes:async()=>[room],rateplans:async()=>[{id:30}],availability:async()=>({10:{30:rate}})},readSite:async()=>({rooms:{items:[]}}),readTerms:async()=>terms});
 const stay={arrival:addDays(businessToday(),2),departure:addDays(businessToday(),3),adults:1,kids:0,ages:[]};
 const first=await cat.availability(stay);
 assert.match(first.offers[0].cancellationPolicy,/Cancelamento gratuito até 7 dias/);
 assert.equal(first.offers[0].amountCents,54000);
 terms={...terms,revision:1,additionalText:'Café servido à mesa.'};
 const selection={rooms:[0,1].map(()=>({adults:1,kids:0,ages:[],roomTypeId:10,rateplanId:30}))};
 const grouped=groupOffer(selection,await cat.availabilityByRoom({...stay,adults:2},selection.rooms));
 assert.equal(grouped.amountCents,108000);assert.equal(grouped.additionalTerms,terms.additionalText);assert.equal(grouped.termsRevision,1);
});

test('Painel exige administrador e CSRF, persiste revisão e preserva histórico',async()=>{
 const services=memoryServices(),env={NODE_ENV:'development'};
 const app=await createApp({services,env});app.listen(0,'127.0.0.1');await once(app,'listening');
 const origin='http://127.0.0.1:'+app.address().port;env.APP_ORIGIN=origin;
 const req=(path,method='GET',body,headers={})=>fetch(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
 try {
  assert.equal((await req('/api/admin/booking-terms')).status,401);
  const login=await req('/api/auth/session','POST',{idToken:'test-id-token'}),cookie=login.headers.get('set-cookie').split(';')[0];
  const {csrf}=await(await req('/api/auth/session','GET',null,{Cookie:cookie})).json(),headers={Cookie:cookie,'X-CSRF-Token':csrf};
  const initial=await(await req('/api/admin/booking-terms','GET',null,headers)).json(),changed={...initial,additionalText:'Uma orientação publicada.'};
  assert.equal((await req('/api/admin/booking-terms','PUT',changed,{Cookie:cookie})).status,403);
  services.user.role='editor';assert.equal((await req('/api/admin/booking-terms','PUT',changed,headers)).status,403);services.user.role='admin';
  const saved=await req('/api/admin/booking-terms','PUT',changed,headers);
  assert.equal(saved.status,200);assert.equal((await saved.json()).revision,1);
  assert.equal((await services.readSection('booking-terms')).additionalText,changed.additionalText);
  assert.equal((await req('/api/admin/booking-terms','PUT',changed,headers)).status,409);
  const history=await(await req('/api/admin/audit','GET',null,headers)).json();assert.equal(history.records[0].section,'booking-terms');
 } finally {app.closeAllConnections();await new Promise(resolve=>app.close(resolve));}
});
