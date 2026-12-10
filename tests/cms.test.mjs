import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../server/app.mjs";
import { memoryServices } from "./helpers/memory.mjs";
import { sectionDefault, validateSection, safeRecord } from "../server/cms.mjs";
import { csv, field, date, calendarDay } from "../public/admin-ui.mjs";
let server, origin, cookie, csrf, contentAudit;
const services = memoryServices(),
  env = { NODE_ENV: "development" };
const request = (path, { method = "GET", value, headers = {} } = {}) =>
  fetch(origin + path, {
    method,
    headers: {
      Cookie: cookie || "",
      Origin: origin,
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf || "",
      ...headers,
    },
    ...(value !== undefined ? { body: JSON.stringify(value) } : {}),
  });
before(async () => {
  server = await createApp({ services, env });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  env.APP_ORIGIN = origin;
  const login = await request("/api/auth/session", {
    method: "POST",
    value: { idToken: "test-id-token" },
  });
  cookie = login.headers.get("set-cookie").split(";")[0];
  csrf = (await (await request("/api/auth/session")).json()).csrf;
});
after(async () => {
  server.closeIdleConnections();
  await new Promise((resolve) => server.close(resolve));
});

test("Conteúdo excessivo retorna 413 e não publica uma versão parcial", async () => {
  const before = await services.readSection("content");
  const r = await request("/api/admin/content", {
    method: "PUT",
    value: { ...before, description: "á".repeat(40000) },
  });
  assert.equal(r.status, 413);
  assert.deepEqual(await services.readSection("content"), before);
});

