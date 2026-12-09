import {
  rooms,
  addDays,
  localISO,
  parseDate,
  nightsBetween,
  validateStay,
  quoteDemo,
  money,
  dateLabel,
  escapeHTML as esc,
} from "./domain.mjs";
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
let stay = {
  arrival: addDays(localISO(), 1),
  departure: addDays(localISO(), 3),
  adults: 2,
};
let booking = {
  step: 0,
  room: null,
  payment: "pix",
  guest: { name: "Pessoa de teste", email: "teste@example.com" },
  accepted: false,
};
let toastTimer;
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
  $("#arrival").value = stay.arrival;
  $("#departure").value = stay.departure;
  $("#adults").value = stay.adults;
  $("#arrival").min = localISO();
  $("#departure").min = addDays(
    parseDate(stay.arrival) ? stay.arrival : localISO(),
    1,
  );
}
function readSearch() {
  return {
    arrival: $("#arrival").value,
    departure: $("#departure").value,
    adults: +$("#adults").value,
  };
}
syncSearch();
$("#arrival").addEventListener("change", () => {
  const value = $("#arrival").value;
  if (!value) return;
  $("#departure").min = addDays(value, 1);
  if ($("#departure").value <= value) $("#departure").value = addDays(value, 2);
});
$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  stay = readSearch();
  const error = validateStay(stay);
  $("#search-error").textContent = error;
  if (!error) openBooking(null, true);
});
function openBooking(roomId = null, fromSearch = false) {
  stay = readSearch();
  booking = {
    step: fromSearch && !validateStay(stay) ? 1 : 0,
    room: roomId,
    payment: "pix",
    guest: { name: "Pessoa de teste", email: "teste@example.com" },
    accepted: false,
  };
  renderBooking();
  bookingDialog.showModal();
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
  booking.guest = {
    name: String(data.get("name") || ""),
    email: String(data.get("email") || ""),
    note: String(data.get("note") || ""),
  };
  booking.accepted = data.has("policies");
}
function closeBooking() {
  bookingDialog.close();
  booking.guest = {};
}
function summaryHTML() {
  const room = rooms.find((r) => r.id === booking.room);
  const quote = quoteDemo(room.id, stay);
  return `<aside class="order-summary"><img src="assets/${room.image}.webp" alt="${esc(room.name)}"><h3>${room.name}</h3><div class="order-line"><span>Chegada</span><span>${dateLabel(stay.arrival)}</span></div><div class="order-line"><span>Partida</span><span>${dateLabel(stay.departure)}</span></div><div class="order-line"><span>${quote.nights} noites · ${stay.adults} adulto${stay.adults > 1 ? "s" : ""}</span></div><div class="order-line"><span>Diária ilustrativa</span><span>${money(quote.nightlyCents)}</span></div><div class="order-line order-total"><span>Total</span><span>${money(quote.totalCents)}</span></div><p class="payment-help">Cotação demonstrativa, sem validade comercial.</p></aside>`;
}
function renderBooking() {
  const steps = [
    ["Sua estadia", "calendar"],
    ["Acomodação", "bed"],
    ["Seus dados", "people"],
    ["Pagamento", "card"],
  ];
  let html = `<div class="checkout-header"><img src="assets/logo.png" alt="Serra do Juá"><span>Seu descanso começa aqui</span><button class="icon-button" aria-label="Fechar reserva" data-close-booking>${icon("close")}</button></div><div class="demo-notice">Demonstração · tarifas ilustrativas · nenhuma reserva ou cobrança real</div><nav class="reservation-progress" aria-label="Etapas da reserva"><ol>${steps.map(([title, name], index) => `<li class="${booking.step === index ? "active" : booking.step > index ? "complete" : ""}">${index < booking.step && booking.step < 4 ? `<button type="button" data-book-step="${index}" aria-label="Voltar para ${title.toLowerCase()}">${icon("check")}<span>${title}</span></button>` : `<span ${booking.step === index ? 'aria-current="step"' : ""}>${icon(booking.step > index ? "check" : name)}<span>${title}</span></span>`}</li>`).join("")}</ol></nav><div class="checkout-body">`;
  if (booking.step === 0) {
    html += `<div class="stay-step-layout"><div class="stay-step-form"><p class="eyebrow">Seu descanso começa com uma data</p><h2>Quando a gente<br><em>recebe você?</em></h2><p class="stay-step-intro">Escolha os dias e quem vem com você.<br>A gente prepara o resto do caminho.</p><form id="modal-stay-form" novalidate><div class="stay-date-grid"><label class="field">${icon("calendar")}<span>Chegada</span><input name="arrival" id="modal-arrival" type="date" min="${localISO()}" value="${esc(stay.arrival)}" required></label><label class="field">${icon("calendar")}<span>Partida</span><input name="departure" id="modal-departure" type="date" min="${addDays(parseDate(stay.arrival) ? stay.arrival : localISO(), 1)}" value="${esc(stay.departure)}" required></label></div><label class="field stay-guests">${icon("people")}<span>Quem vem?</span><select name="adults" id="modal-adults">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${stay.adults === n ? "selected" : ""}>${n} adulto${n > 1 ? "s" : ""}</option>`).join("")}</select></label><div class="stay-duration" id="stay-duration" aria-live="polite">${stayDurationLabel()}</div><p class="form-error" id="modal-stay-error" role="alert"></p><button class="button stay-continue" type="submit">Escolher acomodação</button><p class="stay-reassurance">${icon("lock")} Sem cobrança nesta etapa.</p></form></div><aside class="stay-step-photo"><img src="assets/balcony.webp" alt="Uma rede na varanda da Serra do Juá"><div><svg aria-hidden="true"><use href="#i-sun"/></svg><p>Um horizonte.<br>Dois respiros leves.<br><em>Tempo para vocês.</em></p><span>Pirenópolis · Goiás</span></div></aside></div>`;
  } else if (booking.step === 1) {
    html += `<h2>Escolha o seu ninho.</h2><div class="stay-summary"><span>${icon("calendar")}${dateLabel(stay.arrival)} a ${dateLabel(stay.departure)}</span><span>${icon("people")}${stay.adults} adulto${stay.adults > 1 ? "s" : ""}</span><button class="text-link" data-change-dates>Alterar datas</button></div>`;
    if (stay.adults > 2) {
      html += `<div class="empty-state">As opções demonstrativas recebem até 2 adultos por acomodação. Para grupos, precisamos consultar a composição das unidades.<div class="checkout-actions"><button class="button" data-change-dates>Revisar hóspedes e datas</button></div></div>`;
    } else
      html += rooms
        .map((r) => {
          const q = quoteDemo(r.id, stay);
          return `<article class="checkout-room"><img src="assets/${r.image}.webp" alt="${esc(r.name)}"><div><h3>${r.name}</h3><p>${r.description}</p><div class="feature-tags">${r.features.map((f) => `<span>${f}</span>`).join("")}<span>Até ${r.capacity} adultos</span></div></div><div class="checkout-price"><div><strong>${money(q.totalCents)}</strong><small>${q.nights} noites · ${money(q.nightlyCents)}/noite</small></div><button class="button" data-select-room="${r.id}">Escolher</button></div></article>`;
        })
        .join("");
    html +=
      '<p class="fine-print">Nomes descritivos e valores de exemplo. O catálogo oficial virá do mapeamento das categorias com a pousada e o Artax.</p>';
  } else if (booking.step === 2) {
    html += `<h2>Como podemos chamar você?</h2><p>Experimente com os dados de teste já preenchidos.</p><div class="checkout-layout"><form id="guest-form"><div class="checkout-fields"><label class="field full">Nome completo<input name="name" autocomplete="off" required minlength="3" maxlength="100" value="${esc(booking.guest.name)}"></label><label class="field full">E-mail<input name="email" type="email" autocomplete="off" required maxlength="150" value="${esc(booking.guest.email)}"></label><label class="field full">Gostaria de deixar um recado? <span class="admin-muted">Opcional · apenas para testar o formulário</span><textarea name="note" maxlength="500" placeholder="Uma data especial, por exemplo…">${esc(booking.guest.note || "")}</textarea></label></div><label class="check-field"><input name="policies" type="checkbox" required ${booking.accepted ? "checked" : ""}><span>Entendi que esta é uma simulação e li as <button type="button" data-show-policies>condições desta prévia</button>.</span></label><div class="checkout-actions"><button class="text-link" type="button" data-book-back>Voltar</button><button class="button" type="submit">Revisar pagamento</button></div></form>${summaryHTML()}</div>`;
  } else if (booking.step === 3) {
    html += `<h2>Tudo no seu tempo.<br><em>Inclusive o pagamento.</em></h2><div class="checkout-layout"><div><p>Pagamento dentro da experiência Serra do Juá.</p><div class="payment-tabs" role="tablist" aria-label="Meio de pagamento"><button role="tab" id="pay-pix" aria-controls="payment-panel" aria-selected="${booking.payment === "pix"}" data-payment="pix">${icon("grid")}Pix</button><button role="tab" id="pay-credit" aria-controls="payment-panel" aria-selected="${booking.payment === "credit"}" data-payment="credit">${icon("card")}Cartão</button></div><div class="payment-panel" id="payment-panel" role="tabpanel" aria-labelledby="pay-${booking.payment}">${booking.payment === "pix" ? `<h3>Seu Pix, aqui mesmo.</h3><p>Na versão conectada, o QR Code e o código copia e cola aparecerão aqui. Você acompanha a confirmação sem sair do site.</p><div class="admin-notice">Esta prévia não gera um Pix pagável. Nenhuma transferência deve ser feita.</div>` : `<h3>Crédito com tranquilidade.</h3><div class="sample-card">SERRA DO JUÁ<strong>•••• &nbsp; •••• &nbsp; •••• &nbsp; 0000</strong>CARTÃO ILUSTRATIVO</div><label class="field">Simular parcelamento<select id="installments">${[1, 2, 3].map((n) => `<option value="${n}">${n}x de ${money(Math.ceil(quoteDemo(booking.room, stay).totalCents / n))}${n === 1 ? " à vista" : " · exemplo"}</option>`).join("")}</select></label><p class="payment-help">O formulário protegido de cartão será habilitado após a homologação Cielo. Esta prévia não solicita número, validade ou código de segurança.</p>`}</div><p class="payment-help">${icon("lock")} Nenhuma informação de pagamento é coletada nesta demonstração.</p><div class="checkout-actions"><button class="text-link" data-book-back>Voltar</button><button class="button" id="simulate-booking">Concluir simulação</button></div></div>${summaryHTML()}</div>`;
  } else {
    const room = rooms.find((r) => r.id === booking.room),
      q = quoteDemo(room.id, stay);
    html += `<div class="success-screen"><div class="success-icon">${icon("check")}</div><p class="eyebrow">Um primeiro gostinho da Serra</p><h2>Simulação concluída.<br><em>O descanso já dá vontade.</em></h2><p>Você percorreu o fluxo de reserva e pagamento no próprio site. Nenhuma cobrança foi realizada e nenhuma acomodação foi reservada.</p><div class="success-details"><div>Acomodação<strong>${room.name}</strong></div><div>Estadia<strong>${dateLabel(stay.arrival)} a ${dateLabel(stay.departure)}</strong></div><div>Valor ilustrativo<strong>${money(q.totalCents)}</strong></div></div><p class="payment-help">Na versão integrada, a confirmação será enviada somente após a validação do pagamento e da reserva no Artax.</p><button class="button" data-close-booking>Voltar para a pousada</button></div>`;
  }
  html += "</div>";
  $("#booking-content").innerHTML = html;
  bookingDialog.scrollTop = 0;
  focusBookingHeading();
  const stayForm = $("#modal-stay-form");
  if (stayForm) {
    const captureStay = () => {
      stay = {
        arrival: $("#modal-arrival").value,
        departure: $("#modal-departure").value,
        adults: +$("#modal-adults").value,
      };
      syncSearch();
      $("#stay-duration").textContent = stayDurationLabel();
      $("#modal-stay-error").textContent = "";
    };
    $("#modal-arrival").addEventListener("change", () => {
      const value = $("#modal-arrival").value;
      if (!parseDate(value)) return;
      $("#modal-departure").min = addDays(value, 1);
      if ($("#modal-departure").value <= value)
        $("#modal-departure").value = addDays(value, 2);
      captureStay();
    });
    stayForm.addEventListener("input", captureStay);
    stayForm.addEventListener("change", captureStay);
    stayForm.addEventListener("submit", (event) => {
      event.preventDefault();
      captureStay();
      const error = validateStay(stay);
      if (error) {
        $("#modal-stay-error").textContent = error;
        return;
      }
      booking.step = 1;
      renderBooking();
    });
  }
  const guestForm = $("#guest-form");
  if (guestForm) {
    guestForm.addEventListener("input", captureGuestDraft);
    guestForm.addEventListener("submit", (event) => {
      event.preventDefault();
      captureGuestDraft();
      booking.guest.name = booking.guest.name.trim();
      if (booking.guest.name.length < 3) {
        toast("Preencha um nome com pelo menos 3 caracteres.");
        return;
      }
      booking.step = 3;
      renderBooking();
    });
  }
}
function stayDurationLabel() {
  const nights = nightsBetween(stay.arrival, stay.departure);
  return nights > 0
    ? `${nights} noite${nights > 1 ? "s" : ""} para desacelerar · ${stay.adults} adulto${stay.adults > 1 ? "s" : ""}`
    : "Escolha o seu período de descanso.";
}
bookingDialog.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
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
    booking.step = 4;
    renderBooking();
  }
});
bookingDialog.addEventListener("close", () => {
  booking.guest = {};
});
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
      `<p>Os valores, categorias e condições apresentados no motor são ilustrativos. A simulação não cria reserva, pagamento, voucher ou obrigação comercial.</p><p>Seus dados preenchidos ficam apenas na memória desta página durante o fluxo e não são enviados a um servidor. Use dados fictícios.</p><p>Antes da abertura de reservas reais, serão publicadas e validadas as políticas de entrada e saída, acompanhantes, pets, cancelamento, pagamento e proteção de dados.</p>`,
    ),
  );
}
const gallery = [
  ["hero", "Piscina e horizonte na Serra do Juá"],
  ["balcony", "Uma rede, a varanda e tempo para descansar"],
  ["room-view", "A natureza na janela da acomodação"],
  ["breakfast", "Manhãs com gosto de casa"],
  ["nature", "Um caminho de volta ao essencial"],
  ["sunset", "O nosso fim de tarde"],
  ["bistro", "À mesa do Forno & Serra"],
  ["room-bath", "Uma pausa para se cuidar"],
];
let galleryIndex = 0;
function renderGallery() {
  const [src, caption] = gallery[galleryIndex];
  $("#gallery-image").src = `assets/${src}.webp`;
  $("#gallery-image").alt = caption;
  $("#gallery-caption").textContent = caption;
  $("#gallery-count").textContent = `${galleryIndex + 1} / ${gallery.length}`;
}
function openGallery(index) {
  galleryIndex = index;
  renderGallery();
  $("#gallery-dialog").showModal();
}
$("#gallery-prev").addEventListener("click", () => {
  galleryIndex = (galleryIndex + gallery.length - 1) % gallery.length;
  renderGallery();
});
$("#gallery-next").addEventListener("click", () => {
  galleryIndex = (galleryIndex + 1) % gallery.length;
  renderGallery();
});
$("#gallery-dialog").addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") $("#gallery-prev").click();
  if (event.key === "ArrowRight") $("#gallery-next").click();
});
$$("[data-book]").forEach((node) =>
  node.addEventListener("click", () => openBooking()),
);
$$("[data-room]").forEach((node) =>
  node.addEventListener("click", () => {
    const room = rooms.find((r) => r.id === node.dataset.room);
    showInfo(
      `<img class="room-detail-image" src="assets/${room.image}.webp" alt="${room.name}" style="width:100%;height:230px;object-fit:cover;margin:10px 0 25px"><p class="eyebrow">Um olhar pela acomodação</p><h2>${room.tagline}</h2><p>${room.description}</p><p class="fine-print">Foto real da pousada. Nome descritivo nesta prévia; categoria e comodidades aguardam confirmação.</p><button class="button" data-info-reserve="${room.id}">Simular uma reserva</button>`,
    );
  }),
);
$$("[data-gallery]").forEach((node) =>
  node.addEventListener("click", () => openGallery(+node.dataset.gallery)),
);
$("[data-close-gallery]").addEventListener("click", () =>
  $("#gallery-dialog").close(),
);
$("[data-close-info]").addEventListener("click", () => infoDialog.close());
infoDialog.addEventListener("click", (event) => {
  const button = event.target.closest("[data-info-reserve]");
  if (button) {
    infoDialog.close();
    openBooking(button.dataset.infoReserve);
  }
});
$("#bistro-info").addEventListener("click", () =>
  showInfo(
    `<img class="bistro-logo" src="assets/bistro.png" alt="Forno & Serra Bistrô">${modalTitle("À mesa, a gente se encontra", "Feito para compartilhar.", `<p>Sabores, forno e uma boa conversa: conheça o bistrô da Serra do Juá pelas fotos do nosso espaço.</p><p>Cardápio, horários de funcionamento e condições para visitantes serão disponibilizados após confirmação com a equipe da pousada.</p><button class="button" id="bistro-gallery">Ver fotos do bistrô</button>`)}`,
  ),
);
infoDialog.addEventListener("click", (e) => {
  if (e.target.id === "bistro-gallery") {
    infoDialog.close();
    openGallery(6);
  }
});
$(".mobile-toggle").addEventListener("click", () => {
  const open = $("#main-nav").classList.toggle("open");
  $(".mobile-toggle").setAttribute("aria-expanded", open);
  $(".mobile-toggle").setAttribute(
    "aria-label",
    open ? "Fechar menu" : "Abrir menu",
  );
});
$$("#main-nav a").forEach((a) =>
  a.addEventListener("click", () => {
    $("#main-nav").classList.remove("open");
    $(".mobile-toggle").setAttribute("aria-expanded", "false");
    $(".mobile-toggle").setAttribute("aria-label", "Abrir menu");
  }),
);
function showPrivacy() {
  showInfo(
    modalTitle(
      "Privacidade e cookies",
      "Você escolhe.",
      `<p>Esta é uma prévia de apresentação. Não há Pixel da Meta, Google Analytics ou tags de publicidade ativos.</p><p>Somente sua preferência de cookies e as edições de conteúdo que você fizer no painel demonstrativo podem ser salvas neste navegador. Os dados do formulário de reserva não são persistidos.</p><p>O consentimento de mensuração é opcional e poderá ser revogado a qualquer momento. A política completa da pousada será validada antes da operação real.</p><div class="checkout-actions"><button class="button outline" data-consent="essential">Só o essencial</button><button class="button" data-consent="all">Permitir mensuração</button></div>`,
    ),
  );
}
$$("[data-privacy]").forEach((b) => b.addEventListener("click", showPrivacy));
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-consent]");
  if (!button) return;
  const choice = button.dataset.consent;
  const saved = safeWrite("sj-consent-v1", {
    choice,
    updatedAt: new Date().toISOString(),
  });
  $("#cookie-banner").hidden = true;
  if (infoDialog.open) infoDialog.close();
  toast(
    saved
      ? "Sua preferência foi salva."
      : "Preferência aplicada nesta sessão. O armazenamento está indisponível.",
  );
});
if (!safeRead("sj-consent-v1"))
  setTimeout(() => {
    if (!location.hash.startsWith("#admin")) $("#cookie-banner").hidden = false;
  }, 1800);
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
if ("IntersectionObserver" in window) {
  document.body.classList.add("motion-ready");
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      }),
    { threshold: 0.08 },
  );
  $$(".reveal").forEach((el) => observer.observe(el));
}

// Dados inteiramente fictícios, isolados do formulário de reserva e de qualquer API.
const demoBookings = [
  {
    id: "DEMO-1081",
    guest: "Marina · exemplo",
    room: "Com varanda",
    date: "2026-12-09",
    checkout: "2026-12-11",
    status: "paid",
    amount: 128000,
    method: "Pix",
    source: "Google Ads",
  },
  {
    id: "DEMO-1080",
    guest: "Rafael · exemplo",
    room: "Com banheira",
    date: "2026-12-08",
    checkout: "2026-12-10",
    status: "pending",
    amount: 156000,
    method: "Cartão",
    source: "Meta Ads",
  },
  {
    id: "DEMO-1079",
    guest: "Clara · exemplo",
    room: "Com jardim",
    date: "2026-12-07",
    checkout: "2026-12-10",
    status: "paid",
    amount: 156000,
    method: "Cartão",
    source: "Orgânico",
  },
  {
    id: "DEMO-1078",
    guest: "Pedro · exemplo",
    room: "Com varanda",
    date: "2026-12-06",
    checkout: "2026-12-08",
    status: "paid",
    amount: 128000,
    method: "Pix",
    source: "Meta Ads",
  },
  {
    id: "DEMO-1077",
    guest: "Sofia · exemplo",
    room: "Com jardim",
    date: "2026-12-05",
    checkout: "2026-12-07",
    status: "cancelled",
    amount: 104000,
    method: "Pix",
    source: "Direto",
  },
  {
    id: "DEMO-1076",
    guest: "Bruno · exemplo",
    room: "Com banheira",
    date: "2026-12-04",
    checkout: "2026-12-07",
    status: "paid",
    amount: 234000,
    method: "Cartão",
    source: "Google Ads",
  },
  {
    id: "DEMO-1075",
    guest: "Laura · exemplo",
    room: "Com varanda",
    date: "2026-12-03",
    checkout: "2026-12-06",
    status: "refunded",
    amount: 192000,
    method: "Cartão",
    source: "Direto",
  },
  {
    id: "DEMO-1074",
    guest: "Lucas · exemplo",
    room: "Com jardim",
    date: "2026-12-01",
    checkout: "2026-12-03",
    status: "paid",
    amount: 104000,
    method: "Pix",
    source: "Orgânico",
  },
  {
    id: "DEMO-1073",
    guest: "Ana · exemplo",
    room: "Com banheira",
    date: "2026-11-28",
    checkout: "2026-11-30",
    status: "paid",
    amount: 156000,
    method: "Cartão",
    source: "Meta Ads",
  },
  {
    id: "DEMO-1072",
    guest: "Davi · exemplo",
    room: "Com varanda",
    date: "2026-11-25",
    checkout: "2026-11-28",
    status: "paid",
    amount: 192000,
    method: "Pix",
    source: "Google Ads",
  },
];
const statuses = {
  paid: "Pago",
  pending: "Pendente",
  cancelled: "Cancelado",
  refunded: "Estornado",
};
const navs = [
  ["overview", "grid", "Visão geral"],
  ["bookings", "calendar", "Reservas"],
  ["payments", "card", "Pagamentos"],
  ["content", "edit", "Conteúdo do site"],
  ["marketing", "chart", "Marketing"],
  ["integrations", "link", "Integrações"],
];
let admin = { tab: "overview", period: "month", status: "all", query: "" };
const defaultContent = {
  title: "Uma vista infinita, todo o tempo do mundo.",
  description: "O sol se põe na nossa varanda. Pode puxar a cadeira.",
};
function readContent() {
  const c = safeRead("sj-content-v1", {});
  return {
    title:
      typeof c.title === "string"
        ? c.title.slice(0, 110)
        : defaultContent.title,
    description:
      typeof c.description === "string"
        ? c.description.slice(0, 220)
        : defaultContent.description,
  };
}
function applyContent() {
  const c = readContent();
  if (c.title !== defaultContent.title) $("#hero-title").textContent = c.title;
  if (c.description !== defaultContent.description)
    $("#hero-description").textContent = c.description;
}
applyContent();
function filteredBookings() {
  return demoBookings.filter(
    (b) =>
      (admin.period === "month"
        ? b.date >= "2026-12-01"
        : admin.period === "week"
          ? b.date >= "2026-12-03"
          : true) &&
      (admin.status === "all" || b.status === admin.status) &&
      (!admin.query ||
        [b.id, b.guest, b.room, b.source].some((s) =>
          s
            .toLocaleLowerCase("pt-BR")
            .includes(admin.query.toLocaleLowerCase("pt-BR")),
        )),
  );
}
function badge(status) {
  return `<span class="status ${status}">${statuses[status]}</span>`;
}
function tableHTML(rows, payment = false) {
  return `<div class="table-wrap"><table><thead><tr><th>${payment ? "Transação de exemplo" : "Reserva"}</th><th>Hóspede</th><th>${payment ? "Meio" : "Estadia"}</th><th>Valor</th><th>Status</th><th>Detalhes</th></tr></thead><tbody>${rows.map((b) => `<tr><td>${b.id}<small>${b.room}</small></td><td>${b.guest}<small>${b.source}</small></td><td>${payment ? b.method : `${dateLabel(b.date)} a ${dateLabel(b.checkout)}`}</td><td>${money(b.amount)}</td><td>${badge(b.status)}</td><td><button class="table-button" data-booking-detail="${b.id}">Consultar</button></td></tr>`).join("") || '<tr><td colspan="6" class="empty-state">Nenhum registro de exemplo corresponde aos filtros.</td></tr>'}</tbody></table></div>`;
}
function metric(label, value, note, name) {
  return `<article class="metric-card"><div class="metric-top"><span>${label}</span>${icon(name)}</div><div class="metric-value">${value}</div><span class="metric-note">${note}</span></article>`;
}
function adminHeading(title, subtitle, exportable = false) {
  return `<div class="admin-heading"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="admin-actions">${["overview", "bookings", "payments", "marketing"].includes(admin.tab) ? `<select class="admin-select" id="admin-period" aria-label="Período dos dados"><option value="week" ${admin.period === "week" ? "selected" : ""}>03 a 09 dez. 2026</option><option value="month" ${admin.period === "month" ? "selected" : ""}>01 a 09 dez. 2026</option><option value="all" ${admin.period === "all" ? "selected" : ""}>Todos os exemplos</option></select>` : ""}${exportable ? '<button class="button outline" id="export-csv">Exportar CSV</button>' : ""}</div></div>`;
}
function chartHTML(rows) {
  const dates =
    admin.period === "all"
      ? [
          "2026-11-25",
          "2026-11-28",
          "2026-12-01",
          "2026-12-03",
          "2026-12-04",
          "2026-12-05",
          "2026-12-06",
          "2026-12-07",
          "2026-12-08",
          "2026-12-09",
        ]
      : Array.from({ length: admin.period === "week" ? 7 : 9 }, (_, i) =>
          addDays(admin.period === "week" ? "2026-12-03" : "2026-12-01", i),
        );
  const values = dates.map((date) =>
    rows
      .filter((b) => b.date === date && b.status === "paid")
      .reduce((s, b) => s + b.amount, 0),
  );
  const max = Math.max(...values, 100000);
  const bars = values
    .map((v, i) => {
      const x = i * (600 / dates.length) + 14,
        h = (v / max) * 160;
      return `<rect x="${x}" y="${185 - h}" width="${Math.min(35, 450 / dates.length)}" height="${Math.max(h, 2)}" rx="3" fill="${v ? "#626042" : "#e9ece4"}"><title>${dateLabel(dates[i])}: ${money(v)}</title></rect>`;
    })
    .join("");
  return `<div class="chart-wrap"><svg class="revenue-chart" viewBox="0 0 600 210" preserveAspectRatio="none" role="img" aria-label="Receita paga demonstrativa por data. Total ${money(values.reduce((a, b) => a + b, 0))}"><path d="M0 25H600M0 80H600M0 135H600M0 185H600" stroke="#e5e7dd" stroke-width="1"/>${bars}</svg></div><div class="chart-labels"><span>${dateLabel(dates[0])}</span><span>${dateLabel(dates[Math.floor(dates.length / 2)])}</span><span>${dateLabel(dates.at(-1))}</span></div>`;
}
function integrationsSummary() {
  return ["Artaxnet", "Cielo E-commerce", "Meta Ads", "Google Ads"]
    .map(
      (name, i) =>
        `<div class="integration-item"><div><span class="integration-mark">${["A", "C", "M", "G"][i]}</span><div><strong>${name}</strong><small>${["Disponibilidade e reservas", "Pagamentos no próprio site", "Campanhas e conversões", "Campanhas e aquisição"][i]}</small></div></div><span class="status">Não conectado</span></div>`,
    )
    .join("");
}
function renderAdmin() {
  $("#admin-app").innerHTML =
    `<div class="admin-shell"><aside class="admin-sidebar"><img src="assets/logo-white.png" alt="Serra do Juá"><p class="workspace-name">Gestão da pousada</p><nav class="admin-nav" aria-label="Painel administrativo">${navs.map(([id, i, t]) => `<button class="${admin.tab === id ? "active" : ""}" data-admin-tab="${id}" ${admin.tab === id ? 'aria-current="page"' : ""}>${icon(i)}${t}</button>`).join("")}</nav><div class="admin-sidebar-bottom">Prévia de interface<br>Sem acesso a dados reais<a href="#inicio">Voltar ao site</a></div></aside><div class="admin-content"><header class="admin-topbar"><span>Serra do Juá / ${navs.find((n) => n[0] === admin.tab)[2]}</span><span class="demo-pill">Demonstração · dados fictícios</span><a class="admin-mobile-back" href="#inicio">Ver site</a><span>Equipe Serra <i class="admin-avatar">SJ</i></span></header><main class="admin-main" id="admin-page"></main></div></div>`;
  const rows = filteredBookings(),
    paid = rows.filter((b) => b.status === "paid"),
    revenue = paid.reduce((s, b) => s + b.amount, 0),
    pending = rows.filter((b) => b.status === "pending");
  let html = "";
  if (admin.tab === "overview") {
    html =
      adminHeading(
        "Seu olhar sobre a Serra.",
        "Reservas, pagamentos e o caminho de quem chega.",
        true,
      ) +
      `<div class="admin-notice">Esta é a visão demonstrativa do painel. Nenhum serviço está conectado. As informações abaixo são exemplos para validar a experiência.</div><div class="metric-grid">${metric("Receita paga", money(revenue), "Reservas diretas do exemplo", "chart")}${metric("Reservas pagas", paid.length, "No período selecionado", "calendar")}${metric("Ticket médio", money(paid.length ? Math.round(revenue / paid.length) : 0), "Por reserva paga", "people")}${metric("Aguardando pagamento", pending.length, `${money(pending.reduce((s, b) => s + b.amount, 0))} em exemplos pendentes`, "card")}</div><div class="admin-columns"><section class="panel"><div class="panel-head"><div><h2>Receita de reservas diretas</h2><p>Pagamentos de exemplo por data · não é liquidação bancária</p></div></div>${chartHTML(rows)}<p class="chart-legend">Receita paga · demonstração</p></section><section class="panel"><div class="panel-head"><h2>Conexões da pousada</h2></div>${integrationsSummary()}<button class="text-link" data-admin-tab="integrations" style="margin-top:20px">Ver integrações</button></section></div><section class="panel"><div class="panel-head"><div><h2>Últimas reservas</h2><p>Exemplos de acompanhamento da jornada</p></div><button class="text-link" data-admin-tab="bookings">Ver todas</button></div>${tableHTML(rows.slice(0, 5))}</section>`;
  } else if (admin.tab === "bookings" || admin.tab === "payments") {
    const payment = admin.tab === "payments";
    html =
      adminHeading(
        payment ? "Pagamentos, com clareza." : "Cada chegada, no seu lugar.",
        payment
          ? "Acompanhe tentativas, pendências e conciliação."
          : "Consulte estadias e o status de cada reserva direta.",
        true,
      ) +
      `<div class="admin-toolbar"><input class="admin-search" id="admin-search" aria-label="Buscar reserva ou hóspede" placeholder="Buscar reserva, hóspede ou origem" value="${esc(admin.query)}"><select class="admin-select" id="admin-status" aria-label="Filtrar por status"><option value="all">Todos os status</option>${Object.entries(
        statuses,
      )
        .map(
          ([v, t]) =>
            `<option value="${v}" ${admin.status === v ? "selected" : ""}>${t}</option>`,
        )
        .join(
          "",
        )}</select><span class="admin-muted" id="result-count">${rows.length} registros demonstrativos</span></div><section class="panel" id="booking-table">${tableHTML(rows, payment)}</section><div class="admin-notice">${payment ? "Consulta, conciliação e estorno reais exigirão autenticação, permissão financeira e auditoria no servidor. Nenhuma ação financeira está disponível nesta prévia." : "Tarifas, inventário e disponibilidade terão o Artax como fonte. Esta lista contém somente dados fictícios."}</div>`;
  } else if (admin.tab === "content") {
    const c = readContent();
    html =
      adminHeading(
        "O seu jeito de receber.",
        "Edite a abertura do site e veja o resultado nesta prévia.",
      ) +
      `<div class="admin-notice">As alterações são salvas apenas neste navegador. A versão final terá CMS com autenticação, imagens, galerias e histórico de alterações.</div><div class="content-grid"><section class="panel"><form class="content-form" id="content-form"><label class="field">Título principal<textarea id="content-title" name="title" maxlength="110" required>${esc(c.title)}</textarea></label><label class="field">Texto de acolhimento<textarea id="content-description" name="description" maxlength="220" required>${esc(c.description)}</textarea></label><p class="admin-muted">Foto e logotipo oficiais preservados. Limites: 110 caracteres no título e 220 no texto.</p><div class="checkout-actions"><button class="text-link" type="button" id="reset-content">Restaurar texto original</button><button class="button" type="submit">Salvar nesta prévia</button></div></form></section><div class="content-preview"><img src="assets/hero.webp" alt="Prévia da abertura do site"><div><p class="eyebrow">Pirenópolis, Goiás</p><h2 id="content-preview-title">${esc(c.title)}</h2><p id="content-preview-description">${esc(c.description)}</p></div></div></div>`;
  } else if (admin.tab === "marketing") {
    const sessions =
      admin.period === "week" ? 1640 : admin.period === "all" ? 4200 : 2380;
    const rate = ((paid.length / sessions) * 100).toLocaleString("pt-BR", {
      maximumFractionDigits: 2,
    });
    const spend =
      admin.period === "week" ? 72000 : admin.period === "all" ? 135000 : 91000;
    html =
      adminHeading(
        "De onde vêm os encontros.",
        "Aquisição, intenção de reserva e conversões.",
        true,
      ) +
      `<div class="admin-notice">Projeção visual com dados fictícios. O Pixel mede eventos; os relatórios de investimento exigem Meta Ads Insights e Google Ads API. GA4 e Artax complementarão a jornada, conforme acessos disponíveis.</div><div class="metric-grid">${metric("Sessões", sessions.toLocaleString("pt-BR"), "Exemplo GA4", "people")}${metric("Reservas pagas", paid.length, "Conversão após Artax + pagamento", "calendar")}${metric("Conversão", rate + "%", "Pagas / sessões de exemplo", "chart")}${metric("Investimento", money(spend), "Exemplo agregado de campanhas", "card")}</div><div class="marketing-grid"><section class="panel"><div class="panel-head"><div><h2>Origem das reservas pagas</h2><p>Distribuição dos exemplos no período</p></div></div>${[
        "Google Ads",
        "Meta Ads",
        "Orgânico",
        "Direto",
      ]
        .map((source) => {
          const count = paid.filter((b) => b.source === source).length;
          return `<div class="campaign-row"><span>${source}</span><div class="campaign-bar"><i style="width:${paid.length ? (count / paid.length) * 100 : 0}%"></i></div><span>${count} reserva${count === 1 ? "" : "s"}</span></div>`;
        })
        .join(
          "",
        )}</section><section class="panel"><div class="panel-head"><div><h2>Caminho até o descanso</h2><p>Funil ilustrativo · sem rastreamento ativo</p></div></div><div class="funnel"><div><span>Visitaram o site</span><strong>${sessions.toLocaleString("pt-BR")}</strong></div><div><span>Pesquisaram datas</span><strong>${Math.round(sessions * 0.2)}</strong></div><div><span>Iniciaram checkout</span><strong>${Math.round(sessions * 0.045)}</strong></div><div><span>Reservas pagas e confirmadas</span><strong>${paid.length}</strong></div></div></section></div><section class="panel"><div class="panel-head"><h2>Eventos previstos para a integração</h2></div><p class="admin-muted">Visualização de acomodação · Pesquisa de datas · Início de checkout · Reserva paga e confirmada. Consentimento antes das tags opcionais e deduplicação da conversão final no servidor.</p><button class="text-link" data-admin-tab="integrations">Consultar requisitos de conexão</button></section>`;
  } else if (admin.tab === "integrations") {
    const connections = [
      [
        "Artaxnet",
        "Fonte operacional de tarifas, disponibilidade, restrições e reservas.",
        [
          "Contrato técnico da API e credenciais autorizadas.",
          "Mapeamento das 12 UHs e categorias.",
          "Validar bloqueio temporário, registro e consulta por referência externa.",
          "Definir revalidação e tratamento de falhas após pagamento.",
        ],
      ],
      [
        "Cielo E-commerce",
        "Pagamento no próprio site, com Pix e cartão conforme habilitação.",
        [
          "MerchantId e MerchantKey somente no servidor.",
          "Habilitação e homologação de Silent Order Post e Pix Cielo2.",
          "Confirmar versões de rotas, parcelamento e captura com a Cielo.",
          "Webhook seguro, consulta de confirmação e conciliação com Artax.",
        ],
      ],
      [
        "Meta Ads & Pixel",
        "Eventos de navegação e relatórios de campanhas.",
        [
          "Pixel ID, conta de anúncios e acesso autorizado.",
          "App Meta com ads_read para relatórios Insights.",
          "Consentimento para tags e regra de deduplicação de eventos.",
          "Purchase somente após pagamento e reserva confirmados.",
        ],
      ],
      [
        "Google Ads & GA4",
        "Aquisição, campanhas e eventos da jornada de reserva.",
        [
          "Propriedade GA4, GTM e identificação da conta Google Ads.",
          "Acesso OAuth e permissões para APIs de relatórios.",
          "Definição de eventos e conversões.",
          "Validar atribuição e conciliar reservas diretas.",
        ],
      ],
    ];
    html =
      adminHeading(
        "Tudo se encontra aqui.",
        "Conexões planejadas e requisitos para a próxima etapa.",
      ) +
      `<div class="admin-notice">Nenhuma credencial deve ser inserida nesta prévia. A configuração de segredos e a autenticação administrativa serão feitas no backend.</div><div class="integration-cards">${connections.map(([name, desc, list]) => `<section class="panel integration-card"><div class="panel-head"><h2>${name}</h2><span class="status">Não conectado</span></div><p>${desc}</p><details><summary>Ver requisitos de conexão</summary><ul>${list.map((i) => `<li>${i}</li>`).join("")}</ul></details></section>`).join("")}</div><section class="panel"><div class="panel-head"><h2>Operação com confiança</h2></div><p class="admin-muted">A área administrativa final precisará de login, perfis de acesso, auditoria e autenticação no servidor. As ações de financeiro terão permissões próprias. O modo atual é uma demonstração pública da interface, sem dados reais e sem APIs operacionais.</p></section>`;
  }
  $("#admin-page").innerHTML = html;
  bindAdminPage();
}
function bindAdminPage() {
  $("#admin-period")?.addEventListener("change", (event) => {
    admin.period = event.target.value;
    renderAdmin();
  });
  $("#admin-status")?.addEventListener("change", (event) => {
    admin.status = event.target.value;
    refreshTable();
  });
  $("#admin-search")?.addEventListener("input", (event) => {
    admin.query = event.target.value;
    refreshTable();
  });
  $("#export-csv")?.addEventListener("click", exportCSV);
  $("#content-form")?.addEventListener("input", () => {
    $("#content-preview-title").textContent = $("#content-title").value;
    $("#content-preview-description").textContent = $(
      "#content-description",
    ).value;
  });
  $("#content-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = $("#content-title").value.trim(),
      description = $("#content-description").value.trim();
    if (!title || !description) {
      toast("Preencha o título e o texto.");
      return;
    }
    if (safeWrite("sj-content-v1", { title, description })) {
      applyContent();
      toast("Texto salvo nesta prévia do navegador.");
    } else toast("Não foi possível salvar. O armazenamento está indisponível.");
  });
  $("#reset-content")?.addEventListener("click", () => {
    if (!safeWrite("sj-content-v1", defaultContent)) {
      toast("Não foi possível restaurar no armazenamento.");
      return;
    }
    $("#hero-title").innerHTML =
      "Uma vista infinita,<br><em>todo o tempo<br>do mundo.</em>";
    $("#hero-description").innerHTML =
      "O sol se põe na nossa varanda.<br>Pode puxar a cadeira.";
    renderAdmin();
    toast("Texto original restaurado.");
  });
}
function refreshTable() {
  const rows = filteredBookings();
  $("#booking-table").innerHTML = tableHTML(rows, admin.tab === "payments");
  $("#result-count").textContent = `${rows.length} registros demonstrativos`;
}
function exportCSV() {
  const rows = filteredBookings();
  const lines = [
    ["DEMONSTRAÇÃO — DADOS FICTÍCIOS"],
    [
      "Reserva",
      "Hóspede de exemplo",
      "Acomodação",
      "Entrada",
      "Saída",
      "Valor BRL",
      "Status",
      "Meio",
      "Origem",
    ],
    ...rows.map((b) => [
      b.id,
      b.guest,
      b.room,
      b.date,
      b.checkout,
      (b.amount / 100).toFixed(2),
      statuses[b.status],
      b.method,
      b.source,
    ]),
  ];
  const csv =
    "\uFEFF" +
    lines
      .map((row) =>
        row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `serra-do-jua-demonstracao-${admin.tab}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("CSV demonstrativo exportado com os filtros aplicados.");
}
$("#admin-app").addEventListener("click", (event) => {
  const nav = event.target.closest("[data-admin-tab]");
  if (nav) {
    admin.tab = nav.dataset.adminTab;
    admin.query = "";
    admin.status = "all";
    history.replaceState(null, "", `#admin/${admin.tab}`);
    renderAdmin();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const detail = event.target.closest("[data-booking-detail]");
  if (detail) {
    const b = demoBookings.find((x) => x.id === detail.dataset.bookingDetail);
    showInfo(
      modalTitle(
        "Registro fictício",
        b.id,
        `<p>${badge(b.status)} · ${b.guest}</p><div class="detail-grid"><div><p class="label">Acomodação</p><p>${b.room}</p></div><div><p class="label">Estadia</p><p>${dateLabel(b.date)} a ${dateLabel(b.checkout)}</p></div><div><p class="label">Valor / meio</p><p>${money(b.amount)} · ${b.method}</p></div><div><p class="label">Origem de exemplo</p><p>${b.source}</p></div></div><p class="eyebrow">Histórico demonstrativo</p><ul class="audit-list"><li>Sessão de reserva iniciada.</li><li>Categoria e cotação ilustrativas selecionadas.</li><li>${b.status === "paid" ? "Pagamento e reserva marcados como confirmados no conjunto fictício." : b.status === "pending" ? "Tentativa fictícia aguardando conciliação." : b.status === "refunded" ? "Estorno ilustrativo registrado." : "Reserva ilustrativa cancelada."}</li></ul><p class="fine-print">Este registro não existe no Artax ou na Cielo. Não há consulta, reprocessamento ou estorno real disponível.</p>`,
      ),
    );
  }
});
function route() {
  const isAdmin = location.hash.startsWith("#admin");
  $("#public-site").hidden = isAdmin;
  $("#admin-app").hidden = !isAdmin;
  document.title = isAdmin
    ? "Gestão · Serra do Juá | Demonstração"
    : "Serra do Juá | Hospedagem & natureza em Pirenópolis";
  if (isAdmin) {
    const tab = location.hash.split("/")[1];
    admin.tab = navs.some((n) => n[0] === tab) ? tab : "overview";
    $("#cookie-banner").hidden = true;
    renderAdmin();
    window.scrollTo({ top: 0, behavior: "instant" });
  } else if (!safeRead("sj-consent-v1")) $("#cookie-banner").hidden = false;
}
window.addEventListener("hashchange", route);
route();
