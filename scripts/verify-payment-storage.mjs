// Homologação com registros descartáveis em coleções isoladas, sem pagamentos reais.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { firebaseServices } from "../server/firebase.mjs";
import { createPaymentStore } from "../server/payment-store.mjs";
import { createNotificationStore } from "../server/cielo-notifications.mjs";
if (!process.argv.includes("--isolated-test"))
  throw new Error("ISOLATED_TEST_FLAG_REQUIRED");
if (!firebaseServices()) throw new Error("FIREBASE_NOT_CONFIGURED");
const db = getFirestore(getApps().find((app) => app.name === "serra"));
const prefix = "verification_" + randomBytes(12).toString("hex") + "_";
const names = [
  "checkoutQuotes",
  "checkoutAttempts",
  "cieloPaymentLinks",
  "cieloNotifications",
];
const store = createPaymentStore(db, { prefix }),
  notifications = createNotificationStore(db, { prefix });
const terms = {
  depositCents: 5000,
  paymentAmountCents: 5000,
  currency: "BRL",
  interestCents: 0,
  installments: 1,
  paymentMethod: "credit",
};
let deleted = 0;
try {
  const quote = await store.createQuote({
    totalCents: 10000,
    depositCents: 5000,
    currency: "BRL",
    expiresAt: Date.now() + 300000,
  });
  const results = await Promise.all(
    Array.from({ length: 6 }, () =>
      store.acquire("verification_reference_0001", quote.id, terms),
    ),
  );
  assert.equal(results.filter((result) => result.acquired).length, 1);
  await assert.rejects(
    () => store.acquire("verification_reference_0002", quote.id, terms),
    /QUOTE_ALREADY_CLAIMED/,
  );
  const id = randomUUID();
  await store.update("verification_reference_0001", {
    state: "payment_pending",
    paymentId: id,
  });
  const restarted = createPaymentStore(db, { prefix });
  assert.equal(
    (await restarted.findPayment(id)).reference,
    "verification_reference_0001",
  );
  await restarted.withLease("verification_reference_0001", async () => {
    await assert.rejects(
      () => store.withLease("verification_reference_0001", () => {}),
      /RECONCILIATION_BUSY/,
    );
    await restarted.update("verification_reference_0001", {
      state: "reconciliation_required",
    });
  });
  await notifications.receive({ paymentId: id, changeType: 1 });
  assert.ok((await notifications.due()).includes(id));
  const job = await notifications.claim(id);
  assert.ok(job);
  await notifications.receive({ paymentId: id, changeType: 1 });
  await notifications.finish(job, "verification_only");
  const next = await notifications.claim(id);
  assert.equal(next.generation, 2);
  await notifications.finish(next, "verification_only");
  assert.equal((await notifications.due()).length, 0);
  await notifications.receive({ paymentId: id, changeType: 1 });
  assert.ok((await notifications.due()).includes(id));
  console.log(
    JSON.stringify({
      firestore: "verified",
      concurrentAcquisition: "single_winner",
      quoteReuse: "blocked",
      lease: "exclusive",
      restart: "persistent",
      notifications: "generation_preserved",
      chargesCreated: 0,
    }),
  );
} finally {
  for (const name of names) {
    const collection = prefix + name;
    if (
      !/^verification_[a-f0-9]{24}_/.test(collection) ||
      !collection.startsWith(prefix)
    )
      throw new Error("CLEANUP_SCOPE_INVALID");
    const docs = await db.collection(collection).get();
    for (const doc of docs.docs) {
      if (doc.ref.parent.id !== collection)
        throw new Error("CLEANUP_SCOPE_INVALID");
      await doc.ref.delete();
      deleted++;
    }
  }
  console.log(JSON.stringify({ isolatedRecordsRemoved: deleted }));
}
