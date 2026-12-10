import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../server/app.mjs";
import { memoryServices } from "./helpers/memory.mjs";
test("Parcelamento é público para consulta e exclusivo do administrador para editar, com revisão e histórico", async () => {
  const services = memoryServices(),
    env = { NODE_ENV: "development" };
  const server = await createApp({ services, env });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  env.APP_ORIGIN = origin;
  let cookie = "",
    csrf = "";
  const request = (path, method = "GET", value, headers = {}) =>
    fetch(origin + "/api/" + path, {
      method,
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf,
        ...headers,
      },
      ...(value ? { body: JSON.stringify(value) } : {}),
    });
  try {
    const initial = await (await request("installment-policy")).json();
    assert.equal(initial.maxInstallments, 3);
    assert.equal((await request("admin/billing", "PUT", initial)).status, 401);
    const session = await request("auth/session", "POST", {
      idToken: "test-id-token",
    });
    cookie = session.headers.get("set-cookie").split(";")[0];
    csrf = (await (await request("auth/session")).json()).csrf;
    const change = {
      ...initial,
      maxInstallments: 6,
      interestEnabled: true,
      interestFrom: 4,
      monthlyInterestBps: 250,
      extraSecret: "não publicar",
    };
    for (const role of ["editor", "finance", "operator"]) {
      services.user.role = role;
      assert.equal((await request("admin/billing")).status, 403);
      assert.equal((await request("admin/billing", "PUT", change)).status, 403);
    }
    services.user.role = "admin";
    assert.equal(
      (await request("admin/billing", "PUT", change, { "X-CSRF-Token": "" }))
        .status,
      403,
    );
    assert.equal(
      (await request("admin/billing", "PUT", { ...change, interestFrom: 7 }))
        .status,
      400,
    );
    const result = await request("admin/billing", "PUT", change);
    assert.equal(result.status, 200);
    const published = await result.json();
    assert.equal(published.revision, 1);
    const publicPolicy = await (await request("installment-policy")).json();
    assert.equal(publicPolicy.monthlyInterestBps, 250);
    assert.equal(publicPolicy.extraSecret, undefined);
    assert.equal(publicPolicy.updatedBy, undefined);
    assert.equal(
      (await (await request("site-data")).json()).billing.maxInstallments,
      6,
    );
    assert.equal((await request("admin/billing", "PUT", change)).status, 409);
    const history = await (await request("admin/audit")).json();
    const audit = history.records.find((row) => row.section === "billing");
    assert.ok(audit);
    const restored = await request(
      "admin/audit/" + audit.id + "/restore",
      "POST",
      { version: "before", revision: 1 },
    );
    assert.equal(restored.status, 200);
    assert.equal((await restored.json()).revision, 2);
    const after = await (await request("installment-policy")).json();
    assert.equal(after.interestEnabled, false);
    assert.equal(after.maxInstallments, 3);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
