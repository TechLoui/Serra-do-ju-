import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.mjs";
import { firebaseServices } from "./firebase.mjs";
import { createMediaStore } from "./media.mjs";
import { createCieloClient } from "./cielo-client.mjs";
import { createCieloWorker } from "./cielo-notifications.mjs";

const defaultRoot = fileURLToPath(new URL("../public/", import.meta.url));
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const headers = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self'; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};

function send(
  req,
  res,
  status,
  body,
  contentType = "application/json; charset=utf-8",
  extra = {},
) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, {
    ...headers,
    "Content-Type": contentType,
    "Content-Length": data.length,
    "Cache-Control": "no-store",
    ...extra,
  });
  res.end(req.method === "HEAD" ? undefined : data);
}

function json(req, res, status, value, extra) {
  send(req, res, status, JSON.stringify(value), undefined, extra);
}

function isInside(root, target) {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  );
}

/** Site, autenticação administrativa e APIs protegidas. Cobranças ainda bloqueadas. */
export async function createApp({
  publicRoot = defaultRoot,
  services = firebaseServices(),
  env = process.env,
  mediaStore = createMediaStore(env),
  artaxClient,
} = {}) {
  const root = await realpath(publicRoot);
  if (env.MEDIA_STORAGE_PATH) await mediaStore.info();
  const api = createApi({ services, env, mediaStore, artaxClient });
  const server = http.createServer(async (req, res) => {
    try {
      let pathname;
      try {
        pathname = decodeURIComponent(
          new URL(req.url, "http://localhost").pathname,
        );
      } catch {
        json(req, res, 400, { error: "INVALID_PATH" });
        return;
      }

      if (pathname === "/api" || pathname.startsWith("/api/")) {
        await api(req, res, pathname, json);
        return;
      }
      if (pathname.startsWith("/media/")) {
        if (!(await mediaStore.serve(req, res, pathname, headers)))
          json(req, res, 404, { error: "NOT_FOUND" });
        return;
      }

      if (!["GET", "HEAD"].includes(req.method)) {
        json(
          req,
          res,
          405,
          { error: "METHOD_NOT_ALLOWED" },
          { Allow: "GET, HEAD" },
        );
        return;
      }

      if (pathname === "/health") {
        json(req, res, 200, {
          status: "ok",
          service: "serra-do-jua",
          mode: "demo",
        });
        return;
      }

      // Impede arquivos ocultos, caminhos Windows e bytes nulos em URLs públicas.
      if (
        pathname.includes("\\") ||
        pathname.includes("\0") ||
        pathname.split("/").some((part) => part.startsWith("."))
      ) {
        json(req, res, 403, { error: "FORBIDDEN" });
        return;
      }

      if (pathname === "/contato" || pathname === "/contato/")
        return send(req, res, 301, "", "text/plain; charset=utf-8", {
          Location: "/#contato",
        });
      const pageRoutes = [
        "/galeria",
        "/a-pousada",
        "/acomodacoes",
        "/experiencias",
        "/bistro",
        "/politicas",
      ];
      const fileRoute =
        pathname === "/admin" || pathname === "/login"
          ? "/admin.html"
          : pageRoutes.includes(pathname)
            ? "/index.html"
            : pathname;
      const candidate = path.resolve(
        root,
        `.${fileRoute === "/" ? "/index.html" : fileRoute}`,
      );
      if (!isInside(root, candidate)) {
        json(req, res, 403, { error: "FORBIDDEN" });
        return;
      }
      let resolved;
      try {
        resolved = await realpath(candidate);
        if (!isInside(root, resolved) || !(await stat(resolved)).isFile()) {
          json(req, res, 403, { error: "FORBIDDEN" });
          return;
        }
      } catch (error) {
        if (["ENOENT", "ENOTDIR"].includes(error.code)) {
          json(req, res, 404, { error: "NOT_FOUND" });
          return;
        }
        throw error;
      }
      const type =
        mimeTypes[path.extname(resolved).toLowerCase()] ||
        "application/octet-stream";
      if (["video/mp4", "video/webm"].includes(type)) {
        const { size } = await stat(resolved);
        const match =
          req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        const start = !req.headers.range
          ? 0
          : match
            ? match[1]
              ? Number(match[1])
              : Math.max(0, size - Number(match[2]))
            : NaN;
        const end = !req.headers.range
          ? size - 1
          : match
            ? match[1] && match[2]
              ? Math.min(Number(match[2]), size - 1)
              : size - 1
            : NaN;
        if (
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start > end ||
          start >= size
        )
          return send(req, res, 416, "", type, {
            "Content-Range": `bytes */${size}`,
          });
        res.writeHead(req.headers.range ? 206 : 200, {
          ...headers,
          "Content-Type": type,
          "Content-Length": end - start + 1,
          "Cache-Control": /^\/assets\/hero\/[a-z]+-v\d+\.mp4$/.test(pathname)
            ? "public, max-age=31536000, immutable"
            : "no-cache",
          "Accept-Ranges": "bytes",
          ...(req.headers.range
            ? { "Content-Range": `bytes ${start}-${end}/${size}` }
            : {}),
        });
        if (req.method === "HEAD") res.end();
        else {
          const stream = createReadStream(resolved, { start, end });
          stream.on("error", () => res.destroy());
          res.on("close", () => stream.destroy());
          stream.pipe(res);
        }
        return;
      }
      let content = await readFile(resolved);
      if (path.basename(resolved) === "index.html") {
        const isHome = pathname === "/" || pathname === "/index.html";
        let videoEnabled = isHome && req.headers["save-data"] !== "on";
        if (videoEnabled && services?.readSection) {
          try {
            videoEnabled =
              (await services.readSection("content")).heroVideoEnabled !==
              false;
          } catch {
            videoEnabled = false;
          }
        }
        content = Buffer.from(
          content
            .toString("utf8")
            .replace(
              'data-initial-hero="/assets/hero/natureza-v1.mp4"',
              videoEnabled
                ? 'src="/assets/hero/natureza-v1.mp4" autoplay data-hero-enabled="true"'
                : 'data-hero-enabled="false"',
            ),
        );
      }
      send(req, res, 200, content, type, {
        "Cache-Control": "no-cache",
        ...(type === "video/mp4" ? { "Accept-Ranges": "bytes" } : {}),
      });
    } catch {
      // Não inclui caminhos internos, payloads ou dados de visitantes nos logs.
      console.error("Falha ao servir uma requisição.");
      if (!res.headersSent) json(req, res, 500, { error: "INTERNAL_ERROR" });
      else res.destroy();
    }
  });
  if (services?.notifications && services?.paymentStore) {
    const run = createCieloWorker({
      notifications: services.notifications,
      payments: services.paymentStore,
      client: createCieloClient({ env }),
    });
    let timer;
    const tick = () =>
      run().catch(() =>
        console.error("Conciliação Cielo aguarda nova tentativa."),
      );
    server.once("listening", () => {
      tick();
      timer = setInterval(tick, 15000);
      timer.unref();
    });
    server.once("close", () => clearInterval(timer));
  }
  return server;
}
