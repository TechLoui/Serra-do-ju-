// Filme original em duas camadas; a introdução acompanha o primeiro quadro reproduzido.
import { siteData } from "./site-data.mjs";
import "./moments.mjs";
const home = location.pathname === "/" || location.pathname === "/index.html";
const hero = document.querySelector(".hero");
const control = document.querySelector("#hero-playback");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
if (home && hero) {
  const first = document.querySelector("#hero-video");
  const second = first.cloneNode(true);
  second.removeAttribute("id");
  second.removeAttribute("loop");
  first.removeAttribute("loop");
  first.classList.add("is-active");
  first.after(second);
  const layers = [first, second];
  const scenes = [
    { src: "/assets/gallery/filme-6-original.mp4", start: 8 },
    { src: "/assets/gallery/filme-5-original.mp4", start: 7 },
    { src: "/assets/gallery/filme-1-original.mp4", start: 8 },
    { src: "/assets/gallery/filme-4-original.mp4", start: 10 },
  ];
  let active = first,
    scene = 0,
    prepared = -1,
    switching = false;
  let configured = false;
  let visible = true,
    enabled = true,
    requested = !reduce.matches && !navigator.connection?.saveData;
  let revealed = false,
    revealTimer;
  if (!reduce.matches) hero.classList.add("hero-intro-pending");
  function reveal() {
    if (revealed) return;
    revealed = true;
    clearTimeout(fallback);
    clearTimeout(revealTimer);
    hero.classList.remove("hero-intro-pending");
    hero.classList.add("hero-intro-started");
  }
  // Em conexão lenta ou autoplay bloqueado, a abertura continua utilizável.
  const fallback = setTimeout(reveal, 3200);
  if (reduce.matches) reveal();
  const canRun = () =>
    configured &&
    requested &&
    visible &&
    !document.hidden &&
    !document.querySelector("dialog[open]") &&
    !document.body.classList.contains("menu-open");
  function updateButton() {
    const playing = !active.paused;
    control.setAttribute(
      "aria-label",
      playing ? "Pausar vídeo de fundo" : "Reproduzir vídeo de fundo",
    );
    control.setAttribute("aria-pressed", String(playing));
    control.querySelector("span").textContent = playing ? "Ⅱ" : "▶";
  }
  function load(layer, index) {
    const clip = scenes[index];
    layer.dataset.scene = String(index);
    layer.muted = layer.defaultMuted = true;
    layer.preload = "metadata";
    layer.onloadedmetadata = () => {
      layer.currentTime = clip.start;
    };
    layer.src = clip.src;
    layer.load();
  }
  function prepare() {
    const index = (scene + 1) % scenes.length;
    if (prepared === index) return;
    prepared = index;
    load(
      layers.find((layer) => layer !== active),
      index,
    );
  }
  async function switchScene() {
    const next = layers.find((layer) => layer !== active);
    if (switching || next.readyState < 3 || !canRun()) return;
    switching = true;
    const old = active;
    try {
      await next.play();
      if (!canRun()) {
        next.pause();
        return;
      }
      active = next;
      scene = +next.dataset.scene;
      next.classList.add("is-active");
      old.classList.remove("is-active");
      updateButton();
      setTimeout(() => {
        old.pause();
        prepared = -1;
        switching = false;
      }, 700);
    } catch {
      switching = false;
    } finally {
      if (active === old) switching = false;
    }
  }
  async function sync() {
    if (!canRun()) {
      layers.forEach((layer) => layer.pause());
      updateButton();
      return;
    }
    if (!active.getAttribute("src")) load(active, scene);
    try {
      await active.play();
    } catch {
      reveal();
    }
    updateButton();
  }
  for (const layer of layers) {
    layer.addEventListener("playing", () => {
      if (layer !== active) return;
      hero.classList.add("video-ready");
      if (!revealed && !revealTimer) revealTimer = setTimeout(reveal, 550);
      updateButton();
    });
    layer.addEventListener("pause", () => {
      if (layer === active) updateButton();
    });
    layer.addEventListener("timeupdate", () => {
      if (layer !== active || !canRun()) return;
      if (layer.currentTime >= scenes[scene].start + 2) prepare();
      if (layer.currentTime >= scenes[scene].start + 6) switchScene();
    });
    layer.addEventListener("ended", () => {
      if (layer !== active || !canRun()) return;
      if (
        prepared !== -1 &&
        layers.find((other) => other !== active).readyState >= 3
      )
        switchScene();
      else {
        layer.currentTime = scenes[scene].start;
        sync();
      }
    });
    layer.addEventListener("error", () => {
      if (layer !== active) return;
      hero.classList.remove("video-ready");
      reveal();
      updateButton();
    });
  }
  control.addEventListener("click", () => {
    requested = active.paused;
    sync();
  });
  reduce.addEventListener("change", () => {
    requested = enabled && !reduce.matches && !navigator.connection?.saveData;
    if (reduce.matches) reveal();
    sync();
  });
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      document.body.classList.toggle("hero-in-view", visible);
      sync();
    },
    { threshold: 0.12 },
  ).observe(hero);
  document.addEventListener("visibilitychange", sync);
  document.addEventListener("navigation:change", sync);
  document
    .querySelectorAll("dialog")
    .forEach((dialog) =>
      new MutationObserver(sync).observe(dialog, {
        attributes: true,
        attributeFilter: ["open"],
      }),
    );
  siteData.then((data) => {
    configured = true;
    enabled = data.content.heroVideoEnabled !== false;
    control.hidden = !enabled;
    requested = enabled && !reduce.matches && !navigator.connection?.saveData;
    if (!enabled || !requested) reveal();
    sync();
  });
}
