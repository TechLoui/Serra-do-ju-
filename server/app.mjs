import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.mjs";
import {renderPage,pageNames} from '../public/page-templates.mjs';
import {deliveredVideo} from '../public/video-delivery.mjs';
import {deliveredVideos} from '../public/video-delivery-data.mjs';
import {sendStatic,cachePolicy,fileETag,isFresh} from './static-response.mjs';
import { firebaseServices } from "./firebase.mjs";
import { createMediaStore } from "./media.mjs";
import { createCieloClient } from "./cielo-client.mjs";
import { createCieloWorker } from "./cielo-notifications.mjs";
import { createArtaxClient } from "./artax-client.mjs";
import { createArtaxBudget } from "./artax-budget.mjs";
import { createPiriaClient } from "./piria-client.mjs";
import { createAssistant } from "./assistant.mjs";
import {readPiriaContext} from './piria-context.mjs';
import {createControlledCheckout} from "./checkout-test.mjs";
import {createArtaxBookingClient} from "./artax-booking.mjs";
import {createPixClient} from "./pix-client.mjs";
import {createBookingCatalogue} from './booking-catalogue.mjs';
import {createChatBooking} from './chat-booking.mjs';
import {createBookingContinuation} from './booking-continuation.mjs';
import {publicSiteData,sectionDefault} from './cms.mjs';
import {createRealBooking} from './real-booking.mjs';
import {publicPage,publicImage,officialHost,seoDocument,robotsTxt,sitemapXml,PUBLIC_ROBOTS} from './seo.mjs';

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
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self'; font-src 'self'; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};
const publicSiteCsp = headers['Content-Security-Policy']
  .replace("script-src 'self'", "script-src 'self' https://www.googletagmanager.com https://www.googleadservices.com https://www.google.com")
  .replace("connect-src 'self'", "connect-src 'self' https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://www.google.com https://www.google.com.br https://ad.doubleclick.net")
  + '; frame-src https://www.googletagmanager.com';
