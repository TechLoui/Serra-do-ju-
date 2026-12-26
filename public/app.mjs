import {mountGuestCounters} from './guest-counter.mjs';
import './reservation-cues.mjs?v=20261226-reservar';
import { initGoogleTagManager, readConsent, saveConsent } from './google-tag.mjs';
initGoogleTagManager();
import {
  validateInstallmentPolicy,
  installmentOptions,
  installmentPlan,
  installmentLabel,
} from "./installments.mjs";
import { openPhotoPreview } from "./photo-preview.mjs";
import { mountAssistantPanel } from "./assistant-panel.mjs";
import './scroll-reveals.mjs';
import { createTestCheckoutUI } from "./checkout-test.mjs";
import {roomPhotos} from './room-photos.mjs';
import { canAddRoom, cartDetails, cartMarkup, readRoomParty, roomParty, roomPickerMarkup, roomSearchPartyFields, roomOccupancyPrompt } from "./room-picker.mjs?v=precos-por-pagamento";
import {
  rooms,
  addDays,
  businessToday,
  parseDate,
  validateStay,
  validateParty,
  partyLabel,
  quoteDemo,
  money,
  dateLabel,
  escapeHTML as esc,
} from "./domain.mjs";
import { inlineStayCalendarMarkup, mountInlineStayCalendar, mountStayCalendar, refreshStayCalendar } from "./stay-calendar.mjs?v=20261218-etapas";
import { priceCalendarMarkup, mountPriceCalendar } from "./price-calendar.mjs?v=calendario-cores";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const safeRead = (key, fallback = null) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const safeWrite = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};
const bookingDialog = $("#booking-dialog"),
  infoDialog = $("#info-dialog");
const controlledCheckout = new URLSearchParams(location.search).get('checkout') === 'teste'
  ? createTestCheckoutUI({dialog:bookingDialog,content:$('#booking-content')}) : null;
