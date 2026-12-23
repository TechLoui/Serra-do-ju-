import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { defaultContent } from "./firebase.mjs";
import { createCieloClient, probeCielo } from "./cielo-client.mjs";
import { createArtaxClient, probeArtax } from "./artax-client.mjs";
import {createControlledCheckout} from './checkout-test.mjs';
import {createArtaxBookingClient} from './artax-booking.mjs';
import {createPixClient} from './pix-client.mjs';
import {createPiriaCheckoutRoutes} from './piria-checkout.mjs';
import { createAssistantRoutes } from "./assistant-api.mjs";
import {readPiriaContext} from './piria-context.mjs';
import {streamCheckout} from './checkout-stream.mjs';
import {createBookingCatalogue} from './booking-catalogue.mjs';
import {createPriceCalendar} from './price-calendar.mjs';
import {createBookingContinuation,createContinuationRoutes} from './booking-continuation.mjs';
import { createArtaxAdmin } from "./artax-admin.mjs";
import { GTM_CONTAINER_ID } from '../public/google-tag.mjs';
import {
  validateCieloNotification,
  verifyCieloHeader,
} from "./cielo-notifications.mjs";
import {
  sections,
  validateSection,
  sectionDefault,
  mergeSection,
  mediaCatalog,
  categories,
  publicGallery,
  publicSiteData,
  publicAsset,
} from "./cms.mjs";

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
    "customers",
    "artax",
    "payments",
    "content",
    "marketing",
    "integrations",
    "gallery",
    "rooms",
    "settings",
    "billing",
    "promotions",
    "booking-terms",
    "faq",
    "audit",
    "assistant",
    "checkout-test",
  ],
  operator: ["overview", "bookings", "customers", "artax", "integrations"],
  finance: ["overview", "payments", "artax", "integrations"],
  editor: [
    "overview",
    "content",
    "gallery",
    "rooms",
    "faq",
    "audit",
    "integrations",
  ],
};
const same = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const fail = (status, code) => Object.assign(new Error(code), { status });
async function body(req, maximum = 16000) {
  let chunks = [],
    size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maximum) {
      req.resume();
      throw fail(413, "PAYLOAD_TOO_LARGE");
    }
    chunks.push(chunk);
  }
  try {
    const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!result || Array.isArray(result) || typeof result !== "object") throw 0;
    return result;
  } catch {
    throw fail(400, "INVALID_JSON");
  }
}
export function createApi({
  services = null,
  env = process.env,
  mediaStore,
  artaxClient = createArtaxClient({ env }),
  artaxBudget,
  assistant,
  piria,
  checkoutTest,
  continuation,
  chatBooking,
} = {}) {
  const piriaEnv={...env,CHECKOUT_TEST_ENABLED:env.PIRIA_CHECKOUT_ENABLED,CHECKOUT_TEST_ROOM_TYPE_ID:env.PIRIA_CHECKOUT_ROOM_TYPE_ID,CHECKOUT_TEST_RATEPLAN_ID:env.PIRIA_CHECKOUT_RATEPLAN_ID};
  const piriaControlled=services?.piriaCheckoutStore?createControlledCheckout({store:services.piriaCheckoutStore,payments:services.paymentStore,artax:artaxClient,bookings:createArtaxBookingClient({env,budget:artaxBudget}),pix:createPixClient({env}),env:piriaEnv,readSection:section=>services.readSection(section)}):null;
  const piriaCheckout=createPiriaCheckoutRoutes({checkout:piriaControlled,store:services?.piriaTicketStore,env,readBody:body});
  const csrfKey = randomBytes(32),
    attempts = new Map();
  const checkoutConnections=new Map();
  const bookingCatalogue=createBookingCatalogue({
    artax:artaxClient,env,readSite:()=>publicSiteData(services),
    readPromotions:()=>services?.readSection ? services.readSection("promotions") : sectionDefault("promotions"),
    readTerms:()=>services?.readSection ? services.readSection('booking-terms') : sectionDefault('booking-terms'),
  });
  const priceCalendar=createPriceCalendar({catalogue:bookingCatalogue});
  const artaxAdmin = createArtaxAdmin({ env, artax: artaxClient, journal: services?.artaxWrites, budget: artaxBudget });
  const bookingContinuation=continuation||createBookingContinuation({store:services?.continuationStore,catalogue:bookingCatalogue,readBilling:()=>services?services.readSection('billing'):sectionDefault('billing'),origin:env.APP_ORIGIN||'http://localhost:3000'});
  const continuationRoutes=createContinuationRoutes({continuation:bookingContinuation,env,readBody:body,checkOrigin});
  const bookingWindows=new Map();
  let notificationWindow = 0,
    notificationCount = 0,
    lastCieloCheck = 0,
    lastArtaxCheck = 0;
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
  const assistantRoutes = createAssistantRoutes({
    store: services?.assistantStore,
    assistant,
    model: piria,
    provider: 'piria',
    readContext: config=>readPiriaContext({readSection:services.readSection,store:services.assistantStore,config}),
    env,
    readBody: body,
    checkOrigin,
  });
  return async (req, res, pathname, json) => {
    try {
      if (pathname === "/api/customer-birthday") {
        if (req.method !== "POST") throw fail(405, "METHOD_NOT_ALLOWED");
        checkOrigin(req);
        rateLimit(req);
        if (!services?.customers) throw fail(503, "FIREBASE_NOT_CONFIGURED");
        const data = await body(req, 1000);
        if (Object.keys(data).some((key) => !["token", "birthDate"].includes(key)))
          throw fail(400, "CUSTOMER_INVALID");
        await services.customers.submitBirthDate(data.token, data.birthDate);
        return json(req, res, 200, { saved: true });
      }
      if(pathname==='/api/booking/piria-conversation'){
        if(req.method!=='POST')throw fail(405,'METHOD_NOT_ALLOWED');
        if(!env.PIRIA_ASSISTANT_SECRET||!same(req.headers.authorization,'Bearer '+env.PIRIA_ASSISTANT_SECRET))throw fail(401,'PIRIA_UNAUTHORIZED');
        rateLimit(req);
        if(!services?.assistantStore||!assistant)throw fail(503,'ASSISTANT_NOT_CONFIGURED');
        const data=await body(req,6000);
        if(Object.keys(data).some(k=>!['conversation','requestId','message','source','deliveryConversationId','contactPhone'].includes(k))||!['whatsapp','simulation'].includes(data.source)||!/^[a-f0-9]{64}$/.test(data.conversation||''))throw fail(400,'ASSISTANT_INVALID_REQUEST');
        const session=await services.assistantStore.forPiriaConversation(data.conversation,data.source);
        if(chatBooking)await chatBooking.bind(session.id,{source:data.source,...(data.source==='whatsapp'?{deliveryConversationId:data.deliveryConversationId,contactPhone:data.contactPhone}:{})});
        const result=await assistant.turn(session.id,{text:data.message,requestId:data.requestId,channel:'whatsapp',externalTiming:true});
        return json(req,res,200,{reply:result.reply,provider:'piria',exclusive:true,reservationCreated:!!result.attachment?.pmsBookingId,...(result.attachment?{attachment:result.attachment}:{})});
      }
      if(await continuationRoutes(req,res,pathname,json))return;
      if(['/api/booking/catalogue','/api/booking/availability','/api/booking/calendar'].includes(pathname)){
        const now=Date.now(),address=req.socket.remoteAddress;
        for(const[k,v]of bookingWindows)if(v.until<now)bookingWindows.delete(k);
        const window=bookingWindows.get(address)||{count:0,until:now+60000};
        if(++window.count>30)throw fail(429,'TOO_MANY_ATTEMPTS');bookingWindows.set(address,window);
        try{
          if(pathname.endsWith('/catalogue')&&req.method==='GET')return json(req,res,200,await bookingCatalogue.catalogue());
          if(pathname.endsWith('/calendar')&&req.method==='POST'){checkOrigin(req);return json(req,res,200,await priceCalendar.prices(await body(req,2000)));}
          if(pathname.endsWith('/availability')&&req.method==='POST'){
            checkOrigin(req);const data=await body(req,2000);
            if(!Object.hasOwn(data,'stay')||Object.keys(data).some(key=>!['stay','sitePromotions','paymentMethod'].includes(key))||
              (Object.hasOwn(data,'sitePromotions')&&typeof data.sitePromotions!=='boolean')||
              (Object.hasOwn(data,'paymentMethod')&&!['pix','credit'].includes(data.paymentMethod)))throw fail(400,'BOOKING_INVALID_REQUEST');
            return json(req,res,200,await bookingCatalogue.availability(data.stay,{sitePromotions:data.sitePromotions!==false,
              paymentMethod:data.paymentMethod,allowCreditPreview:bookingContinuation.canPreviewCard}));
          }
          throw fail(405,'METHOD_NOT_ALLOWED');
        }catch(error){return json(req,res,error.status||503,{error:/^(?:BOOKING_|INVALID_|METHOD_|ARTAX_)/.test(error.code||error.message)?error.code||error.message:'BOOKING_UNAVAILABLE'});}
      }
      if(await piriaCheckout(req,res,pathname,json))return;
      if (pathname.startsWith("/api/assistant/"))
        return json(req,res,410,{error:'ASSISTANT_REPLACED_BY_PIRIA'});
      if (pathname.startsWith("/api/piria-assistant/"))
        return assistantRoutes.guest(req, res, pathname.replace('/api/piria-assistant/','/api/assistant/'), json);
      if (pathname === "/api/webhooks/cielo") {
        if (!["POST", "GET", "HEAD"].includes(req.method))
          throw fail(405, "METHOD_NOT_ALLOWED");
        if (!services?.notifications)
          throw fail(503, "WEBHOOK_STORAGE_NOT_READY");
        if (req.method !== "POST")
          return json(req, res, 200, { ready: true, paymentsEnabled: false });
        verifyCieloHeader(
          req.headers["x-cielo-webhook-secret"],
          env.CIELO_WEBHOOK_SECRET,
        );
        if (
          (req.headers["content-type"] || "")
            .split(";")[0]
            .trim()
            .toLowerCase() !== "application/json"
        )
          throw fail(415, "JSON_CONTENT_TYPE_REQUIRED");
        if (Date.now() - notificationWindow > 60000) {
          notificationWindow = Date.now();
          notificationCount = 0;
        }
        if (++notificationCount > 120)
          throw fail(429, "TOO_MANY_NOTIFICATIONS");
        const event = validateCieloNotification(await body(req, 4096));
        await services.notifications.receive(event);
        return json(req, res, 200, { received: true });
      }
      if (pathname === "/api/config" && req.method === "GET")
        return json(req, res, 200, {
          firebase: firebaseWebConfig,
          authenticationReady: !!services,
          previewMode:
            env.NODE_ENV !== "production" && env.ADMIN_PREVIEW_MODE === "true",
        });
      if (pathname === "/api/site-content" && req.method === "GET") {
        const c = services ? await services.content() : defaultContent;
        return json(req, res, 200, {
          title: c.title,
          description: c.description,
          revision: c.revision,
        });
      }
      if (pathname === "/api/installment-policy" && req.method === "GET")
        return json(
          req,
          res,
          200,
          validateSection(
            "billing",
            mergeSection(
              "billing",
              services ? await services.readSection("billing") : null,
            ),
          ),
        );
      if (pathname === "/api/site-data" && req.method === "GET")
        return json(req, res, 200, await publicSiteData(services));
      if (pathname === "/api/gallery" && req.method === "GET")
        return json(
          req,
          res,
          200,
          publicGallery(
            services ? await services.readSection("gallery") : null,
            services?.mediaAssets ? await services.mediaAssets() : [],
          ),
        );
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
        const parts = pathname.split("/").slice(4),
          key = parts[0];
        if (section === "artax") {
          const financeAllowed = ["admin", "finance"].includes(user.role);
          const operationsAllowed = ["admin", "operator"].includes(user.role);
          const query = new URL(req.url, "http://localhost").searchParams;
          try {
            if (req.method === "GET") {
              if (parts.length === 1 && key === "history" && user.role === "admin") {
                if (!services.artaxWrites) throw fail(503, "ARTAX_ADMIN_STORAGE");
                return json(req, res, 200, { records: await services.artaxWrites.list() });
              }
              if (parts.length === 1 && key === "bookings") return json(req, res, 200, await artaxAdmin.bookings(query));
              if (parts.length === 2 && key === "bookings") {
                const reservation = await artaxAdmin.booking(parts[1]);
                if (operationsAllowed) {
                  const [birthDate, holderAddress] = await Promise.all([
                    services.customers?.birthDateForReservation?.(reservation.id),
                    services.realBookingStore?.holderAddressForReservation?.(reservation.id),
                  ]);
                  reservation.birthDate = birthDate || "";
                  reservation.holderAddress = holderAddress || null;
                } else {
                  delete reservation.email;
                  delete reservation.phones;
                  delete reservation.comment;
                  delete reservation.checkinUrl;
                }
                return json(req, res, 200, reservation);
              }
              if (parts.length === 1 && key === "finance" && financeAllowed) return json(req, res, 200, await artaxAdmin.finance());
              if (parts.length === 1 && key === "catalog" && operationsAllowed) return json(req, res, 200, await artaxAdmin.catalog());
              if (parts.length === 1 && key === "coupons" && operationsAllowed) return json(req, res, 200, await artaxAdmin.coupons(query));
              if (parts.length === 1 && key === "housekeeping" && operationsAllowed) return json(req, res, 200, await artaxAdmin.housekeeping(query));
            }
            if (req.method === "POST" && key === "availability" && parts.length === 1 && operationsAllowed)
              return json(req, res, 200, await artaxAdmin.availability(await body(req, 2000)));
            if (req.method === "POST" && key === "bookings" && parts.length === 1 && operationsAllowed) {
              const submission = await body(req, 12000);
              const result = await artaxAdmin.createBooking(submission, user);
              if (services.customers) {
                const guest = submission.guest;
                try {
                  await services.customers.capture({
                    name: [guest.first_name, guest.last_name].filter(Boolean).join(" "),
                    email: guest.email || "", phone: guest.phone || "",
                  }, [result.id], "artax-admin");
                } catch {
                  console.error("Cadastro local da reserva Artax precisa de revisão.");
                }
              }
              return json(req, res, 201, result);
            }
            if (req.method === "POST" && key === "bookings" && parts.length === 3 && parts[2] === "payments" && financeAllowed)
              return json(req, res, 201, await artaxAdmin.registerPayments(parts[1], await body(req, 12000), user));
            if (req.method === "POST" && key === "coupons" && parts.length === 1 && operationsAllowed)
              return json(req, res, 201, await artaxAdmin.createCoupon(await body(req, 6000), user));
            if (req.method === "POST" && key === "bookings" && parts.length === 3 && parts[2] === "attachments" && operationsAllowed)
              return json(req, res, 201, await artaxAdmin.attachFile(parts[1], await body(req, 2900000), user));
            if (req.method === "POST" && key === "bookings" && parts.length === 3 && parts[2] === "checkin" && operationsAllowed) {
              const submission = await body(req, 28000);
              const result = await artaxAdmin.registerCheckin(parts[1], submission, user);
              if (services.customers) {
                const guest = submission.guest;
                try {
                  await services.customers.capture({ name: guest.first_name + " " + guest.last_name,
                    email: guest.email, phone: guest.phone, birthDate: guest.birthdate }, [String(Number(parts[1]))], "webcheckin");
                } catch {
                  // O pré-check-in já foi registrado no Artax e pode ser consultado na reserva.
                  console.error("Cadastro local do pré-check-in precisa de revisão.");
                }
              }
              return json(req, res, 201, result);
            }
            if (key === "housekeeping" && operationsAllowed) {
              if (req.method === "PATCH" && parts.length === 2 && parts[1] === "status")
                return json(req, res, 200, await artaxAdmin.housekeepingAction("status", await body(req, 12000), user));
              if (req.method === "POST" && parts.length === 2 && parts[1] === "orders")
                return json(req, res, 201, await artaxAdmin.housekeepingAction("order", await body(req, 12000), user));
              if (req.method === "PUT" && parts.length === 3 && parts[2] === "close")
                return json(req, res, 200, await artaxAdmin.housekeepingAction("close", await body(req, 2000), user, parts[1]));
            }
            throw fail(403, "FORBIDDEN");
          } catch (error) {
            const code = error.code || error.message;
            if (/^ARTAX_[A-Z_]+$/.test(code))
              return json(req, res, error.status || (error.httpStatus ? 503 : 400), { error: code, fields: error.fields || [] });
            throw error;
          }
        }
        if (section === "customers") {
          if (!services.customers) throw fail(503, "FIREBASE_NOT_CONFIGURED");
          if (!parts.length && req.method === "GET") {
            const filters = new URL(req.url, "http://localhost").searchParams;
            return json(req, res, 200, await services.customers.list({
              view: filters.get("view") || "all",
              query: filters.get("query") || "",
              page: Number(filters.get("page") || 1),
              month: filters.has("month") ? Number(filters.get("month")) : undefined,
            }));
          }
          if (!parts.length && req.method === "POST")
            return json(req, res, 201, await services.customers.save(null, await body(req, 2000)));
          if (parts.length === 1 && req.method === "PUT")
            return json(req, res, 200, await services.customers.save(key, await body(req, 2000)));
          if (parts.length === 2 && parts[1] === "birthday-link" && req.method === "POST")
            return json(req, res, 201, await services.customers.issueLink(key));
          throw fail(405, "METHOD_NOT_ALLOWED");
        }
        if(section==="checkout-test"){
          if(user.role!=="admin")throw fail(403,"FORBIDDEN");
          if(!checkoutTest)throw fail(503,"CHECKOUT_TEST_DISABLED");
          try {
            if(!parts.length&&req.method==="GET")return json(req,res,200,await checkoutTest.config());
            if(parts.length===1&&key==="quote"&&req.method==="POST"){const {stay,...rest}=await body(req,2000);if(Object.keys(rest).length)throw fail(400,"CHECKOUT_INVALID_REQUEST");return json(req,res,200,await checkoutTest.quote(stay,user));}
            if(parts.length===2&&key==="flow"&&req.method==="GET")return json(req,res,200,await checkoutTest.get(parts[1],user));
            if(parts.length===3&&key==='flow'&&parts[2]==='events'&&req.method==='GET'){
              if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==env.APP_ORIGIN))throw fail(403,'INVALID_ORIGIN');
              return await streamCheckout({req,res,checkout:checkoutTest,id:parts[1],user,connections:checkoutConnections});
            }
            if(parts.length===3&&key==="flow"&&req.method==="POST"){
              const data=await body(req,4000);
              if(parts[2]==="reserve"){if(Object.keys(data).some(k=>k!=="guest"))throw fail(400,"CHECKOUT_INVALID_REQUEST");return json(req,res,200,await checkoutTest.reserve(parts[1],data.guest,user));}
              if(parts[2]==="pix"){if(Object.keys(data).some(k=>k!=="retry")||("retry" in data&&typeof data.retry!=="boolean"))throw fail(400,"CHECKOUT_INVALID_REQUEST");return json(req,res,200,await checkoutTest.generatePix(parts[1],user,data));}
            }
            throw fail(404,"NOT_FOUND");
          }catch(e){return json(req,res,e.status||503,{error:/^(CHECKOUT_|ARTAX_|CIELO_|PIX_|NOT_FOUND)/.test(e.code||e.message)?e.code||e.message:"CHECKOUT_UNAVAILABLE"});}
        }
        if (section === "assistant")
          return assistantRoutes.admin(req, res, parts, json, user);
        if (
          section === "integrations" &&
          key === "artax-check" &&
          parts.length === 1 &&
          req.method === "POST"
        ) {
          if (user.role !== "admin") throw fail(403, "FORBIDDEN");
          if (Date.now() - lastArtaxCheck < 60000)
            throw fail(429, "TOO_MANY_ATTEMPTS");
          lastArtaxCheck = Date.now();
          const report = await probeArtax({ client: artaxClient });
          await services.saveIntegrationCheck("artax", report);
          return json(req, res, 200, report);
        }
        if (
          section === "integrations" &&
          key === "cielo-check" &&
          parts.length === 1 &&
          req.method === "POST"
        ) {
          if (user.role !== "admin") throw fail(403, "FORBIDDEN");
          if (Date.now() - lastCieloCheck < 60000)
            throw fail(429, "TOO_MANY_ATTEMPTS");
          lastCieloCheck = Date.now();
          const report = await probeCielo({
            client: createCieloClient({ env }),
          });
          await services.saveIntegrationCheck("cielo", report);
          return json(req, res, 200, report);
        }
        const allowed = permissions[user.role];
        const assets = services.mediaAssets ? await services.mediaAssets() : [];
        if (
          section === "gallery" &&
          key === "upload" &&
          parts.length === 1 &&
          req.method === "POST"
        ) {
          if (!mediaStore) throw fail(503, "MEDIA_STORAGE_NOT_CONFIGURED");
          const asset = await mediaStore.upload(req, {
            services,
            user,
            categories,
          });
          return json(req, res, 201, { asset: publicAsset(asset) });
        }
        if (
          section === "gallery" &&
          key === "catalog" &&
          parts.length === 1 &&
          req.method === "GET"
        )
          return json(req, res, 200, {
            photos: [
              ...mediaCatalog,
              ...assets.filter((a) => a.kind === "photo"),
            ].map(publicAsset),
            categories,
            videos: [
              ...publicGallery(null).videos,
              ...assets.filter((a) => a.kind === "video"),
            ].map(publicAsset),
            uploads: mediaStore ? await mediaStore.info() : { ready: false },
          });
        if (section === "audit") {
          const scopes = sections.filter((s) => allowed.includes(s));
          if (!key && req.method === "GET")
            return json(req, res, 200, {
              records: await services.audit(scopes),
            });
          if (!/^[A-Za-z0-9_-]{1,100}$/.test(key || ""))
            throw fail(400, "INVALID_ID");
          const record = await services.auditDetail(key);
          if (!record || !scopes.includes(record.section))
            throw fail(404, "NOT_FOUND");
          if (parts.length === 1 && req.method === "GET")
            return json(req, res, 200, record);
          if (
            parts.length === 2 &&
            parts[1] === "restore" &&
            req.method === "POST"
          ) {
            const value = await body(req);
            if (
              !["before", "after"].includes(value.version) ||
              !Number.isSafeInteger(value.revision)
            )
              throw fail(400, "INVALID_CONTENT");
            if (record.action.endsWith(".upload"))
              throw fail(400, "INVALID_CONTENT");
            const restored = validateSection(
              record.section,
              {
                ...record[value.version],
                revision: value.revision,
              },
              assets,
            );
            try {
              return json(
                req,
                res,
                200,
                await services.saveSection(record.section, restored, user, {
                  action: "restore",
                  source: key,
                }),
              );
            } catch (e) {
              if (e.message === "REVISION_CONFLICT") throw fail(409, e.message);
              throw e;
            }
          }
          throw fail(405, "METHOD_NOT_ALLOWED");
        }
        if (sections.includes(section) && !parts.length) {
          if (req.method === "GET")
            return json(
              req,
              res,
              200,
              services.readSection
                ? await services.readSection(section)
                : await services.content(),
            );
          if (req.method === "PUT") {
            const value = validateSection(
              section,
              await body(req, section === "gallery" ? 512000 : 65536),
              assets,
            );
            try {
              return json(
                req,
                res,
                200,
                services.saveSection
                  ? await services.saveSection(section, value, user)
                  : await services.saveContent(value, user),
              );
            } catch (e) {
              if (e.message === "REVISION_CONFLICT") throw fail(409, e.message);
              throw e;
            }
          }
          throw fail(405, "METHOD_NOT_ALLOWED");
        }
        if (section === "overview" && !parts.length && req.method === "GET") {
          const [bookings, payments, rooms, gallery, activity] =
            await Promise.all([
              allowed.includes("bookings") ? services.list("bookings") : [],
              allowed.includes("payments") ? services.list("payments") : [],
              services.readSection("rooms"),
              services.readSection("gallery"),
              allowed.includes("audit")
                ? services.audit(sections.filter((s) => allowed.includes(s)))
                : [],
            ]);
          return json(req, res, 200, {
            bookings,
            payments,
            categories: rooms.items.filter((r) => r.active).length,
            photos: gallery.photos.filter((p) => p.visible).length,
            videos: gallery.videos.filter((v) => v.visible).length,
            mediaTotal: gallery.photos.length + gallery.videos.length,
            activity: activity.slice(0, 5),
            storage: mediaStore ? await mediaStore.info() : { ready: false },
            limit: 100,
          });
        }
        if (
          ["bookings", "payments"].includes(section) &&
          key &&
          parts.length === 1 &&
          req.method === "GET"
        ) {
          if (!/^[A-Za-z0-9_-]{1,100}$/.test(key))
            throw fail(400, "INVALID_ID");
          const record = await services.record(section, key);
          if (!record) throw fail(404, "NOT_FOUND");
          return json(req, res, 200, record);
        }
        if (parts.length) throw fail(404, "NOT_FOUND");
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
                state: env.ARTAX_PRIVATE_API_KEY ? "configured" : "pending",
                stateLabel: env.ARTAX_PRIVATE_API_KEY
                  ? "Em validação"
                  : "Aguardando chave",
                detail:
                  "Consulta de categorias, quartos, planos e disponibilidade preparada no servidor. O teste verifica os cadastros publicados na API. Reservas e cobranças aguardam homologação.",
                verification: services.integrationCheck
                  ? await services.integrationCheck("artax")
                  : null,
              },
              {
                id: "cielo",
                name: "Cielo E-commerce",
                state:
                  env.CIELO_MERCHANT_ID && env.CIELO_MERCHANT_KEY
                    ? "configured"
                    : "pending",
                detail:
                  "Credenciais cadastradas não habilitam cobrança. Notificações recebidas no servidor; checkout, Pix e autenticação do cartão aguardam homologação.",
                stateLabel: "Em validação",
                verification: services.integrationCheck
                  ? await services.integrationCheck("cielo")
                  : null,
                webhookReady: !!services.notifications,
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
                name: "Google Tag Manager",
                state: "configured",
                stateLabel: "Contêiner configurado",
                detail:
                  `Contêiner ${GTM_CONTAINER_ID} carregado nas páginas públicas independentemente da escolha de cookies, com consentimento negado por padrão. A escolha controla o armazenamento de mensuração. As tags e conversões são gerenciadas no Google Tag Manager; os relatórios de campanhas exigem conexão própria.`,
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
