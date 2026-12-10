import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { createApp } from "../server/app.mjs";
import { createMediaStore } from "../server/media.mjs";
import { memoryServices } from "./helpers/memory.mjs";
const run = promisify(execFile),
  services = memoryServices();
let root, server, origin, cookie, csrf, photo, uploaded;
const env = { NODE_ENV: "development", FFMPEG_PATH: process.env.FFMPEG_PATH };
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), "serra-media-test-"));
  env.MEDIA_STORAGE_PATH = root;
  server = await createApp({ services, env });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  env.APP_ORIGIN = origin;
  const r = await fetch(origin + "/api/auth/session", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: "test-id-token" }),
  });
  cookie = r.headers.get("set-cookie").split(";")[0];
  csrf = (
    await (
      await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } })
    ).json()
  ).csrf;
  photo = await sharp({
    create: { width: 320, height: 180, channels: 3, background: "#73845a" },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
});
after(async () => {
  server.closeIdleConnections();
  await new Promise((resolve) => server.close(resolve));
  if (
    root &&
    path.dirname(root) === tmpdir() &&
    path.basename(root).startsWith("serra-media-test-")
  )
    await rm(root, { recursive: true, force: true });
});
function form(
  file = photo,
  {
    name = "foto.jpg",
    type = "image/jpeg",
    title = "Jardim e natureza",
    extra = false,
  } = {},
) {
  const f = new FormData();
  f.append("title", title);
  f.append("category", "natureza");
  f.append("file", new Blob([file], { type }), name);
  if (extra) f.append("file", new Blob([file], { type }), "outro.jpg");
  return f;
}
const send = (body, headers = {}) =>
  fetch(origin + "/api/admin/gallery/upload", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "X-CSRF-Token": csrf,
      ...headers,
    },
    body,
  });