let stay = {
  arrival: "",
  departure: "",
  adults: null,
  kids: 0,
  ages: [],
};
let booking = {
  step: 0,
  room: null,
  payment: "pix",
  guest: {
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    document: "",
    document_type: "cpf",
    type: "guest",
  },
  accepted: false,
};
let toastTimer;
const homeCart=new Map();
let homeParty=roomParty(stay),partyChanged=false,manualDates=false,roomFeedback='';
let liveAvailability={key:'',loading:false,data:null,error:null,at:0},availabilityRequest;
async function loadAvailability({force=false}={}){
  if(validateStay(stay,businessToday()))return;
  const key=JSON.stringify(stay);
  if(!force&&liveAvailability.key===key&&(liveAvailability.loading||Date.now()-liveAvailability.at<30000))return;
  availabilityRequest?.abort();const request=new AbortController();availabilityRequest=request;
  liveAvailability={key,loading:true,data:null,error:null,at:Date.now()};
  try{
    const response=await fetch('/api/booking/availability',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stay}),signal:request.signal});
    const value=await response.json();if(!response.ok||value.provider!=='artax'||value.mode!=='read_only'||!Array.isArray(value.categories)||!Array.isArray(value.offers))throw Error(value.error||'BOOKING_UNAVAILABLE');
    if(availabilityRequest!==request)return;
    liveAvailability={key,loading:false,data:value,error:null,at:Date.now()};
  }catch(e){if(request.signal.aborted||availabilityRequest!==request)return;liveAvailability={key,loading:false,data:null,error:e.message,at:Date.now()};}
  if(bookingDialog.open&&booking.step===1&&JSON.stringify(stay)===key)renderBooking();
}
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.hidden = true), 4500);
}
function showInfo(html) {
  $("#info-content").innerHTML = html;
  if (!infoDialog.open) infoDialog.showModal();
}
function modalTitle(eyebrow, title, copy) {
  return `<p class="eyebrow">${eyebrow}</p><h2>${title}</h2>${copy}`;
}
function syncSearch() {
  if(!$("#search-form"))return;
  $("#arrival").value = stay.arrival;
  $("#departure").value = stay.departure;
  $("#adults").value = stay.adults ?? "";
  $("#search-guests-label").textContent = stay.adults===null?"Selecionar hóspedes":partyLabel(stay);
  $("#search-guests").classList.toggle("needs-occupancy",stay.adults===null);
  $("#arrival").min = businessToday();
  $("#departure").min = addDays(
    parseDate(stay.arrival) ? stay.arrival : businessToday(),
    1,
  );
  refreshStayCalendar($("#search-form"));
}
function readSearch() {
  if(!$("#search-form"))return {...stay,ages:[...stay.ages]};
  return {
    ...stay,
    ages: [...stay.ages],
    arrival: $("#arrival").value,
    departure: $("#departure").value,
    adults: $("#adults").value === "" ? null : +$("#adults").value,
  };
}
function openSearchGuests({continueSearch=false}={}) {
  const prefix="search-party-";
  showInfo(`<h2>Quem vai se hospedar?</h2><form class="room-search" id="search-party-form">
    <p class="room-occupancy-help">${roomOccupancyPrompt}</p>
    <div data-search-party-fields>${roomSearchPartyFields(roomParty(stay),prefix)}</div>
    <p class="room-search-status" role="status"></p>
    <button class="room-search-submit" type="submit">Confirmar hóspedes</button>
  </form>`);
  const form=$("#search-party-form"), fields=$("[data-search-party-fields]",form);
  const status=$("[role='status']",form);
  mountGuestCounters(form);
  form.addEventListener("change",event=>{
    if(!event.target.matches("[data-guest-counter] input"))return;
    const delta=document.activeElement?.dataset.guestDelta;
    const {name}=event.target;
    fields.innerHTML=roomSearchPartyFields(readRoomParty(form,prefix),prefix);
    mountGuestCounters(form);
    status.textContent="";
    if(delta)form.elements[name]?.closest("[data-guest-counter]")?.querySelector(`[data-guest-delta="${delta}"]:enabled`)?.focus();
  });
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const party=readRoomParty(form,prefix);
    const issue=party.adults===null?roomOccupancyPrompt:validateParty(party);
    if(issue){status.textContent=issue;return;}
    Object.assign(stay,party);
    syncSearch();
    infoDialog.close();
    if(continueSearch)openBooking(null,true);
  });
  $("[data-guest-delta='1']",form)?.focus();
}
syncSearch();
mountStayCalendar($("#search-form"),{
  controls:"booking-dialog",
  openStep(name) {
    openBooking();
    if(name==="departure"&&parseDate(stay.arrival))
      bookingDialog.querySelector('[data-stay-edit="departure"]')?.click();
  },
});
$("#search-guests")?.addEventListener("click", () => {
  openSearchGuests();
});
$("#arrival")?.addEventListener("change", () => {
  const value = $("#arrival").value;
  if (!value) return;
  $("#departure").min = addDays(value, 1);
  if ($("#departure").value && $("#departure").value <= value) $("#departure").value = "";
});
$("#search-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  stay = readSearch();
  const error = validateStay(stay,businessToday());
  $("#search-error").textContent = "";
  if (stay.adults===null&&!validateStay({...stay,adults:1,kids:0,ages:[]},businessToday())) {
    openSearchGuests({continueSearch:true});
    return;
  }
  openBooking(null, !error);
  if (error) $("#modal-stay-error").textContent = error;
});
function openBooking(roomId = null, fromSearch = false) {
  if(controlledCheckout){void controlledCheckout.open();return;}
  stay = readSearch();
  homeCart.clear();
  homeParty=roomParty(stay);
  partyChanged=false;
  manualDates=false;
  roomFeedback='';
  booking = {
    step: fromSearch && !validateStay(stay,businessToday()) ? 1 : 0,
    room: null,
    payment: "pix",
    installments: 1,
    billingPolicy: null,
    guest: {
      first_name: "",
      last_name: "",
      email: "",
      phone: "",
      document: "",
      document_type: "cpf",
      type: "guest",
    },
    accepted: false,
  };
  renderBooking();
  bookingDialog.showModal();
  bookingDialog.dispatchEvent(
    new CustomEvent("booking:open", { detail: { fromSearch } }),
  );
  fetchBillingPolicy(booking);
  bookingDialog.scrollTop = 0;
  focusBookingHeading();
}
function focusBookingHeading() {
  const heading = $(".checkout-body h2");
  if (heading) {
    heading.id = "booking-title";
    heading.tabIndex = -1;
    if (bookingDialog.open) heading.focus({ preventScroll: true });
  }
}
function captureGuestDraft() {
  const form = $("#guest-form");
  if (!form) return;
  const data = new FormData(form);
  booking.guest = Object.fromEntries(
    [
      "first_name",
      "last_name",
      "email",
      "phone",
      "document",
      "document_type",
      "note",
    ].map((key) => [key, String(data.get(key) || "")]),
  );
  booking.guest.type = "guest";
  booking.accepted = data.has("policies");
}
function closeBooking() {
  bookingDialog.close();
  booking.guest = {};
}
function summaryHTML() {
  const room = rooms.find((r) => r.id === booking.room);
  const quote = quoteDemo(room.id, stay);
  const financed =
    booking.step >= 3 && booking.payment === "credit"
      ? currentCreditPlan()
      : null;
  return `<aside class="order-summary"><img src="assets/${room.image}.webp" alt="${esc(room.name)}"><h3>${room.name}</h3><div class="order-line"><span>Chegada</span><span>${dateLabel(stay.arrival)}</span></div><div class="order-line"><span>Partida</span><span>${dateLabel(stay.departure)}</span></div><div class="order-line"><span>${quote.nights} noites · ${esc(partyLabel(stay, true))}</span></div><div class="order-line"><span>Diária ilustrativa</span><span>${money(quote.nightlyCents)}</span></div>${financed?.interestCents ? `<div class="order-line"><span>Juros do parcelamento</span><span>${money(financed.interestCents)}</span></div>` : ""}<div class="order-line order-total"><span>Total</span><span>${money(financed?.totalCents ?? quote.totalCents)}</span></div><p class="payment-help">Cotação demonstrativa, sem validade comercial.</p></aside>`;
}
function renderBooking({preserveFocus=false}={}) {
  const steps = [
    ["Datas", "calendar"],
    ["Quartos", "bed"],
    ["Seus dados", "people"],
    ["Pagamento", "card"],
  ];
  let html = `<div class="checkout-header"><img src="assets/logo.png" alt="Serra do Juá"><span>Seu descanso começa aqui</span><button class="icon-button" aria-label="Fechar reserva" data-close-booking>${icon("close")}</button></div><nav class="reservation-progress" aria-label="Etapas da reserva"><ol>${steps.map(([title, name], index) => `<li class="${booking.step === index ? "active" : booking.step > index ? "complete" : ""}">${index < booking.step && booking.step < 4 ? `<button type="button" data-book-step="${index}" aria-label="Voltar para ${title.toLowerCase()}">${icon("check")}<span>${title}</span></button>` : `<span ${booking.step === index ? 'aria-current="step"' : ""}>${icon(booking.step > index ? "check" : name)}<span>${title}</span></span>`}</li>`).join("")}</ol></nav><div class="checkout-body">`;
  if (booking.step === 0) {
    html += `<div class="stay-step-layout"><div class="stay-step-form"><h2>Escolha suas datas</h2>
      <form id="modal-stay-form" novalidate>${inlineStayCalendarMarkup(stay.arrival,stay.departure)}
      <p class="form-error" id="modal-stay-error" role="alert"></p>
      <div class="stay-step-actions"><button class="button stay-continue" type="submit">${homeParty.adults===null?"Continuar para hóspedes":"Ver acomodações"} <span aria-hidden="true">↗</span></button></div></form></div>
      <aside class="stay-step-photo"><img src="assets/balcony.webp" alt="Uma rede na varanda da Serra do Juá"></aside></div>`;
  } else if (booking.step === 1) {
    if (!partyChanged && !validateStay(stay,businessToday())) void loadAvailability();
    const data = partyChanged ? null : liveAvailability.data;
    const message = roomFeedback || (liveAvailability.loading ? 'Consultando disponibilidade no Artax…'
      : liveAvailability.error ? 'A consulta ao Artax está indisponível. Tente novamente.' : '');
    html+=roomPickerMarkup({data,catalogue:liveAvailability.data?.categories,cart:homeCart,party:homeParty,error:message});
    html+=priceCalendarMarkup();
    html+=`<div class="checkout-actions room-picker-actions"><button class="text-link" data-change-dates>Alterar datas</button>${cartMarkup(homeCart,{actions:true})}</div>`;
  } else if (booking.step === 2) {
    html += `<h2>Como podemos chamar você?</h2><p>Preencha os detalhes para conhecer o fluxo. Nesta prévia, use dados fictícios.</p><div class="checkout-layout"><form id="guest-form"><div class="checkout-fields">${guestFieldsHTML()}<label class="field full">Gostaria de deixar um recado? <span class="admin-muted">Opcional · apenas para testar o formulário</span><textarea name="note" maxlength="500" placeholder="Uma data especial, por exemplo…">${esc(booking.guest.note || "")}</textarea></label></div><label class="check-field"><input name="policies" type="checkbox" required ${booking.accepted ? "checked" : ""}><span>Entendi que esta é uma simulação e li as <button type="button" data-show-policies>condições desta prévia</button>.</span></label><div class="checkout-actions"><button class="text-link" type="button" data-book-back>Voltar</button><button class="button" type="submit">Revisar pagamento</button></div></form>${summaryHTML()}</div>`;
  } else if (booking.step === 3) {
    html += `<h2>Tudo no seu tempo.<br><em>Inclusive o pagamento.</em></h2><div class="checkout-layout"><div><p>Pagamento dentro da experiência Serra do Juá.</p><div class="payment-tabs" role="tablist" aria-label="Meio de pagamento"><button role="tab" id="pay-pix" aria-controls="payment-panel" aria-selected="${booking.payment === "pix"}" data-payment="pix">${icon("grid")}Pix</button><button role="tab" id="pay-credit" aria-controls="payment-panel" aria-selected="${booking.payment === "credit"}" data-payment="credit">${icon("card")}Cartão</button></div><div class="payment-panel" id="payment-panel" role="tabpanel" aria-labelledby="pay-${booking.payment}">${booking.payment === "pix" ? `<h3>Seu Pix, aqui mesmo.</h3><p>Na versão conectada, o QR Code e o código copia e cola aparecerão aqui. Você acompanha a confirmação sem sair do site.</p><div class="admin-notice">Esta prévia não gera um Pix pagável. Nenhuma transferência deve ser feita.</div>` : `<h3>Crédito com tranquilidade.</h3><div class="sample-card">SERRA DO JUÁ<strong>•••• &nbsp; •••• &nbsp; •••• &nbsp; 0000</strong>CARTÃO ILUSTRATIVO</div>${creditInstallmentsHTML()}<p class="payment-help">O formulário protegido de cartão será habilitado após a homologação Cielo. Esta prévia não solicita número, validade ou código de segurança.</p>`}</div><p class="payment-help">${icon("lock")} Nenhuma informação de pagamento é coletada nesta demonstração.</p><div class="checkout-actions"><button class="text-link" data-book-back>Voltar</button><button class="button" id="simulate-booking">Concluir simulação</button></div></div>${summaryHTML()}</div>`;
  } else {
    const room = rooms.find((r) => r.id === booking.room),
      q = quoteDemo(room.id, stay);
    html += `<div class="success-screen"><div class="success-icon">${icon("check")}</div><p class="eyebrow">Um primeiro gostinho da Serra</p><h2>Simulação concluída.<br><em>O descanso já dá vontade.</em></h2><p>Você percorreu o fluxo de reserva e pagamento no próprio site. Nenhuma cobrança foi realizada e nenhuma acomodação foi reservada.</p><div class="success-details"><div>Acomodação<strong>${room.name}</strong></div><div>Estadia<strong>${dateLabel(stay.arrival)} a ${dateLabel(stay.departure)}</strong></div><div>Hóspedes<strong>${esc(partyLabel(stay, true))}</strong></div><div>Valor ilustrativo<strong>${money(booking.payment === "credit" ? (currentCreditPlan()?.totalCents ?? q.totalCents) : q.totalCents)}</strong></div></div><p class="payment-help">Na versão integrada, a confirmação será enviada somente após a validação do pagamento e da reserva no Artax.</p><button class="button" data-close-booking>Voltar para a pousada</button></div>`;
  }
  html += "</div>";
  $("#booking-content").innerHTML = html;
  mountGuestCounters($("#booking-content"));
  mountPriceCalendar($("#booking-content"), {
    readStay: () => ({ ...stay, ...homeParty }),
    onSelect(dates) {
      if (dates.arrival !== stay.arrival || dates.departure !== stay.departure) homeCart.clear();
      stay={...stay,...dates};
      booking.step=0;
      syncSearch();
      renderBooking();
    },
  });
  bookingDialog.dispatchEvent(new Event("booking:render"));
  if (!preserveFocus) { bookingDialog.scrollTop=0; focusBookingHeading(); }
  const stayForm = $("#modal-stay-form");
  if (stayForm) {
    mountInlineStayCalendar(stayForm,{onSelect:dates=>{
      manualDates=true;
      if(dates.arrival!==stay.arrival || dates.departure!==stay.departure) homeCart.clear();
      stay={...stay,...dates};
      syncSearch();
      $("#modal-stay-error").textContent="";
      stayForm.dispatchEvent(new Event("change",{bubbles:true}));
    }});
    stayForm.addEventListener("submit", event => {
      event.preventDefault();
      const error = validateStay({arrival:stay.arrival,departure:stay.departure,adults:1,kids:0,ages:[]},businessToday());
      if (error) {
        $("#modal-stay-error").textContent=error;
        return;
      }
      booking.step=1;
      renderBooking();
    });
  }
  const searchRooms = bookingDialog.querySelector('[data-step="room-search"]');
  searchRooms?.addEventListener('change', event => {
    const name = event.target.name, delta = document.activeElement?.dataset.guestDelta;
    homeParty=readRoomParty(searchRooms);
    partyChanged=true;
    roomFeedback=homeParty.adults===null?'':'Consulte para ver os valores dessa ocupação.';
    renderBooking({preserveFocus:true});
    const input=bookingDialog.querySelector('[name="'+name+'"]');
    if(delta) input?.closest('[data-guest-counter]')?.querySelector('[data-guest-delta="'+delta+'"]')?.focus({preventScroll:true});
    else input?.focus({preventScroll:true});
  });
  searchRooms?.addEventListener('submit', event => {
    event.preventDefault();
    homeParty=readRoomParty(searchRooms);
    const issue=homeParty.adults===null?roomOccupancyPrompt:validateParty(homeParty);
    roomFeedback=issue;
    if(!issue){
      stay={...stay,...homeParty};
      partyChanged=false;
      syncSearch();
      void loadAvailability({force:true});
    }
    renderBooking();
  });
  $("#installments")?.addEventListener("change", (event) => {
    booking.installments = +event.target.value;
    $("#credit-plan-details").innerHTML = creditPlanDetails();
    $(".order-summary").outerHTML = summaryHTML();
  });
  const guestForm = $("#guest-form");
  if (guestForm) {
    guestForm.addEventListener("input", captureGuestDraft);
    guestForm.addEventListener("submit", (event) => {
      event.preventDefault();
      captureGuestDraft();
      booking.guest.first_name = booking.guest.first_name.trim();
      if (!booking.guest.first_name) {
        toast("Informe seu nome.");
        return;
      }
      booking.step = 3;
      renderBooking();
    });
  }
}
function fetchBillingPolicy(openedBooking) {
  fetch("/api/installment-policy")
    .then((response) => {
      if (!response.ok) throw new Error();
      return response.json();
    })
    .then((value) => {
      const policy = validateInstallmentPolicy(value);
      if (booking !== openedBooking || !bookingDialog.open) return;
      booking.billingPolicy = policy;
      if (booking.step === 3) renderBooking();
    })
    .catch(() => {
      if (booking !== openedBooking || !bookingDialog.open) return;
      booking.billingError = true;
      if (booking.step === 3) renderBooking();
    });
}
function currentCreditPlan() {
  if (!booking.billingPolicy || !booking.room) return null;
  return installmentPlan(
    quoteDemo(booking.room, stay).totalCents,
    booking.installments || 1,
    booking.billingPolicy,
  );
}
function creditPlanDetails() {
  const plan = currentCreditPlan();
  if (!plan) return "";
  return (
    "<div><span>Valor da hospedagem</span><strong>" +
    money(plan.principalCents) +
    "</strong></div><div><span>Juros" +
    (plan.hasInterest
      ? " (" +
        new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
          plan.monthlyInterestBps / 100,
        ) +
        "% ao mês)"
      : "") +
    "</span><strong>" +
    money(plan.interestCents) +
    '</strong></div><div class="credit-plan-total"><span>Total no cartão</span><strong>' +
    money(plan.totalCents) +
    "</strong></div><small>Parcelas aproximadas quando há ajuste de centavos. O total é preservado.</small>"
  );
}
function creditInstallmentsHTML() {
  if (!booking.billingPolicy)
    return (
      '<p role="status">' +
      (booking.billingError
        ? "Não foi possível carregar as condições do cartão. Atualize a página para continuar."
        : "Carregando condições de parcelamento…") +
      "</p>"
    );
  const options = installmentOptions(
    quoteDemo(booking.room, stay).totalCents,
    booking.billingPolicy,
  );
  if (!options.some((plan) => plan.installments === booking.installments))
    booking.installments = 1;
  if (options.length === 1)
    return '<p>Pagamento em 1x no cartão.</p><div class="credit-plan-details" id="credit-plan-details">' + creditPlanDetails() + '</div>';
  return (
    '<label class="field">Parcelamento<select id="installments">' +
    options
      .map(
        (plan) =>
          '<option value="' +
          plan.installments +
          '" ' +
          (plan.installments === booking.installments ? "selected" : "") +
          ">" +
          esc(installmentLabel(plan)) +
          "</option>",
      )
      .join("") +
    '</select></label><div class="credit-plan-details" id="credit-plan-details">' +
    creditPlanDetails() +
    "</div>"
  );
}
function guestFieldsHTML() {
  const g = booking.guest;
  const types = {
    cpf: "CPF",
    rg: "RG",
    passport: "Passaporte",
    drive_license: "CNH",
    nie: "NIE",
    dni: "DNI",
    cedula: "Cédula",
    cnpj: "CNPJ",
  };
  return (
    '<label class="field">Nome<input name="first_name" autocomplete="off" required maxlength="100" value="' +
    esc(g.first_name) +
    '"></label><label class="field">Sobrenome<input name="last_name" autocomplete="off" maxlength="100" value="' +
    esc(g.last_name) +
    '"></label><label class="field full">E-mail<input name="email" type="email" autocomplete="off" required maxlength="150" value="' +
    esc(g.email) +
    '"></label><label class="field full">Telefone com código do país <span class="field-optional">Opcional</span><input name="phone" type="tel" autocomplete="off" maxlength="30" placeholder="+55 (62) 99999-9999" value="' +
    esc(g.phone) +
    '"></label><details class="guest-document full"><summary>Informar documento <span class="field-optional">Opcional</span></summary><div class="guest-document-grid"><label class="field">Tipo de documento<select name="document_type">' +
    Object.entries(types)
      .map(
        ([id, label]) =>
          '<option value="' +
          id +
          '" ' +
          (g.document_type === id ? "selected" : "") +
          ">" +
          label +
          "</option>",
      )
      .join("") +
    '</select></label><label class="field">Número do documento<input name="document" autocomplete="off" maxlength="40" value="' +
    esc(g.document) +
    '"></label></div></details>'
  );
}
bookingDialog.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if(target.hasAttribute("data-room-photo")){const c=liveAvailability.data?.categories.find(c=>c.id===target.dataset.roomPhoto);if(c)openPhotoPreview(roomPhotos(c),Number(target.dataset.roomPhotoIndex),target);return;}
  if (target.hasAttribute("data-close-booking")) closeBooking();
  if (target.hasAttribute("data-change-dates")) {
    captureGuestDraft();
    booking.step = 0;
    renderBooking();
  }
  if (target.dataset.selectRoom) {
    booking.room = target.dataset.selectRoom;
    booking.step = 2;
    renderBooking();
  }
  if (target.hasAttribute("data-book-step")) {
    captureGuestDraft();
    booking.step = +target.dataset.bookStep;
    renderBooking();
  }
  if (target.hasAttribute("data-book-back")) {
    booking.step = Math.max(0, booking.step - 1);
    renderBooking();
  }
  if (target.dataset.payment) {
    booking.payment = target.dataset.payment;
    renderBooking();
  }
  if (target.hasAttribute("data-show-policies")) showPolicies();
  if (target.id === "simulate-booking") {
    if (booking.payment === "credit" && !booking.billingPolicy) {
      toast("Aguarde o carregamento das condições do cartão.");
      return;
    }
    booking.step = 4;
    renderBooking();
  }
});
bookingDialog.addEventListener('click',async event=>{
  const quantity=event.target.closest('[data-cart-rate]');
  if(quantity && !quantity.disabled){
    const {cartRate:id,cartDelta}=quantity.dataset;
    const current=homeCart.get(id), delta=Number(cartDelta);
    if(delta<0 && current){
      if(current.quantity===1)homeCart.delete(id);
      else current.quantity--;
    }else if(delta>0&&!partyChanged){
      const offer=liveAvailability.data?.offers.find(item=>item.id===id);
      if(offer&&canAddRoom(homeCart,offer,homeParty))homeCart.set(id,{offer,party:roomParty(homeParty),quantity:(current?.quantity||0)+1});
    }
    renderBooking({preserveFocus:true});
    const options=Array.from(bookingDialog.querySelectorAll('[data-cart-rate]')).filter(item=>item.dataset.cartRate===id&&!item.disabled);
    (options.find(item=>Number(item.dataset.cartDelta)===delta)||options[0])?.focus({preventScroll:true});
    return;
  }
  const button=event.target.closest('[data-continue-cart]');if(!button||button.disabled)return;
  const {rooms:selected,adults,kids,paymentMethod}=cartDetails(homeCart);
  if(!selected.length)return;
  button.disabled=true;
  try{
    const {stage,...draft}=assistantDraft();
    const first=selected[0];
    Object.assign(draft,{adults,kids,ages:selected.flatMap(room=>room.ages),categoryPreference:selected.length===1?homeCart.values().next().value.offer.name:''});
    if (paymentMethod) draft.paymentMethod = paymentMethod;
    const selection=selected.length===1?{roomTypeId:first.roomTypeId,rateplanId:first.rateplanId}:{rooms:selected};
    const response=await fetch('/api/booking/continuations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft,selection,priceForPayment:!!paymentMethod})});
    const value=await response.json();if(!response.ok)throw Error();
    const continuation=new URL(value.url);
    if(continuation.pathname!=='/reserva'||!/^#continuar=[\w-]{43}$/.test(continuation.hash))throw Error();
    const url=new URL('/reserva',location.origin);
    url.hash=continuation.hash;
    url.searchParams.set('etapa','dados');
    location.assign(url.href);
  }catch{toast('Não conseguimos abrir seu planejamento agora. Tente novamente.');button.disabled=false;}
});
bookingDialog.addEventListener("close", () => {
  booking.guest = {};
});
bookingDialog.addEventListener("submit",event=>{
  if(event.target.matches(".assistant-compose"))manualDates=false;
},true);
bookingDialog.addEventListener("keydown", (event) => {
  const target = event.target.closest("[data-payment]");
  if (
    target &&
    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
  ) {
    event.preventDefault();
    booking.payment =
      event.key === "Home"
        ? "pix"
        : event.key === "End"
          ? "credit"
          : booking.payment === "pix"
            ? "credit"
            : "pix";
    renderBooking();
    $(`[data-payment="${booking.payment}"]`).focus();
  }
});
function showPolicies() {
  showInfo(
    modalTitle(
      "Condições da demonstração",
      "Um passeio pelo fluxo.",
      `<p>Os valores, categorias e condições apresentados no motor são ilustrativos. A simulação não cria reserva, pagamento, voucher ou obrigação comercial. Use dados fictícios para testar.</p><p>Ao iniciar o atendimento com o assistente virtual, a conversa e o resumo da estadia serão salvos por até sete dias para acompanhar o planejamento da reserva com a Piria. As mensagens e informações necessárias ao atendimento são processadas pela Piria, com apoio da DeepSeek. O número do documento e dados de cartão não são enviados ao assistente.</p><p>Antes da abertura de reservas reais, serão publicadas e validadas as políticas de entrada e saída, acompanhantes, pets, cancelamento, pagamento e proteção de dados.</p>`,
    ),
  );
}
let assistantCategoryPreference = "",
  assistantOccasion = "";
function assistantDraft() {
  captureGuestDraft();
  const selected=cartDetails(homeCart);
  return {
    arrival:stay.arrival||"", departure:stay.departure||"",
    adults:selected.rooms.length ? selected.adults : stay.adults,
    kids:selected.rooms.length ? selected.kids : stay.kids,
    ages:selected.rooms.length ? selected.rooms.flatMap(room=>room.ages) : [...stay.ages],
    first_name:booking.guest.first_name||"", last_name:booking.guest.last_name||"",
    email:booking.guest.email||"", phone:booking.guest.phone||"",
    note:booking.guest.note||"", categoryPreference:assistantCategoryPreference||
      (homeCart.size===1 ? homeCart.values().next().value.offer.name : ""),
    occasion:assistantOccasion, paymentMethod:booking.payment||"pix",
    installments:booking.installments||1, stage:Math.min(booking.step,4),
  };
}

function applyAssistantDraft(draft) {
  captureGuestDraft();
  const before=JSON.stringify(stay), oldStep=booking.step;
  const nextDates=manualDates?{arrival:stay.arrival,departure:stay.departure}:
    {arrival:draft.arrival||stay.arrival,departure:draft.departure||stay.departure};
  if(nextDates.arrival!==stay.arrival||nextDates.departure!==stay.departure)homeCart.clear();
  stay={...stay,...nextDates,adults:draft.adults??stay.adults,kids:draft.kids??stay.kids,ages:[...(draft.ages||stay.ages)]};
  if(before!==JSON.stringify(stay)){
    homeParty=roomParty(stay);
    partyChanged=false;
    roomFeedback="";
  }
  for (const key of ["first_name", "last_name", "email", "phone", "note"])
    booking.guest[key]=draft[key]||"";
  assistantCategoryPreference=draft.categoryPreference||"";
  assistantOccasion=draft.occasion||"";
  booking.payment=draft.paymentMethod||"pix";
  booking.installments=draft.installments||1;
  booking.room=null;
  booking.step=manualDates?oldStep:validateStay(stay,businessToday())?0:Math.min(draft.stage||0,1);
  syncSearch();
  if(oldStep!==booking.step||(booking.step===1&&before!==JSON.stringify(stay))){
    renderBooking();
    return;
  }
  const datesForm=$("#modal-stay-form");
  if (datesForm && (datesForm.elements.arrival.value!==stay.arrival||datesForm.elements.departure.value!==stay.departure)) {
    datesForm.elements.arrival.value=stay.arrival;
    datesForm.elements.departure.value=stay.departure;
    refreshStayCalendar(datesForm);
  }
  const guestForm = $("#guest-form");
  if (guestForm)
    for (const key of ["first_name", "last_name", "email", "phone", "note"]) {
      const el = guestForm.elements.namedItem(key);
      if (el && el.value !== (booking.guest[key] || ""))
        el.value = booking.guest[key] || "";
    }
  if ($(".order-summary") && booking.room)
    $(".order-summary").outerHTML = summaryHTML();
}
bookingDialog.addEventListener("click", (event) => {
  if(event.target.closest('[data-retry-availability]')){void loadAvailability({force:true});renderBooking();return;}
  const button = event.target.closest("[data-select-room]");
  if (button)
    assistantCategoryPreference =
      rooms.find((r) => r.id === button.dataset.selectRoom)?.name || "";
});
if(!controlledCheckout) mountAssistantPanel({
  dialog: bookingDialog,
  getDraft: assistantDraft,
  applyDraft: applyAssistantDraft,
  openBooking: () => openBooking(),
});
if(controlledCheckout) queueMicrotask(()=>void controlledCheckout.open());
const gallery = [
  ["pool", "Piscina e horizonte na Serra do Juá"],
  ["balcony", "Uma rede, a varanda e tempo para descansar"],
  ["room-view", "A natureza na janela da acomodação"],
  ["breakfast", "Manhãs com gosto de casa"],
  ["nature", "Um caminho de volta ao essencial"],
  ["sunset", "O nosso fim de tarde"],
  ["bistro", "À mesa do Forno & Serra"],
  ["room-bath", "Uma pausa para se cuidar"],
];
function openGallery(index, group = [index], trigger) {
  openPhotoPreview(
    group.map((id) => ({
      src: "/assets/" + gallery[id][0] + ".webp",
      alt: gallery[id][1],
    })),
    group.indexOf(index),
    trigger,
  );
}
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-book]")) openBooking();
});
document.addEventListener("booking:open", () => openBooking());
$$("[data-room]").forEach((node) =>
  node.addEventListener("click", () => {
    if (node.classList.contains("room-image")) {
      const images = [
        ...node.closest(".room-grid").querySelectorAll(".room-image"),
      ];
      openPhotoPreview(
        images.map((button) => {
          const image = button.querySelector("img");
          return { src: image.src, alt: image.alt };
        }),
        images.indexOf(node),
        node,
      );
      return;
    }
    const room = rooms.find((r) => r.id === node.dataset.room);
    showInfo(
      `<img class="room-detail-image" src="assets/${room.image}.webp" alt="${room.name}" style="width:100%;height:230px;object-fit:cover;margin:10px 0 25px"><p class="eyebrow">Um olhar pela acomodação</p><h2>${room.tagline}</h2><p>${room.description}</p><p class="fine-print">Foto real da pousada. Nome descritivo nesta prévia; categoria e comodidades aguardam confirmação.</p><button class="button" data-info-reserve="${room.id}">Simular uma reserva</button>`,
    );
  }),
);
document.addEventListener("click", (event) => {
  const node = event.target.closest("[data-gallery]");
  if (!node) return;
  const container = node.closest("[data-carousel], .gallery-strip");
  const originals = container
    ? [...container.querySelectorAll("[data-gallery]")].filter(
        (button) => !button.closest("[data-moment-copy]"),
      )
    : [node];
  const group = [
    ...new Set(originals.map((button) => +button.dataset.gallery)),
  ];
  openGallery(
    +node.dataset.gallery,
    group,
    originals.find((button) => button.dataset.gallery === node.dataset.gallery),
  );
});

