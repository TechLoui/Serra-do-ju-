import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { createPaymentStore } from "./payment-store.mjs";
import { createNotificationStore } from "./cielo-notifications.mjs";
import { createAssistantStore } from "./assistant-store.mjs";
import {createCheckoutTestStore} from "./checkout-test.mjs";
import {createPiriaTicketStore} from './piria-checkout.mjs';
import {createContinuationStore} from './booking-continuation.mjs';
import {createRealBookingStore} from './real-booking.mjs';
import {createChatBookingStore} from './chat-booking.mjs';
import { createCustomerStore } from "./customers.mjs";
import { createArtaxWriteStore } from "./artax-admin.mjs";
import {
  defaultContent,
  mergeSection,
  sectionLabels,
  safeRecord,
  validateSection,
} from "./cms.mjs";
export { defaultContent } from "./cms.mjs";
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
  let assetCache,
    assetTime = 0;
  const mediaAssets = () => {
    if (!assetCache || Date.now() - assetTime > 3600000) {
      assetTime = Date.now();
      assetCache = db
        .collection("media")
        .limit(501)
        .get()
        .then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id })))
        .catch((e) => {
          assetCache = null;
          throw e;
        });
    }
    return assetCache;
  };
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
  const readSection = async (section) => {
    const snap = await db.doc("site/" + section).get();
    return mergeSection(
      section,
      snap.exists ? snap.data() : null,
      await mediaAssets(),
    );
  };
  const saveSection = async (section, value, user, meta = {}) =>
    mediaAssets().then((assets) =>
      db.runTransaction(async (tx) => {
        const ref = db.doc("site/" + section),
          snap = await tx.get(ref),
          old = mergeSection(section, snap.exists ? snap.data() : null, assets);
        if (value.revision !== old.revision)
          throw new Error("REVISION_CONFLICT");
        const clean = validateSection(section, value, assets),
          next = { ...clean, revision: old.revision + 1 };
        tx.set(ref, {
          ...next,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: user.uid,
        });
        tx.create(db.collection("audit").doc(), {
          section,
          action: section + "." + (meta.action || "update"),
          actor: user.uid,
          actorEmail: user.email || "",
          before: validateSection(section, old, assets),
          after: next,
          revision: next.revision,
          summary: sectionLabels[section],
          ...(meta.source ? { source: meta.source } : {}),
          createdAt: FieldValue.serverTimestamp(),
        });
        return next;
      }),
    );
  const auditDetail = async (id) => {
    const snap = await db.doc("audit/" + id).get();
    if (!snap.exists) return null;
    const a = snap.data();
    return {
      id: snap.id,
      ...a,
      section: a.section || a.action?.split(".")[0],
      createdAt: a.createdAt?.toDate?.().toISOString() || null,
    };
  };
  return {
    customers: createCustomerStore(db),
    artaxWrites: createArtaxWriteStore(db),
    assistantStore: createAssistantStore({ db }),
    continuationStore: createContinuationStore(db),
    realBookingStore: createRealBookingStore(db),
    chatBookingStore:createChatBookingStore(db),
    checkoutTestStore:createCheckoutTestStore({db}),
    piriaCheckoutStore:createCheckoutTestStore({db}),
    piriaTicketStore:createPiriaTicketStore(db),
    paymentStore: createPaymentStore(db),
    notifications: createNotificationStore(db),
    async integrationCheck(id) {
      if (!["cielo", "artax"].includes(id))
        throw new Error("INVALID_INTEGRATION");
      return (await db.doc("integrationChecks/" + id).get()).data() || null;
    },
    async saveIntegrationCheck(id, report) {
      if (!["cielo", "artax"].includes(id))
        throw new Error("INVALID_INTEGRATION");
      await db.doc("integrationChecks/" + id).set(report);
    },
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
    content: () => readSection("content"),
    saveContent: (value, user) => saveSection("content", value, user),
    readSection,
    mediaAssets,
    async addMedia(record, user) {
      const batch = db.batch();
      batch.create(db.doc("media/" + record.id), record);
      batch.create(db.collection("audit").doc(), {
        section: "gallery",
        action: "gallery.upload",
        actor: user.uid,
        actorEmail: user.email || "",
        summary: "Upload de " + (record.kind === "photo" ? "foto" : "vídeo"),
        assetId: record.id,
        assetTitle: record.title,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      assetCache = null;
    },
    saveSection,
    auditDetail,
    async audit(allowed) {
      const snap = await db
        .collection("audit")
        .orderBy("createdAt", "desc")
        .limit(100)
        .get();
      return snap.docs
        .map((d) => {
          const a = d.data();
          return {
            id: d.id,
            section: a.section || a.action?.split(".")[0],
            action: a.action,
            actor: a.actor,
            actorEmail: a.actorEmail || "",
            revision: a.revision || a.after?.revision || 0,
            summary: a.summary || sectionLabels[a.action?.split(".")[0]],
            createdAt: a.createdAt?.toDate?.().toISOString() || null,
          };
        })
        .filter((a) => allowed.includes(a.section))
        .slice(0, 50);
    },
    async record(collection, id) {
      const snap = await db.collection(collection).doc(id).get();
      return snap.exists ? safeRecord({ ...snap.data(), id: snap.id }) : null;
    },
    async list(collection) {
      const snap = await db
        .collection(collection)
        .orderBy("createdAt", "desc")
        .limit(100)
        .get();
      return snap.docs.map((d) => safeRecord({ ...d.data(), id: d.id }));
    },
  };
}
