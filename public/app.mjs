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
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-book]")) openBooking();
});
document.addEventListener("booking:open", () => openBooking());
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
      `<p>Esta é uma prévia de apresentação. Não há Pixel da Meta, Google Analytics ou tags de publicidade ativos.</p><p>Sua preferência de cookies pode ser salva neste navegador. O painel administrativo usa uma sessão de autenticação protegida. Os dados da simulação de reserva não são persistidos.</p><p>O consentimento de mensuração é opcional e poderá ser revogado a qualquer momento. A política completa da pousada será validada antes da operação real.</p><div class="checkout-actions"><button class="button outline" data-consent="essential">Só o essencial</button><button class="button" data-consent="all">Permitir mensuração</button></div>`,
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
if (!safeRead("sj-consent-v1")) {
  let consentDue = false;
  const showConsent = () => {
    if (
      !consentDue ||
      safeRead("sj-consent-v1") ||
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

// O painel usa uma rota própria e APIs autenticadas.
if (location.hash.startsWith("#admin")) location.replace("/admin");
fetch("/api/site-content")
  .then((r) => (r.ok ? r.json() : null))
  .then((c) => {
    if (!c) return;
    if (c.revision > 0) {
      document.querySelector("#hero-title").textContent = c.title;
      document.querySelector("#hero-description").textContent = c.description;
    }
  })
  .catch(() => {});
