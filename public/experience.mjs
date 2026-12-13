import { siteData } from "./site-data.mjs";
import { heroScenes } from "./hero-scenes.mjs";
import { createHeroPlayer } from "./hero-player.mjs";
import "./moments.mjs";
import './home-films.mjs';
const home = location.pathname === "/" || location.pathname === "/index.html";
const hero = document.querySelector(".hero");
if (home && hero) {
  // Mede a dobra real, inclusive notebooks baixos e mudanças de orientação.
  new ResizeObserver(([entry]) => {
    hero.style.setProperty("--hero-width", `${entry.contentRect.width}px`);
    hero.style.setProperty("--hero-height", `${entry.contentRect.height}px`);
  }).observe(hero);
  const first = document.querySelector("#hero-video"),
    second = first.cloneNode(false);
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
    revealTimer=null;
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
  const nativeSupported=!!first.canPlayType('video/mp4; codecs="hvc1"');
  const scenes=heroScenes.map(scene=>({...scene,src:nativeSupported?scene.src:scene.compatibleSrc}));
  const player = createHeroPlayer({
    layers: [first, second],
    scenes,
    canRun,
    onFrame() {
      hero.classList.add("video-ready");
      if (!revealed && !revealTimer) revealTimer = setTimeout(reveal, 180);
    },
    onUnavailable: reveal,
  });
  if (!canRun()) first.pause();
  player.sync();
  reduce.addEventListener("change", () => {
    requested = !reduce.matches && !navigator.connection?.saveData;
    if (reduce.matches) reveal();
    player.sync();
  });
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      if(!visible&&revealed&&!reduce.matches){revealed=false;clearTimeout(revealTimer);revealTimer=null;hero.classList.remove('hero-intro-started');hero.classList.add('hero-intro-pending');}
      player.sync();
      if(visible&&!canRun())reveal();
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
    if (!enabled || !requested) reveal();
    player.sync();
  });
}
