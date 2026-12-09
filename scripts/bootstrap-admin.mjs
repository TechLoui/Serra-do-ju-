// Uso autorizado pelo responsável. Senha somente por stdin, sem eco ou arquivo.
import { readFile } from "node:fs/promises";
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
const [credentialPath, email] = process.argv.slice(2);
if (!credentialPath || !email)
  throw new Error(
    "Uso: node scripts/bootstrap-admin.mjs <credencial.json> <email>",
  );
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdin.resume();
console.log("Pronto para receber a senha por stdin (entrada oculta).");
const password = await new Promise((resolve) => {
  let value = "";
  const onData = (chunk) => {
    for (const c of chunk) {
      if (c === "\u0003") process.exit(130);
      if (c === "\r" || c === "\n") {
        process.stdin.off("data", onData);
        process.stdin.pause();
        if (process.stdin.isTTY) process.stdin.setRawMode(false);
        resolve(value);
        return;
      }
      if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
      else value += c;
    }
  };
  process.stdin.on("data", onData);
});
try {
  const credential = JSON.parse(await readFile(credentialPath, "utf8"));
  if (credential.project_id !== "serra-do-jua")
    throw Object.assign(new Error(), { code: "PROJECT_MISMATCH" });
  const auth = getAuth(
    initializeApp({ credential: cert(credential) }, "bootstrap-serra"),
  );
  let user,
    created = false;
  try {
    user = await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
  }
  if (!user) {
    user = await auth.createUser({
      email,
      password,
      displayName: "Administração Serra do Juá",
    });
    created = true;
  }
  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    serraRole: "admin",
  });
  console.log(JSON.stringify({ administrator: email, created, role: "admin" }));
  const origin = "https://serra-do-ju-production.up.railway.app";
  let config;
  for (let i = 0; i < 30; i++) {
    const r = await fetch(origin + "/api/config");
    config = await r.json();
    if (config.authenticationReady) break;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  if (!config.authenticationReady)
    throw Object.assign(new Error(), { code: "SERVER_ACTIVATION_PENDING" });
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" +
      encodeURIComponent(config.firebase.apiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const login = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(), {
      code: login.error?.message || "AUTH_FAILED",
    });
  const session = await fetch(origin + "/api/auth/session", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: login.idToken }),
  });
  if (!session.ok)
    throw Object.assign(new Error(), {
      code: "SESSION_FAILED_" + session.status,
    });
  const cookie = session.headers.get("set-cookie")?.split(";")[0];
  const [identity, overview, catalog] = await Promise.all(
    ["auth/session", "admin/overview", "admin/gallery/catalog"].map(
      async (path) => {
        const r = await fetch(origin + "/api/" + path, {
          headers: { Cookie: cookie },
        });
        if (!r.ok)
          throw Object.assign(new Error(), {
            code: "PRIVATE_API_FAILED_" + r.status,
          });
        return r.json();
      },
    ),
  );
  console.log(
    JSON.stringify({
      loginValidated: true,
      role: identity.user.role,
      bookings: overview.bookings.length,
      payments: overview.payments.length,
      uploadReady: catalog.uploads.ready,
      mediaCount: catalog.photos.length + catalog.videos.length,
    }),
  );
  if (process.argv.includes("--initialize-gallery")) {
    const gallery = await (
      await fetch(origin + "/api/admin/gallery", {
        headers: { Cookie: cookie },
      })
    ).json();
    if (gallery.revision === 0) {
      const saved = await fetch(origin + "/api/admin/gallery", {
        method: "PUT",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "Content-Type": "application/json",
          "X-CSRF-Token": identity.csrf,
        },
        body: JSON.stringify(gallery),
      });
      if (!saved.ok)
        throw Object.assign(new Error(), {
          code: "GALLERY_INIT_FAILED_" + saved.status,
        });
      console.log(
        JSON.stringify({
          initialGalleryPublished: true,
          revision: (await saved.json()).revision,
        }),
      );
    }
  }
  await fetch(origin + "/api/auth/logout", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
} catch (e) {
  console.error("Falha na ativação:", e.code || "BOOTSTRAP_FAILED");
  process.exitCode = 1;
}
