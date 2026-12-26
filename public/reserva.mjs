import { mountGuestCounters } from "./guest-counter.mjs";
import { initGoogleTagManager } from './google-tag.mjs';
initGoogleTagManager();
import { escapeHTML as esc, money, dateLabel, validateStay, validateParty, partyLabel, businessToday, localISO, parseDate, validCPF } from "./domain.mjs";
import { installmentOptions, installmentLabel } from "./installments.mjs";
import { roomPhotos } from "./room-photos.mjs?v=20261218-quartos";
import { openPhotoPreview } from "./photo-preview.mjs";
import { inlineStayCalendarMarkup, mountInlineStayCalendar } from "./stay-calendar.mjs?v=20261218-etapas";
import { priceCalendarMarkup, mountPriceCalendar } from "./price-calendar.mjs?v=calendario-cores";
import { collectRoomParty, roomBreakdown } from "./booking-rooms.mjs?v=20261218-quartos";
import { canAddRoom, cartDetails, cartMarkup, paymentIcon, restoreRoomCart, readRoomParty, roomParty, roomPickerMarkup, roomOccupancyPrompt } from "./room-picker.mjs?v=precos-por-pagamento";
import { authorizeCardInBrowser, cardFields, fillBillingFromHolder, validCardFields } from './booking-card.mjs?v=endereco-do-titular';
import { bookingConfirmationStatus, bookingSuccessMarkup } from './booking-success.mjs';
import { bookingTermsMarkup } from './booking-terms.mjs';
import { cardRecovery, cardRecoveryMarkup } from './card-recovery.mjs';
const root=document.querySelector('#reservation');
let state,csrf,stage=0,busy=false,error='',polling=false;
let guestStep=0;
let cardFailureCode='',cardOutcomeUnknown=false;
let cart=new Map(),roomsData=null,occupancy=roomParty({}),roomSearchError='';
const couponMessages={
 BOOKING_COUPON_FORMAT:'Use até 8 letras ou números.',
 BOOKING_COUPON_INVALID:'Cupom indisponível para este período. Confira o código ou tente outro.',
 BOOKING_COUPON_RESTRICTED:'Este cupom não cobre todos os quartos ou a tarifa selecionada.',
 BOOKING_COUPON_AMOUNT:'Este cupom não pode ser aplicado ao valor desta estadia.',
 BOOKING_COUPON_PROMOTION_BETTER:'A promoção do site já oferece um preço menor para esta estadia.',
 BOOKING_COUPON_UNAVAILABLE:'A consulta de cupons está indisponível. Tente aplicar novamente.',
 ARTAX_INVALID_RESPONSE:'A consulta de cupons está indisponível. Tente aplicar novamente.',
 ARTAX_COUPON_REJECTED:'O Artax recusou o cupom para esta reserva. Confira o código e os dados do titular.',
};
const couponRejected=()=>state?.couponError==='ARTAX_COUPON_REJECTED';
const bookingStarted=()=>state?.flow&&!['quoted','card_declined'].includes(state.flow.state)&&!couponRejected();
const cardErrors={
 CIELO_CARD_3DS_FAILED:'O banco não confirmou a autenticação. Confira no app do banco ou tente outro cartão.',
 CIELO_CARD_3DS_UNAVAILABLE:'Esse cartão não está habilitado para a autenticação do banco. Tente outro cartão ou escolha Pix.',
 CIELO_CARD_3DS_CONNECTION:'A autenticação do cartão não pôde ser iniciada. Confira sua conexão e tente novamente.',
 CIELO_CARD_SCRIPT_FAILED:'A conexão segura com a Cielo falhou. Recarregue o checkout para tentar novamente.',
 CIELO_CARD_TIMEOUT:'O prazo para autenticar terminou. Abra novamente a etapa de pagamento.',
 CIELO_CARD_INVALID:'Confira número, validade e código de segurança do cartão.',
 CIELO_CARD_AMEX_UNAVAILABLE:'A autenticação American Express ainda está indisponível. Escolha outro cartão ou Pix.',
 CIELO_CARD_TOKEN_FAILED:'A Cielo não conseguiu processar os dados do cartão. Nenhuma cobrança foi enviada. Tente novamente.',
 CIELO_CARD_AUTHENTICATION_INVALID:'A autenticação do cartão está incompleta. Tente outro cartão.',
 CIELO_CARD_DECLINED:'O cartão foi recusado. Você pode tentar outro cartão ou pagar por Pix.',
 BOOKING_CARD_SESSION_EXPIRED:'A sessão do cartão expirou. Abra novamente a etapa de pagamento.',
 BOOKING_INSTALLMENTS_INVALID:'Confira o parcelamento e tente novamente.',
 ARTAX_CREDIT_PAYMENT_METHOD_REQUIRED:'A pousada precisa validar esta bandeira no sistema de reservas. Escolha outro cartão ou Pix.',
};
const fields=['arrival','departure','adults','kids','ages','first_name','last_name','email','phone','note','categoryPreference','occasion','paymentMethod','installments'];
const addressFields = [
  ['zip_code','CEP ou código postal','autocomplete="section-holder postal-code" maxlength="15"'],
  ['state','UF','autocomplete="section-holder address-level1" maxlength="2" autocapitalize="characters"'],
  ['street','Rua ou avenida','autocomplete="section-holder address-line1" maxlength="150"'],
  ['street_number','Número','maxlength="25"'],
  ['neighborhood','Bairro','autocomplete="section-holder address-level3" maxlength="100"'],
  ['city','Cidade','autocomplete="section-holder address-level2" maxlength="100"'],
  ['country','País (código de 3 letras)','maxlength="3" autocapitalize="characters"'],
];
const draft=()=>Object.fromEntries(fields.map(k=>[k,state.draft[k]]));
function birthDateFromText(value) {
  const text = (value || '').trim();
  if (!text) return '';
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text) || /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  const iso = match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : text;
  return parseDate(iso) && iso >= '1900-01-01' && iso <= localISO() ? iso : null;
}

