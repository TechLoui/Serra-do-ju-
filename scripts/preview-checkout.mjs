// Ferramenta local explícita. Dados persistem no Firebase e Artax/Cielo são reais.
// Nunca é importada pelo servidor publicado. Escuta apenas no loopback.
import {createApp} from '../server/app.mjs';
import {firebaseServices} from '../server/firebase.mjs';
if(process.env.RUN_LIVE_CHECKOUT_LOCAL!=='true')throw new Error('LIVE_CHECKOUT_LOCAL_NOT_AUTHORIZED');
const port=4173,env={...process.env,NODE_ENV:'development',APP_ORIGIN:'http://127.0.0.1:'+port,ADMIN_PREVIEW_MODE:'false',MEDIA_STORAGE_PATH:'',CHECKOUT_TEST_ENABLED:'true',CHECKOUT_TEST_ROOM_TYPE_ID:'8053',CHECKOUT_TEST_RATEPLAN_ID:'5088'};
const services=firebaseServices(env);
if(!services)throw new Error('FIREBASE_CREDENTIALS_MISSING');
const session=services.session;
services.session=async cookie=>cookie==='local-controlled-test'?{uid:'local-controlled-checkout',email:'admin@serradojua.com.br',role:'admin'}:session(cookie);
const server=await createApp({services,env});
server.prependListener('request',req=>{if(req.url.startsWith('/api/admin/')||req.url.startsWith('/api/auth/session'))req.headers.cookie='sj_session=local-controlled-test';});
server.listen(port,'127.0.0.1',()=>console.log('Checkout real autorizado · http://127.0.0.1:'+port+'/?checkout=teste · Artax/Cielo reais · WhatsApp desligado.'));
