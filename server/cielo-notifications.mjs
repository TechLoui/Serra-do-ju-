import { randomUUID, timingSafeEqual } from "node:crypto";
import { isPaymentId } from "./cielo-client.mjs";
const failure = (code, status = 400) =>
  Object.assign(new Error(code), { status });
export function validateCieloNotification(value) {
  if (
    !value ||
    Array.isArray(value) ||
    !isPaymentId(value.PaymentId) ||
    !Number.isInteger(value.ChangeType) ||
    value.ChangeType < 1 ||
    value.ChangeType > 255 ||
    (value.RecurrentPaymentId != null && !isPaymentId(value.RecurrentPaymentId))
  )
    throw failure("INVALID_CIELO_NOTIFICATION");
  return {
    paymentId: value.PaymentId.toLowerCase(),
    changeType: value.ChangeType,
  };
}
export function verifyCieloHeader(actual, secret) {
  if (!secret) return;
  const a = Buffer.from(typeof actual === "string" ? actual : ""),
    b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw failure("INVALID_WEBHOOK_SECRET", 401);
}
/** Agrupa por pagamento, sem descartar alterações futuras com o mesmo ChangeType. */
export function createNotificationStore(
  db,
  { prefix = "", now = () => Date.now() } = {},
) {
  if (prefix && !/^verification_[a-f0-9]+_$/.test(prefix))
    throw failure("INVALID_STORE_PREFIX");
  const queue = db.collection(prefix + "cieloNotifications");
  return {
    async receive(event) {
      if (!isPaymentId(event.paymentId)) throw failure("INVALID_PAYMENT_ID");
      const ref = queue.doc(event.paymentId);
      await db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data();
        const working = old?.leaseUntil > now();
        tx.set(ref, {
          paymentId: event.paymentId,
          changeType: event.changeType,
          requiresQuery:
            [1, 5, 25].includes(event.changeType) ||
            (["pending", "processing"].includes(old?.state) &&
              old.requiresQuery === true),
          generation: (old?.generation || 0) + 1,
          attempts: working ? old.attempts : 0,
          state: working ? "processing" : "pending",
          availableAt: now(),
          receivedAt: now(),
          createdAt: old?.createdAt ?? now(),
          ...(working
            ? { leaseToken: old.leaseToken, leaseUntil: old.leaseUntil }
            : {}),
        });
      });
    },
    async due() {
      const snap = await queue
        .where("availableAt", "<=", now())
        .orderBy("availableAt")
        .limit(20)
        .get();
      return snap.docs.map((d) => d.id);
    },
    async claim(id) {
      const ref = queue.doc(id),
        token = randomUUID();
      return db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data();
        if (
          !old ||
          old.availableAt > now() ||
          old.availableAt == null ||
          old.leaseUntil > now()
        )
          return null;
        const next = {
          ...old,
          leaseToken: token,
          leaseUntil: now() + 60000,
          // Um processo que caiu reaparece na fila após o vencimento do lease.
          availableAt: now() + 60000,
          state: "processing",
          attempts: old.attempts + 1,
        };
        tx.set(ref, next);
        return next;
      });
    },
    async finish(job, result, retry = false) {
      const ref = queue.doc(job.paymentId);
      await db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data();
        if (
          !old ||
          old.leaseToken !== job.leaseToken ||
          old.leaseUntil <= now()
        )
          throw failure("LEASE_LOST", 409);
        const newer = old.generation !== job.generation;
        const next = { ...old, result, updatedAt: now() };
        delete next.leaseToken;
        delete next.leaseUntil;
        delete next.availableAt;
        if (newer || (retry && job.attempts < 8)) {
          next.state = "pending";
          next.availableAt = newer
            ? now()
            : now() + Math.min(300000, 2000 * 2 ** job.attempts);
          if (newer) next.attempts = 0;
        } else
          next.state =
            retry || result === "payment_mismatch"
              ? "manual_review"
              : "processed";
        tx.set(ref, next);
      });
    },
  };
}
export function createCieloWorker({ notifications, payments, client, syncPaidBooking }) {
  let running = false;
  return async function run() {
    if (running) return;
    running = true;
    try {
      for (const id of await notifications.due()) {
        const job = await notifications.claim(id);
        if (!job) continue;
        try {
          // Recorrência/boleto/antifraude não geram efeitos na hospedagem.
          if (!job.requiresQuery) {
            await notifications.finish(job, "ignored_event");
            continue;
          }
          const local = await payments.findPayment(job.paymentId);
          if (!local) {
            await notifications.finish(job, "awaiting_local_payment", true);
            continue;
          }
          const payment = await client.query(job.paymentId);
          if (
            payment.reference !== local.reference ||
            payment.amountCents !== local.paymentAmountCents ||
            payment.currency !== "BRL"
          )
            throw new Error("PAYMENT_MISMATCH");
          const observation = await payments.observePayment(payment);
          if (observation?.syncState === "awaiting_pms")
            await syncPaidBooking?.(payment.id);
          await notifications.finish(job, "verified_against_cielo");
        } catch (e) {
          const mismatch = e.message === "PAYMENT_MISMATCH";
          await notifications.finish(
            job,
            mismatch ? "payment_mismatch" : "query_retry_required",
            !mismatch,
          );
        }
      }
    } finally {
      running = false;
    }
  };
}