function displayBirthDate(value) {
  return parseDate(value) ? value.split('-').reverse().join('/') : value || '';
}

function formatBirthDateInput(input, inputType) {
  const value = input.value;
  const caret = input.selectionStart ?? value.length;
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const groups = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean);
  const deleting = inputType?.startsWith('delete');
  const separator = !deleting && [2, 4].includes(digits.length) ? '/' : '';
  const date = !deleting && caret === value.length ? birthDateFromText(value) : null;
  const formatted = date ? displayBirthDate(date) : groups.join('/') + separator;
  if (value === formatted) return;

  input.value = formatted;
  if (caret === value.length) return;
  const digitsBeforeCaret = value.slice(0, caret).replace(/\D/g, '').length;
  const previousDigit = [...formatted.matchAll(/\d/g)][digitsBeforeCaret - 1];
  let position = previousDigit ? previousDigit.index + 1 : 0;
  if (formatted[position] === '/' && inputType !== 'deleteContentBackward') position++;
  input.setSelectionRange(position, position);
}

async function api(path='',method='GET',data){
 const response=await fetch('/api/booking/continuation'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json',...(csrf?{'X-Booking-CSRF':csrf}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result)throw Object.assign(new Error(result?.error||'CONTINUATION_UNAVAILABLE'),{code:result?.error||'CONTINUATION_UNAVAILABLE'});
 if(result.csrf)csrf=result.csrf;
 return result;
}
function capture() {
  const form = root.querySelector('form[data-step="dates"],form[data-step="guest"],form[data-step="installments"]');
  if (!form || !state) return;
  const values=new FormData(form);
  for (const [key, value] of values) {
    if (key === 'document') state.document = value;
    else if (key === 'birthDate') state.birthDate = value;
    else if (fields.includes(key)) state.draft[key] = key === 'installments' ? Number(value) : value;
  }
  if (form.querySelector('[data-holder-address]')) {
    state.holderAddress=Object.fromEntries(addressFields.map(([key])=>[key,values.get(key)||'']));
  }
}
const dateIssue = () => validateStay({ arrival: state.draft.arrival, departure: state.draft.departure, adults: 1, kids: 0, ages: [] }, businessToday());

function bookingDates(dates) {
  if (dates.arrival !== state.draft.arrival || dates.departure !== state.draft.departure) {
    state.selection = null;
    state.offer = null;
    state.draft.categoryPreference = "";
    cart.clear();
    roomsData = null;
  }
  Object.assign(state.draft, dates);
  refreshSummary();
}

async function queryRooms() {
  const issue = validateParty(occupancy);
  roomsData = null;
  roomSearchError = issue;
  if (issue) return;
  try {
    const res = await fetch('/api/booking/availability', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stay: { arrival: state.draft.arrival, departure: state.draft.departure, ...occupancy },
        ...(state.source !== 'motor' ? { sitePromotions:false } : {}) }),
    });
    if (!res.ok) throw Error();
    roomsData = await res.json();
  } catch {
    roomSearchError = 'A consulta ao Artax está indisponível agora. Tente consultar novamente.';
  }
}

async function continueWithRooms() {
  const { rooms, total, paymentMethod } = cartDetails(cart);
  if (!rooms.length) return;
  if (paymentMethod) state.draft.paymentMethod = paymentMethod;
  collectRoomParty(state.draft, rooms);
  const first = rooms[0];
  state.selection = rooms.length === 1 ? { roomTypeId: first.roomTypeId, rateplanId: first.rateplanId } : { rooms };
  state.draft.categoryPreference = rooms.length === 1 ? cart.values().next().value.offer.name : "";
  await save(undefined,true);
  if (!state.offer) {
    roomSearchError = 'A disponibilidade mudou. Atualize a seleção dos quartos antes de continuar.';
    cart.clear();
    await queryRooms();
    if (!roomSearchError) roomSearchError = 'A disponibilidade mudou. Escolha novamente os quartos.';
    return;
  }
  cart = restoreRoomCart(state);
  if((state.offer.priceBeforeCouponCents??state.offer.amountCents)!==total){
    await queryRooms();
    if(!roomSearchError) roomSearchError='O total mudou. Confira os valores atualizados para continuar.';
    return;
  }
  guestStep = 0;
  stage = 2;
}
async function save(couponCode=state.couponCode,priceForPayment=stage===3){
 capture();
 const birthDate = birthDateFromText(state.birthDate);
 if (birthDate === null) throw Object.assign(new Error(), { code: 'CUSTOMER_BIRTH_DATE_INVALID' });
 state=await api('','PATCH',{draft:draft(),document:state.document,birthDate,holderAddress:state.holderAddress,
  selection:state.selection,revision:state.revision,couponCode,priceForPayment});
}
function focusReservation(focusId) {
  const confirmation = root.querySelector('.booking-confirmation');
  const heading = confirmation?.querySelector('h1') || (focusId && document.getElementById(focusId)) || root.querySelector('h2');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  (confirmation || heading).scrollIntoView({ block: 'start', behavior: 'instant' });
}

