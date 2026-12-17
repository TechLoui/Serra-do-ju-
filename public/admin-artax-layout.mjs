import { currency, date, esc, icon } from "./admin-ui.mjs";

export const bookingStatuses = {
  1: "Pré-reserva", 2: "Confirmada", 3: "Hospedado", 4: "Check-out", 5: "Cancelada", 6: "Não compareceu",
};

export const statusBadge = (code) =>
  `<span class="artax-status artax-status-${Number(code) || 0}">${esc(bookingStatuses[code] || "Status " + code)}</span>`;

export function artaxHeading() {
  return `<header class="artax-heading">
    <div class="artax-heading-copy">
      <p class="workspace-eyebrow">Serra do Juá / Operação</p>
      <h1>Operação Artax</h1>
      <p>Reservas, tarifas e rotinas da pousada em um só painel.</p>
    </div>
    <div class="artax-source">
      <span class="artax-source-mark" aria-hidden="true">${icon("integrations")}</span>
      <div><strong>Dados do Artax</strong><small data-artax-freshness>Consultando o PMS</small></div>
    </div>
  </header>`;
}

export function artaxStats(values) {
  return `<dl class="artax-stats">${values.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
}

export function bookingList(records) {
  return `<div class="artax-booking-list">
    <div class="artax-booking-columns" aria-hidden="true"><span>Reserva / titular</span><span>Estadia</span><span>Unidade / origem</span><span>Status</span><span></span></div>
    <ul aria-label="Reservas encontradas">${records.map((booking) => `<li>
      <div class="artax-booking-person">
        <span class="artax-booking-ref">#${esc(booking.id)}</span>
        <strong>${esc(booking.holder || "Titular a informar")}</strong>
      </div>
      <div class="artax-booking-stay"><span>Estadia</span><strong>${date(booking.arrival)} <span aria-label="até">›</span> ${date(booking.departure)}</strong></div>
      <div class="artax-booking-unit"><strong>${esc(booking.units || "UH a atribuir")}</strong><small>${esc(booking.provider || "Origem não informada")}</small></div>
      <div class="artax-booking-state">${statusBadge(booking.status)}</div>
      <button type="button" class="secondary-button artax-booking-open" data-artax-booking="${esc(booking.id)}" aria-label="Ver detalhes da reserva ${esc(booking.id)}">Detalhes ${icon("arrow")}</button>
    </li>`).join("")}</ul>
  </div>`;
}

export function bookingSummary(book) {
  const hasBalance = Number.isSafeInteger(book.totalCents) && Number.isSafeInteger(book.paidCents);
  const metrics = [["Total da reserva", currency(book.totalCents)], ["Pago no Artax", currency(book.paidCents)]];
  if (hasBalance && book.paidCents <= book.totalCents && ![5, 6].includes(book.status)) {
    metrics.push(["Saldo", currency(book.totalCents - book.paidCents)]);
  }
  return `<section aria-label="Resumo da reserva" class="artax-booking-summary">
    <div class="artax-booking-summary-head"><div><h3>${esc(book.holder || "Titular a informar")}</h3>
      <p>${date(book.arrival)} a ${date(book.departure)} · ${esc(book.units || "UH a atribuir")}</p></div>${statusBadge(book.status)}</div>
    ${artaxStats(metrics)}
  </section>`;
}
