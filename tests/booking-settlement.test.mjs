import test from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../public/domain.mjs";
import { DEFAULT_INSTALLMENT_POLICY } from "../public/installments.mjs";
import { createArtaxBookingClient } from "../server/artax-booking.mjs";
import { businessToday } from "../server/assistant-domain.mjs";
import { createBookingCatalogue } from "../server/booking-catalogue.mjs";
import { createCieloWorker, createNotificationStore } from "../server/cielo-notifications.mjs";
import { createPaymentStore } from "../server/payment-store.mjs";
import { createRealBooking, createRealBookingStore } from "../server/real-booking.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const env = { BOOKING_REAL_ENABLED: "true", CIELO_MERCHANT_ID: "test", CIELO_MERCHANT_KEY: "test", ARTAX_PRIVATE_API_KEY: "test" };
const draft = {
  arrival: addDays(businessToday(), 2), departure: addDays(businessToday(), 4),
  adults: 2, kids: 0, ages: [], first_name: "Pessoa", last_name: "de Teste",
  email: "teste@example.com", phone: "62900000000", paymentMethod: "pix",
};
const selection = { rooms: Array.from({ length: 2 }, () =>
  ({ adults: 1, kids: 0, ages: [], roomTypeId: 8055, rateplanId: 5088 })) };

function fixture({ lostResponse = false, now = Date.now } = {}) {
  const db = fakeFirestore();
  const payments = createPaymentStore(db);
  const notifications = createNotificationStore(db);
  let stock = 2, totalPaid = 0, status = 1, pixCount = 0, postings = 0, request;
  let gateway = { status: 2, capturedCents: 108000 };
  const artax = {
    roomTypes: async () => [{ id: 8055, name: "Confortável", adults_max: 2, kids_max: 0, party_max: 2,
      units: [{ id: 40615, name: "Confortável (1)" }, { id: 40616, name: "Confortável (2)" }] }],
    rateplans: async () => [{ id: 5088, name: "Flexível" }],
    availability: async () => stock ? { 8055: { 5088: {
      room_type_id: 8055, rateplan_id: 5088, rateplan_name: "Flexível", price: 540, allots: stock, taxes: [],
    } } } : {},
  };
  const catalogue = createBookingCatalogue({ artax, readSite: async () => ({ rooms: { items: [] } }) });
  const bookings = createArtaxBookingClient({ env, async fetchImpl(url, init) {
    const path = new URL(url).pathname;
    if (path.endsWith("/booking/create")) {
      request = JSON.parse(init.body);
      assert.deepEqual(request.room_units, { 8055: { quantity: 2, adults: 1, kids: 0, ages: [] } });
      return Response.json({ booking_id: 1234 });
    }
    if (path.endsWith("/payment-methods"))
      return Response.json({ payment_methods: [{ id: 1, name: "Pix", type: "out" }, { id: 7, name: "Pix Cielo", type: "in" }] });
    if (path.endsWith("/booking/1234/payments")) {
      postings++;
      const [entry] = JSON.parse(init.body).payments;
      assert.equal(entry.payment_method_id, 7);
      assert.equal(entry.gross_amount, 1080);
      assert.equal(entry.confirmed, true);
      assert.ok(entry.obs.includes(id));
      assert.ok(request.comment.includes(entry.obs.split(" | ")[1]));
      totalPaid = entry.gross_amount;
      status = 2;
      if (lostResponse) throw Error("Resposta caiu após o lançamento");
      return Response.json({ bills: [{ bill_id: 9, gross_amount: 1080, installments: 1 }] });
    }
    assert.ok(path.endsWith("/booking/1234"));
    return Response.json({
      booking_id: 1234, status, checkin: draft.arrival, checkout: draft.departure, total_reservation: 1080,
      total_paid: totalPaid, holder_guest: { name: "Pessoa de Teste" }, comment: request.comment,
      rooms: [{ unit_id: 40615 }, { unit_id: 40616 }],
    });
  } });
  const cielo = { async query() {
    return { id, reference: request.comment.match(/SJREAL[A-F0-9]{18}/)[0], amountCents: 108000, currency: "BRL", ...gateway };
  } };
  const service = createRealBooking({
    store: createRealBookingStore(db, { now }), payments, catalogue, bookings, cielo, env, now,
    readBilling: async () => DEFAULT_INSTALLMENT_POLICY,
    pix: { async create({ amountCents }) {
      pixCount++;
      assert.equal(amountCents, 108000);
      return { id, pix: "TESTE LOCAL", expiresAt: now() + 1800000 };
    } },
  });
  return {
    service, payments, catalogue, setStock: value => { stock = value; }, setGateway: value => { gateway = value; },
    notify: () => notifications.receive({ paymentId: id, changeType: 1 }),
    run: createCieloWorker({ notifications, payments, client: cielo, syncPaidBooking: service.syncPaidPayment }),
    counts: () => ({ pixCount, postings }),
    async reserve() {
      const value = await service.quote({ draft, selection, document: "12345678909", owner: "test" });
      return service.reserve(value.id, "test", { acceptedTerms: true });
    },
  };
}

