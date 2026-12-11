import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setImmediate as nextTick } from "node:timers/promises";
import { fakeFirestore } from "./helpers/firestore.mjs";
import { createAssistantStore } from "../server/assistant-store.mjs";
import { createWhatsappGateway, whatsappAuth } from "../server/whatsapp.mjs";
function setup() {
  const db = fakeFirestore(),
    store = createAssistantStore({ db }),
    sockets = [],
    sent = [],presence=[];
  const library = {
    BufferJSON: { replacer: (_, v) => v, reviver: (_, v) => v },
    initAuthCreds: () => ({ registered: false }),
    proto: { Message: { AppStateSyncKeyData: { fromObject: (v) => v } } },
    makeCacheableSignalKeyStore: (keys) => keys,
    Browsers: { ubuntu: (name) => ["Ubuntu", name, "24"] },
    DisconnectReason: { loggedOut: 401 },
    fetchLatestWaWebVersion: async () => ({
      isLatest: true,
      version: [2, 3000, 12345],
    }),
    normalizeMessageContent: (m) => m,
    default(options) {
      const socket = {
        ev: new EventEmitter(),
        user: { id: "5500000000000:1@s.whatsapp.net" },
        options,
        end() {},
        logout: async () => {},
        sendPresenceUpdate:async(state,jid)=>presence.push({state,jid}),
        sendMessage: async (jid, body, opts) => {
          sent.push({ jid, body, opts });
          return { key: { id: opts.messageId } };
        },
      };
      sockets.push(socket);
      return socket;
    },
  };
  let calls = 0;
  const assistant = {
    async turn(id, { text, requestId, channel }) {
      calls++;
      const started = await store.begin(id, { text, requestId, channel });
      if (started.duplicate)
        return {
          session: started.session,
          reply:
            started.session.messages.find((m) => m.replyTo === requestId)
              ?.text || "",
        };
      const session = await store.finish(id, started.lease, {
        draft: started.session.draft,
        text: "Olá! Podemos planejar sua estadia.",
      });
      return {
        session,
        reply:
          session.messages.find((m) => m.replyTo === requestId)?.text || "",
      };
    },
  };
  const gateway = createWhatsappGateway({
    store,
    assistant,
    loadLibrary: async () => library,
    encodeQR: async () => "data:image/png;base64,TEST",
  });
  return {
    db,
    store,
    library,
    sockets,
    sent,
    presence,
    gateway,
    get calls() {
      return calls;
    },
  };
}
test("QR só é solicitado pela administração; credenciais persistidas retomam conexão sem novo pareamento", async () => {
  const f = setup();
  try {
    await f.gateway.start();
    assert.equal(f.sockets.length, 0);
    await f.gateway.start({ pair: true });
    assert.equal(f.sockets.length, 1);
    const socket = f.sockets[0];
    assert.equal(socket.options.syncFullHistory, false);
    assert.equal(socket.options.markOnlineOnConnect, false);
    socket.ev.emit("connection.update", { qr: "private-qr" });
    await nextTick();
    assert.equal(f.gateway.status().state, "qr");
    assert.ok(f.gateway.status().qr.startsWith("data:image/png"));
    socket.options.auth.creds.registered = true;
    socket.ev.emit("creds.update", {});
    await nextTick();
    socket.ev.emit("connection.update", { connection: "open" });
    await nextTick();
    assert.equal(f.gateway.status().state, "connected");
    assert.equal(f.gateway.status().qr, null);
    await f.gateway.stop();
    await f.gateway.start();
    assert.equal(f.sockets.length, 2);
  } finally {
    await f.gateway.stop();
  }
});
test("Gateway ignora grupos e histórico, não persiste cartão e deduplica mensagens antes de responder", async () => {
  const f = setup(),
    jid = "5500000000000@s.whatsapp.net",
    at = Math.floor(Date.now() / 1000);
  try {
    await f.gateway.start({ pair: true });
    f.sockets[0].ev.emit("connection.update", { connection: "open" });
    await nextTick();
    await f.store.saveConfig({ whatsappEnabled: true }, 0, { uid: "admin" });
    const event = (id, text, extra = {}) => ({
      key: { id, remoteJid: jid },
      messageTimestamp: at,
      message: { conversation: text },
      ...extra,
    });
    await f.gateway.receive([
      event("group", "Oi", { key: { id: "group", remoteJid: "123@g.us" } }),
      event("old", "Oi", { messageTimestamp: at - 1000 }),
    ]);
    await nextTick();
    assert.equal(f.sent.length, 0);
    await f.gateway.receive([event("hello", "Oi")]);
    await nextTick();
    await f.gateway.tick();
    await nextTick();
    assert.equal(f.sent.length, 1);
    assert.equal(f.calls, 1);
    assert.ok(f.presence.some(p=>p.state==='composing'&&p.jid===jid));
    assert.equal(f.presence.at(-1).state,'paused');
    await f.gateway.receive([event("hello", "Oi")]);
    await nextTick();
    assert.equal(f.sent.length, 1);
    await f.gateway.receive([event("card", "Meu cartão é 4111111111111111")]);
    await nextTick();
    await f.gateway.tick();
    await nextTick();
    assert.equal(f.calls, 1);
    assert.equal(f.sent.length, 2);
    assert.ok(f.sent[1].body.text.includes("não envie"));
    assert.ok(
      !JSON.stringify([...f.db.records.values()]).includes("4111111111111111"),
    );
    assert.equal(typeof f.sent[0].opts.messageId, "string");
  } finally {
    await f.gateway.stop();
  }
});
test("Armazenamento de autenticação serializa escritas e conserva tipos usados pelo protocolo", async () => {
  const { BufferJSON, initAuthCreds, proto } =
    await import("@whiskeysockets/baileys");
  const store = createAssistantStore({ db: fakeFirestore() });
  const auth = await whatsappAuth(store.auth, {
    BufferJSON,
    initAuthCreds,
    proto,
  });
  await auth.state.keys.set({
    session: { contact: { key: Buffer.from([1, 2, 3]) } },
  });
  const restored = await whatsappAuth(store.auth, {
    BufferJSON,
    initAuthCreds,
    proto,
  });
  const keys = await restored.state.keys.get("session", ["contact"]);
  assert.ok(Buffer.isBuffer(keys.contact.key));
  assert.deepEqual([...keys.contact.key], [1, 2, 3]);
  auth.state.creds.registered = true;
  await auth.saveCreds();
  await auth.drain();
  assert.equal(
    (await whatsappAuth(store.auth, { BufferJSON, initAuthCreds, proto })).state
      .creds.registered,
    true,
  );
  await store.auth.clear();
  assert.equal(
    (await whatsappAuth(store.auth, { BufferJSON, initAuthCreds, proto })).state
      .creds.registered,
    false,
  );
});
