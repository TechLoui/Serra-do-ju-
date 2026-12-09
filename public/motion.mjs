// Efeitos acompanham a rolagem nativa: sem alterar o controle do visitante.
const header = document.querySelector("#header");
const site = document.querySelector("#public-site");
const chapter = document.querySelector(".scroll-chapter");
const sunset = document.querySelector(".sunset-section");
const ribbons = document.querySelector(".scroll-ribbons");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
let frame = 0;
function paintScroll() {
  frame = 0;
  if (site.hidden) return;
  const y = window.scrollY,
    vh = window.innerHeight;
  header.classList.toggle("is-scrolled", y > 55);
  if (y < 200 && !document.body.classList.contains("inner-page"))
    for (const link of document.querySelectorAll("#main-nav a.active")) {
      link.classList.remove("active");
      link.removeAttribute("aria-current");
    }
  header.style.setProperty(
    "--page-progress",
    clamp(y / Math.max(1, document.documentElement.scrollHeight - vh)),
  );
  document.body.classList.toggle("enhanced-motion", !reduceMotion.matches);
  if (reduceMotion.matches) return;
  site.style.setProperty("--hero-shift", `${Math.min(90, y * 0.12)}px`);
  site.style.setProperty("--hero-copy-shift", `${Math.min(50, y * 0.065)}px`);
  const rect = chapter.getBoundingClientRect();
  if (rect.bottom > 0 && rect.top < vh)
    chapter.style.setProperty(
      "--chapter-progress",
      clamp((vh - rect.top) / (rect.height + vh)),
    );
  const sun = sunset.getBoundingClientRect();
  if (sun.bottom > 0 && sun.top < vh) {
    const inset = clamp((sun.top - vh * 0.08) / (vh * 0.8)) * 11;
    sunset.style.setProperty("--sunset-inset", `${inset.toFixed(2)}%`);
    sunset.style.setProperty("--sunset-round", `${(inset * 7).toFixed(1)}px`);
    sunset.style.setProperty(
      "--sunset-shift",
      `${clamp((vh / 2 - sun.top) / vh, -1, 1) * 55}px`,
    );
  }
  const ribbon = ribbons.getBoundingClientRect();
  if (ribbon.bottom > 0 && ribbon.top < vh)
    ribbons.style.setProperty(
      "--ribbon-progress",
      clamp((vh - ribbon.top) / (vh + ribbon.height)),
    );
}
function queuePaint() {
  if (!frame) frame = requestAnimationFrame(paintScroll);
}
window.addEventListener("scroll", queuePaint, { passive: true });
window.addEventListener("resize", queuePaint, { passive: true });
window.addEventListener("hashchange", queuePaint);
reduceMotion.addEventListener("change", queuePaint);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) queuePaint();
});
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    document.querySelector("#main-nav").classList.contains("open")
  ) {
    document.querySelector("#main-nav").classList.remove("open");
    const toggle = document.querySelector(".mobile-toggle");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Abrir menu");
    toggle.focus();
  }
});
if ("IntersectionObserver" in window) {
  const links = [...document.querySelectorAll("#main-nav a")];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const link of links) {
          const current = link.hash === `#${entry.target.id}`;
          link.classList.toggle("active", current);
          if (current) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      }
    },
    { rootMargin: "-20% 0px -50% 0px", threshold: 0 },
  );
  for (const link of links) {
    const section = link.hash ? document.querySelector(link.hash) : null;
    if (section) observer.observe(section);
  }
}
queuePaint();