const api = async (p, options = {}) =>
  fetch(origin + "/api/" + p, {
    ...options,
    headers: {
      Cookie: cookie,
      Origin: origin,
      "X-CSRF-Token": csrf,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
test("Upload exige sessão, perfil e proteção de origem/CSRF antes de gravar", async () => {
  assert.equal((await send(form(), { Cookie: "" })).status, 401);
  assert.equal(
    (await send(form(), { Origin: "https://other.example" })).status,
    403,
  );
  assert.equal((await send(form(), { "X-CSRF-Token": "wrong" })).status, 403);
  services.user.role = "finance";
  try {
    assert.equal((await send(form())).status, 403);
  } finally {
    services.user.role = "admin";
  }
  assert.equal((await services.mediaAssets()).length, 0);
});
test("Imagem é reorientada, otimizada e adicionada como não publicada", async () => {
  const r = await send(form());
  assert.equal(r.status, 201);
  uploaded = (await r.json()).asset;
  assert.equal(uploaded.kind, "photo");
  assert.equal(uploaded.width, 180);
  assert.equal(uploaded.height, 320);
  assert.equal(uploaded.uploadedBy, undefined);
  const gallery = await (await api("gallery")).json();
  assert.ok(!gallery.photos.some((p) => p.id === uploaded.id));
  const catalog = await (await api("admin/gallery/catalog")).json();
  assert.ok(catalog.photos.some((p) => p.id === uploaded.id));
  assert.equal(catalog.uploads.ready, true);
  const bytes = await (await fetch(origin + uploaded.src)).arrayBuffer(),
    meta = await sharp(Buffer.from(bytes)).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);
  assert.equal(meta.orientation, undefined);
});
test("Publicação permite novas mídias em galeria, abertura e categoria sem aceitar URL externa", async () => {
  const gallery = await (await api("admin/gallery")).json();
  gallery.photos.find((p) => p.id === uploaded.id).visible = true;
  assert.equal(
    (
      await api("admin/gallery", {
        method: "PUT",
        body: JSON.stringify(gallery),
      })
    ).status,
    200,
  );
  assert.ok(
    (await (await api("gallery")).json()).photos.some(
      (p) => p.id === uploaded.id,
    ),
  );
  const content = await (await api("admin/content")).json();
  content.heroPhotoId = uploaded.id;
  assert.equal(
    (
      await api("admin/content", {
        method: "PUT",
        body: JSON.stringify(content),
      })
    ).status,
    200,
  );
  const rooms = await (await api("admin/rooms")).json();
  rooms.items[0].photoId = uploaded.id;
  assert.equal(
    (await api("admin/rooms", { method: "PUT", body: JSON.stringify(rooms) }))
      .status,
    200,
  );
  const data = await (await api("site-data")).json();
  assert.equal(data.heroPhoto.src, uploaded.src);
  assert.equal(data.rooms.items[0].photo.src, uploaded.src);
  content.heroPhotoId = "https://other.example/a.jpg";
  assert.equal(
    (
      await api("admin/content", {
        method: "PUT",
        body: JSON.stringify(content),
      })
    ).status,
    400,
  );
});
test("Arquivos enviados aceitam Range e HEAD e sobrevivem a outra instância do storage", async () => {
  const full = await fetch(origin + uploaded.src),
    length = +full.headers.get("content-length");
  await full.arrayBuffer();
  const r = await fetch(origin + uploaded.src, {
    headers: { Range: "bytes=0-9" },
  });
  assert.equal(r.status, 206);
  assert.equal((await r.arrayBuffer()).byteLength, 10);
  assert.equal(r.headers.get("content-range"), "bytes 0-9/" + length);
  const head = await fetch(origin + uploaded.src, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(+head.headers.get("content-length"), length);
  assert.equal(await head.text(), "");
  assert.equal(
    (
      await fetch(origin + uploaded.src, {
        headers: { Range: "bytes=9999999-" },
      })
    ).status,
    416,
  );
  const other = await createApp({
    services,
    env,
    mediaStore: createMediaStore(env),
  });
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  try {
    assert.equal(
      (await fetch("http://127.0.0.1:" + other.address().port + uploaded.src))
        .status,
      200,
    );
  } finally {
    other.closeIdleConnections();
    await new Promise((resolve) => other.close(resolve));
  }
});
test("Nome e MIME não determinam o conteúdo servido; scripts e arquivos inválidos são recusados", async () => {
  assert.equal(
    (
      await send(
        form(Buffer.from('<svg onload="alert(1)"></svg>'), {
          type: "image/png",
          name: "foto.png",
        }),
      )
    ).status,
    415,
  );
  const fake = Buffer.concat([
    Buffer.from([255, 216, 255]),
    Buffer.from("texto inválido"),
  ]);
  assert.equal((await send(form(fake))).status, 400);
  const r = await send(
    form(photo, { name: "../../script.svg", type: "application/octet-stream" }),
  );
  assert.equal(r.status, 201);
  const asset = (await r.json()).asset;
  assert.match(asset.src, /^\/media\/upload-[a-f0-9-]+\/photo.webp$/);
  assert.equal(
    (await fetch(origin + asset.src)).headers.get("content-type"),
    "image/webp",
  );
  assert.equal((await fetch(origin + "/media/../../.env")).status, 403);
});
test("Repetição com identificador de envio não duplica arquivo nem registro", async () => {
  const id = randomUUID(),
    a = await send(form(), { "X-Upload-ID": id }),
    first = (await a.json()).asset,
    count = (await services.mediaAssets()).length;
  const b = await send(form(), { "X-Upload-ID": id });
  assert.equal(b.status, 201);
  assert.equal((await b.json()).asset.id, first.id);
  assert.equal((await services.mediaAssets()).length, count);
});
test("Lotes múltiplos no mesmo request e fotos excessivas não deixam arquivos parciais", async () => {
  const count = (await services.mediaAssets()).length;
  assert.equal((await send(form(photo, { extra: true }))).status, 400);
  const huge = Buffer.alloc(12 * 1024 ** 2 + 1);
  photo.copy(huge);
  assert.equal((await send(form(huge))).status, 413);
  assert.equal((await services.mediaAssets()).length, count);
  assert.ok(!(await readdir(root)).some((n) => n.startsWith(".incoming-")));
});
test("Produção recusa uploads em filesystem sem volume persistente", async () => {
  const store = createMediaStore({
    NODE_ENV: "production",
    MEDIA_STORAGE_PATH: root,
  });
  assert.equal((await store.info()).ready, false);
  await assert.rejects(
    () => store.upload({}, {}),
    (e) => e.status === 503 && e.message === "MEDIA_STORAGE_NOT_CONFIGURED",
  );
});
test("Vídeo mantém resolução, FPS e fluxos de imagem e áudio originais, com capa e revisão", async () => {
  const ffmpeg = env.FFMPEG_PATH || "ffmpeg";
  try {
    await run(ffmpeg, ["-version"], { windowsHide: true });
  } catch (e) {
    if (e.code === "ENOENT")
      throw new Error("Instale ffmpeg para executar o teste real de vídeo.");
    throw e;
  }
  const file = path.join(root, "fixture.mp4");
  await run(
    ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=olive:s=1440x810:r=60:d=0.4",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=0.4",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-y",
      file,
    ],
    { windowsHide: true },
  );
  const r = await send(
    form(await readFile(file), {
      name: "filme.mov",
      type: "video/quicktime",
      title: "Um minuto de calma",
    }),
  );
  assert.equal(r.status, 201, await r.clone().text());
  const asset = (await r.json()).asset;
  assert.equal(asset.kind, "video");
  assert.equal(asset.width, 1440);
  assert.equal(asset.height, 810);
  assert.ok(asset.duration > 0);
  const output = path.join(root, asset.id, "film.mp4");
  for (const stream of ["0:v:0", "0:a:0"]) {
    const hash = async (input) =>
      (
        await run(
          ffmpeg,
          [
            "-v",
            "error",
            "-i",
            input,
            "-map",
            stream,
            "-c",
            "copy",
            "-f",
            "hash",
            "-hash",
            "sha256",
            "-",
          ],
          { windowsHide: true },
        )
      ).stdout;
    assert.equal(
      await hash(output),
      await hash(file),
      "O fluxo original deve permanecer idêntico",
    );
  }
  assert.equal((await fetch(origin + asset.poster)).status, 200);
  const clip = await fetch(origin + asset.src, {
    headers: { Range: "bytes=0-15" },
  });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get("content-type"), "video/mp4");
  const gallery = await (await api("admin/gallery")).json();
  assert.equal(gallery.videos.find((v) => v.id === asset.id).visible, false);
  gallery.videos.find((v) => v.id === asset.id).visible = true;
  assert.equal(
    (
      await api("admin/gallery", {
        method: "PUT",
        body: JSON.stringify(gallery),
      })
    ).status,
    200,
  );
  assert.ok(
    (await (await api("gallery")).json()).videos.some((v) => v.id === asset.id),
  );
});

test("WebM mantém o codec e é servido com MIME correto, incluindo Range", async () => {
  const file = path.join(root, "fixture.webm");
  const ffmpeg = env.FFMPEG_PATH || "ffmpeg";
  await run(
    ffmpeg,
    [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=olive:s=96x64:r=24:d=0.4",
      "-c:v",
      "libvpx-vp9",
      "-y",
      file,
    ],
    { windowsHide: true },
  );
  const response = await send(
    form(await readFile(file), {
      name: "filme.webm",
      type: "video/webm",
      title: "Um novo olhar",
    }),
  );
  assert.equal(response.status, 201, await response.clone().text());
  const asset = (await response.json()).asset;
  assert.equal(asset.codec, "vp9");
  assert.equal(asset.mimeType, "video/webm");
  const clip = await fetch(origin + asset.src, {
    headers: { Range: "bytes=0-15" },
  });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get("content-type"), "video/webm");
});