$("[data-close-info]").addEventListener("click", () => infoDialog.close());
infoDialog.addEventListener("click", (event) => {
  const button = event.target.closest("[data-info-reserve]");
  if (button) {
    infoDialog.close();
    openBooking(button.dataset.infoReserve);
  }
});
$("#bistro-info")?.addEventListener("click", () =>
  showInfo(
    `<img class="bistro-logo" src="assets/bistro.png" alt="Forno & Serra Bistrô">${modalTitle("À mesa, a gente se encontra", "Feito para compartilhar.", `<p>Sabores, forno e uma boa conversa: conheça o bistrô da Serra do Juá pelas fotos do nosso espaço.</p><p>Cardápio, horários de funcionamento e condições para visitantes serão disponibilizados após confirmação com a equipe da pousada.</p><button class="button" id="bistro-gallery">Ver fotos do bistrô</button>`)}`,
  ),
);
infoDialog.addEventListener("click", (e) => {
  if (e.target.id === "bistro-gallery") {
    infoDialog.close();
    openGallery(6, [6], $("#bistro-info"));
  }
});
function setMenu(open) {
  $("#main-nav").classList.toggle("open", open);
  $("#header").classList.toggle("is-menu-open", open);
  document.body.classList.toggle("menu-open", open);
  document.dispatchEvent(new Event("navigation:change"));
  for (const node of $$("#conteudo, .footer, .booking-float"))
    node.inert = open;
  $(".mobile-toggle").setAttribute("aria-expanded", open);
  $(".mobile-toggle").setAttribute(
    "aria-label",
    open ? "Fechar menu" : "Abrir menu",
  );
  if (open) $("#main-nav a")?.focus({ preventScroll: true });
}
$(".mobile-toggle").addEventListener("click", () =>
  setMenu(!$("#main-nav").classList.contains("open")),
);
$$("#main-nav a").forEach((a) =>
  a.addEventListener("click", () => {
    setMenu(false);
  }),
);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $("#main-nav").classList.contains("open")) {
    setMenu(false);
    $(".mobile-toggle").focus();
  }
  if (event.key === "Tab" && $("#main-nav").classList.contains("open")) {
    const items = $$("#header a[href], #header button").filter(
      (node) => node.getClientRects().length,
    );
    const first = items[0],
      last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});
