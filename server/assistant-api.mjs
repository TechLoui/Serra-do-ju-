import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  publicAssistantSession,
  assistantFailure as fail,
} from "./assistant-domain.mjs";
const same = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function createAssistantRoutes({
  store,
  assistant,
  model,
  whatsapp,
  provider = 'legacy',
  readContext,
  env,
  readBody,
  checkOrigin,
}) {
  const key = randomBytes(32),
    secure = env.NODE_ENV === "production",
    cookieName = secure ? "__Host-sj_assistant" : "sj_assistant";
  const windows = new Map();
  const cookie = (req) =>
    (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1);
  const csrf = (value) => createHmac("sha256", key).update(value).digest("hex");
  const cookieHeader = (value) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secure ? "; Secure" : ""}`;
  function limit(id, max = 12) {
    const at = Date.now();
    for (const [k, v] of windows) if (v.until < at) windows.delete(k);
    if (windows.size > 5000) throw fail("ASSISTANT_RATE_LIMIT", 429);
    const value = windows.get(id) || { until: at + 60000, count: 0 };
    if (++value.count > max) throw fail("ASSISTANT_RATE_LIMIT", 429);
    windows.set(id, value);
  }
  const ready = () => {
    if (!store || !assistant) throw fail("ASSISTANT_NOT_CONFIGURED", 503);
  };
  const result = (s, token) => ({
    session: publicAssistantSession(s),
    ...(token ? { csrf: csrf(token) } : {}),
  });
  async function guest(req, res, path, json) {
    if (path === "/api/assistant/status" && req.method === "GET") {
      const config = store ? await store.config() : null,
        status = whatsapp?.status();
      return json(req, res, 200, {
        enabled: !!model?.configured && !!config?.siteEnabled,
        provider,
        exclusive: provider === 'piria',
        whatsappAvailable: provider !== 'piria' &&
          !!config?.whatsappEnabled && status?.state === "connected",
        checkoutEnabled: false,
        greeting: config?.greeting,
        typingEnabled:!!config?.typingEnabled,
      });
    }
    ready();
    if (!["GET", "POST", "PATCH"].includes(req.method))
      throw fail("METHOD_NOT_ALLOWED", 405);
    if (req.method !== "GET") checkOrigin(req);
    if (path === "/api/assistant/session" && req.method === "POST") {
      limit("new:" + req.socket.remoteAddress, 30);
      const data = await readBody(req, 2000);
      if (Object.keys(data).some((k) => !['linkToken','newSession'].includes(k))||('newSession' in data&&typeof data.newSession!=='boolean')||(data.newSession&&data.linkToken))
        throw fail("ASSISTANT_INVALID_REQUEST");
      const value = data.linkToken
        ? await store.claimLink(data.linkToken)
        : await store.webSession(data.newSession?undefined:cookie(req));
      return json(req, res, 200, result(value.session, value.cookie), {
        "Set-Cookie": cookieHeader(value.cookie),
      });
    }
    const token = cookie(req),
      session = await store.authorize(token);
    if (
      req.method !== "GET" &&
      !same(req.headers["x-assistant-csrf"], csrf(token))
    )
      throw fail("INVALID_CSRF", 403);
    if (path === "/api/assistant/session" && req.method === "GET")
      return json(req, res, 200, result(session, token));
    if (path === "/api/assistant/draft" && req.method === "PATCH") {
      limit("draft:" + session.id, 90);
      const { patch, revision, ...rest } = await readBody(req, 5000);
      if (Object.keys(rest).length) throw fail("ASSISTANT_INVALID_REQUEST");
      return json(
        req,
        res,
        200,
        result(await store.patch(session.id, patch, revision), token),
      );
    }
    if (path === "/api/assistant/chat" && req.method === "POST") {
      limit("chat:" + session.id);
      const { message, requestId, ...rest } = await readBody(req, 6000);
      if (Object.keys(rest).length) throw fail("ASSISTANT_INVALID_REQUEST");
      const reply = await assistant.turn(session.id, {
        text: message,
        requestId,
        channel: "site",
      });
      return json(req, res, 200, {
        ...result(reply.session, token),
        reply: reply.reply,
      });
    }
    if (path === "/api/assistant/link" && req.method === "POST") {
      if(provider==='piria')throw fail('PIRIA_WHATSAPP_MANAGED_EXTERNALLY',410);
      limit("link:" + session.id, 8);
      const status = whatsapp.status(),
        settings = await store.config();
      if (
        !settings.whatsappEnabled ||
        status.state !== "connected" ||
        !/^\d{8,15}$/.test(status.number || "")
      )
        throw fail("WHATSAPP_NOT_CONNECTED", 503);
      const link = await store.link(session.id, "to-whatsapp");
      return json(req, res, 200, {
        url:
          "https://wa.me/" +
          status.number +
          "?text=" +
          encodeURIComponent("Continuar " + link),
        expiresInMinutes: 15,
      });
    }
    throw fail("NOT_FOUND", 404);
  }
  async function admin(req, res, parts, json, user) {
    ready();
    if (user.role !== "admin") throw fail("FORBIDDEN", 403);
    if (parts.length === 0 && req.method === "GET") {
      const [config, sessions] = await Promise.all([
        store.config(),
        store.list(),
      ]);
      let remote;
      if(provider==='piria'&&model?.configured&&model.getWhatsApp){try{remote=await model.getWhatsApp();}catch{remote={unavailable:true};}}
      return json(req, res, 200, {
        config,
        piria: { configured: !!model?.configured, model: model?.model, exclusive: true, context:remote?.context||null, unavailable:remote?.unavailable===true },
        ...(provider!=='piria'?{deepseek:{configured:model.configured,model:model.model}}:{}),
        whatsapp: provider==='piria'?{...remote?.connection,enabled:remote?.agent?.enabled===true,dailyLimit:remote?.agent?.dailyLimit||20}:whatsapp.status(),
        sessions: sessions.map((s) => ({
          id: s.id,
          name: s.draft.first_name || "Novo atendimento",
          channel: s.owner ? "simulation" : s.channel ? "whatsapp" : "site",
          mode: s.mode,
          handoffRequested: s.handoffRequested,
          updatedAt: s.updatedAt,
          arrival: s.draft.arrival,
          departure: s.draft.departure,
          owner: s.owner,
        })),
        checkoutEnabled: false,
      });
    }
    if (parts.join("/") === "settings" && req.method === "POST") {
      const { patch, revision, ...rest } = await readBody(req, 5000);
      if (Object.keys(rest).length) throw fail("ASSISTANT_INVALID_REQUEST");
      if(provider==='piria'&&patch?.whatsappEnabled&&(await model.getWhatsApp()).connection.status!=='connected')throw fail('PIRIA_WHATSAPP_NOT_CONNECTED',409);
      if (provider!=='piria'&&patch?.whatsappEnabled && whatsapp.status().state !== "connected")
        throw fail("WHATSAPP_NOT_CONNECTED", 503);
      const saved=await store.saveConfig(patch,revision,user);
      let sync='not_required';
      if(provider==='piria'&&model?.configured&&model.syncContext){try{await model.syncContext({...await readContext(saved),...('whatsappEnabled'in patch?{whatsappEnabled:patch.whatsappEnabled}:{})},{force:true});sync='synced';}catch{sync='pending';}}
      return json(req,res,200,{...saved,piriaSync:sync});
    }
    if(provider==='piria'&&parts[0]==='whatsapp'){
      const action=parts[1];if(parts.length!==2)throw fail('NOT_FOUND',404);
      if(!model?.configured||!model.getWhatsApp)throw fail('PIRIA_NOT_CONFIGURED',503);
      if(action==='status'&&req.method==='GET')return json(req,res,200,await model.getWhatsApp());
      if(['connect','disconnect'].includes(action)&&req.method==='POST'){
        limit('piria-qr',6);const data=await readBody(req,1000);if(Object.keys(data).length!==1||data.confirm!==true)throw fail('ASSISTANT_INVALID_REQUEST');
        if(action==='connect')await model.syncContext(await readContext(),{force:true});
        return json(req,res,200,await model[action==='connect'?'connectWhatsApp':'disconnectWhatsApp']());
      }
      throw fail('NOT_FOUND',404);
    }
    if(provider==='piria'&&parts.join('/')==='sync-context'&&req.method==='POST'){
      const data=await readBody(req,1000);if(Object.keys(data).length)throw fail('ASSISTANT_INVALID_REQUEST');
      return json(req,res,200,await model.syncContext(await readContext(),{force:true}));
    }
    if(provider==='piria'&&parts.join('/')==='deepseek-check')throw fail('ASSISTANT_REPLACED_BY_PIRIA',410);
    if(parts.join('/')==='connection-check'&&req.method==='POST'){
      limit('model-check',2);return json(req,res,200,await model.probe());
    }
    if (parts.join("/") === "whatsapp/status" && req.method === "GET")
      return json(req, res, 200, whatsapp.status());
    if (parts.join("/") === "whatsapp/connect" && req.method === "POST") {
      limit("qr", 6);
      return json(req, res, 200, await whatsapp.start({ pair: true }));
    }
    if (parts.join("/") === "whatsapp/disconnect" && req.method === "POST") {
      const config = await store.config();
      await store.saveConfig({ whatsappEnabled: false }, config.revision, user);
      await whatsapp.stop({ logout: true });
      return json(req, res, 200, whatsapp.status());
    }
    if (parts.join("/") === "deepseek-check" && req.method === "POST") {
      limit("model-check", 2);
      return json(req, res, 200, await model.probe());
    }
    if (parts.join("/") === "simulate" && req.method === "POST") {
      limit("simulate:" + user.uid, 8);
      return json(req, res, 201, result(await store.simulation(user.uid)));
    }
    if (
      parts[0] === "simulate" &&
      parts.length === 3 &&
      parts[2] === "chat" &&
      req.method === "POST"
    ) {
      limit("simulation-chat:" + user.uid);
      const s = await store.get(parts[1]);
      if (s.owner !== user.uid) throw fail("FORBIDDEN", 403);
      const { message, requestId, ...rest } = await readBody(req, 6000);
      if (Object.keys(rest).length) throw fail("ASSISTANT_INVALID_REQUEST");
      const reply = await assistant.turn(s.id, {
        text: message,
        requestId,
        channel: "simulation",
      });
      return json(req, res, 200, {
        ...result(reply.session),
        reply: reply.reply,
      });
    }
    if (parts[0] === "sessions" && parts.length === 2 && req.method === "GET")
      return json(req, res, 200, result(await store.get(parts[1])));
    if (
      parts[0] === "sessions" &&
      parts.length === 3 &&
      parts[2] === "mode" &&
      req.method === "POST"
    ) {
      const { mode, ...rest } = await readBody(req, 1000);
      if (Object.keys(rest).length) throw fail("ASSISTANT_INVALID_REQUEST");
      return json(req, res, 200, result(await store.setMode(parts[1], mode)));
    }
    throw fail("NOT_FOUND", 404);
  }
  const safe =
    (handler) =>
    async (...args) => {
      try {
        return await handler(...args);
      } catch (e) {
        const [req, res, , json] = args;
        const code = e.code || e.message;
        return json(req, res, e.status || 503, {
          error:
            /^(PIRIA_|ASSISTANT_|DEEPSEEK_|WHATSAPP_|REVISION_CONFLICT|INVALID_CSRF|FORBIDDEN|NOT_FOUND|METHOD_NOT_ALLOWED|INVALID_ORIGIN)/.test(
              code,
            )
              ? code
              : "ASSISTANT_UNAVAILABLE",
        });
      }
    };
  return { guest: safe(guest), admin: safe(admin) };
}
