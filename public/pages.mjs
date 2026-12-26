import {openPhotoPreview} from './photo-preview.mjs';
import {escapeHTML as esc} from './domain.mjs';
import {pageNames as names,renderPage} from './page-templates.mjs';
const path=location.pathname.replace(/\/$/,'')||'/';
const $=s=>document.querySelector(s);
if(names[path]){
 document.body.classList.add('inner-page');if(!document.querySelector('link[rel="canonical"]'))document.title=`${names[path]} · Serra do Juá | Pirenópolis`;
 const main=$('#conteudo');let article=$('#page-content');
 if(!article){main.innerHTML='<div id="page-content">'+renderPage(path)+'</div>';article=$('#page-content');}
 if(!document.querySelector('link[rel="canonical"]'))document.querySelector('meta[name="description"]').content=article.querySelector('.page-hero>div>p:not(.eyebrow)')?.textContent||'Conheça a Serra do Juá em Pirenópolis.';
 document.querySelectorAll('#main-nav a').forEach(a=>{if(a.pathname===path){a.classList.add('active');a.setAttribute('aria-current','page');}});
 if(path==='/bistro'||path==='/galeria')loadMedia();
}
let photos = [],
  filtered = [],
  shown = 24,
  category = "all";
async function loadMedia() {
  try {
    const response = await fetch("/api/gallery");
    if (!response.ok) throw new Error();
    const manifest = await response.json();
    photos = manifest.photos;
    if (path === "/bistro") {
      filtered = photos
        .filter((p) => p.category === "bistro")
        .filter((_, i) => [8, 24, 35, 48].includes(i))
        .slice(0, 4);
      $("#bistro-photos").innerHTML = filtered
        .map(
          (p, i) =>
            `<button data-full-photo="${i}" aria-label="Ampliar: ${esc(p.alt)}"><img src="${p.thumb}" alt="${esc(p.alt)}" loading="lazy" width="${p.width}" height="${p.height}"></button>`,
        )
        .join("");
      return;
    }
    const requested = new URLSearchParams(location.search).get("ambiente");
    if (manifest.categories[requested]) category = requested;
    $("#gallery-filters").innerHTML = Object.entries({
      all: "Todos os ambientes",
      ...manifest.categories,
    })
      .map(
        ([id, label]) =>
          `<button data-category="${id}" aria-pressed="${category === id}">${label}</button>`,
      )
      .join("");
    renderPhotos();
    $("#gallery-filters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-category]");
      if (!b) return;
      category = b.dataset.category;
      shown = 24;
      history.replaceState(
        null,
        "",
        category === "all" ? "/galeria" : "/galeria?ambiente=" + category,
      );
      renderPhotos();
    });
    $("#load-more").addEventListener("click", () => {
      const previous = shown;
      shown += 24;
      renderPhotos();
      $("#photo-grid").children[previous]?.focus({ preventScroll: true });
    });
    const videos = manifest.videos;
    $("#films-grid").innerHTML = videos
      .map(
        (v) =>
          `<figure><div class="film-player"><video controls playsinline preload="none" poster="${v.poster}" aria-label="${esc(v.title)}"><source src="${v.src}" type="${esc(v.mimeType || "video/mp4")}"></video></div></figure>`,
      )
      .join("");
    document.querySelectorAll("video").forEach((v) =>
      v.addEventListener("play", () =>
        document.querySelectorAll("video").forEach((other) => {
          if (other !== v) other.pause();
        }),
      ),
    );
  } catch {
    $("#photo-count") &&
      ($("#photo-count").textContent =
        "Não foi possível carregar o acervo. Atualize a página para tentar novamente.");
  }
}
function renderPhotos() {
  filtered = photos.filter(
    (p) => category === "all" || p.category === category,
  );
  $("#photo-grid").innerHTML = filtered
    .slice(0, shown)
    .map(
      (p, i) =>
        `<button class="photo-tile" data-full-photo="${i}" aria-label="Ampliar: ${esc(p.alt)}"><img src="${p.thumb}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy"><span aria-hidden="true">↗</span></button>`,
    )
    .join("");
  $("#photo-count").textContent =
    `${Math.min(shown, filtered.length)} de ${filtered.length} fotografias`;
  $("#load-more").hidden = shown >= filtered.length;
  document
    .querySelectorAll("[data-category]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.category === category)),
    );
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-full-photo]");
  if (button) openPhotoPreview(filtered, +button.dataset.fullPhoto, button);
});
