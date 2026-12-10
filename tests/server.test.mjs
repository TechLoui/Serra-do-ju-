import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { open } from "node:fs/promises";
import { createApp } from "../server/app.mjs";

let server, origin;
before(async () => {
  server = await createApp();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeIdleConnections();
  await new Promise((resolve) => server.close(resolve));
});

test("Healthcheck descreve somente a saúde do servidor e o modo demo", async () => {
  const response = await fetch(`${origin}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "serra-do-jua",
    mode: "demo",
  });
});

test("Página, módulos e assets são servidos com tipo e cabeçalhos corretos", async () => {
  for (const [route, type] of [
    ["/", "text/html"],
    ["/app.mjs", "text/javascript"],
    ["/assets/generated/serra-icons.webp", "image/webp"],
  ]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get("content-type").startsWith(type));
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("cache-control"), "no-cache");
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
});

test("HEAD tem metadados e não envia o conteúdo da página", async () => {
  const response = await fetch(origin, { method: "HEAD" });
  assert.equal(response.status, 200);
  assert.ok(Number(response.headers.get("content-length")) > 0);
  assert.equal(await response.text(), "");
});
test("Hero recebe o primeiro trecho no HTML; páginas internas não iniciam vídeo de fundo", async () => {
  const home = await (await fetch(origin + "/")).text();
  assert.match(
    home,
    /src="\/assets\/hero\/natureza-v1\.mp4" autoplay data-hero-enabled="true"/,
  );
  const internal = await (await fetch(origin + "/galeria")).text();
  assert.doesNotMatch(
    internal,
    /src="\/assets\/hero\/natureza-v1\.mp4" autoplay/,
  );
  const saver = await (
    await fetch(origin + "/", { headers: { "Save-Data": "on" } })
  ).text();
  assert.doesNotMatch(saver, /src="\/assets\/hero\/natureza-v1\.mp4" autoplay/);
  const response = await fetch(origin + "/assets/hero/natureza-v1.mp4", {
    headers: { Range: "bytes=0-31" },
  });
  assert.equal(response.status, 206);
  assert.match(response.headers.get("cache-control"), /immutable/);
  assert.equal((await response.arrayBuffer()).byteLength, 32);
});

test("Filme original aceita HEAD e faixas exatas sem carregar o filme todo na resposta", async () => {
  const route = "/assets/gallery/filme-1-original.mp4";
  const head = await fetch(origin + route, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-type"), "video/mp4");
  assert.equal(head.headers.get("accept-ranges"), "bytes");
  assert.equal(await head.text(), "");
  const clip = await fetch(origin + route, {
    headers: { Range: "bytes=8-31" },
  });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get("content-length"), "24");
  const file = await open(new URL("../public" + route, import.meta.url));
  const expected = Buffer.alloc(24);
  try {
    await file.read(expected, 0, 24, 8);
  } finally {
    await file.close();
  }
  assert.deepEqual(Buffer.from(await clip.arrayBuffer()), expected);
  const invalid = await fetch(origin + route, {
    headers: { Range: "bytes=999999999999-" },
  });
  assert.equal(invalid.status, 416);
});
test("Desativação do vídeo no CMS também vale para o autoplay inicial do HTML", async () => {
  const disabled = await createApp({
    services: { readSection: async () => ({ heroVideoEnabled: false }) },
    env: {},
  });
  disabled.listen(0, "127.0.0.1");
  await once(disabled, "listening");
  try {
    const html = await (
      await fetch("http://127.0.0.1:" + disabled.address().port + "/")
    ).text();
    assert.match(html, /data-hero-enabled="false"/);
    assert.doesNotMatch(html, /src="\/assets\/hero\/natureza-v1.mp4" autoplay/);
  } finally {
    disabled.closeAllConnections();
    await new Promise((resolve) => disabled.close(resolve));
  }
});

test("Caminhos privados, travessia e arquivos inexistentes não expõem o projeto", async () => {
  for (const route of [
    "/.env",
    "/%2e%2e%5cpackage.json",
    "/design/asset-prompts.json",
    "/package.json",
    "/server/app.mjs",
  ]) {
    const response = await fetch(origin + route);
    assert.ok([403, 404].includes(response.status), route);
  }
  assert.equal((await fetch(`${origin}/%ZZ`)).status, 400);
});

test("Checkout bloqueado nunca retorna uma falsa confirmação", async () => {
  const response = await fetch(`${origin}/api/checkout/payments`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "BOOKING_NOT_ENABLED");
});

test("Rotas de arquivo recusam métodos de escrita", async () => {
  const response = await fetch(`${origin}/index.html`, { method: "POST" });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
});