matchMedia("(max-width:1100px)").addEventListener("change", (event) => {
  if (!event.matches) setMenu(false);
});
document.addEventListener("click", (event) => {
  if (
    event.target.closest("[data-book]") &&
    $("#main-nav").classList.contains("open")
  )
    setMenu(false);
});
function showPrivacy() {
  showInfo(
    modalTitle(
      "Privacidade e cookies",
      "Você escolhe.",
      `<p>Usamos cookies essenciais para o funcionamento do site. As tags do Google carregam em modo de consentimento avançado: sem sua permissão, usam apenas sinais de medição sem cookies de mensuração. Ao permitir, você autoriza o uso desses cookies para medir os acessos e anúncios da pousada.</p><p>Sua preferência de cookies pode ser salva neste navegador. O painel administrativo usa uma sessão de autenticação protegida. Ao iniciar a conversa com o assistente virtual, seu resumo e suas mensagens serão salvos por até sete dias para acompanhar o planejamento da reserva com a Piria, com processamento pela Piria e pela DeepSeek. Dados de cartão e documento não são enviados ao assistente.</p><p>A mensuração é opcional. Você pode alterar sua escolha neste menu de privacidade e cookies.</p><div class="checkout-actions"><button class="button outline" data-consent="essential">Só o essencial</button><button class="button" data-consent="all">Permitir mensuração</button></div>`,
    ),
  );
}
$$("[data-privacy]").forEach((b) => b.addEventListener("click", showPrivacy));
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-consent]");
  if (!button) return;
  const choice = button.dataset.consent;
  const saved = saveConsent(choice);
  $("#cookie-banner").hidden = true;
  if (infoDialog.open) infoDialog.close();
  toast(
    saved
      ? "Sua preferência foi salva."
      : "Preferência aplicada nesta sessão. O armazenamento está indisponível.",
  );
});
if (!readConsent()) {
  let consentDue = false;
  const showConsent = () => {
    if (
      !consentDue ||
      readConsent() ||
      document.querySelector("dialog[open]") ||
      document.body.classList.contains("menu-open")
    )
      return;
    $("#cookie-banner").hidden = false;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (scrollY > 140) {
        consentDue = true;
        showConsent();
      }
    },
    { passive: true },
  );
  setTimeout(() => {
    consentDue = true;
    showConsent();
  }, 7000);
  document.addEventListener("close", showConsent, true);
}
if ("ResizeObserver" in window) {
  const cookieObserver = new ResizeObserver(() => {
    const banner = $("#cookie-banner");
    document.body.style.setProperty(
      "--reservation-clearance",
      `${banner.hidden ? 28 : banner.offsetHeight + 38}px`,
    );
  });
  cookieObserver.observe($("#cookie-banner"));
}

// O painel usa uma rota própria e APIs autenticadas.
if (location.hash.startsWith("#admin")) location.replace("/admin");
