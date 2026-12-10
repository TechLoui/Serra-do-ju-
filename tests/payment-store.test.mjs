import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPaymentStore } from "../server/payment-store.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";
import { createCheckout } from "../server/checkout.mjs";
import { DEFAULT_INSTALLMENT_POLICY } from "../public/installments.mjs";
const terms = {
  depositCents: 5000,
  paymentAmountCents: 5000,
  interestCents: 0,
  currency: "BRL",
  installments: 1,
  paymentMethod: "credit",
};
async function fixture(db = fakeFirestore(), clock = { now: 1000 }) {
  const store = createPaymentStore(db, { now: () => clock.now });
  const quote = await store.createQuote({
    totalCents: 10000,
    depositCents: 5000,
    expiresAt: 100000,
    currency: "BRL",
  });
  return { db, store, quote, clock };
}
test("Aquisição concorrente usa uma tentativa por cotação e sobrevive a outro adapter", async () => {
  const { db, store, quote } = await fixture();
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      store.acquire("idempotency_key_0001", quote.id, terms),
    ),
  );
  assert.equal(results.filter((r) => r.acquired).length, 1);
  const other = createPaymentStore(db, { now: () => 1000 });
  assert.equal((await other.getQuote(quote.id)).totalCents, 10000);
  assert.equal(
    (await other.acquire("idempotency_key_0001", quote.id, terms)).acquired,
    false,
  );
  await assert.rejects(
    () => store.acquire("idempotency_key_0002", quote.id, terms),
    /QUOTE_ALREADY_CLAIMED/,
  );
  await assert.rejects(
    () =>
      store.acquire("idempotency_key_0001", quote.id, {
        ...terms,
        installments: 2,
      }),
    /IDEMPOTENCY_CONFLICT/,
  );
});
test("PaymentId não se vincula a duas tentativas e dados de cartão não são gravados", async () => {
  const f = await fixture(),
    paymentId = randomUUID();
  await f.store.acquire("idempotency_key_0001", f.quote.id, terms);
  await f.store.update("idempotency_key_0001", {
    paymentId,
    state: "payment_pending",
  });
  assert.equal(
    (await f.store.findPayment(paymentId)).reference,
    "idempotency_key_0001",
  );
  const q2 = await f.store.createQuote({ ...f.quote, id: undefined });
  await f.store.acquire("idempotency_key_0002", q2.id, terms);
  await assert.rejects(
    () => f.store.update("idempotency_key_0002", { paymentId }),
    /PAYMENT_ID_CONFLICT/,
  );
  await assert.rejects(
    () => f.store.update("idempotency_key_0001", { paymentToken: "secret" }),
    /INVALID_ATTEMPT_UPDATE/,
  );
  await assert.rejects(
    () => f.store.update("idempotency_key_0001", { paymentId: randomUUID() }),
    /PAYMENT_ID_CONFLICT/,
  );
});
test("Lease exclusivo vence e trabalhador antigo perde o direito de gravar", async () => {
  const f = await fixture();
  await f.store.acquire("idempotency_key_0001", f.quote.id, terms);
  let release, entered;
  const ready = new Promise((resolve) => (entered = resolve)),
    gate = new Promise((resolve) => (release = resolve));
  const first = f.store.withLease("idempotency_key_0001", async () => {
    entered();
    await gate;
    await f.store.update("idempotency_key_0001", { state: "confirmed" });
  });
  await ready;
  await assert.rejects(
    () => f.store.withLease("idempotency_key_0001", () => {}),
    /RECONCILIATION_BUSY/,
  );
  f.clock.now += 91000;
  await f.store.withLease("idempotency_key_0001", () =>
    f.store.update("idempotency_key_0001", {
      state: "reconciliation_required",
    }),
  );
  release();
  await assert.rejects(() => first, /LEASE_LOST/);
});
test("Observação exige identidade/valor/moeda e não confirma reserva; captura parcial pede revisão", async () => {
  const f = await fixture(),
    id = randomUUID();
  await f.store.acquire("idempotency_key_0001", f.quote.id, terms);
  await f.store.update("idempotency_key_0001", {
    paymentId: id,
    state: "payment_pending",
  });
  const payment = {
    id,
    reference: "idempotency_key_0001",
    amountCents: 5000,
    currency: "BRL",
    status: 2,
    capturedCents: 5000,
  };
  for (const change of [
    { id: randomUUID() },
    { amountCents: 1 },
    { currency: "USD" },
  ])
    await assert.rejects(
      () => f.store.observePayment({ ...payment, ...change }),
      /PAYMENT_MISMATCH/,
    );
  assert.equal(
    (await f.store.observePayment(payment)).syncState,
    "awaiting_pms",
  );
  assert.equal((await f.store.findPayment(id)).state, "payment_pending");
  assert.equal(
    (await f.store.observePayment({ ...payment, capturedCents: 2500 }))
      .syncState,
    "manual_review",
  );
  await f.store.update("idempotency_key_0001", { state: "confirmed" });
  await assert.rejects(
    () => f.store.update("idempotency_key_0001", { state: "payment_pending" }),
    /CONFIRMED_ATTEMPT_IMMUTABLE/,
  );
});
test("Cotação vencida, chaves inválidas e referência trocada são recusadas", async () => {
  const f = await fixture();
  await assert.rejects(
    () => f.store.acquire("../x", f.quote.id, terms),
    /INVALID_IDEMPOTENCY/,
  );
  f.clock.now = 100000;
  await assert.rejects(
    () => f.store.acquire("idempotency_key_0001", f.quote.id, terms),
    /QUOTE_EXPIRED/,
  );
});
test("Checkout com adapter persistente cria uma única cobrança concorrente e confirma só após conciliação", async () => {
  const { store } = await fixture();
  const id = randomUUID();
  let charges = 0,
    holds = 0,
    confirms = 0;
  const payment = {
    id,
    reference: "idempotency_key_e2e_01",
    amountCents: 5000,
    currency: "BRL",
    status: "paid",
  };
  const pms = {
    quote: async () => ({
      totalCents: 10000,
      currency: "BRL",
      expiresAt: 100000,
    }),
    hold: async () => {
      holds++;
      return { id: "hold_1" };
    },
    confirm: async () => {
      confirms++;
      return { id: "reservation_1", status: "confirmed" };
    },
  };
  const payments = {
    create: async () => {
      charges++;
      return { id };
    },
    get: async () => payment,
  };
  const checkout = createCheckout({
    pms,
    payments,
    store,
    enabled: true,
    now: () => 1000,
    readInstallmentPolicy: async () => DEFAULT_INSTALLMENT_POLICY,
  });
  const quote = await checkout.quote(
    {
      arrival: "2026-12-10",
      departure: "2026-12-12",
      adults: 2,
      kids: 0,
      ages: [],
    },
    "category_1",
  );
  await Promise.all(
    Array.from({ length: 10 }, () =>
      checkout.begin({
        quoteId: quote.id,
        idempotencyKey: payment.reference,
        paymentToken: "token_not_to_store",
      }),
    ),
  );
  assert.equal(charges, 1);
  assert.equal(holds, 1);
  assert.equal(confirms, 0);
  assert.equal((await store.findPayment(id)).paymentToken, undefined);
  assert.equal(
    (await checkout.reconcile(payment.reference)).state,
    "confirmed",
  );
  await checkout.reconcile(payment.reference);
  assert.equal(confirms, 1);
});
