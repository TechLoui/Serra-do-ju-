import {guestCounter,mountGuestCounters} from './guest-counter.mjs';
import {escapeHTML as esc,money,dateLabel,validateStay,partyLabel,localISO,MAX_ADULTS} from './domain.mjs';
import {installmentOptions,installmentLabel} from './installments.mjs';
import {roomPhotos,roomPhotosMarkup} from './room-photos.mjs?v=20261218-quartos';
import {openPhotoPreview} from './photo-preview.mjs';
import {priceCalendarMarkup,mountPriceCalendar} from './price-calendar.mjs';
import { mountStayCalendar } from "./stay-calendar.mjs";
import { ageFields, clearOffers, collectRoomParty, groupOptions, resizeRooms, roomBreakdown, roomCountField, roomPartyFields } from "./booking-rooms.mjs?v=20261218-quartos";
const root=document.querySelector('#reservation');
let state,csrf,stage=0,busy=false,error='',polling=false;
const fields=['arrival','departure','adults','kids','ages','first_name','last_name','email','phone','note','categoryPreference','occasion','paymentMethod','installments'];
const draft=()=>Object.fromEntries(fields.map(k=>[k,state.draft[k]]));
async function api(path='',method='GET',data){
 const response=await fetch('/api/booking/continuation'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json',...(csrf?{'X-Booking-CSRF':csrf}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const result=await response.json();if(!response.ok){const e=Error(result.error);e.code=result.error;throw e;}if(result.csrf)csrf=result.csrf;return result;
}
function capture(){
 const form=root.querySelector('form');if(!form||!state)return;
 const values = new FormData(form);
 const oldDates = [state.draft.arrival, state.draft.departure];
 const oldParty = [state.draft.adults, state.draft.kids, state.draft.ages.join(",")];
 for(const [key,value]of values){
  if(key==='document')state.document=value;
  else if(key==='birthDate')state.birthDate=value;
  else if(fields.includes(key))state.draft[key]=['adults','kids','installments'].includes(key)?value===''?null:Number(value):value;
 }
 if(form.querySelector('[name=kids]'))state.draft.ages=Array.from({length:state.draft.kids||0},(_,i)=>{const v=form.querySelector(`[name=age-${i}]`)?.value;return v===undefined||v===''?null:Number(v);});
 if (form.dataset.step !== "dates") return;
 const existing = state.selection?.rooms;
 const dateChanged = oldDates.some((value, index) => value !== [state.draft.arrival, state.draft.departure][index]);
 if (existing) {
   let partyChanged = false;
   const rooms = existing.map((room, index) => {
     const prefix = `room-${index}-`;
     const adults = Number(values.get(prefix + "adults"));
     const kids = Number(values.get(prefix + "kids"));
     const ages = Array.from({ length: kids }, (_, ageIndex) => {
       const value = values.get(prefix + "age-" + ageIndex);
       return value === null || value === "" ? null : Number(value);
     });
     partyChanged ||= adults !== room.adults || kids !== room.kids || JSON.stringify(ages) !== JSON.stringify(room.ages);
     return { ...room, adults, kids, ages };
   });
   collectRoomParty(state.draft, rooms);
   state.selection = { rooms: dateChanged || partyChanged ? clearOffers(rooms) : rooms };
   if (dateChanged || partyChanged) state.offer = null;
 } else if (dateChanged || oldParty.join("|") !== [state.draft.adults, state.draft.kids, state.draft.ages.join(",")].join("|")) {
   state.selection = null;
   state.offer = null;
 }
}
async function save(){capture();state=await api('','PATCH',{draft:draft(),document:state.document,birthDate:state.birthDate||'',selection:state.selection,revision:state.revision});}
async function action(fn,focusId){if(busy)return;busy=true;error='';root.setAttribute('aria-busy','true');root.insertAdjacentHTML('beforeend','<p id="reservation-busy" role="status">Salvando seu planejamento…</p>');try{await fn();}catch(e){error=({CUSTOMER_BIRTH_DATE_INVALID:'Confira a data de nascimento informada.',BOOKING_GUEST_INCOMPLETE:'Complete nome, sobrenome, e-mail, celular e CPF válido em Seus dados.',BOOKING_NO_AVAILABILITY:'O Artax não retornou oferta para esta estadia. Consulte novamente.',BOOKING_AMOUNT_LIMIT:'O valor ultrapassa o limite de operação configurado pela pousada.',BOOKING_PRICE_CHANGED:'As condições mudaram. Consulte novamente antes de confirmar.',BOOKING_ALREADY_REGISTERED:'A reserva já foi registrada; o planejamento não pode ser alterado nesta etapa.',BOOKING_INVENTORY_BUSY:'Outra reserva está em andamento para esta acomodação. Consulte novamente.',BOOKING_QUOTE_EXPIRED:'A cotação expirou. Consulte novamente.',BOOKING_ROOM_RATEPLAN_MISMATCH:'Escolha o mesmo plano tarifário para todos os quartos.',BOOKING_ROOM_OCCUPANCY_MISMATCH:'Para repetir uma categoria na mesma reserva, use a mesma composição de hóspedes.',BOOKING_ROOMS_INCOMPLETE:'Escolha uma oferta para cada quarto antes de continuar.',BOOKING_ROOM_PARTY_MISMATCH:'Confira como os hóspedes foram distribuídos pelos quartos.'})[e.code]|| (e.code==='CONTINUATION_CONFLICT'?'Seu planejamento foi alterado em outra aba. Recarregue para continuar.':/EXPIRED|SESSION_REQUIRED/.test(e.code||'')?'Este planejamento expirou. Volte ao site ou peça um novo link à Piria.':'Não conseguimos salvar agora. Revise os campos e tente novamente.');}finally{busy=false;root.removeAttribute('aria-busy');render();const heading=(focusId&&document.getElementById(focusId))||root.querySelector('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',behavior:'instant'});}}}
function field(name,label,type='text',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${esc(name==='document'?state.document:name==='birthDate'?state.birthDate||'':state.draft[name]||'')}" ${extra}></label>`;}
function selectParty(name,label,min,max){return guestCounter({name,label,min,max,value:state.draft[name]});}
function summary(){const d=state.draft,category=state.availability?.categories.find(c=>c.id===String(state.selection?.roomTypeId));return `<aside class="reservation-summary"><p class="eyebrow">Seu planejamento</p><h2>Um tempo para você.</h2><dl><div><dt>Chegada e partida</dt><dd>${d.arrival?dateLabel(d.arrival):'A informar'} → ${d.departure?dateLabel(d.departure):'A informar'}</dd></div><div><dt>Quem vem</dt><dd>${d.adults!==null&&d.kids!==null?esc(partyLabel(d,true)):'A informar'}</dd></div><div><dt>Titular</dt><dd>${esc([d.first_name,d.last_name].filter(Boolean).join(' ')||'A informar')}</dd></div><div><dt>Acomodação</dt><dd>${esc(category?.name||state.offer?.name||state.flow?.offer?.name||(state.selection?.rooms?.length ? state.selection.rooms.length+' quartos' : null)||d.categoryPreference||'A escolher')}</dd></div><div><dt>Pagamento</dt><dd>${d.paymentMethod==='credit'?'Cartão de crédito':'Pix'}</dd></div><div><dt>Total do período</dt><dd>${state.offer?money(state.offer.amountCents):'A confirmar na consulta'}</dd></div></dl>${roomBreakdown(state.offer)}<p class="muted">${state.flow?.pmsBookingId?'Reserva registrada no Artax. Pagamento acompanhado separadamente.':'Planejamento salvo por 30 minutos. Ainda não é uma reserva.'}</p></aside>`;}
function dates(){
 state.draft.adults ??= 1;
 state.draft.kids ??= 0;
 const rooms = state.selection?.rooms;
 return `<h2>Quando a gente recebe você?</h2><form data-step="dates">
  <div class="form-grid">${field("arrival","Chegada","date",`required min="${localISO()}"`)}${field("departure","Partida","date",`required min="${state.draft.arrival || localISO()}"`)}</div>
  ${roomCountField(rooms)}
  ${rooms ? roomPartyFields(rooms) : `<div class="form-grid">${selectParty("adults","Adultos",1,MAX_ADULTS)}${selectParty("kids","Crianças",0,4)}${ageFields(state.draft)}</div>${priceCalendarMarkup()}`}
  <div class="actions"><button class="primary" ${busy ? "disabled" : ""}>Consultar acomodações ↗</button></div></form>`;
}
function categories(){const data=state.availability;if(!data)return `<h2>Seu lugar na Serra.</h2><p class="notice">${state.availabilityError?'A consulta está indisponível agora. Seus dados continuam salvos. Tente novamente.':'Precisamos das datas, dos hóspedes e das idades das crianças para consultar.'}</p><button class="primary" data-stage="0">Revisar estadia</button>`;
 if (state.selection?.rooms) return groupOptions(state);
 return `<h2>Seu lugar na Serra.</h2><p class="notice">${data.requiresMultipleRooms?'Distribua os hóspedes em mais de um quarto para consultar as opções da estadia.':data.state==='awaiting_rates'?'As tarifas online estão em preparação. Conheça as categorias e fale com a equipe para conferir sua estadia.':data.offers.length?'Valores consultados para todo o período. A consulta não bloqueia acomodação.':'Não encontramos ofertas para estas datas e hóspedes. Você pode alterar o período ou consultar a equipe.'}</p>${data.categories.map(c=>`<article class="room-option ${c.id===String(state.selection?.roomTypeId)?'is-selected':''}">${roomPhotosMarkup(c)}<div class="room-option-info"><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p><small>Até ${c.capacity.adults} adultos · ${c.capacity.kids?`até ${c.capacity.kids} criança${c.capacity.kids>1?'s':''}`:'sem crianças'} · máximo de ${c.capacity.total} hóspedes</small>${data.offers.filter(o=>o.categoryId===c.id).map(o=>`<p><strong>${money(o.amountCents)}</strong> · ${esc(o.rateplanName)}</p><button class="secondary" data-offer="${esc(o.id)}">Escolher esta oferta ↗</button>`).join('')}</div></article>`).join('')}<div class="actions"><button class="secondary" data-stage="0">Alterar datas</button><button class="secondary" data-add-rooms>Reservar mais de um quarto</button><button class="primary" data-stage="2">Continuar meu planejamento ↗</button></div>`;}
function guest(){return `<h2>Como podemos chamar você?</h2><p>Os dados que você informou já estão aqui. Complete apenas o que falta.</p><form data-step="guest"><div class="form-grid">${field('first_name','Nome','text','autocomplete="given-name" maxlength="80" required')}${field('last_name','Sobrenome','text','autocomplete="family-name" maxlength="100" required')}${field('email','E-mail','email','autocomplete="email" maxlength="150" required')}${field('phone','Celular com DDD','tel','autocomplete="tel" maxlength="20" required')}${field('document','CPF do titular','text','inputmode="numeric" autocomplete="off" maxlength="25" required')}${field('birthDate','Data de nascimento (opcional)','date','autocomplete="bday" min="1900-01-01" max="'+localISO()+'" aria-describedby="birthday-purpose"')}<label>Como prefere pagar?<select name="paymentMethod"><option value="pix" ${state.draft.paymentMethod==='pix'?'selected':''}>Pix</option><option value="credit" ${state.draft.paymentMethod==='credit'?'selected':''}>Cartão de crédito</option></select></label></div><p class="muted">O CPF fica neste formulário e não é enviado à conversa da Piria.</p><p id="birthday-purpose" class="muted">Se você informar a data de nascimento, a pousada poderá lembrar do seu aniversário.</p><div class="actions"><button type="button" class="secondary" data-stage="1">Acomodações</button><button class="primary" ${busy?'disabled':''}>Ir para pagamento ↗</button></div></form>`;}
function payment(){
 const d=state.draft,f=state.flow,offer=state.offer;
 const summary=f?.paymentReceived
  ? f.reservationConfirmed
    ? '<h2>Reserva confirmada.</h2><p class="notice" role="status">O Pix foi recebido e a hospedagem está confirmada no Artax.</p>'
    : '<h2>Pagamento recebido.</h2><p class="notice" role="status">'+(f.pmsPaymentRecorded
      ? 'Seu Pix já consta na reserva. A pousada ainda precisa confirmar a hospedagem.'
      : 'A Cielo confirmou seu Pix. Estamos conferindo o lançamento junto à pousada.')+'</p><button class="secondary" data-refresh-payment>Atualizar situação</button>'
  : f?.pix?'<h2>Seu Pix está pronto.</h2><p>Aguardando a confirmação automática do pagamento.</p>':'<h2>Confira e conclua sua reserva.</h2>';
 const details=f?'<p><strong>Referência:</strong> '+esc(f.reference)+(f.pmsBookingId?' · <strong>Reserva Artax:</strong> '+esc(String(f.pmsBookingId)):'')+'</p>':'';
 const pix=f?.pix&&!f.paymentReceived?'<img class="reservation-pix" src="'+esc(f.qrImage)+'" width="260" height="260" alt="QR Code do Pix"><label>Pix copia e cola<textarea readonly rows="4">'+esc(f.pix)+'</textarea></label><div class="actions"><button class="primary" data-copy-pix>Copiar código Pix</button><button class="secondary" data-refresh-payment>Conferir pagamento</button></div><p class="muted">Após pagar, esta tela atualiza automaticamente. Não gere outro pagamento.</p>':'';
 const awaitingPix=f?.state==='booking_registered'&&!f.paymentId;
 const error=awaitingPix&&f.lastError
  ? '<p class="notice">A pré-reserva está no Artax. Estamos conferindo as acomodações para liberar o Pix.</p><div class="actions"><button class="primary" data-retry-pix>Tentar gerar Pix ↗</button></div>'
  : f?.lastError?'<p class="reservation-error">A equipe precisa conferir esta etapa da reserva ('+esc(f.lastError)+').</p>':'';
 const active=!!f&&f.state!=='quoted';
 const options=offer&&d.paymentMethod==='credit'?installmentOptions(offer.amountCents,state.billing):[];
 return summary+details+error+pix+(active?'':
 '<p>Os dados que você já informou acompanham esta etapa.</p><div class="payment-choice"><button data-payment="pix" aria-pressed="'+(d.paymentMethod==='pix')+'">Pix</button><button data-payment="credit" aria-pressed="'+(d.paymentMethod==='credit')+'">Cartão de crédito</button></div><div class="card-stage">'+
 (offer?'<h3>'+esc(offer.name)+'</h3>'+roomBreakdown(offer)+'<p><strong>'+money(offer.amountCents)+'</strong> · total da estadia</p><p>O Pix será emitido pelo valor integral acima.</p><p>'+esc(offer.cancellationPolicy||'Confira as condições com a pousada antes de confirmar.')+'</p><p>'+esc(offer.prepaymentPolicy||'Pagamento integral da reserva por Pix.')+'</p>':'<p class="notice">O Artax não retornou uma oferta para as datas e hóspedes informados. Altere o período ou fale com a equipe para liberar uma tarifa no sistema.</p>')+
 (options.length?'<form data-step="installments"><label>Parcelamento<select name="installments">'+options.map(p=>'<option value="'+p.installments+'" '+(d.installments===p.installments?'selected':'')+'>'+esc(installmentLabel(p))+'</option>').join('')+'</select></label></form>':'')+
 (offer&&state.bookingEnabled?(d.paymentMethod==='pix'?'<label class="reservation-accept"><input type="checkbox" id="reservation-terms">Conferi meus dados, a acomodação, o valor total e as condições. Quero registrar a reserva e gerar o Pix.</label><div class="actions"><button class="primary" data-pay-reservation>Confirmar reserva e gerar Pix ↗</button></div>':'<p class="notice">A autenticação de cartão da Cielo está indisponível. Seu preenchimento está preservado. Você pode concluir por Pix ou falar com a pousada.</p>'):'')+
 '<div class="actions"><button class="secondary" data-stage="1">Revisar acomodação</button><button class="secondary" data-stage="2">Revisar meus dados</button><a class="secondary" href="https://wa.me/5562991716468" target="_blank" rel="noopener">Falar com a pousada ↗</a></div></div>');
}
function render(){if(!state){root.innerHTML=`<div class="reservation-panel"><h1>Seu próximo encontro.</h1><p>${esc(error||'Comece seu planejamento ou abra o link enviado pela Piria para recuperar os dados já informados.')}</p><button class="primary" data-start>Planejar minha estadia ↗</button></div>`;return;}root.innerHTML=`<div class="reservation-heading"><p class="eyebrow">Serra do Juá · Sua estadia</p><h1>O descanso começa aqui.</h1></div><div class="reservation-layout"><section class="reservation-panel"><nav class="reservation-steps" aria-label="Etapas da reserva">${['Estadia','Acomodação','Seus dados','Pagamento'].map((label,i)=>`<button data-stage="${i}" ${stage===i?'aria-current="step"':''}>${i+1}. ${label}</button>`).join('')}</nav>${error?`<p class="reservation-error" role="alert">${esc(error)}</p>`:''}${[dates,categories,guest,payment][stage]()}</section>${summary()}</div>`;mountGuestCounters(root);
  mountStayCalendar(root.querySelector('form[data-step="dates"]'), { onSelect: () => {
    capture();
    root.querySelector('.reservation-summary').outerHTML = summary();
  } });
  mountPriceCalendar(root,{readStay:()=>{capture();return state.draft;},onSelect:dates=>{capture();Object.assign(state.draft,dates);state.selection=null;state.offer=null;render();}});}
root.addEventListener("submit", event => {
  event.preventDefault();
  if (!state || busy) return;
  const kind = event.target.dataset.step;
  capture();
  const issue = kind === "dates" ? validateStay(state.draft) : "";
  if (issue) {
    error = issue;
    render();
    root.querySelector("[role=alert]")?.scrollIntoView({ block: "nearest" });
    return;
  }
  void action(async () => {
    await save();
    stage = kind === "dates" ? 1 : 3;
  });
});
root.addEventListener("change", event => {
  const name = event.target.name || "";
  if (name === "installments") {
    void action(save);
    return;
  }
  if (name !== "roomCount" && name !== "kids" && !/^room-\d+-kids$/.test(name)) return;
  const delta = document.activeElement?.dataset.guestDelta;
  capture();
  if (name === "roomCount") {
    const rooms = resizeRooms(state.selection?.rooms || [state.draft], Number(event.target.value));
    collectRoomParty(state.draft, rooms);
    state.selection = rooms.length > 1 ? { rooms } : null;
    state.offer = null;
    state.draft.categoryPreference = "";
  }
  render();
  if (delta) root.querySelector(`[name="${name}"]`)?.closest("[data-guest-counter]")?.querySelector(`[data-guest-delta="${delta}"]`)?.focus({ preventScroll: true });
});
root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button||busy)return;
if(button.hasAttribute('data-room-photo')){const c=state.availability?.categories.find(c=>c.id===button.dataset.roomPhoto);if(c)openPhotoPreview(roomPhotos(c),Number(button.dataset.roomPhotoIndex),button);return;}
if (button.dataset.selectRoom !== undefined || button.dataset.unselectRoom !== undefined) {
  const index = Number(button.dataset.selectRoom ?? button.dataset.unselectRoom);
  void action(async () => {
    const offer = state.availability.roomOffers[index].find(item => item.id === button.dataset.groupOffer);
    const choice = offer ? { roomTypeId: Number(offer.roomTypeId), rateplanId: Number(offer.rateplanId) } : { roomTypeId: null, rateplanId: null };
    const selection = { rooms: state.selection.rooms.map((item, i) => i === index ? { ...item, ...choice } : item) };
    state = await api("", "PATCH", { draft: draft(), document: state.document, birthDate: state.birthDate || "", selection, revision: state.revision });
  }, `booking-room-${index}`);
  return;
}
if (button.hasAttribute("data-add-rooms")) {
  const rooms = resizeRooms([state.draft], 2);
  state.draft.categoryPreference = "";
  collectRoomParty(state.draft, rooms);
  state.selection = { rooms };
  state.offer = null;
  stage = 0;
  render();
  root.querySelector("[name=roomCount]")?.closest("[data-guest-counter]")?.querySelector("button")?.focus();
  return;
}
if(button.hasAttribute('data-copy-pix')){void navigator.clipboard.writeText(state.flow.pix).then(()=>{button.textContent='Código copiado ✓';});return;}
if(button.hasAttribute('data-refresh-payment')){void action(async()=>{state=await api('/refresh','POST',{});});return;}
if(button.hasAttribute('data-retry-pix')){void action(async()=>{state=await api('/pay','POST',{acceptedTerms:true});});return;}
if(button.hasAttribute('data-pay-reservation')){const accepted=root.querySelector('#reservation-terms')?.checked===true;if(!accepted){error='Confira e aceite as condições antes de confirmar.';render();return;}void action(async()=>{if(!state.flow){await save();state=await api('/quote','POST',{});}state=await api('/pay','POST',{acceptedTerms:true});});return;}
if(button.hasAttribute('data-start')){void action(async()=>{const created=await fetch('/api/booking/continuations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft:{adults:1,kids:0,ages:[]}})});const value=await created.json();if(!created.ok)throw Error();await api('/claim','POST',{token:new URL(value.url).hash.split('=')[1]});state=await api();stage=0;});return;}if(button.hasAttribute('data-stage')){const next=Number(button.dataset.stage);if(next>stage&&state.selection?.rooms&&!state.offer&&next>1){error='Consulte as acomodações e escolha uma oferta para cada quarto.';render();return;}if(stage===0&&next!==0&&state.selection?.rooms&&validateStay(state.draft)){error='Confira as datas, os hóspedes e as idades antes de avançar.';render();return;}void action(async()=>{await save();stage=next;});}if(button.dataset.payment)void action(async()=>{state.draft.paymentMethod=button.dataset.payment;await save();});if(button.dataset.offer)void action(async()=>{const offer=state.availability.offers.find(o=>o.id===button.dataset.offer);if(!offer)throw Error();state.selection={roomTypeId:Number(offer.roomTypeId),rateplanId:Number(offer.rateplanId)};state.draft.categoryPreference=offer.name;await save();stage=2;});});
const openRooms = new URLSearchParams(location.search).get('quartos') === '2';
const access=/^#continuar=([\w-]{43})$/.exec(location.hash)?.[1];
if(location.hash)history.replaceState(null,'',location.pathname);
try{if(access)await api('/claim','POST',{token:access});state=await api();stage=state.flow||state.draft.paymentMethod==='credit'?3:state.draft.first_name?2:0;if(openRooms&&!state.flow&&!state.selection?.rooms){const rooms=resizeRooms([state.draft],2);collectRoomParty(state.draft,rooms);state.selection={rooms};state.offer=null;state.draft.categoryPreference='';stage=0;}}catch(e){error=access?'Este link expirou ou já foi aberto. Peça um novo link à Piria para recuperar seu planejamento.':'';}render();

setInterval(async()=>{if(!state?.flow?.paymentId||state.flow.paymentReceived||busy||polling||document.hidden)return;polling=true;try{state=await api('/refresh','POST',{});render();}catch{}finally{polling=false;}},5000);
