import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingIdentity} from '../server/booking-identity.mjs';
import {createRealBookingStore} from '../server/real-booking.mjs';
import {fakeFirestore} from './helpers/firestore.mjs';
const input={guest:{document:'12345678909'},stay:{arrival:'2027-02-01',departure:'2027-02-03',adults:2,kids:0,ages:[]},selection:{roomTypeId:8055,rateplanId:5088}};

test('Identidade distingue pedido e titular; independe de nome, tarifa, canal e meio de pagamento',()=>{
 const key=bookingIdentity(input);assert.match(key,/^[a-f0-9]{64}$/);assert.ok(!key.includes(input.guest.document));
 assert.equal(key,bookingIdentity({...input,guest:{...input.guest,name:'Outro formato do nome'},selection:{...input.selection,rateplanId:5099},method:'credit',source:'whatsapp'}));
 assert.equal(key,bookingIdentity({...input,selection:{rooms:[{...input.stay,...input.selection}]}}));
 for(const changed of [
  {...input,guest:{document:'11144477735'}},
  {...input,stay:{...input.stay,departure:'2027-02-04'}},
  {...input,selection:{...input.selection,roomTypeId:8056}},
  {...input,selection:{rooms:[{...input.stay,...input.selection},{...input.stay,...input.selection}]}},
 ])assert.notEqual(key,bookingIdentity(changed));
});

test('Pedidos concorrentes de sessões e canais diferentes só podem iniciar uma reserva ou autorização',async()=>{
 const db=fakeFirestore(),store=createRealBookingStore(db);
 const data={...input,offer:{roomTypeId:8055,availableUnits:10},expiresAt:Date.now()+86400000};
 const [a,b]=await Promise.all([store.create(data,'session-a'),store.create({...data,method:'credit'},'session-b')]);
 const result=await Promise.allSettled([store.claim(a.id,'session-a',['quoted'],'booking_creating'),store.claim(b.id,'session-b',['quoted'],'card_authorizing')]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(result.find(r=>r.status==='rejected').reason.code,'BOOKING_DUPLICATE_ACTIVE');
});

test('Reserva registrada ou resposta incerta continua bloqueando duplicatas após vencer a proteção de estoque',async()=>{
 let time=Date.now();const db=fakeFirestore(),store=createRealBookingStore(db,{now:()=>time});
 for(const pmsBookingId of [null,1234]){
  const data={...input,stay:{...input.stay,arrival:pmsBookingId?'2027-02-02':'2027-02-01'},offer:{roomTypeId:8055,availableUnits:10},expiresAt:time+86400000};
  const a=await store.create(data,'first');await store.claim(a.id,'first',['quoted'],'booking_creating');
  await store.update(a.id,'first',{state:'booking_uncertain',...(pmsBookingId?{pmsBookingId}:{})});time+=600000;
  const b=await store.create(data,'retry');await assert.rejects(store.claim(b.id,'retry',['quoted'],'booking_creating'),{code:'BOOKING_DUPLICATE_ACTIVE'});
 }
});

test('Recusa conhecida sem reserva permite nova tentativa; liberação com reserva já criada não permite duplicar',async()=>{
 const db=fakeFirestore(),store=createRealBookingStore(db),data={...input,offer:{roomTypeId:8055,availableUnits:10},expiresAt:Date.now()+86400000};
 const a=await store.create(data,'a');await store.claim(a.id,'a',['quoted'],'card_authorizing');
 await store.release(a.id,'a',{state:'card_declined'});
 const b=await store.create(data,'b');assert.equal((await store.claim(b.id,'b',['quoted'],'booking_creating')).run,true);
 await store.update(b.id,'b',{pmsBookingId:1234});await store.release(b.id,'b',{state:'booking_review'});
 const c=await store.create(data,'c');await assert.rejects(store.claim(c.id,'c',['quoted'],'booking_creating'),{code:'BOOKING_DUPLICATE_ACTIVE'});
});
