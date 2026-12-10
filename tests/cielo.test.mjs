import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createCieloClient, probeCielo } from "../server/cielo-client.mjs";
import {
  createNotificationStore,
  createCieloWorker,
  validateCieloNotification,
} from "../server/cielo-notifications.mjs";
import { createApp } from "../server/app.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";
import { memoryServices } from "./helpers/memory.mjs";
const env = {
  CIELO_SOP_CLIENT_ID: "id",
  CIELO_SOP_CLIENT_SECRET: "secret",
  CIELO_MERCHANT_ID: "merchant",
  CIELO_MERCHANT_KEY: "key",
};
test("SOP usa OAuth e sessão em hosts fixos, sem redirecionar credenciais", async () => {
  const requests = [];
  const client = createCieloClient({
    env,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      assert.equal(options.redirect, "error");
      return {
        ok: true,
        json: async () =>
          requests.length === 1
            ? { access_token: "private" }
            : {
                MerchantId: "merchant",
                AccessToken: "single-use",
                ExpiresIn: "soon",
              },
      };
    },
  });
  assert.equal((await client.sopSession()).accessToken, "single-use");
  assert.equal(requests[0].url, "https://auth.braspag.com.br/oauth2/token");
  assert.equal(
    requests[0].options.headers.Authorization,
    "Basic " + Buffer.from("id:secret").toString("base64"),
  );
  assert.equal(requests[1].options.headers.Authorization, "Bearer private");
  assert.equal(
    requests[1].url,
    "https://transaction.pagador.com.br/post/api/public/v2/accesstoken",
  );
});
test("Diagnóstico não vaza tokens, corpos de erro ou segredos e não confunde 404 com homologação", async () => {
  const report = await probeCielo({
    client: {
      query: async () => {
        throw Object.assign(new Error("bad private data"), { httpStatus: 404 });
      },
      sopSession: async () => ({ accessToken: "secret-token" }),
      mpiSession: async () => {
        throw new Error("CIELO_3DS_REGISTRATION_MISSING");
      },
    },
  });
  assert.equal(report.checks[0].state, "reachable");
  assert.equal(report.checks[1].state, "verified");
  assert.equal(report.checks[2].code, "CIELO_3DS_REGISTRATION_MISSING");
  assert.doesNotMatch(JSON.stringify(report), /secret-token|bad private/);
  assert.equal(report.chargesCreated, 0);
});
test("3DS exige cadastro real e consulta rejeita identidade divergente, URL arbitrária e respostas incompletas", async () => {
  let calls = 0;
  const client = createCieloClient({
    env,
    fetchImpl: async () => {
      calls++;
      return {
        ok: true,
        json: async () => ({
          Payment: { PaymentId: randomUUID(), Amount: 100, Status: 2 },
          MerchantOrderId: "reference",
        }),
      };
    },
  });
  await assert.rejects(() => client.mpiSession(), /REGISTRATION_MISSING/);
  assert.equal(calls, 0);
  await assert.rejects(
    () => client.query("https://evil.example"),
    /INVALID_PAYMENT_ID/,
  );
  assert.equal(calls, 0);
  await assert.rejects(() => client.query(randomUUID()), /INVALID_RESPONSE/);
});
test("Notificação descarta campos extras e nunca aceita estado ou dados de cartão como prova", () => {
  const id = randomUUID();
  assert.deepEqual(
    validateCieloNotification({
      PaymentId: id,
      ChangeType: 1,
      Status: 2,
      CardNumber: "do-not-store",
    }),
    { paymentId: id, changeType: 1 },
  );
  for (const value of [
    {},
    { PaymentId: id, ChangeType: "1" },
    { PaymentId: "../x", ChangeType: 1 },
    { PaymentId: id, ChangeType: 1, RecurrentPaymentId: "x" },
  ])
    assert.throws(() => validateCieloNotification(value), /INVALID_CIELO/);
});
test("Fila preserva notificações durante processamento e aceita novo status após concluir o mesmo ChangeType", async () => {
  const db = fakeFirestore(),
    clock = { now: 1000 },
    queue = createNotificationStore(db, { now: () => clock.now }),
    id = randomUUID();
  const event = { paymentId: id, changeType: 1 };
  await queue.receive(event);
  const job = await queue.claim(id);
  assert.ok(job);
  assert.equal(await queue.claim(id), null);
  await queue.receive(event);
  await queue.finish(job, "old_status");
  assert.equal((await queue.due()).length, 1);
  const job2 = await queue.claim(id);
  assert.equal(job2.generation, 2);
  await queue.finish(job2, "new_status");
  assert.deepEqual(await queue.due(), []);
  await queue.receive(event);
  assert.equal((await queue.claim(id)).generation, 3);
});
test("Worker caído volta após lease; retentativas persistem e acabam em revisão manual", async () => {
  const db = fakeFirestore(),
    clock = { now: 1000 },
    queue = createNotificationStore(db, { now: () => clock.now }),
    id = randomUUID();
  await queue.receive({ paymentId: id, changeType: 1 });
  const lost = await queue.claim(id);
  clock.now += 61000;
  const restored = await queue.claim(id);
  assert.ok(restored);
  await assert.rejects(() => queue.finish(lost, "stale"), /LEASE_LOST/);
  await queue.finish(restored, "query_retry_required", true);
  for (let i = 0; i < 6; i++) {
    clock.now += 310000;
    const job = await queue.claim(id);
    assert.ok(job);
    await queue.finish(job, "query_retry_required", true);
  }
  assert.equal(
    db.records.get("cieloNotifications/" + id).state,
    "manual_review",
  );
  assert.deepEqual(await queue.due(), []);
});
test("Worker consulta somente pagamento local e verifica valor/referência; não confirma hospedagem", async () => {
  const db = fakeFirestore(),
    queue = createNotificationStore(db),
    id = randomUUID();
  let queries = 0,
    observations = 0;
  const local = { reference: "idempotency_key_0001", paymentAmountCents: 1000 };
  const payments = {
    findPayment: async () => local,
    observePayment: async () => {
      observations++;
    },
  };
  let payment = {
    id,
    reference: local.reference,
    amountCents: 1000,
    currency: "BRL",
    status: 2,
  };
  const run = createCieloWorker({
    notifications: queue,
    payments,
    client: {
      query: async () => {
        queries++;
        return payment;
      },
    },
  });
  await queue.receive({ paymentId: id, changeType: 2 });
  await run();
  assert.equal(queries, 0);
  await queue.receive({ paymentId: id, changeType: 1 });
  await run();
  assert.equal(observations, 1);
  await queue.receive({ paymentId: id, changeType: 1 });
  await queue.receive({ paymentId: id, changeType: 2 });
  await run();
  assert.equal(observations, 2);
  payment = { ...payment, amountCents: 1 };
  await queue.receive({ paymentId: id, changeType: 1 });
  await run();
  assert.equal(observations, 2);
  assert.equal(
    db.records.get("cieloNotifications/" + id).state,
    "manual_review",
  );
  payments.findPayment = async () => null;
  await queue.receive({ paymentId: id, changeType: 1 });
  await run();
  assert.equal(queries, 3);
  assert.equal(db.records.get("cieloNotifications/" + id).state, "pending");
});
test("Webhook exige JSON, tamanho, cabeçalho opcional e persistência antes de responder 200", async () => {
  const db = fakeFirestore(),
    notifications = createNotificationStore(db);
  let fail = false;
  const services = {
    notifications: {
      receive: async (event) => {
        if (fail) throw new Error("storage offline");
        await notifications.receive(event);
      },
    },
  };
  const server = await createApp({
    services,
    env: { CIELO_WEBHOOK_SECRET: "hook-secret" },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url =
    "http://127.0.0.1:" + server.address().port + "/api/webhooks/cielo";
  const send = (value, headers = {}) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Cielo-Webhook-Secret": "hook-secret",
        ...headers,
      },
      body: JSON.stringify(value),
    });
  try {
    const id = randomUUID(),
      event = { PaymentId: id, ChangeType: 1, Status: 2 };
    assert.equal(
      (await send(event, { "X-Cielo-Webhook-Secret": "wrong" })).status,
      401,
    );
    assert.equal(
      (await send(event, { "Content-Type": "text/plain" })).status,
      415,
    );
    assert.equal((await send({})).status, 400);
    assert.equal(
      (await send({ ...event, extra: "x".repeat(5000) })).status,
      413,
    );
    assert.equal((await send(event)).status, 200);
    assert.equal(db.records.get("cieloNotifications/" + id).state, "pending");
    assert.equal(db.records.get("cieloNotifications/" + id).Status, undefined);
    fail = true;
    assert.equal((await send(event)).status, 503);
    assert.equal((await fetch(url, { method: "DELETE" })).status, 405);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
test("Teste de conexão exige administrador, origem e CSRF; resultado não habilita checkout", async () => {
  const services = memoryServices();
  let saved;
  services.saveIntegrationCheck = async (_, report) => {
    saved = report;
  };
  services.integrationCheck = async () => saved || null;
  const env = { NODE_ENV: "development" };
  const server = await createApp({ services, env });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  env.APP_ORIGIN = origin;
  try {
    const session = await fetch(origin + "/api/auth/session", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "test-id-token" }),
    });
    const cookie = session.headers.get("set-cookie").split(";")[0];
    const identity = await (
      await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } })
    ).json();
    const request = (extra = {}) =>
      fetch(origin + "/api/admin/integrations/cielo-check", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "X-CSRF-Token": identity.csrf,
          ...extra,
        },
      });
    services.user.role = "finance";
    assert.equal((await request()).status, 403);
    services.user.role = "admin";
    assert.equal((await request({ "X-CSRF-Token": "bad" })).status, 403);
    assert.equal(
      (await request({ Origin: "https://other.example" })).status,
      403,
    );
    assert.equal((await request()).status, 200);
    assert.equal(saved.chargesCreated, 0);
    assert.equal((await request()).status, 429);
    assert.equal(
      (await fetch(origin + "/api/checkout", { method: "POST" })).status,
      503,
    );
    assert.equal((await fetch(origin + "/api/webhooks/cielo")).status, 503);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
