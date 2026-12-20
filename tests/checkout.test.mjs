import test from "node:test";
import assert from "node:assert/strict";
import { createCheckout } from "../server/checkout.mjs";
import { cieloQuery } from "../server/providers.mjs";
import { DEFAULT_INSTALLMENT_POLICY } from "../public/installments.mjs";
function fixture() {
  let record = {
      depositCents: 5001,
      currency: "BRL",
      paymentId: "p1",
      holdId: "h1",
      state: "payment_pending",
    },
    calls = 0,
    confirms = 0;
  const pms = {
    quote: async () => ({
      totalCents: 10001,
      currency: "BRL",
      expiresAt: 2000,
    }),
    hold: async () => ({ id: "h1" }),
    confirm: async () => {
      confirms++;
      return { id: "a1", status: "confirmed" };
    },
  };
  const payment = {
    id: "p1",
    reference: "same_reference_12345",
    amountCents: 5001,
    currency: "BRL",
    status: "paid",
  };
  const payments = {
    create: async () => {
      calls++;
      return { id: "p1" };
    },
    get: async () => payment,
  };
  const store = {
    createQuote: async (q) => q,
    getQuote: async () => ({
      totalCents: 10001,
      depositCents: 5001,
      expiresAt: 2000,
    }),
    acquire: async () => ({ acquired: true }),
    update: async (_, changes) => (record = { ...record, ...changes }),
    withLease: async (_, fn) => fn(record),
  };
  return {
    pms,
    payments,
    store,
    payment,
    get calls() {
      return calls;
    },
    get confirms() {
      return confirms;
    },
    get record() {
      return record;
    },
    checkout: () =>
      createCheckout({
        pms,
        payments,
        store,
        enabled: true,
        now: () => 1000,
        readInstallmentPolicy: async () => DEFAULT_INSTALLMENT_POLICY,
      }),
  };
}
test("Checkout desligado bloqueia qualquer operação", async () => {
  await assert.rejects(
    () => createCheckout({}).quote({}, "x"),
    /BOOKING_NOT_ENABLED/,
  );
  await assert.rejects(
    () => createCheckout({ enabled: true }).quote({}, "x"),
    /BILLING_POLICY_SOURCE_REQUIRED/,
  );
});
test("Cotação confiável calcula sinal de 50% em centavos e recusa valor inválido", async () => {
  const f = fixture();
  assert.equal((await f.checkout().quote({}, "x")).depositCents, 5001);
  f.pms.quote = async () => ({
    totalCents: -1,
    currency: "BRL",
    expiresAt: 2000,
  });
  await assert.rejects(() => f.checkout().quote({}, "x"), /INVALID_QUOTE/);
});
test("Tentativa repetida não envia uma segunda cobrança", async () => {
  const f = fixture();
  f.store.acquire = async () => ({
    acquired: false,
    existing: { state: "payment_pending" },
  });
  await f
    .checkout()
    .begin({ quoteId: "q", idempotencyKey: "same_reference_12345" });
  assert.equal(f.calls, 0);
});

test("Pagamento usa política congelada na cotação e concilia o total financiado", async () => {
  const f = fixture();
  f.pms.quote = async () => ({ totalCents: 400000, currency: 'BRL', expiresAt: 2000 });
  let saved, created;
  let policy = {
    revision: 7,
    maxInstallments: 4,
    interestEnabled: true,
    interestFrom: 2,
    monthlyInterestBps: 200,
  };
  f.store.createQuote = async (quote) => (saved = quote);
  f.store.getQuote = async () => saved;
  f.store.acquire = async (key, quoteId, metadata) => {
    await f.store.update(key, metadata);
    return { acquired: true };
  };
  f.payments.create = async (value) => {
    created = value;
    return { id: "p1" };
  };
  const checkout = createCheckout({
    pms: f.pms,
    payments: f.payments,
    store: f.store,
    enabled: true,
    now: () => 1000,
    readInstallmentPolicy: async () => policy,
  });
  await checkout.quote({}, "x");
  policy = {
    revision: 8,
    maxInstallments: 1,
    interestEnabled: false,
    interestFrom: 2,
    monthlyInterestBps: 0,
  };
  await checkout.begin({
    quoteId: "q1",
    idempotencyKey: "same_reference_12345",
    installments: 2,
    amountCents: 1,
  });
  assert.equal(created.amountCents, 206020);
  assert.equal(created.installments, 2);
  assert.equal(f.record.depositCents, 200000);
  assert.equal(f.record.interestCents, 6020);
  assert.equal(f.record.billingPolicy.revision, 7);
  f.payment.amountCents = 200000;
  await assert.rejects(
    () => checkout.reconcile("same_reference_12345"),
    /PAYMENT_MISMATCH/,
  );
  f.payment.amountCents = 206020;
  assert.equal(
    (await checkout.reconcile("same_reference_12345")).state,
    "confirmed",
  );
});

