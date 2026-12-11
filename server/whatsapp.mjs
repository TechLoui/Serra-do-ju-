import { randomUUID } from "node:crypto";
import pino from "pino";
import QRCode from "qrcode";
import {
  hasPaymentSecret,
  assistantFailure as fail,
} from "./assistant-domain.mjs";

/** Estado Signal separado do catálogo. Escritas serializadas evitam regressão de chaves. */
export async function whatsappAuth(auth, lib) {
  let generation = await auth.read("generation");
  if (!generation) {
    generation = randomUUID();
    await auth.write([["generation", generation]]);
  }
  const read = async (key) => {
    const raw = await auth.read(generation + "/" + key);
    return raw ? JSON.parse(raw, lib.BufferJSON.reviver) : null;
  };
  const creds = (await read("creds")) || lib.initAuthCreds();
  let tail = Promise.resolve();
  const write = (values) => {
    const task = tail
      .catch(() => {})
      .then(async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await auth.write(
              values.map(([key, value]) => [
                generation + "/" + key,
                value === null
                  ? null
                  : JSON.stringify(value, lib.BufferJSON.replacer),
              ]),
            );
          } catch (e) {
            if (attempt === 2) throw fail("WHATSAPP_AUTH_STORAGE_FAILED", 503);
            await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          }
        }
      });
    tail = task;
    return task;
  };
  return {
    state: {
      creds,
      keys: {
        async get(type, ids) {
          const result = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = await read(type + "-" + id);
              if (type === "app-state-sync-key" && value)
                value = lib.proto.Message.AppStateSyncKeyData.fromObject(value);
              result[id] = value;
            }),
          );
          return result;
        },
        async set(data) {
          await write(
            Object.entries(data).flatMap(([type, values]) =>
              Object.entries(values).map(([id, value]) => [
                type + "-" + id,
                value,
              ]),
            ),
          );
        },
      },
    },
    saveCreds: () => write([["creds", creds]]),
    drain: () => tail.catch(() => {}),
  };
}