// Songbird posts the challenge inside its iframe to the HTTPS ACS chosen by each issuer.
const cardCheckoutCsp = publicSiteCsp
  .replace("script-src 'self'", "script-src 'self' https://mpi.braspag.com.br https://www.pagador.com.br https://*.cardinaltrusted.com https://*.cardinalcommerce.com")
  .replace("connect-src 'self'", "connect-src 'self' https://www.pagador.com.br https://transaction.cieloecommerce.cielo.com.br https://*.cardinaltrusted.com https://*.cardinalcommerce.com")
  .replace("form-action 'self'", "form-action 'self' https:")
  .replace('frame-src https://www.googletagmanager.com', 'frame-src https:');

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
  piriaClient,
  checkoutTestService,
  realBookingService,
} = {}) {
  const root = await realpath(publicRoot);
  if (env.MEDIA_STORAGE_PATH) await mediaStore.info();
  const artaxBudget = createArtaxBudget();
  const artax = artaxClient || createArtaxClient({ env, budget: artaxBudget, maxRequestsPerMinute: 90 }),
    piria = piriaClient || createPiriaClient({ env });
  const catalogue=createBookingCatalogue({
    artax,env,readSite:()=>publicSiteData(services),
    readPromotions:()=>services?.readSection ? services.readSection("promotions") : sectionDefault("promotions"),
    readTerms:()=>services?.readSection ? services.readSection('booking-terms') : sectionDefault('booking-terms'),
  }),readBilling=()=>services?services.readSection('billing'):sectionDefault('billing');
  const bookingsClient = createArtaxBookingClient({ env, budget: artaxBudget });
  const realBooking=realBookingService||createRealBooking({store:services?.realBookingStore,payments:services?.paymentStore,customers:services?.customers,catalogue,readBilling,bookings:bookingsClient,pix:createPixClient({env}),cielo:createCieloClient({env}),env});
  const continuation=createBookingContinuation({store:services?.continuationStore,catalogue,readBilling,realBooking,origin:env.BOOKING_PUBLIC_ORIGIN||env.APP_ORIGIN||'http://localhost:3000'});
  const chatBooking=createChatBooking({store:services?.chatBookingStore,realBooking,catalogue,sendNotice:piria.sendBookingNotice?value=>piria.sendBookingNotice(value):null});
  const assistant = services?.assistantStore
    ? createAssistant({
        store: services.assistantStore,
        model: piria,
        artax,
        catalogue,
        continuation,
        chatBooking:services?.chatBookingStore?chatBooking:null,
        readSection: (section) => services.readSection(section),
        origin: env.APP_ORIGIN || "http://localhost:3000",
        dailyLimit: Math.min(
          1000,
          Math.max(1, Number(env.ASSISTANT_DAILY_TURN_LIMIT) || 300),
        ),
      })
    : null;
  const checkoutTest=checkoutTestService||(services?.checkoutTestStore?createControlledCheckout({store:services.checkoutTestStore,payments:services.paymentStore,artax,bookings:bookingsClient,pix:createPixClient({env}),env,readSection:section=>services.readSection(section)}):null);
  const api = createApi({
    services,
    env,
    mediaStore,
    artaxClient: artax,
    artaxBudget,
    assistant,
    piria,
    checkoutTest,
    continuation,
    chatBooking,
  });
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

      if(pathname==='/robots.txt'||pathname==='/sitemap.xml'){
        const official=officialHost(req.headers.host),isSitemap=pathname==='/sitemap.xml';
        const document=isSitemap?sitemapXml():official?robotsTxt():'User-agent: *\nDisallow: /\n';
        return send(req,res,200,document,isSitemap?'application/xml; charset=utf-8':'text/plain; charset=utf-8',{'Cache-Control':'public, max-age=300','X-Robots-Tag':official?PUBLIC_ROBOTS:'noindex, nofollow'});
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
      if(pathname.endsWith('/')&&pageRoutes.includes(pathname.slice(0,-1)))return send(req,res,301,'','text/plain; charset=utf-8',{Location:pathname.slice(0,-1)});
      const fileRoute =
        pathname === "/atualizar-nascimento" ? "/customer-birthday.html" : pathname === '/reserva' ? '/reserva.html' : pathname === "/admin" || pathname === "/login"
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
        const info=await stat(resolved),{size}=info,etag=fileETag(info),modified=info.mtime.toUTCString();
        const cachedHeaders={...headers,'Content-Type':type,'Cache-Control':cachePolicy(pathname,type,env.NODE_ENV==='production'),ETag:etag,'Last-Modified':modified,'Accept-Ranges':'bytes'};
        if(isFresh(req,etag,info.mtime)){res.writeHead(304,cachedHeaders);res.end();return;}
        if(req.headers['if-range']&&req.headers['if-range']!==etag&&!(Number.isFinite(Date.parse(req.headers['if-range']))&&Date.parse(req.headers['if-range'])>=Math.floor(info.mtimeMs/1000)*1000))delete req.headers.range;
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
          ...cachedHeaders,
          "Content-Type": type,
          "Content-Length": end - start + 1,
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
      const proxiedCheckout=pathname==='/reserva'&&req.headers['x-serra-checkout-proxy']==='hostinger';
      if(proxiedCheckout){
        content=Buffer.from(content.toString('utf8')
          .replace('src="/reserva.mjs','src="/__serra_checkout/reserva.mjs')
          .replace(/href="\/(reserva|room-picker)\.css/g,'href="/__serra_checkout/$1.css'));
      }
      if (path.basename(resolved) === "index.html") {
        if(pageNames[pathname]){
          content=Buffer.from(content.toString('utf8').replace('<body class="hero-in-view">','<body class="inner-page">').replace(/<title>[\s\S]*?<\/title>/,`<title>${pageNames[pathname]} · Serra do Juá | Pirenópolis</title>`).replace(/<link\b(?=[^>]*rel="preload")(?=[^>]*as="image")[^>]*>/g,'').replace(/<main id="conteudo">[\s\S]*?<\/main>/,`<main id="conteudo"><div id="page-content">${renderPage(pathname)}</div></main>`));
        }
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
              'data-initial-hero="hero-pool"',
              videoEnabled
                ? `src="${deliveredVideo('hero-pool',{compact:req.headers['sec-ch-ua-mobile']==='?1'||/Mobile|Android/i.test(req.headers['user-agent']||'')})}" autoplay data-hero-enabled="true"`
                : 'data-hero-enabled="false"',
            ),
        );
        const posters=deliveredVideos['hero-pool']?.posters;
        if(isHome&&posters)content=Buffer.from(content.toString('utf8').replaceAll('assets/hero/desktop.webp',posters.desktop.src).replaceAll('assets/hero/mobile.webp',posters.compact.src));
      }
      const allowCardScripts=pathname==='/reserva'&&env.BOOKING_CARD_ENABLED==='true';
      if(publicPage(pathname))content=Buffer.from(seoDocument(pathname,content.toString('utf8')));
      const publicTrackingPage = ['index.html', 'reserva.html'].includes(path.basename(resolved));
      await sendStatic(req,res,content,type,headers,{'Cache-Control':cachePolicy(pathname,type,env.NODE_ENV==='production'),...((publicPage(pathname)||publicImage(pathname))&&officialHost(req.headers.host)?{'X-Robots-Tag':PUBLIC_ROBOTS}:{}),...(publicTrackingPage?{'Content-Security-Policy':allowCardScripts?cardCheckoutCsp:publicSiteCsp}:{}),...(pathname==='/reserva'?{Vary:'Accept-Encoding, X-Serra-Checkout-Proxy'}:{}),...(path.basename(resolved)==='index.html'?{Vary:'Accept-Encoding, Sec-CH-UA-Mobile, User-Agent, Save-Data'}:{})});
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
      syncPaidBooking: realBooking.syncPaidPayment,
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
  if(services?.chatBookingStore){let timer;const tick=()=>chatBooking.tick().catch(()=>console.error('Acompanhamento de Pix aguarda nova consulta.'));server.once('listening',()=>{void tick();timer=setInterval(()=>void tick(),10000);timer.unref();});server.once('close',()=>clearInterval(timer));}
  if(piria.configured&&piria.syncContext&&services?.assistantStore&&services.readSection){
    let syncTimer;
    const sync=async()=>{try{await piria.syncContext(await readPiriaContext({readSection:services.readSection,store:services.assistantStore}));}catch{/* A aba Piria permite revisar e repetir a sincronização. */}};
    server.once('listening',()=>{void sync();syncTimer=setInterval(()=>void sync(),60000);syncTimer.unref();});
    server.once('close',()=>clearInterval(syncTimer));
  }
  if (services?.assistantStore) {
    let cleanupTimer;
    const cleanup = () =>
      services.assistantStore
        .cleanup()
        .catch(() =>
          console.error("Limpeza de atendimentos aguarda nova tentativa."),
        );
    server.once("listening", () => {
      void cleanup();
      cleanupTimer = setInterval(() => {
        void cleanup();
      }, 3600000);
      cleanupTimer.unref();
    });
    server.once("close", () => {
      clearInterval(cleanupTimer);
    });
  }
  return server;
}
