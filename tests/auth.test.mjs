import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../server/app.mjs";
let server,
  origin,
  cookie,
  csrf,
  role = "admin",
  saved;
const env = { NODE_ENV: "development" };
const services = {
  login: async (t) => {
    if (t !== "approved") throw new Error();
    return "verified-session";
  },
  session: async (c) => {
    if (c !== "verified-session") throw new Error();
    return { uid: "owner", email: "owner@example.com", role };
  },
  content: async () => ({
    title: "Título",
    description: "Descrição",
    revision: 0,
  }),
  saveContent: async (c, u) => (saved = { ...c, actor: u.uid }),
  list: async () => [],
};
before(async () => {
  server = await createApp({ services, env });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  env.APP_ORIGIN = origin;
});
after(async () => {
  server.closeIdleConnections();
  await new Promise((r) => server.close(r));
});
test("APIs administrativas rejeitam visitantes anônimos", async () => {
  for (const route of ["bookings", "payments", "content", "integrations"])
    assert.equal((await fetch(origin + "/api/admin/" + route)).status, 401);
});
test("Login exige mesma origem e token aceito pelo verificador", async () => {
  const send = (token, site) =>
    fetch(origin + "/api/auth/session", {
      method: "POST",
      headers: { Origin: site, "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
    });
  assert.equal((await send("approved", "https://other.example")).status, 403);
  assert.equal((await send("invalid", origin)).status, 401);
  const r = await send("approved", origin);
  assert.equal(r.status, 200);
  cookie = r.headers.get("set-cookie").split(";")[0];
  assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  const s = await (
    await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } })
  ).json();
  csrf = s.csrf;
  assert.equal(s.user.role, "admin");
  assert.equal(csrf.length, 64);
});
test("Publicação exige sessão, origem e CSRF; servidor registra autoria", async () => {
  const content = {
    title: "Nova abertura",
    description: "Texto de acolhimento",
    revision: 0,
  };
  const send = (token, site = origin) =>
    fetch(origin + "/api/admin/content", {
      method: "PUT",
      headers: {
        Cookie: cookie,
        Origin: site,
        "Content-Type": "application/json",
        ...(token ? { "X-CSRF-Token": token } : {}),
      },
      body: JSON.stringify(content),
    });
  assert.equal((await send()).status, 403);
  assert.equal((await send(csrf, "https://other.example")).status, 403);
  assert.equal((await send(csrf)).status, 200);
  assert.equal(saved.actor, "owner");
  assert.equal(saved.title, content.title);
});
test("Perfil de conteúdo não acessa financeiro", async () => {
  role = "editor";
  assert.equal(
    (
      await fetch(origin + "/api/admin/payments", {
        headers: { Cookie: cookie },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(origin + "/api/admin/content", {
        headers: { Cookie: cookie },
      })
    ).status,
    200,
  );
  role = "admin";
});
test("Logout apaga cookie e exige mesma origem", async () => {
  const r = await fetch(origin + "/api/auth/logout", {
    method: "POST",
    headers: { Origin: origin },
  });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("set-cookie"), /Max-Age=0/);
});
