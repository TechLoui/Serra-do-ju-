export const GTM_CONTAINER_ID = "GTM-PFQB9SH9";
export const CONSENT_KEY = "sj-consent-v2";
const publicHosts = new Set(["serradojua.com.br", "www.serradojua.com.br", "serra-do-ju-production.up.railway.app"]);
const denied = { ad_storage:"denied", analytics_storage:"denied", ad_user_data:"denied", ad_personalization:"denied" };
let initialized = false;
let configured = false;
const consentState = choice => choice === 'all'
  ? { ...denied, ad_storage:'granted', analytics_storage:'granted' }
  : { ...denied };

export function readConsent() {
  try {
    const value = JSON.parse(localStorage.getItem(CONSENT_KEY));
    return ["all", "essential"].includes(value?.choice) ? value : null;
  } catch { return null; }
}

function applyConsent(choice) {
  if (!initialized) return;
  window.gtag("consent", "update", consentState(choice));
}

function loadContainer() {
  if (configured) return;
  configured = true;
  const cleanReferrer = (() => {
    try { const referrer = new URL(document.referrer); return referrer.origin + referrer.pathname; }
    catch { return ""; }
  })();
  window.gtag("set", {
    page_location: location.origin + location.pathname,
    page_referrer: cleanReferrer,
    allow_ad_personalization_signals: false,
    allow_enhanced_conversions: false,
    ads_data_redaction: true,
    url_passthrough: false,
  });
  window.dataLayer.push({ 'gtm.start':Date.now(), event:'gtm.js' });
  const script = document.createElement("script");
  script.id = "serra-google-tag";
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_CONTAINER_ID;
  document.head.append(script);
}

export function saveConsent(choice) {
  if (!["all", "essential"].includes(choice)) return false;
  let saved = true;
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, updatedAt:new Date().toISOString() })); }
  catch { saved = false; }
  applyConsent(choice);
  return saved;
}

function checkoutConsent() {
  const banner = document.createElement("section");
  banner.className = "ads-consent-notice";
  banner.setAttribute("aria-label", "Preferências de cookies");
  banner.hidden = !!readConsent();
  banner.innerHTML = `<p><strong>Sua privacidade, sua escolha.</strong></p>
    <p>Além dos cookies essenciais, você pode permitir cookies para medir os acessos e anúncios da pousada.</p>
    <div><button type="button" class="secondary" data-consent="essential">Só o essencial</button>
    <button type="button" class="primary" data-consent="all">Permitir mensuração</button></div>`;
  document.body.append(banner);
  const preferences = document.createElement("button");
  preferences.type = "button";
  preferences.className = "cookie-preferences";
  preferences.textContent = "Preferências de cookies";
  preferences.addEventListener("click", () => { banner.hidden = false; });
  document.querySelector("footer")?.append(preferences);
  banner.addEventListener("click", event => {
    const button = event.target.closest("[data-consent]");
    if (!button) return;
    saveConsent(button.dataset.consent);
    banner.hidden = true;
    preferences.focus();
  });
}

export function initGoogleTagManager() {
  if (initialized || !publicHosts.has(location.hostname) || /\/(admin|clientes)\b/.test(location.pathname)) return;
  initialized = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  // Advanced Consent Mode: container detection is independent from cookie consent.
  // Set consent before the GTM event and its asynchronous script can run.
  window.gtag("consent", "default", consentState(readConsent()?.choice));
  loadContainer();
  window.addEventListener("storage", event => { if (event.key === CONSENT_KEY) applyConsent(readConsent()?.choice); });
  const banner = document.querySelector("#cookie-banner");
  if (banner) {
    const copy = banner.querySelector(".cookie-copy");
    if (copy) copy.textContent = "Usamos cookies essenciais para o site funcionar. Você decide se permite cookies para medir acessos e anúncios.";
    const accept = banner.querySelector('[data-consent="all"]');
    if (accept) accept.textContent = "Permitir mensuração";
  } else if (location.pathname === "/reserva" || location.pathname === "/reserva.html") checkoutConsent();
}