test("Dois quartos saem da disponibilidade antes do Pix e o webhook lança o total uma única vez", async () => {
  const f = fixture();
  const flow = await f.reserve();
  f.setStock(1);
  assert.equal((await f.service.generatePix(flow.id, "test")).lastError, "ARTAX_INVENTORY_NOT_VERIFIED");
  assert.deepEqual(f.counts(), { pixCount: 0, postings: 0 });
  f.setStock(0);
  assert.equal((await f.service.generatePix(flow.id, "test")).state, "pix_ready");

  f.setGateway({ status: 2, capturedCents: 54000 });
  await f.notify();
  await f.run();
  assert.equal((await f.service.get(flow.id, "test")).paymentReceived, false);
  assert.equal(f.counts().postings, 0);

  f.setGateway({ status: 2, capturedCents: 108000 });
  await f.notify();
  await Promise.all([f.run(), f.service.refresh(flow.id, "test")]);
  await f.notify();
  await f.run();
  const paid = await f.service.get(flow.id, "test");
  assert.equal(paid.paymentReceived, true);
  assert.equal(paid.pmsPaymentRecorded, true);
  assert.equal(paid.reservationConfirmed, true);
  assert.deepEqual(f.counts(), { pixCount: 1, postings: 1 });
  await assert.rejects(f.reserve(), { code: "BOOKING_NO_AVAILABILITY" });
});

test("Perda da resposta do lançamento mantém a conciliação em leitura e evita duplicar a baixa no Artax", async () => {
  const f = fixture({ lostResponse: true });
  const flow = await f.reserve();
  f.setStock(0);
  await f.service.generatePix(flow.id, "test");
  await f.notify();
  await f.run();
  assert.equal((await f.service.get(flow.id, "test")).pmsPaymentRecorded, false);
  await f.notify();
  await f.run();
  assert.equal((await f.service.get(flow.id, "test")).pmsPaymentRecorded, true);
  assert.deepEqual(f.counts(), { pixCount: 1, postings: 1 });
});

test("Se a disponibilidade reaparece, preserva a baixa e aguarda a conferência dos quartos", async () => {
  const f = fixture();
  const flow = await f.reserve();
  f.setStock(0);
  await f.service.generatePix(flow.id, "test");
  f.setStock(1);
  await f.notify();
  await f.run();
  const paid = await f.service.get(flow.id, "test");
  assert.equal(paid.paymentReceived, true);
  assert.equal(paid.pmsPaymentRecorded, true);
  assert.equal(paid.reservationConfirmed, false);
  f.setStock(0);
  await f.notify();
  await f.run();
  assert.equal((await f.service.get(flow.id, "test")).reservationConfirmed, true);
  assert.deepEqual(f.counts(), { pixCount: 1, postings: 1 });
});

test("Pix vencido deixa de ser exibido e conserva a conciliação se a Cielo informar recebimento", async () => {
  let time = Date.now();
  const f = fixture({ now: () => time });
  const flow = await f.reserve();
  f.setStock(0);
  assert.ok((await f.service.generatePix(flow.id, "test")).pix);
  time += 1800000;
  const expired = await f.service.get(flow.id, "test");
  assert.equal(expired.pixExpired, true);
  assert.equal(expired.pix, null);
  assert.equal(expired.qrImage, null);
  await f.notify();
  await f.run();
  const paid = await f.service.get(flow.id, "test");
  assert.equal(paid.paymentReceived, true);
  assert.equal(paid.pmsPaymentRecorded, true);
  assert.equal(f.counts().postings, 1);
});