const reservationErrors = {
  ...cardErrors,
  CUSTOMER_BIRTH_DATE_INVALID: 'Digite uma data de nascimento válida no formato DD/MM/AAAA.',
  BOOKING_ADDRESS_INVALID: 'Confira o endereço do titular. Se quiser informar depois, deixe os campos de endereço em branco.',
  BOOKING_GUEST_INCOMPLETE: 'Revise o nome, e-mail, celular e CPF do titular na etapa Seus dados.',
  BOOKING_NO_AVAILABILITY: 'A acomodação ficou indisponível. Consulte outras opções para estas datas.',
  BOOKING_AMOUNT_LIMIT: 'O valor ultrapassa o limite de operação configurado pela pousada.',
  BOOKING_PRICE_CHANGED: 'O valor mudou. Confira a tarifa atualizada antes de continuar.',
  BOOKING_TERMS_CHANGED: 'As condições da reserva foram atualizadas. Confira os textos e aceite novamente antes de pagar.',
  BOOKING_ALREADY_REGISTERED: 'A reserva já foi registrada e o pagamento está em acompanhamento.',
  BOOKING_DUPLICATE_ACTIVE: 'Já existe uma reserva ou tentativa de pagamento para este titular, período e quartos. Retome o pedido original ou fale com a pousada antes de pagar novamente. Para reservar mais quartos, reúna todos no mesmo pedido.',
  BOOKING_INVENTORY_BUSY: 'Outra reserva está em andamento para esta acomodação. Consulte novamente.',
  BOOKING_QUOTE_EXPIRED: 'A cotação expirou. Confira o valor e tente novamente.',
  BOOKING_ROOM_RATEPLAN_MISMATCH: 'Escolha o mesmo plano tarifário para todos os quartos.',
  BOOKING_ROOM_OCCUPANCY_MISMATCH: 'Para repetir uma categoria na mesma reserva, use a mesma composição de hóspedes.',
  BOOKING_ROOMS_INCOMPLETE: 'Escolha uma oferta para cada quarto antes de continuar.',
  BOOKING_ROOM_PARTY_MISMATCH: 'Confira como os hóspedes foram distribuídos pelos quartos.',
  CONTINUATION_CONFLICT: 'Seu planejamento foi alterado em outra aba. Recarregue para continuar.',
  INVALID_CSRF: 'Sua sessão precisa ser atualizada. Tente novamente.',
};
function reservationError(code, fallback='Não conseguimos salvar agora. Tente novamente.') {
  return reservationErrors[code] || (/EXPIRED|SESSION_REQUIRED/.test(code || '')
    ? 'Este planejamento expirou. Volte ao site ou peça um novo link à Piria.' : fallback);
}

