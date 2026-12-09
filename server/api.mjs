import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { defaultContent } from "./firebase.mjs";

export const firebaseWebConfig = {
  apiKey: "AIzaSyBlsAxiQXC8Pfjc56oYGtk3haLlC8sxOvo",
  authDomain: "serra-do-jua.firebaseapp.com",
  projectId: "serra-do-jua",
  appId: "1:816394471313:web:c73772f700f88fdc8cbc30",
};
const permissions = {
  admin: [
    "overview",
    "bookings",
    "payments",
    "content",
    "marketing",
    "integrations",
  ],
  operator: ["overview", "bookings", "integrations"],
  finance: ["overview", "payments", "integrations"],
  editor: ["content", "integrations"],
};
const same = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fail = (status, code) => Object.assign(new Error(code), { status });
async function body(req) {
  let data = "",
    size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16000) throw fail(413, "PAYLOAD_TOO_LARGE");
    data += chunk;
  }
  try {
    const result = JSON.parse(data);
    if (!result || Array.isArray(result) || typeof result !== "object") throw 0;
    return result;
  } catch {
    throw fail(400, "INVALID_JSON");
  }
}
export function createApi({ services = null, env = process.env } = {}) {
  const csrfKey = randomBytes(32),
    attempts = new Map();
  const csrf = (cookie) =>
    createHmac("sha256", csrfKey).update(cookie).digest("hex");
  const secure = env.NODE_ENV === "production";
  const cookieName = secure ? "__Host-sj_session" : "sj_session";
  const cookieHeader = (value, age) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? "; Secure" : ""}`;
  function checkOrigin(req) {
    const allowed =
      env.APP_ORIGIN || (!secure ? `http://${req.headers.host}` : null);
    if (!allowed || req.headers.origin !== allowed)
      throw fail(403, "INVALID_ORIGIN");
  }
  function rateLimit(req) {
    // Não confia no X-Forwarded-For enviado pelo visitante.
    const key = req.socket.remoteAddress,
      now = Date.now(),
      old = attempts.get(key);
    for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
    const current =
      old && old.until > now ? old : { count: 0, until: now + 60000 };
    if (++current.count > 15) throw fail(429, "TOO_MANY_ATTEMPTS");
    attempts.set(key, current);
  }
  return async (req, res, pathname, json) => {
    try {
      if (pathname === "/api/config" && req.method === "GET")
        return json(req, res, 200, {
          firebase: firebaseWebConfig,
          authenticationReady: !!services,
        });
      if (pathname === "/api/site-content" && req.method === "GET") {
        const c = services ? await services.content() : defaultContent;
        return json(req, res, 200, {
          title: c.title,
          description: c.description,
          revision: c.revision,
        });
      }
      if (pathname === "/api/auth/session" && req.method === "POST") {
        checkOrigin(req);
        rateLimit(req);
        if (!services) throw fail(503, "FIREBASE_NOT_CONFIGURED");
        const { idToken } = await body(req);
        if (typeof idToken !== "string" || idToken.length > 12000)
          throw fail(400, "INVALID_TOKEN");
        let cookie;
        try {
          cookie = await services.login(idToken);
        } catch {
          throw fail(401, "ACCESS_DENIED");
        }
        return json(
          req,
          res,
          200,
          { ok: true },
          { "Set-Cookie": cookieHeader(cookie, 28800) },
        );
      }
      if (pathname === "/api/auth/logout" && req.method === "POST") {
        checkOrigin(req);
        return json(
          req,
          res,
          200,
          { ok: true },
          { "Set-Cookie": cookieHeader("", 0) },
        );
      }
      if (
        pathname === "/api/auth/session" ||
        pathname.startsWith("/api/admin/")
      ) {
        const raw = (req.headers.cookie || "")
          .split(";")
          .map((c) => c.trim())
          .find((c) => c.startsWith(cookieName + "="));
        const cookie = raw?.slice(cookieName.length + 1);
        if (!cookie) throw fail(401, "AUTH_REQUIRED");
        if (!services) throw fail(503, "FIREBASE_NOT_CONFIGURED");
        let user;
        try {
          user = await services.session(cookie);
        } catch {
          throw fail(401, "SESSION_EXPIRED");
        }
        if (pathname === "/api/auth/session" && req.method === "GET")
          return json(req, res, 200, {
            user,
            permissions: permissions[user.role] || [],
            csrf: csrf(cookie),
          });
        const section = pathname.split("/")[3];
        if (!permissions[user.role]?.includes(section))
          throw fail(403, "FORBIDDEN");
        if (!["GET", "HEAD"].includes(req.method)) {
          checkOrigin(req);
          if (!same(req.headers["x-csrf-token"], csrf(cookie)))
            throw fail(403, "INVALID_CSRF");
        }
        if (section === "content") {
          if (req.method === "GET")
            return json(req, res, 200, await services.content());
          if (req.method === "PUT") {
            const c = await body(req);
            if (
              typeof c.title !== "string" ||
              !c.title.trim() ||
              c.title.length > 110 ||
              typeof c.description !== "string" ||
              !c.description.trim() ||
              c.description.length > 220 ||
              !Number.isInteger(c.revision)
            )
              throw fail(400, "INVALID_CONTENT");
            try {
              return json(
                req,
                res,
                200,
                await services.saveContent(
                  {
                    ...c,
                    title: c.title.trim(),
                    description: c.description.trim(),
                  },
                  user,
                ),
              );
            } catch (e) {
              if (e.message === "REVISION_CONFLICT") throw fail(409, e.message);
              throw e;
            }
          }
        }
        if (["bookings", "payments"].includes(section) && req.method === "GET")
          return json(req, res, 200, {
            records: await services.list(section),
            limit: 100,
          });
        if (section === "integrations" && req.method === "GET")
          return json(req, res, 200, {
            items: [
              {
                id: "firebase",
                name: "Firebase",
                state: "configured",
                detail:
                  "Autenticação e Firestore configurados. Acesso pelo servidor.",
              },
              {
                id: "artax",
                name: "Artax",
                state: "pending",
                detail:
                  "Aguardando documentação, credenciais e mapeamento das UHs.",
              },
              {
                id: "cielo",
                name: "Cielo E-commerce",
                state:
                  env.CIELO_MERCHANT_ID && env.CIELO_MERCHANT_KEY
                    ? "configured"
                    : "pending",
                detail:
                  "Cobranças bloqueadas até homologação do checkout, Pix e tokenização.",
              },
              {
                id: "meta",
                name: "Meta Ads e Pixel",
                state: "pending",
                detail:
                  "Aguardando Pixel ID e acesso à API Insights. Nenhuma tag ativa.",
              },
              {
                id: "google",
                name: "Google Ads e GA4",
                state: "pending",
                detail:
                  "Aguardando propriedade, conta de anúncios e autorização das APIs.",
              },
            ],
          });
        if (section === "marketing" && req.method === "GET")
          return json(req, res, 200, { connected: false, records: [] });
        throw fail(405, "METHOD_NOT_ALLOWED");
      }
      if (pathname.startsWith("/api/checkout"))
        return json(req, res, 503, {
          error: "BOOKING_NOT_ENABLED",
          message:
            "Consulte disponibilidade com nossa equipe enquanto preparamos as reservas online.",
        });
      return json(req, res, 501, { error: "NOT_IMPLEMENTED" });
    } catch (e) {
      return json(req, res, e.status || 503, {
        error: e.status ? e.message : "SERVICE_UNAVAILABLE",
      });
    }
  };
}
