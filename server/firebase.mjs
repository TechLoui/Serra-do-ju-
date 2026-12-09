import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

export const defaultContent = Object.freeze({
  title: "A vista é infinita. O tempo é seu.",
  description:
    "Natureza, aconchego e dias sem pressa. Encontre sua pausa na Serra do Juá.",
  revision: 0,
});
export function firebaseServices(env = process.env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) return null;
  const credential = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (credential.project_id !== (env.FIREBASE_PROJECT_ID || "serra-do-jua"))
    throw new Error("FIREBASE_PROJECT_MISMATCH");
  const app =
    getApps().find((a) => a.name === "serra") ||
    initializeApp({ credential: cert(credential) }, "serra");
  const auth = getAuth(app),
    db = getFirestore(app);
  const roleFor = (claims) => {
    const role = claims.serraRole;
    if (["admin", "operator", "finance", "editor"].includes(role)) return role;
    const allowedUids = (env.ADMIN_UIDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowedUids.includes(claims.uid)) return "admin";
    const allowed = (env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return claims.email_verified &&
      allowed.includes(claims.email?.toLowerCase())
      ? "admin"
      : null;
  };
  return {
    async login(idToken) {
      const claims = await auth.verifyIdToken(idToken, true);
      if (Date.now() / 1000 - claims.auth_time > 300 || !roleFor(claims))
        throw new Error("FORBIDDEN");
      return auth.createSessionCookie(idToken, {
        expiresIn: 8 * 60 * 60 * 1000,
      });
    },
    async session(cookie) {
      const claims = await auth.verifySessionCookie(cookie, true);
      // Reconsulta o cadastro: desativação e mudanças de perfil valem nesta requisição.
      const user = await auth.getUser(claims.uid);
      if (user.disabled) throw new Error("UNAUTHORIZED");
      const role = roleFor({
        ...user.customClaims,
        uid: user.uid,
        email: user.email,
        email_verified: user.emailVerified,
      });
      if (!role) throw new Error("FORBIDDEN");
      return { uid: user.uid, email: user.email, role };
    },
    async content() {
      const snap = await db.doc("site/content").get();
      return snap.exists ? snap.data() : defaultContent;
    },
    async saveContent(value, user) {
      return db.runTransaction(async (tx) => {
        const ref = db.doc("site/content"),
          snap = await tx.get(ref),
          old = snap.exists ? snap.data() : defaultContent;
        if (value.revision !== old.revision)
          throw new Error("REVISION_CONFLICT");
        const next = {
          title: value.title,
          description: value.description,
          revision: old.revision + 1,
        };
        tx.set(ref, {
          ...next,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: user.uid,
        });
        tx.create(db.collection("audit").doc(), {
          action: "content.update",
          actor: user.uid,
          before: old,
          after: next,
          createdAt: FieldValue.serverTimestamp(),
        });
        return next;
      });
    },
    async list(collection) {
      const snap = await db
        .collection(collection)
        .orderBy("createdAt", "desc")
        .limit(100)
        .get();
      return snap.docs.map((d) => {
        const value = d.data(),
          record = { id: d.id };
        for (const key of [
          "arrival",
          "departure",
          "method",
          "state",
          "amountCents",
          "category",
          "source",
          "createdAt",
        ])
          if (value[key] !== undefined) record[key] = value[key];
        return record;
      });
    },
  };
}