async function action(fn,focusId){
  if(busy)return;
  busy=true;
  error='';
  root.setAttribute('aria-busy','true');
  root.insertAdjacentHTML('beforeend','<p id="reservation-busy" role="status">Salvando seu planejamento…</p>');
  try{await fn();}
  catch(e){error=reservationError(e.code);focusId='reservation-error';}
  finally{busy=false;root.removeAttribute('aria-busy');render();focusReservation(focusId);}
}
function field(name,label,type='text',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${esc(name==='document'?state.document:state.draft[name]||'')}" ${extra}></label>`;}
function summary() {
  const d = state.draft;
  if (stage === 0) return `<aside class="reservation-summary reservation-date-summary"><h2>Sua estadia</h2><dl>
    <div><dt>Entrada</dt><dd>${d.arrival ? dateLabel(d.arrival) : "A escolher"}</dd></div>
    <div><dt>Saída</dt><dd>${d.departure ? dateLabel(d.departure) : "A escolher"}</dd></div></dl></aside>`;
  if (stage === 1) return `<aside class="reservation-summary reservation-cart-summary"><h2>Sua seleção</h2>
    <p>${dateLabel(d.arrival)} a ${dateLabel(d.departure)}</p>${cartMarkup(cart)}</aside>`;
  const category = state.availability?.categories.find(c => c.id === String(state.selection?.roomTypeId));
  return `<aside class="reservation-summary"><h2>Sua estadia</h2><dl>
    <div><dt>Entrada e saída</dt><dd>${d.arrival ? dateLabel(d.arrival) : 'A informar'} → ${d.departure ? dateLabel(d.departure) : 'A informar'}</dd></div>
    <div><dt>Hóspedes</dt><dd>${esc(partyLabel(d,true))}</dd></div>
    <div><dt>Acomodação</dt><dd>${esc(category?.name || state.offer?.name || state.flow?.offer?.name || 'A escolher')}</dd></div>
    <div><dt>Total da estadia</dt><dd>${state.offer ? money(state.offer.amountCents) : 'A confirmar na consulta'}</dd></div></dl>
    ${state.offer?.discountCents ? `<p class="room-promotion">Economia de ${money(state.offer.discountCents)} ${state.offer.couponCode ? "com cupom" : "na promoção do site"}</p>` : ""}${roomBreakdown(state.offer)}</aside>`;
}

function refreshSummary() {
  const aside = root.querySelector('.reservation-summary');
  if (aside) aside.outerHTML = summary();
}

function dates() {
  return `<h2>Escolha suas datas</h2><form data-step="dates">
    ${inlineStayCalendarMarkup(state.draft.arrival, state.draft.departure)}
    <div class="actions"><button class="primary">${occupancy.adults===null?'Continuar para hóspedes':'Ver acomodações'} ↗</button></div></form>`;
}

function categories() {
  return roomPickerMarkup({ data: roomsData, catalogue: state.availability?.categories, cart, party: occupancy, error: roomSearchError }) +
    (state.source === "motor" ? priceCalendarMarkup() : "") +
    `<div class="actions room-picker-actions"><button class="secondary" data-stage="0">Alterar datas</button>${cartMarkup(cart,{actions:true})}</div>`;
}
function holderAddressMarkup(address) {
  const open=addressFields.some(([key])=>key!=='country'&&address?.[key]);
  return `<details class="checkout-details" data-holder-address ${open?'open':''}>
    <summary>Endereço residencial do titular (opcional)</summary>
    <p class="muted">Os dados ficam vinculados à reserva e disponíveis para o pré-check-in no Artax.</p>
    <div class="form-grid checkout-holder-address">${addressFields.map(([key,label,attrs])=>
      `<label ${key==='street'?'class="full"':''}>${label}<input name="${key}" value="${esc(address?.[key]??(key==='country'?'BRA':''))}" ${attrs}></label>`).join('')}</div>
  </details>`;
}
function guest() {
  const isContact = guestStep === 0;
  return `<p class="checkout-step-label">Seus dados · Passo ${guestStep + 1} de 2</p>
    <h2>${isContact ? 'Quem vai fazer a reserva?' : 'Identificação do titular'}</h2>
    <form data-step="guest"><div class="form-grid">
    ${isContact ? `
      ${field('first_name','Nome','text','autocomplete="given-name" maxlength="80" required')}
      ${field('last_name','Sobrenome','text','autocomplete="family-name" maxlength="100" required')}
      ${field('email','E-mail','email','autocomplete="email" maxlength="150" required')}
      ${field('phone','Celular com DDD','tel','autocomplete="tel" maxlength="20" required')}` : `
      ${field('document','CPF do titular','text','inputmode="numeric" autocomplete="off" maxlength="14" required')}
      <label>Data de nascimento (opcional)<input name="birthDate" type="text" inputmode="numeric" placeholder="DD/MM/AAAA" maxlength="10" autocomplete="bday" aria-describedby="birthday-purpose" value="${esc(displayBirthDate(state.birthDate))}"></label>`}
    </div>${isContact ? '' : '<p class="muted" id="birthday-purpose">Se você informar a data de nascimento, a pousada poderá lembrar do seu aniversário.</p>' + holderAddressMarkup(state.holderAddress)}
    <div class="checkout-flow-actions"><button type="button" class="secondary" ${isContact ? 'data-stage="1"' : 'data-guest-back'}>Voltar</button><button type="submit" class="primary">${isContact ? 'Continuar para identificação ↗' : 'Ir para pagamento ↗'}</button></div></form>`;
}
function couponMarkup(offer) {
 const message=state.couponError?(couponMessages[state.couponError]||couponMessages.BOOKING_COUPON_UNAVAILABLE):'';
 if(offer.couponCode&&!message)return `<div class="notice" id="booking-coupon" role="status">
   <p>Cupom <strong>${esc(offer.couponCode)}</strong> aplicado. Economia de <strong>${money(offer.discountCents)}</strong>.</p>
   <button class="secondary" type="button" data-remove-coupon>Remover cupom</button>
 </div>`;
 return `<form id="booking-coupon" data-step="coupon">
   <label>Cupom de desconto<input name="couponCode" value="${esc(state.couponCode||'')}" maxlength="8" pattern="[A-Za-z0-9]{1,8}" autocomplete="off" autocapitalize="characters" required></label>
   ${message?`<p role="alert" class="reservation-error">${esc(message)}</p>`:''}
   <div class="actions"><button type="submit" class="secondary">Aplicar cupom</button>
   ${state.couponCode?'<button type="button" class="secondary" data-remove-coupon>Remover cupom</button>':''}</div>
 </form>`;
}
function payment(){
  const { draft:d, flow:f, offer } = state;
  if(cardOutcomeUnknown) return '<h2>Estamos conferindo o pagamento</h2><p class="notice" role="status">A conexão foi interrompida durante o processamento. Confira o resultado antes de tentar pagar novamente.</p><button type="button" class="primary" data-refresh-payment>Conferir pagamento</button>';
  const recovery=cardRecoveryMarkup(f,cardFailureCode,state.paymentEnabled);
  if(recovery)return recovery;
  const active=bookingStarted();
  if(active) {
    const awaitingPix=f.paymentMethod==='pix'&&f.state==='booking_registered'&&!f.paymentId;
    const details='<p><strong>Referência:</strong> '+esc(f.reference)+(f.pmsBookingId?' · <strong>Reserva:</strong> '+esc(f.pmsBookingId):'')+'</p>';
    if(f.pixExpired) return '<h2>Prazo do Pix encerrado.</h2>'+details+'<p class="notice">Se você pagou perto do vencimento, confira a confirmação.</p><div class="actions"><button class="secondary" data-refresh-payment>Conferir pagamento</button><a class="secondary" href="https://wa.me/5562991716468">Falar com a pousada ↗</a></div>';
    if(f.pix) return '<h2>Seu Pix está pronto.</h2>'+details+'<p>Aguardando a confirmação automática do pagamento.</p><img class="reservation-pix" src="'+esc(f.qrImage)+'" width="260" height="260" alt="QR Code do Pix"><label>Pix copia e cola<textarea readonly rows="3">'+esc(f.pix)+'</textarea></label><div class="checkout-flow-actions"><button class="secondary" data-refresh-payment>Conferir pagamento</button><button class="primary" data-copy-pix>Copiar código Pix</button></div>';
    const message=awaitingPix?'Estamos conferindo as acomodações para liberar o Pix.':
      f.paymentMethod==='credit'?'Estamos conferindo a transação com a Cielo e a pousada. Aguarde a atualização.':
      reservationError(f.lastError,'Estamos preparando sua reserva.');
    return '<h2>Pagamento em andamento</h2>'+details+'<p class="notice" role="status">'+esc(message)+'</p>'+
      (awaitingPix?'<button class="primary" data-retry-pix>Tentar gerar Pix ↗</button>':f.paymentId?'<button class="secondary" data-refresh-payment>Atualizar pagamento</button>':'');
  }

  const options=offer&&d.paymentMethod==='credit'?installmentOptions(offer.amountCents,state.billing):[];
  const plan=options.find(option=>option.installments===d.installments)||options[0];
  const collectCard=!!(state.cardCollectionEnabled&&plan&&state.bookingEnabled&&!state.couponError);
  const totals=offer?'<div class="checkout-payment-total"><div><span>Total da estadia</span><strong>'+money(offer.amountCents)+'</strong></div>'+
    (offer.discountCents&&!offer.couponCode?'<small>Economia de '+money(offer.discountCents)+'</small>':'')+'</div>':'';
  const collapsible=offer?'<details class="checkout-details" '+(state.couponError||offer.couponCode?'open':'')+'><summary>Cupom de desconto</summary>'+couponMarkup(offer)+'</details>'+
    '<details class="checkout-details"><summary>Condições da reserva</summary>'+bookingTermsMarkup(offer)+'</details>':'';
  const installments=options.length>1?'<form data-step="installments"><label>Parcelamento<select name="installments">'+
    options.map(p=>'<option value="'+p.installments+'" '+(plan.installments===p.installments?'selected':'')+'>'+esc(installmentLabel(p))+'</option>').join('')+'</select></label></form>':'';
  let controls='';
  if(offer&&state.bookingEnabled&&!state.couponError){
    if(d.paymentMethod==='pix')controls='<label class="reservation-accept"><input type="checkbox" id="reservation-terms">Conferi o valor e as condições da reserva.</label><button class="primary" data-pay-reservation>Gerar Pix ↗</button>';
    else if(collectCard)controls='<button type="button" class="primary" data-card-step="0">Continuar para os dados do cartão ↗</button>';
    else controls='<p class="notice">O cartão está indisponível para esta tarifa. Escolha Pix ou fale com a pousada.</p>';
  }
  return '<section data-payment-start><h2>Forma de pagamento</h2>'+
    `<div class="payment-choice" aria-label="Forma de pagamento"><button type="button" data-payment="pix" aria-pressed="${d.paymentMethod==='pix'}">${paymentIcon("pix")}<span>Pix</span></button><button type="button" data-payment="credit" aria-pressed="${d.paymentMethod==='credit'}">${paymentIcon("credit")}<span>Cartão de crédito</span></button></div>`+
    (offer?totals+installments+collapsible:'<p class="notice">A tarifa selecionada ficou indisponível. Revise suas acomodações.</p>')+
    '<div class="checkout-flow-actions"><button type="button" class="secondary" data-stage="2">Voltar</button>'+controls+'</div></section>'+
    (collectCard?cardFields(plan,state.cardAmexEnabled,state.holderAddress):'');
}

function mobileSummary() {
  if(stage<2||!state.offer)return '';
  const {draft:d,offer}=state;
  return `<details class="checkout-mobile-summary"><summary><span>Resumo da estadia</span><strong>${money(state.flow?.paymentAmountCents??offer.amountCents)}</strong></summary>
    <p>${esc(offer.name)} · ${esc(partyLabel(d))}</p><p>${dateLabel(d.arrival)} a ${dateLabel(d.departure)}</p>${roomBreakdown(offer)}</details>`;
}

function render(){
  if (!state) {
    root.innerHTML=`<div class="reservation-panel"><h1>Seu próximo encontro.</h1><p>${esc(error||'Comece seu planejamento ou abra o link enviado pela Piria para recuperar os dados já informados.')}</p><button class="primary" data-start>Planejar minha estadia ↗</button></div>`;
    return;
  }
  if (bookingConfirmationStatus(state.flow)) {
    root.innerHTML = bookingSuccessMarkup(state, { animate: !root.querySelector('.booking-confirmation'), error });
    return;
  }
  root.innerHTML=`<div class="reservation-heading${stage?' reservation-heading-compact':''}"><h1>${stage?'Sua reserva':'O descanso começa aqui.'}</h1></div><div class="reservation-layout${stage>=2?' reservation-layout-compact':''}"><section class="reservation-panel"><nav class="reservation-steps" aria-label="Etapas da reserva">${['Datas','Quartos','Seus dados','Pagamento'].map((label,i)=>`<button data-stage="${i}" ${stage===i?'aria-current="step"':''}>${label}</button>`).join('')}</nav>${mobileSummary()}${error?`<p class="reservation-error" id="reservation-error" role="alert">${esc(error)}</p>`:''}${[dates,categories,guest,payment][stage]()}</section>${summary()}</div>`;
  mountGuestCounters(root);
  mountInlineStayCalendar(root.querySelector('form[data-step="dates"]'), { onSelect: bookingDates });
  mountPriceCalendar(root, {
    readStay: () => ({ ...state.draft, ...occupancy }),
    onSelect(dates) { bookingDates(dates); stage=0; render(); },
  });
}

root.addEventListener("submit", event => {
  event.preventDefault();
  if (!state || busy) return;
  const kind = event.target.dataset.step;
  if (kind === "coupon") {
    const code = new FormData(event.target).get("couponCode");
    void action(() => save(code), "booking-coupon");
    return;
  }
  if (kind === "room-search") {
    occupancy=readRoomParty(root.querySelector('[data-step="room-search"]'));
    if(occupancy.adults===null){
      roomSearchError=roomOccupancyPrompt;
      render();
      root.querySelector('.room-guest-card.is-unselected [data-guest-delta="1"]')?.focus();
      return;
    }
    void action(queryRooms);
    return;
  }
  if (kind === 'guest') {
    const form=event.target;
    const input=guestStep===0?form.elements.phone:form.elements.document;
    const digits=input.value.replace(/\D/g,'');
    const issue=guestStep===0
      ? (/^\d{8,15}$/.test(digits)?'':'Informe um celular válido com DDD.')
      : (validCPF(digits)?'':'Informe um CPF válido para o titular.');
    input.setCustomValidity(issue);
    if (!input.reportValidity()) return;
    capture();
    if(guestStep===0){guestStep=1;render();focusReservation();return;}
  }
  capture();
  const issue = kind === "dates" ? dateIssue() : "";
  if (issue) {
    error = issue;
    render();
    root.querySelector("[role=alert]")?.scrollIntoView({ block: "nearest" });
    return;
  }
  void action(async () => {
    await save(undefined,kind==='guest');
    stage = kind === "dates" ? 1 : 3;
    if (stage === 1 && occupancy.adults!==null) await queryRooms();
  });
});

root.addEventListener('input', event => {
  if (event.target.name === 'birthDate' && !event.isComposing) formatBirthDateInput(event.target, event.inputType);
  if (['phone','document'].includes(event.target.name)) event.target.setCustomValidity('');
});

root.addEventListener("change", event => {
  const name = event.target.name || "";
  if (name === 'birthDate') {
    const date = birthDateFromText(event.target.value);
    if (date) event.target.value = displayBirthDate(date);
    return;
  }
  if (name === "installments") {
    void action(save);
    return;
  }
  if (!["room-adults", "room-kids"].includes(name) && !/^room-age-\d+$/.test(name)) return;
  const delta = document.activeElement?.dataset.guestDelta;
  occupancy=readRoomParty(root.querySelector('[data-step="room-search"]'));
  roomsData = null;
  roomSearchError = occupancy.adults===null ? '' : 'Consulte para ver os valores dessa ocupação.';
  render();
  const input = root.querySelector('[name="' + name + '"]');
  if (delta) input?.closest('[data-guest-counter]')?.querySelector('[data-guest-delta="' + delta + '"]')?.focus({preventScroll:true});
  else input?.focus({preventScroll:true});
});

function showCardStep(container, step) {
  const start = root.querySelector('[data-payment-start]');
  start.hidden = step >= 0;
  container.hidden = step < 0;
  container.dataset.step = step;
  for (const panel of container.querySelectorAll('[data-card-panel]')) panel.hidden = Number(panel.dataset.cardPanel) !== step;
  const heading = (step < 0 ? start : container.querySelector('[data-card-panel]:not([hidden])')).querySelector('h2');
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:'start',behavior:'instant'});
}

