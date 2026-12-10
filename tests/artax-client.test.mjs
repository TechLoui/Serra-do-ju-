import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createArtaxClient, probeArtax } from "../server/artax-client.mjs";
import { createApp } from "../server/app.mjs";
import { memoryServices } from "./helpers/memory.mjs";

const env = {
  ARTAX_PRIVATE_API_KEY: "private-test-key",
  ARTAX_PUBLIC_API_KEY: "public-test-key",
};
const json = (data) => Response.json(data);
test("Consultas Artax usam somente Bearer privado, GET e host fixo; cache deduplica chamadas", async () => {
  const calls = [];
  const client = createArtaxClient({
    env,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return json({
        room_types: [
          { id: 32, name: "Suíte", units: [{ id: "A101", name: "101" }] },
        ],
      });
    },
  });
  const [a, b] = await Promise.all([client.roomTypes(), client.roomTypes()]);
  a[0].name = "Alteração local";
  assert.equal(b[0].name, "Suíte");
  assert.equal((await client.roomTypes())[0].name, "Suíte");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://artaxnet.com/pms-api/v1/room-types");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(
    calls[0].options.headers.Authorization,
    "Bearer private-test-key",
  );
  assert.ok(!JSON.stringify(calls).includes(env.ARTAX_PUBLIC_API_KEY));
});
test("Conexão autenticada com cadastro vazio não significa catálogo pronto", async () => {
  const client = createArtaxClient({
    env,
    fetchImpl: async (url) =>
      json(
        url.endsWith("/room-types") ? { room_types: [] } : { rateplans: [] },
      ),
  });
  const report = await probeArtax({ client });
  assert.equal(report.authenticated, true);
  assert.equal(report.catalogReady, false);
  assert.deepEqual(
    report.checks.map((c) => [c.state, c.count]),
    [
      ["empty", 0],
      ["empty", 0],
    ],
  );
  assert.equal(report.reservationsCreated, 0);
  assert.ok(!JSON.stringify(report).includes("test-key"));
});
test("Catálogo com categorias e planos valida somente leitura; não cria reservas", async () => {
  const report = await probeArtax({
    client: createArtaxClient({
      env,
      fetchImpl: async (url) =>
        json(
          url.endsWith("/room-types")
            ? { room_types: [{ id: 32, name: "Suíte" }] }
            : { rateplans: [{ id: 10, name: "Flexível" }] },
        ),
    }),
  });
  assert.equal(report.catalogReady, true);
  assert.equal(report.mode, "read-only");
  assert.equal(report.reservationsCreated, 0);
});
test("401 pausa novas consultas e relatório não vaza resposta ou credencial", async () => {
  let calls = 0;
  const client = createArtaxClient({
    env,
    fetchImpl: async () => {
      calls++;
      return new Response("segredo-do-fornecedor", { status: 401 });
    },
  });
  const report = await probeArtax({ client });
  assert.equal(report.checks[0].code, "ARTAX_AUTH_REJECTED");
  assert.equal(report.authenticated, false);
  await assert.rejects(client.rateplans(), /ARTAX_CONNECTION_PAUSED/);
  assert.equal(calls, 1);
  assert.ok(!JSON.stringify(report).includes("segredo"));
});
test("429 respeita pausa e não faz retentativa automática", async () => {
  let time = 1000,
    calls = 0;
  const client = createArtaxClient({
    env,
    now: () => time,
    fetchImpl: async () => {
      calls++;
      return calls === 1
        ? new Response("", { status: 429, headers: { "Retry-After": "120" } })
        : json({ room_types: [] });
    },
  });
  await assert.rejects(client.roomTypes(), /ARTAX_RATE_LIMIT/);
  time += 60000;
  await assert.rejects(client.roomTypes(), /ARTAX_CONNECTION_PAUSED/);
  assert.equal(calls, 1);
  time += 60001;
  await client.roomTypes();
  assert.equal(calls, 2);
});
test("Respostas inválidas e chave ausente não se tornam catálogo válido", async () => {
  let calls = 0;
  const missing = createArtaxClient({
    env: { ARTAX_PUBLIC_API_KEY: "public-only" },
    fetchImpl: async () => {
      calls++;
    },
  });
  await assert.rejects(missing.roomTypes(), /ARTAX_CREDENTIALS_MISSING/);
  assert.equal(calls, 0);
  for (const data of [
    {},
    { room_types: {} },
    { room_types: [{ id: "32", name: "Suíte" }] },
  ]) {
    const client = createArtaxClient({
      env,
      fetchImpl: async () => json(data),
    });
    await assert.rejects(client.roomTypes(), /ARTAX_INVALID_RESPONSE/);
  }
});
test("Disponibilidade preserva idades, inclusive zero, e limita o orçamento de chamadas", async () => {
  const calls = [];
  const client = createArtaxClient({
    env,
    fetchImpl: async (url) => {
      calls.push(url);
      return json({ rooms: [] });
    },
  });
  const stay = {
    arrival: "2027-01-10",
    departure: "2027-01-12",
    adults: 2,
    kids: 2,
    ages: [0, 7],
  };
  await client.availability(stay, { today: "2026-12-10" });
  const url = new URL(calls[0]);
  assert.deepEqual(url.searchParams.getAll("ages[]"), ["0", "7"]);
  for (let i = 0; i < 39; i++)
    await client.availability(
      {
        ...stay,
        arrival: `2027-01-${10 + Math.floor(i / 4)}`,
        departure: `2027-01-${11 + Math.floor(i / 4)}`,
        adults: (i % 4) + 1,
        kids: 0,
        ages: [],
      },
      { today: "2026-12-10" },
    );
  await assert.rejects(client.roomTypes(), /ARTAX_LOCAL_RATE_LIMIT/);
  assert.equal(calls.length, 40);
});
test("Diagnóstico administrativo exige perfil, origem e CSRF, persiste resultado e mantém checkout fechado", async () => {
  const services = memoryServices();
  let saved;
  services.saveIntegrationCheck = async (id, report) => {
    assert.equal(id, "artax");
    saved = report;
  };
  services.integrationCheck = async (id) =>
    id === "artax" ? saved || null : null;
  const appEnv = { NODE_ENV: "development", ...env };
  const server = await createApp({
    services,
    env: appEnv,
    artaxClient: createArtaxClient({
      env,
      fetchImpl: async (url) =>
        json(
          url.endsWith("/room-types") ? { room_types: [] } : { rateplans: [] },
        ),
    }),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  appEnv.APP_ORIGIN = origin;
  try {
    assert.equal(
      (
        await fetch(origin + "/api/admin/integrations/artax-check", {
          method: "POST",
        })
      ).status,
      401,
    );
    const login = await fetch(origin + "/api/auth/session", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "test-id-token" }),
    });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const identity = await (
      await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } })
    ).json();
    const send = (extra = {}) =>
      fetch(origin + "/api/admin/integrations/artax-check", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "X-CSRF-Token": identity.csrf,
          ...extra,
        },
      });
    services.user.role = "editor";
    assert.equal((await send()).status, 403);
    services.user.role = "admin";
    assert.equal((await send({ Origin: "https://other.example" })).status, 403);
    assert.equal((await send({ "X-CSRF-Token": "bad" })).status, 403);
    assert.equal((await send()).status, 200);
    assert.equal(saved.authenticated, true);
    assert.equal(saved.catalogReady, false);
    assert.equal((await send()).status, 429);
    const items = await (
      await fetch(origin + "/api/admin/integrations", {
        headers: { Cookie: cookie },
      })
    ).text();
    assert.ok(items.includes('"authenticated":true'));
    assert.ok(!items.includes(env.ARTAX_PRIVATE_API_KEY));
    assert.ok(!items.includes(env.ARTAX_PUBLIC_API_KEY));
    assert.equal(
      (await fetch(origin + "/api/checkout", { method: "POST" })).status,
      503,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
