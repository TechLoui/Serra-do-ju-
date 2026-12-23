import test from 'node:test';
import assert from 'node:assert/strict';

async function browser({ path='/', choice=null, legacy=false, hostname='www.serradojua.com.br' }={}) {
  const storage=new Map(),scripts=[],events={};
  if(choice)storage.set('sj-consent-v2',JSON.stringify({choice}));
  if(legacy)storage.set('sj-consent-v1',JSON.stringify({choice:'all'}));
  globalThis.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
  globalThis.location={hostname,origin:'https://'+hostname,pathname:path,href:'https://'+hostname+path+'?email=private@example.com#continuar=private-token'};
  globalThis.window={addEventListener:(name,fn)=>{events[name]=fn;}};
  globalThis.document={referrer:'https://www.serradojua.com.br/reserva?cpf=private#continuar=secret',
    head:{append:script=>scripts.push(script)},querySelector:()=>({querySelector:()=>null}),createElement:()=>({})};
  const mod=await import('../public/google-tag.mjs?test='+crypto.randomUUID());
  mod.initGoogleTagManager();
  return {...mod,scripts,storage,events,commands:()=>Array.from(window.dataLayer||[],args=>args.event?args:Array.from(args))};
}

test('GTM carrega sem escolha, com recusa ou escolha antiga; armazenamento permanece negado',async()=>{
  for(const options of [{},{choice:'essential'},{legacy:true}]) {
    const b=await browser(options);
    assert.equal(b.scripts.length,1);
    assert.equal(b.commands()[0][2].ad_storage,'denied');
    assert.equal(b.commands()[0][2].analytics_storage,'denied');
    assert.equal(b.commands()[0][2].ad_user_data,'denied');
    assert.equal(b.commands()[0][2].ad_personalization,'denied');
    assert.equal(b.commands().filter(item=>item[0]==='config').length,0);
    const start=b.commands().find(item=>item.event==='gtm.js');
    assert.ok(start['gtm.start']>0);
  }
});

test('Aceite carrega a tag uma vez e exclui parâmetros, tokens e personalização',async()=>{
  const b=await browser({path:'/reserva'});
  b.saveConsent('all');b.initGoogleTagManager();b.saveConsent('all');
  assert.equal(b.scripts.length,1);
  assert.equal(b.scripts[0].src,'https://www.googletagmanager.com/gtm.js?id=GTM-PFQB9SH9');
  assert.equal(b.scripts[0].async,true);
  const configs=b.commands().filter(item=>item[0]==='config');
  assert.equal(configs.length,0,'Nenhuma instalação direta do Google Ads deve duplicar as tags do GTM');
  const settings=b.commands().find(item=>item[0]==='set');
  assert.deepEqual(settings[1],{page_location:'https://www.serradojua.com.br/reserva',page_referrer:'https://www.serradojua.com.br/reserva',allow_ad_personalization_signals:false,allow_enhanced_conversions:false,ads_data_redaction:true,url_passthrough:false});
  assert.equal(b.commands().filter(item=>item.event==='gtm.js').length,1);
  assert.equal(b.commands().at(-1)[2].ad_storage,'granted');
  b.saveConsent('essential');
  assert.equal(b.commands().at(-1)[2].ad_storage,'denied');
  assert.equal(b.readConsent().choice,'essential');
  assert.equal(b.saveConsent('invalid'),false);
});

test('Consentimento persistido é reutilizado e mudanças entre abas são respeitadas',async()=>{
  const b=await browser({choice:'all'});
  assert.equal(b.scripts.length,1);
  assert.equal(b.commands()[0][2].ad_storage,'granted');
  b.storage.set(b.CONSENT_KEY,JSON.stringify({choice:'essential'}));
  b.events.storage({key:b.CONSENT_KEY});
  assert.equal(b.commands().at(-1)[2].analytics_storage,'denied');
});

test('Áreas administrativas e ambientes locais não carregam GTM',async()=>{
  for(const options of [{path:'/admin'},{path:'/clientes'},{hostname:'localhost'}]) {
    const b=await browser({...options,choice:'all'});
    assert.equal(b.scripts.length,0);
    assert.deepEqual(b.commands(),[]);
  }
});