function moveCardStep(step) {
  const container = root.querySelector('[data-card-fields]');
  if (!container) return;
  const current = container.hidden ? -1 : Number(container.dataset.step);
  if (current === -1 && step === 0 && (!state.draft.first_name || !state.draft.last_name ||
    !state.draft.email || !state.draft.phone || !validCPF(String(state.document || '').replace(/\D/g,'')))) {
    guestStep = 0;
    stage = 2;
    error = reservationErrors.BOOKING_GUEST_INCOMPLETE;
    render();
    focusReservation('reservation-error');
    return;
  }
  const panel = container.querySelector('[data-card-panel]:not([hidden])');
  if (step > current && current >= 0 && !validCardFields(panel)) return;
  if (step === 2) {
    const lastFour = container.querySelector('.bp-sop-cardnumber').value.replace(/\D/g,'').slice(-4);
    const brand = container.querySelector('[data-card-brand]').selectedOptions[0].textContent;
    container.querySelector('[data-card-review]').textContent = brand + ' com final ' + lastFour;
  }
  container.querySelector('[data-card-error]').hidden = true;
  showCardStep(container, step);
}

async function cardSession(expectedAmountCents, installments) {
  const open = async () => {
    state=await api('/quote','POST',{expectedAmountCents});
    return api('/card-session','POST',{installments});
  };
  try{return await open();}
  catch(e){
    if (e.code==='BOOKING_QUOTE_EXPIRED') await save();
    else if (e.code==='INVALID_CSRF') state=await api();
    else throw e;
    return open();
  }
}

