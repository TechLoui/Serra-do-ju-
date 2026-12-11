// Diagnóstico somente leitura: sem reserva, Pix, alteração de cadastro ou envio WhatsApp.
import {createArtaxClient} from '../server/artax-client.mjs';
import {createPiriaClient} from '../server/piria-client.mjs';
import {businessToday} from '../server/assistant-domain.mjs';
import {addDays} from '../public/domain.mjs';
const artax=createArtaxClient(),piria=createPiriaClient();
const attempt=async name=>{try{return await name();}catch(e){return{error:e.code||e.message,status:e.httpStatus||e.status||0};}};
const rooms=await attempt(()=>artax.roomTypes()),plans=await attempt(()=>artax.rateplans());
const roomView=r=>({id:r.id,name:r.name,adultsMax:r.adults_max,kidsMax:r.kids_max,partyMax:r.party_max,units:r.units?.map(u=>({id:u.id,name:u.name})),keys:Object.keys(r),photos:r.photos||r.images||r.image||null});
console.log(JSON.stringify({kind:'catalogue',rooms:Array.isArray(rooms)?rooms.map(roomView):rooms,plans:Array.isArray(plans)?plans.map(p=>({id:p.id,name:p.name,keys:Object.keys(p)})):plans}));
for(const days of [1,3,7]){
 const stay={arrival:addDays(businessToday(),days),departure:addDays(businessToday(),days+1),adults:2,kids:0,ages:[]};
 const data=await attempt(()=>artax.availability(stay));
 const offers=data.error?data:Object.values(data||{}).flatMap(row=>Object.values(row||{})).map(r=>({roomTypeId:r.room_type_id,planId:r.rateplan_id,name:r.room_name,price:r.price,allots:r.allots,adultsMax:r.adults_max,kidsMax:r.kids_max,keys:Object.keys(r)}));
 console.log(JSON.stringify({kind:'availability',stay,offers}));
}
console.log(JSON.stringify({kind:'piria',probe:await attempt(()=>piria.probe()),whatsapp:await attempt(async()=>{const v=await piria.getWhatsApp();return{provider:v.provider,connection:{status:v.connection?.status,configured:v.connection?.configured,phoneMasked:v.connection?.phoneMasked},agent:v.agent,context:v.context};})}));
if(process.env.PIRIA_CHECKOUT_SECRET){console.log(JSON.stringify({kind:'piria-checkout',readiness:await attempt(async()=>{const r=await fetch('https://serra-do-ju-production.up.railway.app/api/piria-checkout/readiness',{headers:{Authorization:'Bearer '+process.env.PIRIA_CHECKOUT_SECRET},signal:AbortSignal.timeout(20000)});return{status:r.status,data:await r.json()};})}));}
