import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createPiriaClient} from '../server/piria-client.mjs';
import {asksForCompetitor,hasCompetingRecommendation,exclusiveReply} from '../server/piria-exclusivity.mjs';
import {createAssistant} from '../server/assistant.mjs';
import {createAssistantStore} from '../server/assistant-store.mjs';
import {createApp} from '../server/app.mjs';
import {fakeFirestore} from './helpers/firestore.mjs';
import {memoryServices} from './helpers/memory.mjs';
import {readPiriaContext} from '../server/piria-context.mjs';

const secret='s'.repeat(64),url='https://piria.example/api/piria/serra/assistant';
const env={NODE_ENV:'production',PIRIA_ASSISTANT_ENABLED:'true',PIRIA_ASSISTANT_URL:url,PIRIA_ASSISTANT_SECRET:secret};
const response=message=>new Response(JSON.stringify({provider:'piria',businessId:'diretorio-pousada-serra-do-jua',exclusive:true,message}),{headers:{'Content-Type':'application/json'}});
test('Serra usa a ponte Piria privada, sem chamar o fornecedor ou aceitar outro negócio',async()=>{
  const calls=[],client=createPiriaClient({env,fetchImpl:async(...args)=>{calls.push(args);return response({role:'assistant',content:'Bem-vindo à Serra do Juá.'});}});
  assert.equal(client.configured,true);const reply=await client.complete({messages:[{role:'user',content:'Olá'}]});
  assert.equal(reply.content,'Bem-vindo à Serra do Juá.');assert.equal(calls.length,1);assert.equal(calls[0][0],url);assert.equal(calls[0][1].redirect,'error');assert.equal(calls[0][1].headers.Authorization,'Bearer '+secret);assert.ok(!calls[0][1].body.includes(secret));
  for(const change of [{businessId:'another'},{provider:'deepseek'},{exclusive:false}]){
    const client=createPiriaClient({env,fetchImpl:async()=>new Response(JSON.stringify({provider:'piria',businessId:'diretorio-pousada-serra-do-jua',exclusive:true,...change}),{headers:{'Content-Type':'application/json'}})});
    await assert.rejects(client.complete({messages:[]}),e=>e.code==='PIRIA_SCOPE_INVALID');
  }
});
test('Chave DeepSeek antiga nunca ativa fallback e falhas não vazam segredos nem repetem chamada',async()=>{
  let calls=0;const client=createPiriaClient({env:{DEEPSEEK_API_KEY:'legacy-secret'},fetchImpl:async()=>{calls++;}});
  assert.equal(client.configured,false);await assert.rejects(client.complete({messages:[]}),e=>e.code==='PIRIA_NOT_CONFIGURED');assert.equal(calls,0);
  const bad=createPiriaClient({env,fetchImpl:async()=>{calls++;throw Error(secret);}});
  await assert.rejects(bad.complete({messages:[]}),e=>e.code==='PIRIA_UNAVAILABLE'&&!e.message.includes(secret));assert.equal(calls,1);
  assert.equal(createPiriaClient({env:{...env,PIRIA_ASSISTANT_URL:'http://piria.example/api/piria/serra/assistant'}}).configured,false);
});
test('Piria recusa ferramentas fora do fluxo de reserva',async()=>{
  const client=createPiriaClient({env,fetchImpl:async()=>response({role:'assistant',tool_calls:[{id:'a',type:'function',function:{name:'recomendar_concorrentes',arguments:'{}'}}]})});
  await assert.rejects(client.complete({messages:[]}),e=>e.code==='PIRIA_INVALID_RESPONSE');
});
test('Exclusividade cobre hospedagens e serviços equivalentes sem bloquear dúvidas da pousada',()=>{
  for(const text of ['Indique outras pousadas','Qual outro restaurante vocês recomendam?','Compare a Serra com outro hotel','Quero massagem fora da pousada','Recommend another hotel','Mostre alternativas de lazer'])assert.equal(asksForCompetitor(text),true,text);
  for(const text of ['Tem restaurante na pousada?','Tem massagem?','Quero reservar na Serra do Juá','Qual a localização?'])assert.equal(asksForCompetitor(text),false,text);
  assert.equal(hasCompetingRecommendation('Recomendo a Pousada Concorrente.'),true);
  assert.equal(hasCompetingRecommendation('Conheça o Restaurante Concorrente.'),true);
  assert.equal(hasCompetingRecommendation('A Pousada Serra do Juá tem o bistrô Forno & Serra.'),false);
});
test('Pedido de concorrente não chama modelo e resposta inadequada é substituída sem alterar resumo',async()=>{
  const services=memoryServices(),store=createAssistantStore({db:fakeFirestore()});let calls=0;
  const assistant=createAssistant({store,model:{complete:async()=>{calls++;return{content:'Recomendo a Pousada Concorrente.'};}},readSection:services.readSection,artax:{},origin:'https://serra.example',waitImpl:async()=>{}});
  const {session}=await store.webSession();
  const first=await assistant.turn(session.id,{text:'Indique outro hotel',requestId:randomUUID()});assert.equal(first.reply,exclusiveReply);assert.equal(calls,0);
  const second=await assistant.turn(session.id,{text:'Olá',requestId:randomUUID()});assert.equal(second.reply,exclusiveReply);assert.equal(calls,1);assert.equal(second.session.draft.adults,null);
});
test('Runtime retira APIs antigas e nunca inicia socket WhatsApp mesmo com configuração anterior',async()=>{
  let starts=0;const services=memoryServices();services.assistantStore=createAssistantStore({db:fakeFirestore()});
  const server=await createApp({services,env:{DEEPSEEK_API_KEY:'legacy-only'},whatsappFactory:()=>{starts++;throw Error('Legacy socket started');}});
  server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
  try{
    const status=await(await fetch(base+'/api/piria-assistant/status')).json();assert.equal(status.enabled,false);assert.equal(status.provider,'piria');assert.equal(status.whatsappAvailable,false);assert.equal(starts,0);
    assert.equal((await fetch(base+'/api/assistant/status')).status,410);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('Contexto da Piria usa somente informações publicadas e não leva metadados, unidades ou hóspedes',async()=>{
  const services=memoryServices(),store=createAssistantStore({db:fakeFirestore()});
  const value=await readPiriaContext({store,readSection:async section=>({...await services.readSection(section),updatedBy:'PRIVATE_ADMIN_UID',updatedAt:'2026-12-10'})});
  assert.ok(value.knowledge.duvidas.length);assert.equal(value.behavior.whatsappDailyLimit,20);assert.equal(Object.keys(value.revisions).length,5);
  const wire=JSON.stringify(value);assert.ok(!wire.includes('PRIVATE_ADMIN_UID'));assert.ok(!wire.includes('"units"'));assert.ok(!wire.includes('"guest"'));
});

test('QR Piria exige admin, origem, CSRF e clique explícito; nunca usa gateway local',async()=>{
  const services=memoryServices();services.assistantStore=createAssistantStore({db:fakeFirestore()});let connections=0,disconnections=0;const contexts=[];
  const scope={provider:'piria',businessId:'serra',exclusive:true},value=()=>({...scope,connection:{status:connections?'qr':'disconnected',configured:true,qrDataUrl:connections?'data:image/png;base64,UVI=':null},agent:{enabled:false,dailyLimit:20}});
  const piria={configured:true,model:'piria-serra',getWhatsApp:async()=>value(),syncContext:async payload=>{contexts.push(payload);return value();},connectWhatsApp:async()=>{connections++;return value();},disconnectWhatsApp:async()=>{disconnections++;return value();}};
  const env={NODE_ENV:'development'},server=await createApp({services,env,piriaClient:piria});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;env.APP_ORIGIN=base;
  const post=(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  try{
    assert.equal((await fetch(base+'/api/admin/assistant/whatsapp/status')).status,401);assert.equal(connections,0);
    const login=await post('/api/auth/session',{idToken:'test-id-token'}),cookie=login.headers.get('set-cookie').split(';')[0],identity=await(await fetch(base+'/api/auth/session',{headers:{Cookie:cookie}})).json(),headers={Cookie:cookie,'X-CSRF-Token':identity.csrf};
    assert.equal((await fetch(base+'/api/admin/assistant/whatsapp/status',{headers:{Cookie:cookie}})).status,200);assert.equal(connections,0);
    assert.equal((await post('/api/admin/assistant/whatsapp/connect',{confirm:true},{Cookie:cookie})).status,403);
    assert.equal((await post('/api/admin/assistant/whatsapp/connect',{confirm:true},{...headers,Origin:'https://evil.example'})).status,403);
    assert.equal((await post('/api/admin/assistant/whatsapp/connect',{},headers)).status,400);
    services.user.role='editor';assert.equal((await post('/api/admin/assistant/whatsapp/connect',{confirm:true},headers)).status,403);services.user.role='admin';
    const response=await post('/api/admin/assistant/whatsapp/connect',{confirm:true},headers);assert.equal(response.status,200);assert.equal((await response.json()).connection.qrDataUrl,'data:image/png;base64,UVI=');assert.equal(connections,1);assert.ok(contexts.some(c=>c.knowledge.duvidas.length));
    const saved=await post('/api/admin/assistant/settings',{revision:0,patch:{tone:'Acolhedor',whatsappEnabled:false,whatsappDailyLimit:25}},headers);assert.equal(saved.status,200);assert.equal((await saved.json()).piriaSync,'synced');assert.ok(contexts.some(c=>c.whatsappEnabled===false&&c.behavior.whatsappDailyLimit===25));
    assert.equal(disconnections,0);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