async function payCard(button) {
  const container=root.querySelector('[data-card-fields]');
  const accepted=container.querySelector('#reservation-terms');
  if(!accepted.reportValidity())return;
  const expectedAmountCents=state.offer.amountCents;
  const options=installmentOptions(expectedAmountCents,state.billing);
  const plan=options.find(option=>option.installments===state.draft.installments)||options[0];
  const progress=container.querySelector('[data-card-status]');
  const alert=container.querySelector('[data-card-error]');
  const status=message=>{progress.textContent=message;progress.hidden=false;};
  busy=true;
  button.disabled=true;
  button.textContent='Processando…';
  alert.hidden=true;
  root.setAttribute('aria-busy','true');
  let session;
  try {
    status('Preparando o pagamento de '+money(plan.totalCents)+'…');
    session=await cardSession(expectedAmountCents,plan.installments);
    if(session.plan.totalCents!==plan.totalCents||session.plan.installments!==plan.installments)
      throw Object.assign(new Error(),{code:'BOOKING_PRICE_CHANGED'});
    const authorization=await authorizeCardInBrowser(container,session,state.draft,state.document,status);
    status('Confirmando o pagamento e a disponibilidade…');
    try { state=await api('/card-pay','POST',{acceptedTerms:true,sessionId:session.id,authorization}); }
    catch (e) {
      try { state=await api(); }
      catch { cardOutcomeUnknown=true; throw e; }
      if(!bookingStarted())throw e;
    }
    if(state.flow?.state==='card_declined')throw Object.assign(new Error(),{code:state.flow.lastError||'CIELO_CARD_DECLINED'});
    render();
    focusReservation();
  } catch (e) {
    if(session&&e.code==='CIELO_CARD_TOKEN_FAILED'){
      void api('/card-diagnostic','POST',{sessionId:session.id,gatewayStatus:e.gatewayStatus??null,gatewayCode:e.gatewayCode??null}).catch(()=>{});
    }
    if(e.code==='BOOKING_GUEST_INCOMPLETE'){
      stage=2;
      guestStep=0;
      error=reservationError(e.code);
      render();
      focusReservation('reservation-error');
      return;
    }
    if(['BOOKING_PRICE_CHANGED','BOOKING_TERMS_CHANGED','BOOKING_NO_AVAILABILITY'].includes(e.code)){
      if(e.code==='BOOKING_TERMS_CHANGED')await save();
      else state=await api().catch(()=>state);
      error=reservationError(e.code);
      render();
      focusReservation('reservation-error');
      return;
    }
    if(cardOutcomeUnknown||cardRecovery(state.flow,e.code)){
      cardFailureCode=e.code;
      error='';
      render();
      focusReservation(cardOutcomeUnknown?undefined:'card-recovery-message');
      return;
    }
    if(!container.querySelector('.bp-sop-cardnumber').value){accepted.checked=false;showCardStep(container,0);}
    alert.textContent=reservationError(e.code,'Não foi possível concluir o pagamento agora. Tente novamente ou escolha outra forma de pagamento.');
    alert.hidden=false;
    alert.focus();
  } finally {
    busy=false;
    root.removeAttribute('aria-busy');
    progress.hidden=true;
    button.disabled=false;
    button.textContent='Pagar '+money(plan.totalCents)+' ↗';
  }
}

