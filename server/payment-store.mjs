import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { isPaymentId } from "./cielo-client.mjs";
const validKey = (key) =>
  typeof key === "string" && /^[a-zA-Z0-9_-]{16,100}$/.test(key);
const fail = (code) => {
  throw new Error(code);
};
const publicAttempt = (a) => ({ state: a.state, reference: a.reference });
/** Firestore: uma cotação só pode originar uma tentativa, mesmo com chaves diferentes. */
export function createPaymentStore(
  db,
  { prefix = "", now = () => Date.now() } = {},
) {
  if (prefix && !/^verification_[a-f0-9]+_$/.test(prefix))
    fail("INVALID_STORE_PREFIX");
  const col = (name) => db.collection(prefix + name);
  const context = new AsyncLocalStorage();
  const refFor = (key) => {
    if (!validKey(key)) fail("INVALID_IDEMPOTENCY_KEY");
    return col("checkoutAttempts").doc(key);
  };
  function checkLease(record) {
    const lease = context.getStore();
    if (
      lease &&
      (record.leaseToken !== lease.token || record.leaseUntil <= now())
    )
      fail("LEASE_LOST");
  }
  return {
    subscribe(reference,onChange,onError){return refFor(reference).onSnapshot(s=>onChange(s.data()||null),onError);},
    async createQuote(quote) {
      const ref = col("checkoutQuotes").doc(randomUUID());
      if (!Number.isSafeInteger(quote.expiresAt) || quote.expiresAt <= now())
        fail("QUOTE_EXPIRED");
      const clean = Object.fromEntries(
        [
          "totalCents",
          "currency",
          "expiresAt",
          "stay",
          "category",
          "depositCents",
          "billingPolicy",
        ]
          .filter((k) => quote[k] !== undefined)
          .map((k) => [k, quote[k]]),
      );
      await ref.create({ ...clean, id: ref.id, createdAt: now() });
      return { ...clean, id: ref.id };
    },
    async getQuote(id) {
      if (!isPaymentId(id)) fail("INVALID_QUOTE_ID");
      return (await col("checkoutQuotes").doc(id).get()).data() || null;
    },
    async acquire(key, quoteId, terms) {
      const ref = refFor(key);
      if (!isPaymentId(quoteId)) fail("INVALID_QUOTE_ID");
      const quoteRef = col("checkoutQuotes").doc(quoteId);
      if (
        !Number.isSafeInteger(terms.paymentAmountCents) ||
        terms.paymentAmountCents < 1 ||
        !Number.isSafeInteger(terms.depositCents) ||
        terms.depositCents < 1 ||
        terms.paymentAmountCents < terms.depositCents ||
        terms.currency !== "BRL"
      )
        fail("INVALID_PAYMENT_TERMS");
      if (
        Object.keys(terms).some(
          (k) =>
            ![
              "depositCents",
              "currency",
              "paymentAmountCents",
              "interestCents",
              "installments",
              "paymentMethod",
              "billingPolicy",
            ].includes(k),
        )
      )
        fail("INVALID_PAYMENT_TERMS");
      return db.runTransaction(async (tx) => {
        const [old, quote] = await Promise.all([tx.get(ref), tx.get(quoteRef)]);
        if (old.exists) {
          const a = old.data();
          if (
            a.quoteId !== quoteId ||
            ["paymentAmountCents", "installments", "paymentMethod"].some(
              (k) => a[k] !== terms[k],
            )
          )
            fail("IDEMPOTENCY_CONFLICT");
          return { acquired: false, existing: publicAttempt(a) };
        }
        const q = quote.data();
        if (!q || q.expiresAt <= now()) fail("QUOTE_EXPIRED");
        if (q.depositCents !== terms.depositCents)
          fail("INVALID_PAYMENT_TERMS");
        if (q.claimReference && q.claimReference !== key)
          fail("QUOTE_ALREADY_CLAIMED");
        const record = {
          ...terms,
          reference: key,
          quoteId,
          state: "created",
          createdAt: now(),
          updatedAt: now(),
        };
        tx.create(ref, record);
        tx.set(quoteRef, { ...q, claimReference: key });
        return { acquired: true };
      });
    },
    async update(key, changes) {
      const ref = refFor(key);
      const allowed = ["state", "holdId", "paymentId", "pmsId"];
      if (Object.keys(changes).some((k) => !allowed.includes(k)))
        fail("INVALID_ATTEMPT_UPDATE");
      if (
        changes.state &&
        ![
          "created",
          "payment_pending",
          "reconciliation_required",
          "payment_failed",
          "confirmed",
        ].includes(changes.state)
      )
        fail("INVALID_ATTEMPT_UPDATE");
      if (changes.paymentId && !isPaymentId(changes.paymentId))
        fail("INVALID_PAYMENT_ID");
      return db.runTransaction(async (tx) => {
        const snapshot = await tx.get(ref),
          old = snapshot.data();
        if (!old) fail("ATTEMPT_NOT_FOUND");
        checkLease(old);
        if (
          old.state === "confirmed" &&
          changes.state &&
          changes.state !== "confirmed"
        )
          fail("CONFIRMED_ATTEMPT_IMMUTABLE");
        if (
          old.paymentId &&
          changes.paymentId &&
          old.paymentId !== changes.paymentId
        )
          fail("PAYMENT_ID_CONFLICT");
        const paymentId = changes.paymentId?.toLowerCase();
        if (paymentId) {
          const link = col("cieloPaymentLinks").doc(paymentId),
            existing = (await tx.get(link)).data();
          if (existing && existing.reference !== key)
            fail("PAYMENT_ID_CONFLICT");
          tx.set(link, { reference: key });
        }
        const next = {
          ...old,
          ...changes,
          ...(paymentId ? { paymentId } : {}),
          updatedAt: now(),
        };
        tx.set(ref, next);
        return publicAttempt(next);
      });
    },
    async withLease(key, fn) {
      const ref = refFor(key),
        token = randomUUID();
      const record = await db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data();
        if (!old) fail("ATTEMPT_NOT_FOUND");
        if (old.leaseUntil > now()) fail("RECONCILIATION_BUSY");
        const next = { ...old, leaseToken: token, leaseUntil: now() + 90000 };
        tx.set(ref, next);
        return next;
      });
      try {
        return await context.run({ token }, () => fn(record));
      } finally {
        await db.runTransaction(async (tx) => {
          const old = (await tx.get(ref)).data();
          if (old?.leaseToken === token) {
            const next = { ...old };
            delete next.leaseToken;
            delete next.leaseUntil;
            tx.set(ref, next);
          }
        });
      }
    },
    async findPayment(paymentId) {
      if (!isPaymentId(paymentId)) fail("INVALID_PAYMENT_ID");
      const link = (
        await col("cieloPaymentLinks").doc(paymentId.toLowerCase()).get()
      ).data();
      return link ? (await refFor(link.reference).get()).data() || null : null;
    },
    async observePayment(payment) {
      const ref = refFor(payment.reference);
      return db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data();
        if (
          !old ||
          old.paymentId !== payment.id ||
          old.paymentAmountCents !== payment.amountCents ||
          payment.currency !== "BRL"
        )
          fail("PAYMENT_MISMATCH");
        if (!Number.isInteger(payment.status)) fail("INVALID_PAYMENT_STATUS");
        const partial =
          payment.status === 2 &&
          payment.capturedCents !== null &&
          payment.capturedCents !== payment.amountCents;
        const syncState =
          partial || [10, 11, 13].includes(payment.status)
            ? "manual_review"
            : payment.status === 2
              ? "awaiting_pms"
              : "awaiting_payment";
        tx.set(ref, {
          ...old,
          gatewayStatus: payment.status,
          syncState,
          observedAt: now(),
          updatedAt: now(),
        });
        // Não confirma nem cancela hospedagem: essa transição depende do Artax.
        return { gatewayStatus: payment.status, syncState };
      });
    },
  };
}