test("Plano acima do limite é recusado antes da cobrança e Pix não recebe juros", async () => {
  const f = fixture();
  await assert.rejects(
    () =>
      f.checkout().begin({
        quoteId: "q",
        idempotencyKey: "same_reference_12345",
        installments: 4,
      }),
    /INVALID_INSTALLMENT_PLAN/,
  );
  assert.equal(f.calls, 0);
  await assert.rejects(
    () =>
      f.checkout().begin({
        quoteId: "q",
        idempotencyKey: "same_reference_12345",
        installments: 2,
        paymentMethod: "pix",
      }),
    /INVALID_PAYMENT_PLAN/,
  );
  let payment;
  f.store.getQuote = async () => ({
    depositCents: 5001,
    expiresAt: 2000,
    billingPolicy: {
      revision: 1,
      maxInstallments: 3,
      interestEnabled: true,
      interestFrom: 2,
      monthlyInterestBps: 500,
    },
  });
  f.payments.create = async (value) => {
    payment = value;
    return { id: "p1" };
  };
  await f.checkout().begin({
    quoteId: "q",
    idempotencyKey: "same_reference_12345",
    paymentMethod: "pix",
  });
  assert.equal(payment.amountCents, 5001);
  assert.equal(payment.interestCents, 0);
  assert.equal(payment.installments, 1);
});
test("Resposta incerta do gateway requer conciliação e não confirma reserva", async () => {
  const f = fixture();
  f.payments.create = async () => {
    throw new Error("timeout");
  };
  await assert.rejects(
    () =>
      f
        .checkout()
        .begin({ quoteId: "q", idempotencyKey: "same_reference_12345" }),
    /RECONCILIATION_REQUIRED/,
  );
  assert.equal(f.record.state, "reconciliation_required");
  assert.equal(f.confirms, 0);
});
test("Conciliação rejeita pagamento com valor ou referência divergentes", async () => {
  const f = fixture();
  f.payment.amountCents = 1;
  await assert.rejects(
    () => f.checkout().reconcile("same_reference_12345"),
    /PAYMENT_MISMATCH/,
  );
  assert.equal(f.confirms, 0);
});
test("Somente pagamento validado e PMS confirmado concluem reserva, sem repetir confirmação", async () => {
  const f = fixture();
  assert.equal(
    (await f.checkout().reconcile("same_reference_12345")).state,
    "confirmed",
  );
  await f.checkout().reconcile("same_reference_12345");
  assert.equal(f.confirms, 1);
});
test("Consulta Cielo mantém chaves no servidor e usa host fixo", async () => {
  let url;
  const query = cieloQuery({
    merchantId: "id",
    merchantKey: "secret",
    fetchImpl: async (u, o) => {
      url = u;
      assert.equal(o.headers.MerchantKey, "secret");
      return {
        ok: true,
        json: async () => ({
          Payment: { PaymentId: "p", Status: 2, Amount: 100 },
          MerchantOrderId: "r",
        }),
      };
    },
  });
  await query("11111111-1111-1111-1111-111111111111");
  assert.match(
    url,
    /^https:\/\/apiquerysandbox\.cieloecommerce\.cielo\.com\.br\/1\/sales\//,
  );
  await assert.rejects(
    () => query("https://evil.example"),
    /INVALID_PAYMENT_ID/,
  );
});
