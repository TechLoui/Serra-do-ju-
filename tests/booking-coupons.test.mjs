import assert from "node:assert/strict";
import test from "node:test";
import { addDays } from "../public/domain.mjs";
import { DEFAULT_INSTALLMENT_POLICY } from "../public/installments.mjs";
import { businessToday } from "../server/assistant-domain.mjs";
import { createArtaxBookingClient } from "../server/artax-booking.mjs";
import { createArtaxClient } from "../server/artax-client.mjs";
import { createBookingCatalogue } from "../server/booking-catalogue.mjs";
import { createContinuationStore, createBookingContinuation } from "../server/booking-continuation.mjs";
import { applyBookingCoupon } from "../server/booking-coupons.mjs";
import { createPaymentStore } from "../server/payment-store.mjs";
import { createRealBooking, createRealBookingStore } from "../server/real-booking.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";

const arrival = addDays(businessToday(), 2), departure = addDays(arrival, 2);
const stay = { arrival, departure, adults: 2, kids: 0, ages: [] };
const draft = {
  ...stay, first_name: "Pessoa", last_name: "de Teste", email: "qa@example.com",
  phone: "62900000000", paymentMethod: "pix",
};
const room = { roomTypeId: 14, rateplanId: 20, adults: 1, kids: 0, ages: [] };
const selection = { rooms: [room, { ...room }] };
const coupon = {
  code: "SERRA10", discount_type: "percentage", discount_value: 10,
  room_types: [{ id: 14, name: "Varanda" }], rateplans: [{ id: 20, name: "Flexível" }],
};

test("cupom fixo vale uma vez por reserva e todas as unidades precisam cumprir as restrições", async () => {
  const offer = { amountCents: 109900 };
  const check = (coupon, selection, offer) => applyBookingCoupon({
    code: "SERRA10", stay, offer, selection, readCoupons: async () => coupon ? [coupon] : [],
  });
  const fixed = { ...coupon, discount_type: "absolute", discount_value: "120.25" };
  assert.equal((await check(fixed, selection, offer)).amountCents, 97875);
  await assert.rejects(check(fixed, { rooms: [room, { ...room, roomTypeId: 15 }] }, offer),
    { code: "BOOKING_COUPON_RESTRICTED" });
  await assert.rejects(check(null, selection, offer), { code: "BOOKING_COUPON_INVALID" });
  await assert.rejects(check(coupon, selection, { amountCents: 87920, baseAmountCents: 109900 }),
    { code: "BOOKING_COUPON_PROMOTION_BETTER" });
});

function fixture() {
  let coupons = [coupon], reserved = false, reject = false, detailTotal = 990, payload, payment;
  const db = fakeFirestore();
  const env = { BOOKING_REAL_ENABLED: "true", ARTAX_PRIVATE_API_KEY: "test", CIELO_MERCHANT_ID: "test", CIELO_MERCHANT_KEY: "test" };
  const artax = createArtaxClient({ env, fetchImpl: async url => {
    const endpoint = new URL(url);
    assert.equal(endpoint.pathname, "/pms-api/v1/coupons");
    assert.deepEqual(Object.fromEntries(endpoint.searchParams), { available: "true", arrival_date: arrival, departure_date: departure });
    return Response.json({ coupons });
  } });
  const catalogue = createBookingCatalogue({
    readSite: async () => ({ rooms: { items: [] } }),
    artax: {
      coupons: artax.coupons,
      roomTypes: async () => [{
        id: 14, name: "Varanda", kids_max: 0, adults_max: 2, party_max: 2,
        units: [{ id: 101, name: "Quarto 1" }, { id: 102, name: "Quarto 2" }],
      }],
      rateplans: async () => [{ id: 20, name: "Flexível" }],
      availability: async () => reserved ? {} : {
        14: { 20: { room_type_id: 14, rateplan_id: 20, rateplan_name: "Flexível", price: "550.00", allots: 2, taxes: [] } },
      },
    },
  });
  const client = createArtaxBookingClient({ env, fetchImpl: async (url, options) => {
    if (url.endsWith("/booking/create")) {
      payload = JSON.parse(options.body);
      if (reject) return Response.json({ error: "Coupon cannot be applied" }, { status: 422 });
      reserved = true;
      return Response.json({ booking_id: 90 });
    }
    return Response.json({
      booking_id: 90, status: 1, checkin: arrival, checkout: departure, total_reservation: detailTotal,
      total_paid: 0, holder_guest: { name: "Pessoa de Teste" }, comment: payload.comment,
      rooms: [{ unit_id: 101 }, { unit_id: 102 }],
    });
  } });
  const readBilling = async () => DEFAULT_INSTALLMENT_POLICY;
  const realBooking = createRealBooking({
    store: createRealBookingStore(db), payments: createPaymentStore(db), env, catalogue,
    bookings: { create: client.create, detail: client.detail }, readBilling,
    pix: { async create(request) {
      payment = request.amountCents;
      return { id: "11111111-1111-4111-8111-111111111111", pix: "SIMULADO", expiresAt: Date.now() + 1800000 };
    } },
  });
  const service = createBookingContinuation({
    store: createContinuationStore(db), catalogue, readBilling, realBooking, origin: "https://serra.example",
  });
  return {
    service, expireCoupon() { coupons = []; }, rejectCoupon() { reject = true; },
    allowFullPrice() { reject = false; detailTotal = 1100; },
    simulateDifferentTotal() { detailTotal = 998; },
    get payload() { return payload; }, get payment() { return payment; },
  };
}