root.addEventListener('click', event => {
 const button = event.target.closest('button');
 if (!button || busy || button.disabled) return;
 if(button.dataset.cardRecover){
   if(!cardRecovery(state.flow,cardFailureCode))return;
   const method=button.dataset.cardRecover;
   if(method==='pix'&&!state.paymentEnabled)return;
   void action(async()=>{
     // O servidor revalida a tentativa anterior e recalcula as promoções do método escolhido.
     const previousMethod=state.draft.paymentMethod;
     state.draft.paymentMethod=method;
     try{await save();}catch(e){state.draft.paymentMethod=previousMethod;throw e;}
     cardFailureCode='';
     stage=3;
   }).then(()=>{if(method==='credit'&&!state.flow&&!error)moveCardStep(0);});
   return;
 }
 if (button.hasAttribute('data-guest-back')) {
   capture();
   guestStep=0;
   render();
   focusReservation();
   return;
 }
 if (button.hasAttribute('data-card-step')) {
   moveCardStep(Number(button.dataset.cardStep));
   return;
 }
 if (button.hasAttribute('data-use-holder-address')) {
   fillBillingFromHolder(button.closest('[data-card-panel]'),state.holderAddress);
   return;
 }
 if (button.hasAttribute('data-room-photo')) {
   const list = roomsData?.categories || state.availability?.categories || [];
   const category = list.find(item => item.id === button.dataset.roomPhoto);
   if (category) openPhotoPreview(roomPhotos(category),Number(button.dataset.roomPhotoIndex),button);
   return;
 }
 if (button.hasAttribute('data-continue-cart')) {
   void action(continueWithRooms);
   return;
 }
 if (button.dataset.cartRate) {
   const id = button.dataset.cartRate, delta = Number(button.dataset.cartDelta);
   const current = cart.get(id);
   const offer = roomsData?.offers.find(item => item.id === id);
   if (delta < 0 && current) {
     if (current.quantity === 1) cart.delete(id);
     else current.quantity--;
   } else if (delta > 0 && offer && canAddRoom(cart,offer,occupancy)) {
     cart.set(id,{ offer, party: roomParty(occupancy), quantity: (current?.quantity || 0) + 1 });
   }
   render();
   const options = Array.from(root.querySelectorAll('[data-cart-rate]')).filter(item=>item.dataset.cartRate===id&&!item.disabled);
   (options.find(item=>Number(item.dataset.cartDelta)===delta)||options[0])?.focus({preventScroll:true});
   return;
 }
if(button.hasAttribute('data-copy-pix')){void navigator.clipboard.writeText(state.flow.pix).then(()=>{button.textContent='Código copiado ✓';});return;}
if(button.hasAttribute('data-refresh-payment')){void action(async()=>{state=await api('/refresh','POST',{});cardOutcomeUnknown=false;});return;}
if(button.hasAttribute('data-retry-pix')){void action(async()=>{state=await api('/pay','POST',{acceptedTerms:true});});return;}
if(button.hasAttribute('data-remove-coupon')){void action(()=>save(''),'booking-coupon');return;}
if(button.hasAttribute('data-pay-card')){void payCard(button);return;}
if(button.hasAttribute('data-pay-reservation')){
 const accepted=root.querySelector('#reservation-terms')?.checked===true;
 if(!accepted){error='Confira e aceite as condições antes de confirmar.';render();return;}
 void action(async()=>{
   const expectedAmountCents=state.offer?.amountCents;
   try{
     if(!state.flow){
       await save();
       if(state.offer?.amountCents!==expectedAmountCents)throw Object.assign(Error(),{code:'BOOKING_PRICE_CHANGED'});
       state=await api('/quote','POST',{expectedAmountCents});
     }
     state=await api('/pay','POST',{acceptedTerms:true});
   }catch(e){
     if(e.code==='BOOKING_NO_AVAILABILITY'){
       state.selection=null;
       cart.clear();
       await save(undefined,false);
       stage=1;
       await queryRooms();
       if(!roomSearchError)roomSearchError='A tarifa da seleção anterior mudou. Confira as opções atualizadas.';
       return;
     }
     if(['BOOKING_PRICE_CHANGED','BOOKING_TERMS_CHANGED'].includes(e.code)||couponMessages[e.code]){
       await save();
       if(!state.offer)stage=1;
     }
     if(couponMessages[e.code]){
       state.couponError=e.code;
       return;
     }
     throw e;
   }
 });
 return;
}
if (button.hasAttribute('data-start')) {
  void action(async () => {
    const response = await fetch('/api/booking/continuations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft:{adults:null,kids:0,ages:[]}})});
    const value = await response.json();
    if (!response.ok) throw Error();
    await api('/claim','POST',{token:new URL(value.url).hash.split('=')[1]});
    state=await api();
    cart=new Map();
    occupancy=roomParty(state.draft);
    stage=0;
  });
  return;
}
if (button.hasAttribute('data-stage')) {
  const next = Number(button.dataset.stage);
  if (stage===next || bookingStarted()) return;
  if (stage===2 && next===3) {
    root.querySelector('[data-step="guest"]')?.requestSubmit();
    return;
  }
  capture();
  if (next>=1 && dateIssue()) {error=dateIssue();render();return;}
  if (next>=2 && stage<=1) {
    if (stage===1 && cart.size) void action(continueWithRooms);
    else {error='Escolha suas acomodações para avançar.';render();}
    return;
  }
  void action(async () => {
    await save(undefined,next>=1);
    stage=next;
    if (stage===1) {
      cart=restoreRoomCart(state);
      if(occupancy.adults!==null)await queryRooms();
    }
  });
}
if (button.dataset.payment) void action(async()=>{state.draft.paymentMethod=button.dataset.payment;await save();});
});
const params = new URLSearchParams(location.search);
const fromHome = ['quartos','dados'].includes(params.get('etapa')) || params.get('quartos')==='2';
const access=/^#continuar=([\w-]{43})$/.exec(location.hash)?.[1];
if(location.hash || fromHome)history.replaceState(null,'',location.pathname);
try {
  if(access) await api('/claim','POST',{token:access});
  state=await api();
  occupancy=roomParty(state.selection?.rooms?.[0] || state.draft);
  cart=restoreRoomCart(state);
  if (state.flow) stage=3;
  else if (params.get('etapa')==='dados'&&state.offer) stage=2;
  else if (state.source==='motor'&&state.offer&&!state.draft.first_name) stage=2;
  else if (state.priceForPayment||state.draft.paymentMethod==='credit') stage=3;
  else if (fromHome&&!dateIssue()) stage=1;
  else if (state.draft.first_name&&state.offer) stage=2;
  if(stage===1 && occupancy.adults!==null) await queryRooms();
} catch(e) {
  error=access?'Este link expirou ou já foi aberto. Peça um novo link à Piria para recuperar seu planejamento.':'';
}
render();

async function refreshPaymentStatus() {
  const previous = state;
  const flow = previous?.flow;
  if (!flow?.paymentId || bookingConfirmationStatus(flow) === 'confirmed' || flow.state === 'card_declined' || busy || polling || document.hidden) return;
  polling = true;
  try {
    const next = await api('/refresh', 'POST', {}).catch(() => api());
    if (state !== previous || busy || !next.flow) return;
    state = next;
    const oldStatus = bookingConfirmationStatus(flow);
    const newStatus = bookingConfirmationStatus(next.flow);
    const changed = oldStatus !== newStatus || ['state', 'pixExpired', 'pix', 'pmsBookingId', 'lastError']
      .some(key => flow[key] !== next.flow[key]);
    if (changed) {
      error = '';
      render();
      if (newStatus && (!oldStatus || newStatus === 'confirmed')) focusReservation();
    }
  } catch {
    // A próxima consulta pode recuperar a atualização já registrada pelo webhook.
  } finally {
    polling = false;
  }
}

setInterval(refreshPaymentStatus, 5000);
document.addEventListener('visibilitychange', refreshPaymentStatus);
