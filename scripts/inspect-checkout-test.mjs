// Somente leitura: não injeta notificações e não atualiza o pagamento.
import {firebaseServices} from '../server/firebase.mjs';
import {getApps} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {createCieloClient} from '../server/cielo-client.mjs';
import {createArtaxBookingClient} from '../server/artax-booking.mjs';
const reference=process.argv[2];
if(!/^SJTEST[A-F0-9]{18}$/.test(reference||''))throw new Error('INVALID_TEST_REFERENCE');
const services=firebaseServices();if(!services)throw new Error('FIREBASE_NOT_CONFIGURED');
const db=getFirestore(getApps().find(a=>a.name==='serra'));
const attempt=(await db.doc('checkoutAttempts/'+reference).get()).data();
if(!attempt)throw new Error('ATTEMPT_NOT_FOUND');
const notification=attempt.paymentId?(await db.doc('cieloNotifications/'+attempt.paymentId).get()).data():null;
let cielo,artax;
try {const p=await createCieloClient().query(attempt.paymentId);cielo={status:p.status,amountCents:p.amountCents,currency:p.currency,referenceMatches:p.reference===reference};}catch(e){cielo={error:e.message,httpStatus:e.httpStatus||0};}
try {const p=await createArtaxBookingClient().detail(attempt.pmsId);artax={bookingId:p.booking_id,status:p.status,total:p.total_reservation,paid:p.total_paid};}catch(e){artax={error:e.code||e.message,httpStatus:e.httpStatus||0};}
console.log(JSON.stringify({checkedAt:new Date().toISOString(),reference,ledger:{paymentId:attempt.paymentId,gatewayStatus:attempt.gatewayStatus??null,syncState:attempt.syncState??null,observedAt:attempt.observedAt??null},webhook:notification?{receivedAt:notification.receivedAt,changeType:notification.changeType,state:notification.state,result:notification.result||null,generation:notification.generation}:null,cielo,artax}));