async function apply(service) {
  const { url } = await service.create({ draft, selection });
  const session = await service.claim(new URL(url).hash.slice("#continuar=".length));
  const state = await service.update(session, { draft, selection, document: "12345678909", revision: 0, couponCode: " serra10 " });
  assert.equal(state.offer.amountCents, 99000);
  assert.equal(state.offer.couponCode, "SERRA10");
  return session;
}

test("o checkout envia o código ao Artax e cobra o mesmo total conferido na reserva", async () => {
  const f = fixture(), session = await apply(f.service);
  await f.service.quote(session, { expectedAmountCents: 99000 });
  const result = await f.service.pay(session, { acceptedTerms: true });
  assert.equal(result.flow.state, "pix_ready");
  assert.equal(f.payload.coupon_code, "SERRA10");
  assert.deepEqual(f.payload.room_units, { 14: { quantity: 2, adults: 1, kids: 0, ages: [] } });
  assert.equal(f.payment, 99000);
});

test("cupom que perde vigência entre a cotação e a compra impede reserva e Pix", async () => {
  const f = fixture(), session = await apply(f.service);
  await f.service.quote(session, { expectedAmountCents: 99000 });
  f.expireCoupon();
  await assert.rejects(f.service.pay(session, { acceptedTerms: true }), { code: "BOOKING_COUPON_INVALID" });
  assert.equal(f.payload, undefined);
  assert.equal(f.payment, undefined);
});

test("cupom recusado na criação pode ser retirado sem prender os quartos", async () => {
  const f = fixture(), session = await apply(f.service);
  await f.service.quote(session, { expectedAmountCents: 99000 });
  f.rejectCoupon();
  const rejected = await f.service.pay(session, { acceptedTerms: true });
  assert.equal(rejected.couponError, "ARTAX_COUPON_REJECTED");
  assert.equal(rejected.reservationCreated, false);
  assert.equal(f.payment, undefined);
  f.allowFullPrice();
  const state = await f.service.update(session, { draft, selection, document: "12345678909", revision: rejected.revision, couponCode: "" });
  assert.equal(state.offer.amountCents, 110000);
  await f.service.quote(session, { expectedAmountCents: 110000 });
  assert.equal((await f.service.pay(session, { acceptedTerms: true })).flow.state, "pix_ready");
  assert.equal(f.payload.coupon_code, undefined);
  assert.equal(f.payment, 110000);
});

test("preço divergente no Artax impede o Pix e deixa a reserva para revisão", async () => {
  const f = fixture(), session = await apply(f.service);
  await f.service.quote(session, { expectedAmountCents: 99000 });
  f.simulateDifferentTotal();
  const result = await f.service.pay(session, { acceptedTerms: true });
  assert.equal(result.flow.state, "booking_review");
  assert.equal(result.flow.lastError, "ARTAX_BOOKING_MISMATCH");
  assert.equal(f.payment, undefined);
});
