// Filme decorativo: respeita movimento reduzido e economia de dados.
import { siteData } from "./site-data.mjs";
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width: 760px)");
const hero = document.querySelector(
  document.body.classList.contains("inner-page") ? ".page-hero" : ".hero",
);
const video = document.querySelector("#hero-video");
const control = document.querySelector("#hero-playback");
const isHome = location.pathname === "/" || location.pathname === "/index.html";
let visible = true;
let videoEnabled = (await siteData).content.heroVideoEnabled !== false;
let wantsPlayback =
  videoEnabled && !reduce.matches && !navigator.connection?.saveData;
let playing = false;

function updateButton() {
  if (!control) return;
  control.setAttribute(
    "aria-label",
    playing ? "Pausar vídeo de fundo" : "Reproduzir vídeo de fundo",
  );
  control.setAttribute("aria-pressed", String(playing));
  control.querySelector("span").textContent = playing ? "Ⅱ" : "▶";
}
function chooseSource() {
  const source = `/assets/hero/${mobile.matches ? "mobile" : "desktop"}.mp4`;
  if (video.getAttribute("src") === source) return;
  hero.classList.remove("video-ready");
  video.src = source;
  video.muted = true;
  video.defaultMuted = true;
  video.load();
}
async function syncVideo() {
  if (!isHome || !video) return;
  if (
    !visible ||
    document.hidden ||
    document.querySelector("dialog[open]") ||
    document.body.classList.contains("menu-open") ||
    !wantsPlayback
  ) {
    video.pause();
    return;
  }
  chooseSource();
  try {
    await video.play();
  } catch {
    playing = false;
    updateButton();
  }
}
if (hero && "IntersectionObserver" in window) {
  new IntersectionObserver(
    (entries) => {
      visible = entries[0].isIntersecting;
      document.body.classList.toggle("hero-in-view", visible);
      syncVideo();
    },
    { threshold: 0.12 },
  ).observe(hero);
}
if (isHome && video) {
  control.hidden = !videoEnabled;
  video.addEventListener("playing", () => {
    playing = true;
    hero.classList.add("video-ready");
    updateButton();
  });
  video.addEventListener("pause", () => {
    playing = false;
    updateButton();
  });
  video.addEventListener("error", () => {
    hero.classList.remove("video-ready");
    playing = false;
    updateButton();
  });
  control.addEventListener("click", () => {
    wantsPlayback = !playing;
    syncVideo();
  });
  mobile.addEventListener("change", () => {
    if (wantsPlayback) syncVideo();
  });
  reduce.addEventListener("change", () => {
    wantsPlayback =
      videoEnabled && !reduce.matches && !navigator.connection?.saveData;
    syncVideo();
  });
  document.addEventListener("visibilitychange", syncVideo);
  document.addEventListener("navigation:change", syncVideo);
  new MutationObserver(syncVideo).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  syncVideo();
}

// Deslizamento nativo: toque, teclado e controles usam o mesmo carrossel.
const track = isHome && document.querySelector("#moments-track");
if (track) {
  const slides = [...track.children];
  const previous = document.querySelector("[data-carousel-prev]");
  const next = document.querySelector("[data-carousel-next]");
  const count = document.querySelector("#moment-count");
  let index = 0,
    frame = 0;
  const positions = () =>
    slides.map((slide) => slide.offsetLeft - slides[0].offsetLeft);
  function update() {
    frame = 0;
    const left = track.scrollLeft;
    const offsets = positions();
    index = offsets.reduce(
      (best, position, i) =>
        Math.abs(position - left) < Math.abs(offsets[best] - left) ? i : best,
      0,
    );
    count.textContent = `${String(index + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    previous.disabled = left < 4;
    next.disabled = left >= track.scrollWidth - track.clientWidth - 4;
  }
  function move(direction) {
    const offsets = positions();
    const target = Math.min(slides.length - 1, Math.max(0, index + direction));
    track.scrollTo({
      left: offsets[target],
      behavior: reduce.matches ? "instant" : "smooth",
    });
  }
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  track.addEventListener(
    "scroll",
    () => {
      if (!frame) frame = requestAnimationFrame(update);
    },
    { passive: true },
  );
  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      track.scrollTo({
        left: event.key === "Home" ? 0 : track.scrollWidth,
        behavior: reduce.matches ? "instant" : "smooth",
      });
    }
  });
  new ResizeObserver(update).observe(track);
  update();
}
