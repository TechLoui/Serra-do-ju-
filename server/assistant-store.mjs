import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  emptyDraft,
  patchDraft,
  hasPaymentSecret,
  assistantFailure as fail,
} from "./assistant-domain.mjs";
import {timingDefaults,validTiming} from './assistant-timing.mjs';
const hash = (value) => createHash("sha256").update(value).digest("hex");
const equal = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const lifetime = 7 * 86400000;
const validId = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
export const defaultAssistantConfig = () => ({
  revision: 0,
  siteEnabled: true,
  whatsappEnabled: false,
  whatsappDailyLimit: 20,
  ...timingDefaults,
  greeting:'Oi! Sou a IA Juá, assistente virtual da Serra do Juá. Podemos planejar sua estadia juntos. Conte os dias e quem vem com você.',
  useEmojis:true,
  responseLength:'concise',
  tone: "Receba com acolhimento e clareza. Faça uma pergunta por vez, sem insistência.",
  knowledgeNotes:"A Serra do Juá é uma hospedagem de campo em Pirenópolis, Goiás, com acolhimento familiar desde 2015 e doze acomodações. Estrutura apresentada no site: piscina com vista para a serra, varandas e redes, sala de sinuca e natureza. A sala de massagem oferece experiências mediante consulta à equipe, sem preço ou horário presumido. O Forno & Serra é o bistrô da pousada; cardápio, horários e condições para visitantes devem ser consultados com a equipe. Experiências de Boas-Vindas, Quarto Romântico e Quarto Celebração dependem de detalhes, valores e disponibilidade confirmados pela equipe. A galeria oficial permite conhecer fotos e filmes dos ambientes. As informações e dúvidas frequentes publicadas no painel prevalecem sobre esta descrição geral.",
  updatedAt: null,
});
export function createAssistantStore({ db, now = Date.now }) {
  const ref = (collection, id) => db.doc(collection + "/" + id);
  const alive = (s) => {
    if (!s || s.expiresAt <= now())
      throw fail("ASSISTANT_SESSION_EXPIRED", 410);
    return s;
  };
  const load = async (id) => {
    if (!validId(id)) throw fail("ASSISTANT_SESSION_EXPIRED", 410);
    return alive((await ref("assistantSessions", id).get()).data());
  };
  async function create({ accessHash, channel = null, owner = null } = {}) {
    const settings=await config();
    const id = randomUUID(),
      at = now();
    const value = {
      id,
      revision: 0,
      draft: emptyDraft(),
      messages: [
        {
          id: randomUUID(),
          role: "assistant",
          text: settings.greeting,
          at: new Date(at).toISOString(),
          channel: channel ? "whatsapp" : "site",
        },
      ],
      mode: "auto",
      handoffRequested: false,
      accessHashes: accessHash ? [accessHash] : [],
      owner,
      channel,
      processed: [],
      pending: null,
      createdAt: at,
      updatedAt: at,
      expiresAt: at + lifetime,
      deleteAt: new Date(at + lifetime),
    };
    await ref("assistantSessions", id).create(value);
    return value;
  }
  async function config() {
    return {
      ...defaultAssistantConfig(),
      ...((await ref("assistantSettings", "current").get()).data() || {}),
    };
  }
  const store = {
    get: load,
    config,
    async saveConfig(patch, revision, user) {
      if (
        !patch ||
        Object.keys(patch).some(
          (k) => !["siteEnabled", "whatsappEnabled", "whatsappDailyLimit", "tone","knowledgeNotes","greeting","useEmojis","responseLength",...Object.keys(timingDefaults)].includes(k),
        ) ||
        ["siteEnabled", "whatsappEnabled","useEmojis"].some(
          (k) => k in patch && typeof patch[k] !== "boolean",
        ) ||
        ('whatsappDailyLimit'in patch&&(!Number.isSafeInteger(patch.whatsappDailyLimit)||patch.whatsappDailyLimit<1||patch.whatsappDailyLimit>100)) ||
        ('greeting' in patch&&(typeof patch.greeting!=='string'||!patch.greeting.trim()||patch.greeting.length>600||hasPaymentSecret(patch.greeting))) ||
        ('responseLength' in patch&&!['concise','balanced','detailed'].includes(patch.responseLength)) ||
        ("knowledgeNotes" in patch&&(typeof patch.knowledgeNotes!=="string"||patch.knowledgeNotes.length>6000||hasPaymentSecret(patch.knowledgeNotes))) ||
        ("tone" in patch &&
          (typeof patch.tone !== "string" ||
            patch.tone.length > 1200 ||
            hasPaymentSecret(patch.tone)))
      )
        throw fail("ASSISTANT_INVALID_CONFIG");
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSettings", "current"),
          current = {
            ...defaultAssistantConfig(),
            ...((await tx.get(r)).data() || {}),
          };
        if (current.revision !== revision) throw fail("REVISION_CONFLICT", 409);
        if(!validTiming({...current,...patch}))throw fail('ASSISTANT_INVALID_CONFIG');
        const next = {
          ...current,
          ...patch,
          revision: revision + 1,
          updatedAt: new Date(now()).toISOString(),
          updatedBy: user.uid,
        };
        tx.set(r, next);
        return next;
      });
    },
    async webSession(cookie) {
      if (cookie) {
        try {
          return { session: await store.authorize(cookie), cookie };
        } catch {}
      }
      const secret = randomBytes(32).toString("base64url");
      const session = await create({ accessHash: hash(secret) });
      return { session, cookie: session.id + "." + secret };
    },
    async authorize(cookie) {
      if (
        typeof cookie !== "string" ||
        !/^([a-f0-9-]{36})\.([\w-]{43})$/.test(cookie)
      )
        throw fail("ASSISTANT_AUTH_REQUIRED", 401);
      const [id, secret] = cookie.split("."),
        session = await load(id),
        proof = hash(secret);
      if (!session.accessHashes.some((h) => equal(h, proof)))
        throw fail("ASSISTANT_AUTH_REQUIRED", 401);
      return session;
    },
    async simulation(owner) {
      return create({ owner });
    },
    async removeSimulation(id, owner) {
      const value = await load(id);
      if (!owner || value.owner !== owner) throw fail("FORBIDDEN", 403);
      await ref("assistantSessions", id).delete();
    },
    async patch(id, patch, revision) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", id),
          s = alive((await tx.get(r)).data());
        if (s.pending?.until > now()) throw fail("ASSISTANT_BUSY", 409);
        if (s.revision !== revision) throw fail("REVISION_CONFLICT", 409);
        s.draft = patchDraft(s.draft, patch);
        s.revision++;
        s.updatedAt = now();
        tx.set(r, s);
        return s;
      });
    },
    async begin(id, { text, channel, requestId }) {
      if (typeof requestId !== "string" || !/^[\w-]{16,100}$/.test(requestId))
        throw fail("ASSISTANT_INVALID_REQUEST");
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", id),
          s = alive((await tx.get(r)).data());
        if (s.processed.includes(requestId))
          return { session: s, duplicate: true };
        if (s.pending?.until > now()) throw fail("ASSISTANT_BUSY", 409);
        if (s.messages.length >= 100)
          throw fail("ASSISTANT_CONVERSATION_LIMIT", 429);
        const owner = randomUUID();
        if (!s.messages.some((m) => m.id === requestId))
          s.messages.push({
            id: requestId,
            role: "user",
            text,
            channel,
            at: new Date(now()).toISOString(),
          });
        s.pending = { id: requestId, owner, until: now() + 180000, channel };
        s.updatedAt = now();
        s.revision++;
        tx.set(r, s);
        return { session: s, lease: owner, paused: s.mode !== "auto" };
      });
    },
    async finish(id, lease, { draft, text, attachment, handoffRequested = false }) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", id),
          s = alive((await tx.get(r)).data());
        if (!s.pending || s.pending.owner !== lease || s.pending.until <= now())
          throw fail("ASSISTANT_LEASE_EXPIRED", 409);
        const pending = s.pending;
        // Pausa humana/bloqueio prevalecem sobre uma resposta de IA iniciada antes da intervenção.
        if (s.mode === "auto") {
          s.draft = patchDraft(s.draft, draft);
          if (text)
            s.messages.push({
              id: randomUUID(),
              role: "assistant",
              text,
              ...(attachment?{attachment}:{}),
              replyTo: pending.id,
              channel: pending.channel,
              at: new Date(now()).toISOString(),
            });
          if (handoffRequested) {
            s.handoffRequested = true;
            s.handoffReplyId = pending.id;
            s.mode = "human";
          }
        }
        s.processed = [...s.processed, pending.id].slice(-60);
        s.pending = null;
        s.revision++;
        s.updatedAt = now();
        tx.set(r, s);
        return s;
      });
    },
    async release(id, lease) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", id),
          s = (await tx.get(r)).data();
        if (s?.pending?.owner === lease) {
          s.pending = null;
          tx.set(r, s);
        }
      });
    },
    async setMode(id, mode) {
      if (!["auto", "human", "blocked"].includes(mode))
        throw fail("ASSISTANT_INVALID_MODE");
      return db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", id),
          s = alive((await tx.get(r)).data());
        s.mode = mode;
        s.handoffRequested = mode === "human";
        s.handoffReplyId = null;
        s.revision++;
        s.updatedAt = now();
        tx.set(r, s);
        return s;
      });
    },
    async list() {
      return (
        await db
          .collection("assistantSessions")
          .orderBy("updatedAt", "desc")
          .limit(50)
          .get()
      ).docs
        .map((d) => d.data())
        .filter((s) => s.expiresAt > now());
    },
    async forChannel(jid) {
      if (
        typeof jid !== "string" ||
        !/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(jid)
      )
        throw fail("ASSISTANT_INVALID_CHANNEL");
      const c = ref("assistantChannels", hash(jid));
      const found = (await c.get()).data();
      if (found) {
        try {
          return await load(found.sessionId);
        } catch {}
      }
      const session = await create({ channel: jid });
      await c.set({
        sessionId: session.id,
        deleteAt: new Date(session.expiresAt),
      });
      return session;
    },
    async forPiriaConversation(key,source='whatsapp'){
      if(!/^[a-f0-9]{64}$/.test(key)||!['whatsapp','simulation'].includes(source))throw fail('ASSISTANT_INVALID_CHANNEL');
      const r=ref('assistantPiriaChannels',hash(source+':'+key));
      const previous=(await r.get()).data();
      if(previous){try{return await load(previous.sessionId);}catch{}}
      const session=await create({channel:'piria:'+key,owner:source==='simulation'?'piria-preview':null});
      const chosen=await db.runTransaction(async tx=>{const value=(await tx.get(r)).data();if(value?.expiresAt>now())return value.sessionId;tx.set(r,{sessionId:session.id,expiresAt:session.expiresAt,deleteAt:new Date(session.expiresAt)});return session.id;});
      return load(chosen);
    },
    async link(id, direction) {
      await load(id);
      if (!["to-site", "to-whatsapp"].includes(direction))
        throw fail("ASSISTANT_INVALID_LINK");
      const token = randomBytes(24).toString("base64url");
      await ref("assistantLinks", hash(token)).create({
        sessionId: id,
        direction,
        expiresAt: now() + 15 * 60000,
        used: false,
        deleteAt: new Date(now() + lifetime),
      });
      return token;
    },
    async claimLink(token, { jid } = {}) {
      if (typeof token !== "string" || !/^[\w-]{32}$/.test(token))
        throw fail("ASSISTANT_LINK_EXPIRED", 410);
      const secret = randomBytes(32).toString("base64url");
      return db.runTransaction(async (tx) => {
        const r = ref("assistantLinks", hash(token)),
          link = (await tx.get(r)).data();
        if (
          !link ||
          link.used ||
          link.expiresAt <= now() ||
          link.direction !== (jid ? "to-whatsapp" : "to-site")
        )
          throw fail("ASSISTANT_LINK_EXPIRED", 410);
        const sref = ref("assistantSessions", link.sessionId),
          s = alive((await tx.get(sref)).data());
        if (jid) {
          if (!/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(jid))
            throw fail("ASSISTANT_INVALID_CHANNEL");
          s.channel = jid;
          tx.set(ref("assistantChannels", hash(jid)), {
            sessionId: s.id,
            deleteAt: new Date(s.expiresAt),
          });
        } else s.accessHashes = [...s.accessHashes, hash(secret)].slice(-4);
        link.used = true;
        s.revision++;
        s.updatedAt = now();
        tx.set(r, link);
        tx.set(sref, s);
        return { session: s, cookie: jid ? null : s.id + "." + secret };
      });
    },
    async budget(limit = 300) {
      const date = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
      }).format(new Date(now()));
      return db.runTransaction(async (tx) => {
        const r = ref("assistantUsage", date),
          value = (await tx.get(r)).data() || { count: 0 };
        if (value.count >= limit) throw fail("ASSISTANT_DAILY_LIMIT", 429);
        value.count++;
        value.deleteAt = new Date(now() + lifetime);
        tx.set(r, value);
      });
    },
    async enqueue({ jid, messageId, text, at, kind = "text" }) {
      const id = hash(jid + ":" + messageId),
        r = ref("assistantInbox", id);
      return db.runTransaction(async (tx) => {
        if ((await tx.get(r)).exists) return false;
        tx.create(r, {
          id,
          jid,
          messageId,
          text,
          at,
          kind,
          status: "queued",
          availableAt: now(),
          expiresAt: now() + lifetime,
          deleteAt: new Date(now() + lifetime),
        });
        return true;
      });
    },
    async jobs() {
      return (
        await db
          .collection("assistantInbox")
          .where("availableAt", "<=", now())
          .limit(15)
          .get()
      ).docs
        .map((d) => d.data())
        .filter(
          (j) =>
            j.availableAt !== null &&
            j.expiresAt > now() &&
            ["queued", "processing", "ready"].includes(j.status),
        );
    },
    async claimJob(id) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantInbox", id),
          j = (await tx.get(r)).data();
        if (
          !j ||
          j.expiresAt <= now() ||
          j.availableAt > now() ||
          !["queued", "processing", "ready"].includes(j.status)
        )
          return null;
        if (j.status !== "ready") {
          j.status = "processing";
          j.availableAt = now() + 180000;
          tx.set(r, j);
        }
        return j;
      });
    },
    async readyJob(id, reply, sessionId) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantInbox", id),
          j = (await tx.get(r)).data();
        if (!j || j.status !== "processing") return;
        j.reply = reply;
        j.sessionId = sessionId;
        j.status = reply ? "ready" : "ignored";
        j.availableAt = reply ? now() : Number.MAX_SAFE_INTEGER;
        tx.set(r, j);
      });
    },
    async deferJob(id) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantInbox", id),
          j = (await tx.get(r)).data();
        if (j?.status === "processing") {
          j.status = "queued";
          j.availableAt = now() + 2000;
          tx.set(r, j);
        }
      });
    },
    async claimDelivery(id) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantInbox", id),
          j = (await tx.get(r)).data();
        if (!j || j.status !== "ready") return null;
        const s = alive(
          (await tx.get(ref("assistantSessions", j.sessionId))).data(),
        );
        const settings = {
          ...defaultAssistantConfig(),
          ...((await tx.get(ref("assistantSettings", "current"))).data() || {}),
        };
        if (
          !settings.whatsappEnabled ||
          s.mode === "blocked" ||
          (s.mode === "human" && s.handoffReplyId !== j.id)
        ) {
          j.status = "ignored";
          j.availableAt = Number.MAX_SAFE_INTEGER;
          tx.set(r, j);
          return null;
        }
        j.status = "sending";
        j.availableAt = Number.MAX_SAFE_INTEGER;
        j.outboundId = "3EB0" + randomBytes(10).toString("hex").toUpperCase();
        tx.set(r, j);
        tx.set(ref("assistantSent", hash(j.jid + ":" + j.outboundId)), {
          sessionId: s.id,
          deleteAt: new Date(now() + lifetime),
        });
        return j;
      });
    },
    async deliveryResult(id, ok) {
      return db.runTransaction(async (tx) => {
        const r = ref("assistantInbox", id),
          j = (await tx.get(r)).data();
        if (j?.status === "sending") {
          j.status = ok ? "sent" : "uncertain";
          tx.set(r, j);
        }
      });
    },
    async recordHuman(jid, messageId, text) {
      if (
        (await ref("assistantSent", hash(jid + ":" + messageId)).get()).exists
      )
        return;
      const channel = (await ref("assistantChannels", hash(jid)).get()).data();
      if (!channel) return;
      await db.runTransaction(async (tx) => {
        const r = ref("assistantSessions", channel.sessionId),
          s = (await tx.get(r)).data();
        if (
          !s ||
          s.expiresAt <= now() ||
          s.messages.some((m) => m.id === messageId) ||
          s.messages.length >= 100
        )
          return;
        s.messages.push({
          id: messageId,
          role: "operator",
          text,
          channel: "whatsapp",
          at: new Date(now()).toISOString(),
        });
        s.mode = "human";
        s.handoffRequested = false;
        s.revision++;
        s.updatedAt = now();
        tx.set(r, s);
      });
    },
    auth: {
      async read(key) {
        return (
          (
            await ref(
              "whatsappAuth",
              Buffer.from(key).toString("base64url"),
            ).get()
          ).data()?.value || null
        );
      },
      async write(values) {
        for (let i = 0; i < values.length; i += 100) {
          const group = values.slice(i, i + 100);
          await db.runTransaction(async (tx) => {
            for (const [key, value] of group)
              tx.set(
                ref("whatsappAuth", Buffer.from(key).toString("base64url")),
                { value },
              );
          });
        }
      },
      async clear() {
        for (let i = 0; i < 20; i++) {
          const docs = (await db.collection("whatsappAuth").limit(100).get())
            .docs;
          if (!docs.length) return;
          for (let at = 0; at < docs.length; at += 10)
            await Promise.all(
              docs.slice(at, at + 10).map((doc) => doc.ref.delete()),
            );
        }
        throw fail("WHATSAPP_AUTH_CLEANUP_PENDING", 503);
      },
    },
    async cleanup() {
      for (const collection of [
        "assistantSessions",
        "assistantLinks",
        "assistantInbox",
        "assistantSent",
        "assistantChannels",
        "assistantUsage",
      ]) {
        const rows = (
          await db
            .collection(collection)
            .where("deleteAt", "<=", new Date(now()))
            .limit(100)
            .get()
        ).docs;
        for (let i = 0; i < rows.length; i += 10)
          await Promise.all(
            rows.slice(i, i + 10).map((row) => row.ref.delete()),
          );
      }
    },
  };
  return store;
}
