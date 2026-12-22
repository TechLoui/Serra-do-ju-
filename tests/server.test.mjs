import {deliveredVideo} from '../public/video-delivery.mjs';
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

test('CSP permite a tag Google somente nas páginas públicas',async()=>{
  for(const route of ['/','/acomodacoes','/reserva']) {
    const response=await fetch(origin+route);
    assert.match(response.headers.get('content-security-policy'),/script-src 'self'[^;]*https:\/\/www\.googletagmanager\.com/);
  }
  const admin=await fetch(origin+'/admin');
  assert.doesNotMatch(admin.headers.get('content-security-policy'),/googletagmanager|googleadservices|doubleclick/);
});
test("Hero recebe a abertura otimizada; páginas internas não iniciam vídeo de fundo", async () => {
  const home = await (await fetch(origin + "/")).text();
  assert.ok(home.includes('src="'+deliveredVideo('hero-pool')+'" autoplay data-hero-enabled="true"'));
  const internal = await (await fetch(origin + "/galeria")).text();
  assert.doesNotMatch(
    internal,
    /src="\/assets\/gallery\/filme-9-original\.mp4" autoplay/,
  );
  assert.doesNotMatch(internal,/assets\/hero\/(?:desktop|mobile)\.webp/);
  assert.doesNotMatch(internal,/src="\/assets\/delivery\/hero-pool-/);
  const mobile=await(await fetch(origin+'/',{headers:{'Sec-CH-UA-Mobile':'?1'}})).text();
  assert.ok(mobile.includes('src="'+deliveredVideo('hero-pool',{compact:true})+'" autoplay'));
  const saver = await (
    await fetch(origin + "/", { headers: { "Save-Data": "on" } })
  ).text();
  assert.doesNotMatch(saver, /src="\/assets\/delivery\/hero-pool-[^" ]+" autoplay/);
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

test('Páginas internas chegam renderizadas sem conteúdo ou vídeo da home',async()=>{
 for(const path of ['/a-pousada','/acomodacoes','/experiencias','/bistro','/galeria','/politicas']){
  const response=await fetch(origin+path),html=await response.text();
  assert.equal(response.status,200,path);assert.match(html,/<body class="inner-page">/);
  assert.match(html,/<div id="page-content"><section class="page-hero"/);
  assert.doesNotMatch(html,/id="home-content"|id="hero-video"|id="search-form"/);
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1,path);
  assert.match(html,/id="booking-dialog"/);assert.match(html,/id="booking-assistant"/);
 }
 const canonical=await fetch(origin+'/a-pousada/',{redirect:'manual'});assert.equal(canonical.status,301);assert.equal(canonical.headers.get('location'),'/a-pousada');
});

test('Textos são comprimidos e a navegação reutiliza validadores sem baixar o corpo outra vez',async()=>{
 const plain=await fetch(origin+'/app.mjs',{headers:{'Accept-Encoding':'identity'}}),source=await plain.text();assert.equal(plain.headers.get('content-encoding'),null);
 const compressed=await fetch(origin+'/app.mjs',{headers:{'Accept-Encoding':'br'}});assert.equal(compressed.headers.get('content-encoding'),'br');assert.equal(await compressed.text(),source);assert.ok(Number(compressed.headers.get('content-length'))<Buffer.byteLength(source)*.5);assert.match(compressed.headers.get('vary'),/Accept-Encoding/);
 const cached=await fetch(origin+'/app.mjs',{headers:{'Accept-Encoding':'br','If-None-Match':compressed.headers.get('etag')}});assert.equal(cached.status,304);assert.equal(await cached.text(),'');
 const disabled=await fetch(origin+'/app.mjs',{headers:{'Accept-Encoding':'br;q=0,gzip;q=0'}});assert.equal(disabled.headers.get('content-encoding'),null);
 const api=await fetch(origin+'/api/auth/session');assert.equal(api.headers.get('cache-control'),'no-store');assert.equal(api.headers.get('etag'),null);
});

test('Vídeos leves aceitam Range e If-Range e permanecem em cache entre páginas',async()=>{
 const path=deliveredVideo('hero-pool'),head=await fetch(origin+path,{method:'HEAD'}),etag=head.headers.get('etag');assert.match(head.headers.get('cache-control'),/immutable/);assert.ok(etag);
 const cached=await fetch(origin+path,{method:'HEAD',headers:{'If-None-Match':etag}});assert.equal(cached.status,304);
 const partial=await fetch(origin+path,{headers:{Range:'bytes=0-31','If-Range':etag}});assert.equal(partial.status,206);assert.equal((await partial.arrayBuffer()).byteLength,32);
 const stale=await fetch(origin+path,{method:'HEAD',headers:{Range:'bytes=0-31','If-Range':'"stale"'}});assert.equal(stale.status,200);assert.equal(stale.headers.get('content-range'),null);
});
