import { escapeHTML as esc, money, nightsBetween, parseDate, partyLabel } from './domain.mjs';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' });

const confetti = `<svg class="booking-confetti" viewBox="0 0 120 110" aria-hidden="true" focusable="false">
  <path class="booking-confetti-gold" d="m21 23-5-6m82 6 5-8M16 55l-8 3m94 18 8 4M88 94l3 8" />
  <path class="booking-confetti-clay" d="M30 13c0 5 3 8 8 9M89 13c2-4 1-7-1-9M18 79c3-3 6-3 10-2m72-37c6 0 9-3 10-7" />
  <path class="booking-confetti-olive" d="m53 9 1 6m16 80-1 6m32-47 6 1M32 94l-4 6" />
  <circle class="booking-confetti-medallion" cx="60" cy="55" r="34" />
  <circle class="booking-confetti-ring" cx="60" cy="55" r="26" />
  <path class="booking-confetti-check" d="m47 55 9 9 17-18" />
</svg>`;

export function bookingConfirmationStatus(flow) {
  if (!flow?.paymentReceived) return '';
  if (flow.reservationConfirmed) return 'confirmed';
  return flow.pmsPaymentRecorded ? 'recorded' : 'received';
}

function stayDate(value) {
  const date = parseDate(value);
  return date ? `<time datetime="${value}">${dateFormat.format(date)}</time>` : '—';
}

function roomNames(offer) {
  if (!offer?.rooms?.length) return esc(offer?.name || '—');
  const rooms = new Map();
  for (const { name } of offer.rooms) rooms.set(name, (rooms.get(name) || 0) + 1);
  return `<ul>${[...rooms].map(([name, count]) => `<li>${count > 1 ? `${count} × ` : ''}${esc(name)}</li>`).join('')}</ul>`;
}

export function bookingSuccessMarkup({ flow, draft }, { animate = false, error = '' } = {}) {
  const status = bookingConfirmationStatus(flow);
  if (!status) return '';
  const confirmed = status === 'confirmed';
  const message = confirmed ? 'Sua estadia na Serra do Juá está garantida.'
    : status === 'recorded' ? 'O pagamento foi registrado. A confirmação da hospedagem ainda está pendente.'
    : 'O pagamento foi aprovado. Estamos confirmando sua hospedagem.';
  const { stay, offer } = flow;
  const nights = nightsBetween(stay.arrival, stay.departure);
  const guest = [draft.first_name, draft.last_name].filter(Boolean).join(' ');

  return `<section class="booking-confirmation${animate ? ' booking-confirmation-enter' : ''}" aria-labelledby="booking-confirmation-title">
    <header class="booking-confirmation-header">
      ${confetti}
      <h1 id="booking-confirmation-title" tabindex="-1">${confirmed ? 'Reserva confirmada!' : 'Pagamento recebido!'}</h1>
      <p role="status">${message}</p>
    </header>
    <div class="booking-confirmation-details">
      <div class="booking-confirmation-code">
        <h2>Detalhes da reserva</h2>
        <div><span>${flow.pmsBookingId ? 'Código da reserva' : 'Referência do pagamento'}</span><strong>${esc(flow.pmsBookingId || flow.reference)}</strong></div>
      </div>
      <dl class="booking-confirmation-grid">
        <div><dt>Entrada</dt><dd>${stayDate(stay.arrival)}</dd></div>
        <div><dt>Saída</dt><dd>${stayDate(stay.departure)}</dd></div>
        <div><dt>${offer?.rooms?.length > 1 ? 'Acomodações' : 'Acomodação'}</dt><dd>${roomNames(offer)}</dd></div>
        <div><dt>Estadia</dt><dd>${nights} ${nights === 1 ? 'noite' : 'noites'} · ${esc(partyLabel(stay))}</dd></div>
        ${guest ? `<div class="booking-confirmation-guest"><dt>Titular da reserva</dt><dd>${esc(guest)}</dd></div>` : ''}
      </dl>
      <div class="booking-confirmation-payment">
        <div><span>Valor pago</span><strong>${money(flow.paymentAmountCents ?? flow.amountCents)}</strong></div>
        <span class="booking-confirmation-method">${flow.paymentMethod === 'credit' ? 'Cartão de crédito' : 'Pix'}</span>
      </div>
    </div>
    ${error ? `<p class="reservation-error" role="alert">${esc(error)}</p>` : ''}
    <div class="booking-confirmation-actions">
      ${confirmed ? '<a class="primary" href="/">Voltar ao site</a>' : '<button type="button" class="primary" data-refresh-payment>Atualizar situação</button>'}
      <a class="secondary" href="https://wa.me/5562991716468" target="_blank" rel="noopener">Falar com a pousada ↗</a>
    </div>
  </section>`;
}
