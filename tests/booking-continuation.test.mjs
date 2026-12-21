import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {fakeFirestore} from './helpers/firestore.mjs';
import {createContinuationStore,createBookingContinuation,createContinuationRoutes} from '../server/booking-continuation.mjs';
import {DEFAULT_INSTALLMENT_POLICY} from '../public/installments.mjs';
import {businessToday} from '../server/assistant-domain.mjs';
import {addDays} from '../public/domain.mjs';
const origin='https://serra.example',secret='s'.repeat(64);
const draft={first_name:'Pessoa',last_name:'De Teste',arrival:addDays(businessToday(),4),departure:addDays(businessToday(),6),adults:2,kids:1,ages:[7],paymentMethod:'credit',email:'teste@example.com',phone:'62900000000'};
function fixture(){let at=Date.now(),offers=[{roomTypeId:8055,rateplanId:99,amountCents:89900}];const store=createContinuationStore(fakeFirestore(),{now:()=>at});const service=createBookingContinuation({store,catalogue:{availability:async stay=>({stay,categories:[],offers})},readBilling:async()=>DEFAULT_INSTALLMENT_POLICY,origin});return{store,service,advance:()=>{at+=31*60000;},removeOffer:()=>{offers=[];}};}
test('Os três canais preservam o preenchimento e cartão; o link opaco é de uso único',async()=>{
 for(const source of ['motor','piria','whatsapp']){
  const f=fixture(),link=await f.service.create({draft,source,selection:{roomTypeId:8055,rateplanId:99}}),url=new URL(link.url);
  assert.equal(url.pathname,'/reserva');assert.equal(url.search,'');assert.doesNotMatch(link.url,/Pessoa|example.com|8055/);assert.equal(link.paymentCreated,false);
  const access=url.hash.split('=')[1],cookie=await f.service.claim(access),view=await f.service.view(cookie);
  for(const key of Object.keys(draft))assert.deepEqual(view.draft[key],draft[key]);assert.equal(view.source,source);assert.equal(view.offer.amountCents,89900);assert.equal(view.cardCollectionEnabled,false);
  await assert.rejects(f.service.claim(access),{code:'CONTINUATION_EXPIRED'});
  assert.equal((await f.service.view(cookie)).draft.first_name,'Pessoa');
  f.removeOffer();assert.equal((await f.service.view(cookie)).offer,null);
  f.advance();await assert.rejects(f.service.view(cookie),{code:'CONTINUATION_EXPIRED'});
 }
});
test('Documento fica fora do resumo do agente; cartão e preço do cliente são recusados',async()=>{
 const f=fixture();for(const extra of [{document:'00000000000'},{cvv:'123'},{amountCents:1},{stage:3},{holderAddress:{}}])await assert.rejects(f.service.create({draft:{...draft,...extra}}));
 const link=await f.service.create({draft}),cookie=await f.service.claim(new URL(link.url).hash.split('=')[1]);
 const before=await f.service.view(cookie),updated=await f.service.update(cookie,{draft:before.draft,document:'111.111.111-11',selection:null,revision:0});
 assert.equal(updated.document,'111.111.111-11');assert.equal(updated.draft.document,undefined);
 await assert.rejects(f.service.update(cookie,{draft:before.draft,selection:null,revision:0}),{code:'CONTINUATION_CONFLICT'});
});
test('HTTP exige origem, autenticação privada, sessão e CSRF; não cria cobrança',async()=>{
 const f=fixture();let host;
 const routes=createContinuationRoutes({continuation:f.service,env:{PIRIA_ASSISTANT_SECRET:secret},readBody:async req=>{const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks));},checkOrigin:req=>{if(req.headers.origin!==host)throw Object.assign(Error('INVALID_ORIGIN'),{status:403});}});
 const server=http.createServer(async(req,res)=>{await routes(req,res,new URL(req.url,host).pathname,(q,r,status,value)=>{r.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});r.end(JSON.stringify(value));});});server.listen(0,'127.0.0.1');await once(server,'listening');host='http://127.0.0.1:'+server.address().port;
 const request=(path,method='GET',data,headers={})=>fetch(host+path,{method,headers:{'Content-Type':'application/json',...headers},...(data?{body:JSON.stringify(data)}:{})});
 try{
  assert.equal((await request('/api/booking/continuations','POST',{draft})).status,403);
  assert.equal((await request('/api/booking/piria-handoff','POST',{draft,source:'whatsapp'})).status,401);
  const created=await request('/api/booking/piria-handoff','POST',{draft,source:'whatsapp'},{Authorization:'Bearer '+secret});assert.equal(created.status,201);
  const access=new URL((await created.json()).url).hash.split('=')[1];
  const claim=await request('/api/booking/continuation/claim','POST',{token:access},{Origin:host});assert.equal(claim.status,200);const cookie=claim.headers.get('set-cookie').split(';')[0];assert.match(claim.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);const {csrf}=await claim.json();
  assert.equal((await request('/api/booking/continuation')).status,401);
  const view=await request('/api/booking/continuation','GET',null,{Cookie:cookie});assert.equal(view.headers.get('cache-control'),'no-store');const value=await view.json();
  const holderAddress={street:'Rua Exemplo',street_number:'10',neighborhood:'Centro',city:'Pirenópolis',zip_code:'72980-000',state:'go',country:'bra'};
  const payload={draft:value.draft,selection:null,revision:0,holderAddress};assert.equal((await request('/api/booking/continuation','PATCH',payload,{Origin:host,Cookie:cookie})).status,403);
  const authorized={Origin:host,Cookie:cookie,'X-Booking-CSRF':csrf};
  const invalid=await request('/api/booking/continuation','PATCH',{...payload,holderAddress:{...holderAddress,cvv:'123'}},authorized);
  assert.equal(invalid.status,400);
  const saved=await request('/api/booking/continuation','PATCH',payload,authorized);
  assert.equal(saved.status,200);
  const savedView=await saved.json();
  assert.equal(savedView.paymentEnabled,false);
  assert.equal(savedView.draft.holderAddress,undefined);
  assert.deepEqual(savedView.holderAddress,{...holderAddress,zip_code:'72980000',state:'GO',country:'BRA'});
  const later=await request('/api/booking/continuation','GET',null,{Cookie:cookie});
  assert.deepEqual((await later.json()).holderAddress,savedView.holderAddress);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
