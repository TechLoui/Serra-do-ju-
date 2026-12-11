import {escapeHTML as esc,localISO,addDays,money} from './domain.mjs';
import {checkoutPaymentView} from './checkout-status.mjs';
// Ensaio privado: o servidor limita categoria, tarifa e valor. Nenhum dado do titular vai à IA.
export function createTestCheckoutUI({dialog,content}) {
  let csrf,config,flow,guest={},stage=0,busy=false,error='',polling=false,events,eventFlowId;
  let stay={arrival:addDays(localISO(),1),departure:addDays(localISO(),2),adults:1,kids:0,ages:[]};
  const key='sj-controlled-checkout';
  const remember=()=>{try{sessionStorage.setItem(key,flow.id);}catch{}};
  async function api(path='',data) {
    const r=await fetch('/api/admin/checkout-test'+path,{credentials:'same-origin',...(data?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(data)}:{})});
    const value=await r.json();if(!r.ok)throw new Error(value.error||'CHECKOUT_UNAVAILABLE');return value;
  }
  function connectEvents(){if(!dialog.open||!flow?.paymentId||eventFlowId===flow.id)return;events?.close();eventFlowId=flow.id;events=new EventSource('/api/admin/checkout-test/flow/'+flow.id+'/events');events.addEventListener('payment',event=>{try{const value=JSON.parse(event.data);if(value.id!==flow?.id)return;const before=JSON.stringify([flow.state,flow.gatewayStatus,flow.syncState,flow.observedAt]);flow={...flow,...value};if(before!==JSON.stringify([flow.state,flow.gatewayStatus,flow.syncState,flow.observedAt]))render();}catch{}});}
  function apply(value){flow=value;remember();stage=flow.state==='quoted'?1:4;connectEvents();}
  async function action(task){if(busy)return;busy=true;error='';render();try{await task();}catch(e){error=e.message;}finally{busy=false;render();}}
  const button=(label,act,extra='')=>`<button type="button" class="button" data-live-action="${act}" ${busy?'disabled':''} ${extra}>${busy?'Aguarde…':label}</button>`;
  function render() {
    const names=['Estadia','Acomodação','Seus dados','Conferência','Pix'];
    let body='';
    if(!config)body='<h2>Preparando seu teste.</h2><p>Consultando a conexão segura com o Artax.</p>';
    else if(stage===0)body=`<h2>Quando a gente <em>recebe você?</em></h2><p>Ensaio autorizado · 1 adulto · sem crianças</p><form data-live-form="dates"><div class="live-fields"><label class="field">Chegada<input name="arrival" type="date" min="${localISO()}" value="${stay.arrival}" required></label><label class="field">Partida<input name="departure" type="date" min="${addDays(stay.arrival,1)}" value="${stay.departure}" required></label></div><div class="live-actions"><span>Disponibilidade e valor consultados no Artax.</span><button class="button" ${busy?'disabled':''}>${busy?'Consultando…':'Consultar acomodação'}</button></div></form>`;
    else if(stage===1)body=`<h2>Seu primeiro <em>descanso.</em></h2><p>${esc(stay.arrival)} a ${esc(stay.departure)} · 1 adulto</p><article class="live-offer"><div class="live-offer-mark" aria-hidden="true">✳</div><div><span class="eyebrow">Disponível no Artax</span><h3>${esc(flow.offer.name)}</h3><p>${esc(flow.offer.unitName)} · ${esc(flow.offer.rateplanName)}</p><small>Pré-pagamento integral. Tarifa técnica para este ensaio.</small></div><strong>${money(flow.offer.amountCents)}</strong></article><div class="live-actions"><button class="text-link" data-live-action="dates">Alterar datas</button>${button('Escolher e continuar','choose')}</div>`;
    else if(stage===2)body=`<h2>Vamos cuidar <em>dos detalhes.</em></h2><form data-live-form="guest"><div class="live-fields"><label class="field live-full">Nome completo<input name="name" autocomplete="name" value="${esc(guest.name||'')}" minlength="4" maxlength="140" required></label><label class="field">CPF<input name="document" inputmode="numeric" autocomplete="off" value="${esc(guest.document||'')}" maxlength="14" required></label><label class="field">Telefone<input name="phone" type="tel" autocomplete="tel" value="${esc(guest.phone||config.contact.phone||'')}" required></label><label class="field live-full">E-mail<input name="email" type="email" autocomplete="email" value="${esc(guest.email||config.contact.email||'')}" required></label></div><div class="live-actions"><span>Dados enviados apenas à reserva e ao pagamento.</span><button class="button" ${busy?'disabled':''}>Conferir reserva</button></div></form>`;
    else if(stage===3)body=`<h2>Tudo pronto <em>para conferir.</em></h2><div class="live-summary"><div><span>Titular</span><strong>${esc(guest.name)}</strong><small>CPF ***.***.***-${esc(guest.document.replace(/\D/g,'').slice(-2))}</small></div><div><span>Estadia</span><strong>${esc(flow.offer.name)} · 1 adulto</strong><small>${esc(stay.arrival)} a ${esc(stay.departure)}</small></div><div><span>Total · Pix integral</span><strong>${money(flow.offer.amountCents)}</strong><small>Sem pagamento automático.</small></div></div><p class="live-notice">O próximo passo registra uma reserva real de teste no Artax. Depois você poderá gerar o Pix da Cielo.</p><div class="live-actions"><button data-live-action="guest" class="text-link">Editar dados</button>${button('Registrar reserva de teste','reserve')}</div>`;
    else {
      const payment=checkoutPaymentView(flow);
      const messages={booking_registered:'Reserva registrada no Artax. Agora podemos gerar o Pix.',booking_creating:'Registrando sua reserva no Artax…',booking_verifying:'Conferindo os dados no Artax…',booking_failed:'O Artax recusou o cadastro. Confira o retorno abaixo.',booking_review:'A reserva foi criada, mas os dados precisam de conferência. O Pix está bloqueado.',booking_uncertain:'O Artax não confirmou o resultado. Não vamos repetir o cadastro automaticamente.',pix_creating:'Gerando o Pix na Cielo…',pix_recording:'Salvando a referência do Pix…',pix_ready:'Pix gerado. O pagamento ainda não foi realizado.',pix_failed:'A Cielo recusou a geração do Pix.',pix_uncertain:'O resultado do Pix precisa de conferência. Nenhuma nova cobrança será tentada automaticamente.'};
      body=`<h2>${payment.title}</h2><p role="status" aria-live="polite">${esc(payment.message||messages[flow.state]||flow.state)}</p><div class="live-summary"><div><span>Acomodação</span><strong>${esc(flow.offer.name)}</strong><small>${money(flow.offer.amountCents)} · ${esc(flow.reference)}</small></div><div><span>Reserva Artax</span><strong>${esc(flow.pmsBookingId||'Aguardando confirmação')}</strong><small>${esc(payment.note||'Pagamento separado da confirmação da hospedagem.')}</small></div></div>${payment.kind==='paid'?`<div class="live-payment-received"><span aria-hidden="true">✓</span><div><strong>${money(flow.offer.amountCents)} recebidos via Pix</strong><p>Pagamento validado pela Cielo. Você não precisa pagar novamente.</p></div></div>`:''}${flow.lastError?`<p class="live-notice" role="alert">${esc(flow.lastError.code)} · HTTP ${flow.lastError.httpStatus}${flow.lastError.providerCode?' · Código '+esc(flow.lastError.providerCode):''}${flow.lastError.fields?.length?' · Campos: '+esc(flow.lastError.fields.join(', ')):''}</p>`:''}`;
      if(flow.state==='booking_registered')body+=`<div class="live-actions"><span>Pix Cielo · R$ 5,00 · validade de 30 minutos.</span>${button('Gerar Pix de R$ 5,00','pix')}</div>`;
      if(payment.showPix)body+=`<div class="live-pix"><img src="${esc(flow.qrImage)}" width="210" height="210" alt="QR Code Pix da reserva de teste"><div><label class="field">Pix copia e cola<textarea readonly rows="4">${esc(flow.pix)}</textarea></label>${button('Copiar código Pix','copy')}<p>Após pagar, aguarde a validação automática da Cielo.</p></div></div>`;
    }
    content.innerHTML=`<header class="checkout-header"><img src="assets/logo.png" alt="Serra do Juá"><span>Reserva assistida · teste real de R$ 5</span><button class="icon-button" data-live-action="close" aria-label="Fechar reserva">×</button></header><nav class="checkout-steps" aria-label="Etapas da reserva">${names.map((n,i)=>`<span class="${i===stage?'active':''}" ${i===stage?'aria-current="step"':''}>${i+1}. ${n}</span>`).join('')}</nav><section class="checkout-body">${body}${error?`<p class="form-error" role="alert">${esc(error)}${error==='SESSION_EXPIRED'?` · <a href="/admin">Entrar no painel</a>`:''}</p>`:''}</section>`;
  }
  content.addEventListener('submit',event=>{
    const form=event.target.closest('[data-live-form]');if(!form)return;event.preventDefault();if(busy)return;
    const data=Object.fromEntries(new FormData(form));
    if(form.dataset.liveForm==='dates'){stay={...stay,...data};void action(async()=>{apply(await api('/quote',{stay}));});}
    else{guest=data;stage=3;render();}
  });
  content.addEventListener('click',event=>{
    const act=event.target.closest('[data-live-action]')?.dataset.liveAction;if(!act||busy)return;
    if(act==='close'){dialog.close();return;}
    if(act==='choose')stage=2;
    if(act==='dates')stage=0;
    if(act==='guest')stage=2;
    if(act==='reserve'){void action(async()=>apply(await api('/flow/'+flow.id+'/reserve',{guest})));return;}
    if(act==='pix'){void action(async()=>apply(await api('/flow/'+flow.id+'/pix',{})));return;}
    if(act==='copy'){void navigator.clipboard.writeText(flow.pix).then(()=>{error='Código Pix copiado.';render();});return;}
    render();
  });
  dialog.addEventListener('close',()=>{events?.close();events=null;eventFlowId=null;});
  setInterval(async()=>{if(!dialog.open||busy||polling||!flow?.paymentId)return;polling=true;try{const fresh=await api('/flow/'+flow.id);if(JSON.stringify([flow.gatewayStatus,flow.syncState,flow.state])!==JSON.stringify([fresh.gatewayStatus,fresh.syncState,fresh.state])){flow=fresh;render();}}catch{}finally{polling=false;}},15000);
  return {async open(){dialog.classList.remove('assisted-booking');dialog.classList.add('live-checkout');document.querySelector('#booking-assistant').hidden=true;if(!dialog.open)dialog.showModal();render();await action(async()=>{const r=await fetch('/api/auth/session',{credentials:'same-origin'}),s=await r.json();if(!r.ok)throw new Error(s.error||'SESSION_EXPIRED');csrf=s.csrf;config=await api();let id;try{id=sessionStorage.getItem(key);}catch{}if(id){apply(await api('/flow/'+id));stay=flow.stay;guest={};}connectEvents();});}};
}