export function createWhatsappGateway({
  store,
  assistant,
  loadLibrary = () => import("@whiskeysockets/baileys"),
  encodeQR = (value) => QRCode.toDataURL(value, { width: 320, margin: 2 }),
  now = Date.now,
} = {}) {
  let socket,
    lib,
    authState,
    epoch = 0,
    flight,
    stopped = false,
    reconnectTimer,
    timer,
    working = false,
    attempts = 0;
  let state = {
    state: "disconnected",
    number: null,
    qr: null,
    qrExpiresAt: 0,
    lastError: null,
  };
  const logger = pino({ level: "silent" });
  const status = () => ({
    ...state,
    qr: state.qrExpiresAt > now() ? state.qr : null,
    qrExpiresAt: state.qrExpiresAt > now() ? state.qrExpiresAt : 0,
  });
  async function start({ pair = false } = {}) {
    if (!store) throw fail("FIREBASE_NOT_CONFIGURED", 503);
    if (state.state === "connected") return status();
    if(pair&&socket&&!stopped&&["connecting","qr"].includes(state.state))return status();
    if (flight) return flight;
    stopped = false;
    flight = (async () => {
      lib ||= await loadLibrary();
      const auth = await whatsappAuth(store.auth, lib);
      authState = auth;
      if (!pair && !auth.state.creds.registered) return status();
      const token = ++epoch;
      clearTimeout(reconnectTimer);
      socket?.end?.(new Error("CONNECTION_REPLACED"));
      state = {
        state: "connecting",
        number: null,
        qr: null,
        qrExpiresAt: 0,
        lastError: null,
      };
      let version;
      try {
        const result = await lib.fetchLatestWaWebVersion({ timeout: 7000 });
        if (result.isLatest) version = result.version;
      } catch {}
      if (stopped || token !== epoch) return status();
      const next = lib.default({
        auth: {
          creds: auth.state.creds,
          keys: lib.makeCacheableSignalKeyStore(auth.state.keys, logger),
        },
        ...(version ? { version } : {}),
        logger,
        browser: lib.Browsers.ubuntu("Chrome"),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        printQRInTerminal: false,
        shouldSyncHistoryMessage: () => false,
        getMessage: async () => undefined,
      });
      socket = next;
      next.ev.on("creds.update", () => {
        if (token === epoch)
          auth.saveCreds().catch(() => {
            state.lastError = "WHATSAPP_AUTH_STORAGE_FAILED";
            state.state = "error";
            stopped = true;
            next.end?.(new Error("AUTH_STORAGE_UNAVAILABLE"));
          });
      });
      next.ev.on("connection.update", (update) => {
        void (async () => {
          if (token !== epoch || stopped) return;
          if (update.qr) {
            const image = await encodeQR(update.qr);
            if (token === epoch && !stopped) {
              state.state = "qr";
              state.qr = image;
              state.qrExpiresAt = now() + 60000;
            }
          }
          if (update.connection === "open") {
            attempts = 0;
            state = {
              state: "connected",
              number: next.user?.id?.split(":")[0]?.split("@")[0] || null,
              qr: null,
              qrExpiresAt: 0,
              lastError: null,
            };
            void tick();
          }
          if (update.connection === "close") {
            const code = update.lastDisconnect?.error?.output?.statusCode;
            state.qr = null;
            state.qrExpiresAt = 0;
            if (code === lib.DisconnectReason.loggedOut) {
              state.state = "disconnected";
              state.lastError = "WHATSAPP_PAIRING_REQUIRED";
              stopped = true;
              await store.auth.write([["generation", randomUUID()]]);
              return;
            }
            if (++attempts > 5) {
              state.state = "error";
              state.lastError = "WHATSAPP_CONNECTION_INTERRUPTED";
              return;
            }
            state.state = "reconnecting";
            reconnectTimer = setTimeout(
              () => {
                if (!stopped && token === epoch)
                  start({ pair }).catch(() => {
                    state.state = "error";
                    state.lastError = "WHATSAPP_CONNECTION_FAILED";
                  });
              },
              Math.min(30000, 2000 * 2 ** (attempts - 1)),
            );
            reconnectTimer.unref?.();
          }
        })().catch(() => {
          state.lastError = "WHATSAPP_CONNECTION_FAILED";
        });
      });
      next.ev.on("messages.upsert", (event) => {
        if (token === epoch && !stopped)
          void receive(event.messages || []).catch(() => {
            state.lastError = "WHATSAPP_RECEIVE_FAILED";
          });
      });
      if (!timer) {
        timer = setInterval(() => {
          void tick();
        }, 10000);
        timer.unref?.();
      }
      return status();
    })()
      .catch((e) => {
        state.state = "error";
        state.lastError = "WHATSAPP_CONNECTION_FAILED";
        throw fail("WHATSAPP_CONNECTION_FAILED", 503);
      })
      .finally(() => {
        flight = null;
      });
    return flight;
  }
  async function receive(messages) {
    for (const message of messages) {
      const jid = message.key?.remoteJid,
        id = message.key?.id;
      if (
        !/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(jid || "") ||
        typeof id !== "string" ||
        id.length > 150
      )
        continue;
      const at =
        Number(
          message.messageTimestamp?.toNumber?.() ||
            message.messageTimestamp ||
            0,
        ) * 1000;
      if (!at || at < now() - 5 * 60000 || at > now() + 60000) continue;
      const body =
        lib?.normalizeMessageContent?.(message.message) ||
        message.message ||
        {};
      let text = body.conversation || body.extendedTextMessage?.text || "",
        kind = "text";
      if (!text) {
        if (!body.audioMessage) continue;
        text = "[Mensagem de áudio: conteúdo não recebido]";
        kind = "audio";
      }
      if (hasPaymentSecret(text)) {
        text = "[Dados de pagamento removidos]";
        kind = "protected";
      }
      if (message.key.fromMe) {
        await store.recordHuman(jid, id, text.slice(0, 1800));
        continue;
      }
      const config = await store.config();
      if (!config.whatsappEnabled) continue;
      const continuation = /^continuar\s+([\w-]{32})$/i.exec(text.trim());
      if (continuation) {
        try {
          await store.claimLink(continuation[1], { jid });
          text = "Quero continuar o planejamento que comecei no site.";
        } catch {
          text = "[Link de continuação expirado]";
          kind = "link-expired";
        }
      }
      if (text.length > 1800) {
        text = "[Mensagem longa: peça um resumo]";
        kind = "long";
      }
      await store.enqueue({ jid, messageId: id, text, at, kind });
    }
    void tick();
  }
  async function deterministic(session, job, text) {
    const began = await store.begin(session.id, {
      text: job.text,
      requestId: job.id,
      channel: "whatsapp",
    });
    if (began.duplicate)
      return (
        began.session.messages.find((m) => m.replyTo === job.id)?.text || ""
      );
    const saved = await store.finish(session.id, began.lease, {
      draft: began.session.draft,
      text,
    });
    return saved.messages.find((m) => m.replyTo === job.id)?.text || "";
  }
  async function composing(jid,sessionId) {
    const current=socket,token=epoch;
    let ended=false;
    const update=async()=>{if(ended||stopped||epoch!==token)return;try{const c=await store.config(),s=await store.get(sessionId);if(c.whatsappEnabled&&c.typingEnabled&&s.mode==='auto')await current.sendPresenceUpdate?.('composing',jid);else await current.sendPresenceUpdate?.('paused',jid);}catch{}};
    await update();
    const heartbeat=setInterval(()=>void update(),8000);heartbeat.unref?.();
    return async()=>{ended=true;clearInterval(heartbeat);if(epoch===token&&!stopped)try{await current.sendPresenceUpdate?.('paused',jid);}catch{}};
  }
  async function tick() {
    if (
      working ||
      stopped ||
      state.state !== "connected" ||
      !(await store.config()).whatsappEnabled
    )
      return;
    working = true;
    try {
      for (const candidate of await store.jobs()) {
        if (stopped || state.state !== "connected") break;
        const job = await store.claimJob(candidate.id);
        if (!job) continue;
        if (job.status !== "ready") {
          const session = await store.forChannel(job.jid);
          const stopComposing=await composing(job.jid,session.id);
          let reply = "";
          try {
            if (job.kind === "protected")
              reply = await deterministic(
                session,
                job,
                "Para sua segurança, não envie número de cartão, validade, CVV, senha ou chaves de acesso por aqui. Podemos seguir com as datas e os hóspedes; o cartão será preenchido somente no formulário protegido do site, quando disponível.",
              );
            else if (job.kind === "audio")
              reply = await deterministic(
                session,
                job,
                "Consigo ajudar por texto. Pode escrever sua dúvida ou os dias da estadia? Não ouvi nem transcrevi o áudio.",
              );
            else if (job.kind === "link-expired")
              reply = await deterministic(
                session,
                job,
                "O link para continuar já expirou ou foi utilizado. Gere um novo no site para trazer os dados da sua estadia para esta conversa.",
              );
            else if (job.kind === "long")
              reply = await deterministic(
                session,
                job,
                "Pode enviar sua dúvida em uma mensagem mais curta? Assim consigo acompanhar os detalhes com você.",
              );
            else
              reply = (
                await assistant.turn(session.id, {
                  text: job.text,
                  requestId: job.id,
                  channel: "whatsapp",
                })
              ).reply;
          } catch (e) {
            if (e.code === "ASSISTANT_BUSY") {
              await store.deferJob(job.id);
              continue;
            }
            state.lastError = [
              "DEEPSEEK_BALANCE_REQUIRED",
              "DEEPSEEK_AUTH_REJECTED",
              "ASSISTANT_DAILY_LIMIT",
            ].includes(e.code)
              ? e.code
              : "ASSISTANT_TEMPORARILY_UNAVAILABLE";
            reply = await deterministic(
              session,
              job,
              "O assistente virtual está temporariamente indisponível. Sua mensagem ficou registrada para a equipe; nenhuma reserva ou cobrança foi criada.",
            );
          }
          finally {await stopComposing();}
          await store.readyJob(job.id, reply, session.id);
        }
        const delivery = await store.claimDelivery(job.id);
        if (!delivery) continue;
        try {
          await socket.sendMessage(
            delivery.jid,
            { text: delivery.reply },
            { messageId: delivery.outboundId },
          );
          await store.deliveryResult(job.id, true);
        } catch {
          await store.deliveryResult(job.id, false);
          state.lastError = "WHATSAPP_DELIVERY_UNCERTAIN";
        }
      }
    } catch {
      state.lastError = "WHATSAPP_PROCESSING_FAILED";
    } finally {
      working = false;
    }
  }
  async function stop({ logout = false } = {}) {
    stopped = true;
    epoch++;
    clearTimeout(reconnectTimer);
    clearInterval(timer);
    timer = null;
    const old = socket;
    socket = null;
    state = {
      state: "disconnected",
      number: null,
      qr: null,
      qrExpiresAt: 0,
      lastError: null,
    };
    let uncertain = false;
    if (logout) {
      try {
        await old?.logout?.();
      } catch {
        uncertain = true;
      }
    }
    old?.end?.(new Error("CONNECTION_STOPPED"));
    if (logout) {
      await authState?.drain();
      await store.auth.clear();
      await store.auth.write([["generation", randomUUID()]]);
      if (uncertain) state.lastError = "WHATSAPP_LOGOUT_UNCERTAIN";
    }
  }
  return { status, start, stop, receive, tick };
}
