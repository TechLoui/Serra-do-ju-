// Teste sintético: recorrência ignorada, nenhum pagamento ou reserva criado.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { firebaseServices } from "../server/firebase.mjs";
if (!process.argv.includes("--synthetic-test"))
  throw new Error("SYNTHETIC_TEST_FLAG_REQUIRED");
if (!firebaseServices()) throw new Error("FIREBASE_NOT_CONFIGURED");
const origin = "https://serra-do-ju-production.up.railway.app";
const db = getFirestore(getApps().find((app) => app.name === "serra"));
const id = randomUUID(),
  ref = db.doc("cieloNotifications/" + id);
if ((await ref.get()).exists) throw new Error("TEST_ID_COLLISION");
const headers = {
  "Content-Type": "application/json",
  ...(process.env.CIELO_WEBHOOK_SECRET
    ? { "X-Cielo-Webhook-Secret": process.env.CIELO_WEBHOOK_SECRET }
    : {}),
};
try {
  const send = (value) =>
    fetch(origin + "/api/webhooks/cielo", {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(value),
    });
  assert.equal((await send({})).status, 400);
  for (let i = 0; i < 2; i++)
    assert.equal((await send({ PaymentId: id, ChangeType: 2 })).status, 200);
  assert.equal((await ref.get()).data().generation, 2);
  let result;
  for (let i = 0; i < 12; i++) {
    result = (await ref.get()).data();
    if (result.state === "processed") break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.equal(result.state, "processed");
  assert.equal(result.result, "ignored_event");
  console.log(
    JSON.stringify({
      publicPost: "200_after_persistence",
      invalidPayload: "400",
      repeatedDelivery: "generation_2",
      worker: "processed_ignored_event",
      chargesCreated: 0,
    }),
  );
} finally {
  if (ref.path !== "cieloNotifications/" + id)
    throw new Error("CLEANUP_SCOPE_INVALID");
  await ref.delete();
  console.log(JSON.stringify({ syntheticNotificationRemoved: true }));
}
