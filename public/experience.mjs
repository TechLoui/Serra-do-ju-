import { siteData } from "./site-data.mjs";
import { heroScenes } from "./hero-scenes.mjs";
import { createHeroPlayer } from "./hero-player.mjs";
import "./moments.mjs";
const home = location.pathname === "/" || location.pathname === "/index.html";
const hero = document.querySelector(".hero");
if (home && hero) {
  const first = document.querySelector("#hero-video"),
    second = first.cloneNode(false),
    control = document.querySelector("#hero-playback");
  second.removeAttribute("id");
  second.removeAttribute("src");
  second.removeAttribute("autoplay");
  second.preload = "none";
  first.after(second);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let configured = first.dataset.heroEnabled !== undefined,
    enabled = first.dataset.heroEnabled !== "false",
    visible = true,
    requested = !reduce.matches && !navigator.connection?.saveData,
    revealed = false,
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
  const fallback = setTimeout(reveal, 2500);
  if (reduce.matches) reveal();
  const canRun = () =>
    configured &&
    enabled &&
    requested &&
    visible &&
    !document.hidden &&
    !document.querySelector("dialog[open]") &&
    !document.body.classList.contains("menu-open");
  function button(active) {
    const playing = !active.paused && canRun();
    control.setAttribute(
      "aria-label",
      playing ? "Pausar vídeo de fundo" : "Reproduzir vídeo de fundo",
    );
    control.setAttribute("aria-pressed", String(playing));
    control.querySelector("span").textContent = playing ? "Ⅱ" : "▶";
  }
  const player = createHeroPlayer({
    layers: [first, second],
    scenes: heroScenes,
    canRun,
    onState: button,
    onFrame() {
      hero.classList.add("video-ready");
      if (!revealed && !revealTimer) revealTimer = setTimeout(reveal, 180);
    },
    onUnavailable: reveal,
  });
  if (!canRun()) first.pause();
  player.sync();
  control.hidden = !enabled;
  control.addEventListener("click", () => {
    requested = player.active.paused;
    player.sync();
  });
  reduce.addEventListener("change", () => {
    requested = !reduce.matches && !navigator.connection?.saveData;
    if (reduce.matches) reveal();
    player.sync();
  });
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      document.body.classList.toggle("hero-in-view", visible);
      player.sync();
    },
    { threshold: 0.12 },
  ).observe(hero);
  document.addEventListener("visibilitychange", () => player.sync());
  document.addEventListener("navigation:change", () => player.sync());
  document.querySelectorAll("dialog").forEach((dialog) =>
    new MutationObserver(() => player.sync()).observe(dialog, {
      attributes: true,
      attributeFilter: ["open"],
    }),
  );
  siteData.then((data) => {
    configured = true;
    enabled = data.content.heroVideoEnabled !== false;
    control.hidden = !enabled;
    if (!enabled || !requested) reveal();
    player.sync();
  });
}