test("Produção nunca ativa a prévia ou injeta uma sessão local", async () => {
  const app = await createApp({
    services: null,
    env: { NODE_ENV: "production", ADMIN_PREVIEW_MODE: "true" },
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = "http://127.0.0.1:" + app.address().port;
  try {
    const config = await (await fetch(address + "/api/config")).json();
    assert.equal(config.previewMode, false);
    assert.equal(config.authenticationReady, false);
    assert.equal(
      (
        await fetch(address + "/api/admin/content", {
          headers: { Cookie: "sj_session=test-session" },
        })
      ).status,
      401,
    );
  } finally {
    app.closeIdleConnections();
    await new Promise((resolve) => app.close(resolve));
  }
});
test("Novas áreas administrativas exigem autenticação", async () => {
  for (const path of [
    "gallery",
    "gallery/catalog",
    "rooms",
    "settings",
    "faq",
    "audit",
    "overview",
  ])
    assert.equal((await fetch(origin + "/api/admin/" + path)).status, 401);
});
test("Dados públicos têm somente os campos de apresentação", async () => {
  const r = await request("/api/site-data");
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.rooms.items.length, 6);
  assert.equal(data.settings.whatsapp, "5562991716468");
  assert.equal(data.content.heroVideoEnabled, true);
  assert.equal(data.settings.updatedBy, undefined);
  assert.ok(data.heroPhoto.src.startsWith("/assets/"));
});
test("Publicação incrementa revisão e rejeita sobrescrita de versão desatualizada", async () => {
  const original = sectionDefault("content"),
    value = { ...original, title: "Um novo olhar sobre a Serra." };
  const r = await request("/api/admin/content", { method: "PUT", value });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).revision, 1);
  assert.equal(
    (await request("/api/admin/content", { method: "PUT", value })).status,
    409,
  );
  const published = await (await request("/api/site-data")).json();
  assert.equal(published.content.title, value.title);
  const history = await (await request("/api/admin/audit")).json();
  contentAudit = history.records[0].id;
  assert.equal(history.records[0].before, undefined);
  assert.equal(history.records[0].actorEmail, "equipe@example.com");
});
test("Galeria salva metadados e remove imagens e vídeos ocultos da resposta pública", async () => {
  const value = sectionDefault("gallery");
  value.photos[0].visible = false;
  value.photos[1].alt = "Detalhes do nosso bistrô";
  value.videos[0].visible = false;
  assert.equal(
    (await request("/api/admin/gallery", { method: "PUT", value })).status,
    200,
  );
  const data = await (await request("/api/gallery")).json();
  assert.equal(data.photos.length, value.photos.length - 1);
  assert.ok(!data.photos.some((p) => p.id === value.photos[0].id));
  assert.equal(
    data.photos.find((p) => p.id === value.photos[1].id).alt,
    "Detalhes do nosso bistrô",
  );
  assert.equal(data.videos.length, value.videos.length - 1);
});
test("Metadados não permitem importar URLs ou IDs fora do acervo", async () => {
  const value = sectionDefault("gallery");
  value.photos[0].id = "https://example.com/image.jpg";
  assert.equal(
    (await request("/api/admin/gallery", { method: "PUT", value })).status,
    400,
  );
  assert.throws(
    () =>
      validateSection("content", {
        ...sectionDefault("content"),
        heroPhotoId: "../../.env",
      }),
    /INVALID_CONTENT/,
  );
});
test("Uma UH não pode ser vinculada a duas categorias e deve restar uma categoria ativa", async () => {
  const value = sectionDefault("rooms");
  value.items[1].units.push(4);
  assert.equal(
    (await request("/api/admin/rooms", { method: "PUT", value })).status,
    400,
  );
  const hidden = sectionDefault("rooms");
  hidden.items.forEach((r) => (r.active = false));
  assert.equal(
    (await request("/api/admin/rooms", { method: "PUT", value: hidden }))
      .status,
    400,
  );
});
test("Editor pode publicar FAQ e galeria, sem acesso a configurações ou financeiro", async () => {
  services.user.role = "editor";
  try {
    assert.equal((await request("/api/admin/settings")).status, 403);
    assert.equal((await request("/api/admin/payments")).status, 403);
    assert.equal((await request("/api/admin/gallery/catalog")).status, 200);
    const value = sectionDefault("faq");
    value.items[0].answer = "Resposta atualizada pela equipe.";
    assert.equal(
      (await request("/api/admin/faq", { method: "PUT", value })).status,
      200,
    );
  } finally {
    services.user.role = "admin";
  }
});
test("Contatos inválidos são recusados; campos desconhecidos não são persistidos", async () => {
  const value = sectionDefault("settings");
  value.email = "javascript:alert(1)";
  assert.equal(
    (await request("/api/admin/settings", { method: "PUT", value })).status,
    400,
  );
  const valid = sectionDefault("settings");
  valid.privateKey = "não deve persistir";
  const r = await request("/api/admin/settings", {
    method: "PUT",
    value: valid,
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).privateKey, undefined);
});
test("Histórico de editor não expõe nem restaura configurações administrativas", async () => {
  const list = await (await request("/api/admin/audit")).json(),
    adminPublication = list.records.find((r) => r.section === "settings");
  services.user.role = "editor";
  try {
    const history = await (await request("/api/admin/audit")).json();
    assert.ok(!history.records.some((r) => r.section === "settings"));
    assert.equal(
      (await request("/api/admin/audit/" + adminPublication.id)).status,
      404,
    );
    assert.equal(
      (
        await request("/api/admin/audit/" + adminPublication.id + "/restore", {
          method: "POST",
          value: { version: "before", revision: 1 },
        })
      ).status,
      404,
    );
  } finally {
    services.user.role = "admin";
  }
});
test("Restauração usa snapshot do servidor e cria nova versão sem apagar o histórico", async () => {
  const detail = await (
    await request("/api/admin/audit/" + contentAudit)
  ).json();
  assert.equal(detail.before.title, sectionDefault("content").title);
  const r = await request("/api/admin/audit/" + contentAudit + "/restore", {
    method: "POST",
    value: { version: "before", revision: 1 },
  });
  assert.equal(r.status, 200);
  const restored = await r.json();
  assert.equal(restored.revision, 2);
  assert.equal(restored.title, sectionDefault("content").title);
  const list = await (await request("/api/admin/audit")).json();
  assert.equal(list.records[0].action, "content.restore");
  assert.ok(list.records.some((r) => r.id === contentAudit));
  assert.equal(
    (
      await request("/api/admin/audit/" + contentAudit + "/restore", {
        method: "POST",
        value: { version: "after", revision: 1 },
      })
    ).status,
    409,
  );
});
test("Publicações exigem origem e token CSRF, inclusive tokens malformados", async () => {
  const value = sectionDefault("rooms");
  assert.equal(
    (
      await request("/api/admin/rooms", {
        method: "PUT",
        value,
        headers: { Origin: "https://other.example" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/api/admin/rooms", {
        method: "PUT",
        value,
        headers: { "X-CSRF-Token": "é".repeat(64) },
      })
    ).status,
    403,
  );
});
test("Exportação CSV neutraliza fórmulas e mantém aspas e quebras de linha", () => {
  const output = csv([
    ["Nome", "Valor"],
    ['=HYPERLINK("x")', " \t+1"],
    ['Nome; com "aspas"', "Duas\nlinhas"],
  ]);
  assert.match(output, /"'=HYPERLINK\(""x""\)"/);
  assert.match(output, /"' \t\+1"/);
  assert.ok(output.includes('Nome; com ""aspas""'));
  assert.ok(output.includes('"Duas\nlinhas"'));
});

test("Datas de estadia preservam o dia; horários e agrupamento usam São Paulo", () => {
  assert.equal(date("2026-12-09"), "09/12/2026");
  assert.equal(calendarDay("2026-12-09"), "2026-12-09");
  assert.equal(calendarDay("2026-12-09T02:00:00Z"), "2026-12-08");
  assert.equal(calendarDay("2026-12-09T04:00:00Z"), "2026-12-09");
  assert.equal(calendarDay("inválido"), "");
});
test("Dados de cartão não entram na projeção do painel e campos são escapados", () => {
  const record = safeRecord({
    id: "p1",
    state: "paid",
    amountCents: 100,
    cardNumber: "123",
    cvv: "123",
    merchantKey: "secret",
    createdAt: { toDate: () => new Date("2026-12-09T12:00:00Z") },
  });
  assert.equal(record.cardNumber, undefined);
  assert.equal(record.cvv, undefined);
  assert.equal(record.merchantKey, undefined);
  assert.equal(record.createdAt, "2026-12-09T12:00:00.000Z");
  assert.ok(
    field("Título", "title", "<script>alert(1)</script>").includes(
      "&lt;script&gt;",
    ),
  );
});
