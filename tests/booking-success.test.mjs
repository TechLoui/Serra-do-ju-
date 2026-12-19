import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingConfirmationStatus, bookingSuccessMarkup } from '../public/booking-success.mjs';

const draft = { first_name: 'Ana', last_name: 'Costa <teste>' };
const flow = {
  paymentReceived: true, paymentMethod: 'pix', pmsBookingId: 3269116, amountCents: 500,
  stay: { arrival: '2028-02-01', departure: '2028-02-02', adults: 1, kids: 0 },
  offer: { name: 'Quarto Conforto' },
};

test('Pix recebido troca o checkout e aguarda a confirmação da hospedagem', () => {
  assert.equal(bookingSuccessMarkup({ flow: { ...flow, paymentReceived: false }, draft }), '');
  assert.equal(bookingConfirmationStatus({ ...flow, pmsPaymentRecorded: true }), 'recorded');
  const html = bookingSuccessMarkup({ flow, draft }, { animate: true });
  assert.match(html, /Pagamento recebido!/);
  assert.match(html, /booking-confirmation-enter/);
  assert.match(html, /data-refresh-payment/);
  assert.match(html, /3269116/);
  assert.match(html, /Quarto Conforto/);
  assert.doesNotMatch(html, /Reserva confirmada!|QR Code|data-pay-reservation/);
});

test('reserva com cartão mostra o valor capturado e todas as acomodações', () => {
  const paid = { ...flow, paymentMethod: 'credit', reservationConfirmed: true, paymentAmountCents: 15000,
    offer: { rooms: [{ name: 'Quarto Conforto' }, { name: 'Quarto Conforto' }, { name: 'Quarto Premium' }] } };
  const html = bookingSuccessMarkup({ flow: paid, draft });
  assert.match(html, /Reserva confirmada!/);
  assert.match(html, /Cartão de crédito/);
  assert.match(html, /150,00/);
  assert.match(html, /2 × Quarto Conforto/);
  assert.match(html, /Quarto Premium/);
  assert.match(html, /1 de fevereiro de 2028/);
  assert.match(html, /Ana Costa &lt;teste&gt;/);
  assert.doesNotMatch(html, /data-refresh-payment|booking-confirmation-enter/);
});
