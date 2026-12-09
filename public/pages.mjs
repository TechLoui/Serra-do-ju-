import { escapeHTML as esc } from "./domain.mjs";
const path = location.pathname.replace(/\/$/, "") || "/";
const $ = (s) => document.querySelector(s);
const whatsapp = "https://wa.me/5562991716468";
const names = {
  "/a-pousada": "A pousada",
  "/acomodacoes": "Acomodações",
  "/experiencias": "Experiências",
  "/bistro": "Forno & Serra",
  "/galeria": "Galeria",
  "/contato": "Como chegar",
  "/politicas": "Sua estadia",
};
const cta = (title = "Seu próximo respiro<br>pode ser aqui.") =>
  `<section class="page-reservation"><img src="/assets/generated/olive-horizon.webp" alt="" loading="lazy"><div><p class="eyebrow">Um tempo para você</p><h2>${title}</h2><p>Escolha a sua pausa. A gente cuida do acolhimento.</p><div class="page-actions"><button class="button light" data-book>Planejar minha estadia ↗</button><a href="${whatsapp}" target="_blank" rel="noopener" class="text-link">Falar com a Serra</a></div></div></section>`;
function hero(eyebrow, title, copy, img) {
  return `<section class="page-hero" data-scene="${img}"><img src="/assets/${img}.webp" alt="${esc(eyebrow)} na Serra do Juá" fetchpriority="high"><div><nav class="page-breadcrumb" aria-label="Caminho da página"><a href="/">Início</a><span aria-hidden="true">/</span><span>${names[path]}</span></nav><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${copy}</p><button class="button page-hero-reserve" data-book>Planejar minha estadia <span aria-hidden="true">↗</span></button></div><span class="page-hero-caption">Serra do Juá · Pirenópolis</span></section>`;
}
function image(src, alt) {
  return `<img src="/assets/${src}.webp" alt="${alt}" loading="lazy">`;
}
const pages = {
  "/a-pousada": () =>
    hero(
      "Hospedagem & natureza",
      "Tranquilidade<br><em>que acolhe.</em>",
      "Um projeto de família, onde a natureza entra e a pressa fica do lado de fora.",
      "view",
    ) +
    `<section class="page-story section"><div><p class="eyebrow">Nossa história</p><h2>Raízes fortes.<br><em>Portas abertas.</em></h2><p>A Serra nasceu em 2015, de um projeto de família e de uma nova vida em Pirenópolis. Desde então, receber de perto faz parte de quem somos.</p><p>Juá é o fruto do juazeiro: árvore de raízes firmes e sombra generosa no sertão. É desse acolhimento que vem o nosso nome — e o nosso jeito de cuidar.</p><a class="text-link" href="/acomodacoes">Encontre seu lugar ↗</a></div>${image("balcony", "Rede na varanda, com vista para a mata")}</section><section class="page-values section"><p class="eyebrow">Nosso jeito de estar no mundo</p><h2>Mais perto do essencial.</h2><div class="page-three"><article><span class="art-icon icon-leaf" aria-hidden="true"></span><h3>Natureza por perto</h3><p>Arquitetura que conversa com a paisagem, verde em volta e espaço para respirar.</p></article><article><span class="art-icon icon-cup" aria-hidden="true"></span><h3>Cuidado à mesa</h3><p>Café servido na sua mesa, com produtos locais, preparos da casa e atenção aos detalhes.</p></article><article><span class="art-icon icon-sun" aria-hidden="true"></span><h3>Escolhas conscientes</h3><p>Energia limpa, reciclagem e compostagem fazem parte do cuidado com o lugar que nos acolhe.</p></article></div></section>` +
    cta(),
  "/acomodacoes": () =>
    hero(
      "Acomodações",
      "O seu lugar<br><em>de desacelerar.</em>",
      "Janelas para o verde, varandas para ficar e o conforto de estar bem.",
      "room-view",
    ) +
    `<section class="section page-rooms"><div class="page-intro"><p class="eyebrow">Encontre o seu ninho</p><h2>Um descanso.<br><em>Diferentes jeitos de viver.</em></h2><p>Em todas as acomodações: ar-condicionado, Wi-Fi, frigobar, TV e amenities. Conheça as categorias e fale com a equipe para escolher a experiência ideal.</p></div><div class="category-grid">${[
      ["Confortável", "Acolhimento para uma pausa leve.", "UH 4"],
      [
        "Confortável · Varanda e Vista",
        "Abra espaço para o horizonte.",
        "UHs 1, 2 e 3",
      ],
      [
        "Superior · Varanda e Vista",
        "Conforto e paisagem para aproveitar devagar.",
        "UHs 5 e 6",
      ],
      [
        "Superior · Sacada Mata",
        "O verde bem perto do seu descanso.",
        "UHs 8, 9, 10 e 12",
      ],
      [
        "Premium · Varanda e Vista",
        "Um tempo especial, com o horizonte como companhia.",
        "UH 7",
      ],
      [
        "Premium · Sacada Mata",
        "Uma experiência especial em meio ao verde.",
        "UH 11",
      ],
    ]
      .map(
        ([title, copy, units], i) =>
          `<article class="category-card ${i > 3 ? "premium" : ""}"><span class="category-index">0${i + 1}${i > 3 ? " / Premium" : ""}</span><h3>${title}</h3><p>${copy}</p><span class="category-units">${units}</span><button class="text-link" data-book>Planejar minha estadia ↗</button></article>`,
      )
      .join(
        "",
      )}</div><p class="page-note">As fotos da galeria apresentam diferentes ambientes da pousada. A equipe confirma a unidade e suas características na consulta.</p><a href="/galeria?ambiente=acomodacoes" class="button outline">Explorar fotos das acomodações</a></section><section class="page-wide-image">${image("room-bath", "Ambiente de banho na Serra do Juá")}<div><p class="eyebrow">Dias para ficar junto</p><h2>O tempo de vocês.<br><em>Do jeito de vocês.</em></h2></div></section>` +
    cta(),
  "/experiencias": () =>
    hero(
      "Experiências",
      "Dias leves.<br><em>Memórias que ficam.</em>",
      "Do primeiro café à última luz do dia, aproveite os pequenos encontros da Serra.",
      "pool",
    ) +
    `<section class="section experience-editorial"><article>${image("breakfast", "Café da manhã servido na pousada")}<div><p class="eyebrow">01 / Despertar</p><h2>Manhãs com<br><em>gosto de casa.</em></h2><p>Café da manhã servido na mesa, com produtos locais, preparos frescos e receitas da casa. Um convite para começar o dia sem pressa.</p></div></article><article>${image("pool", "Piscina e vista para o horizonte")}<div><p class="eyebrow">02 / Desacelerar</p><h2>Entre um mergulho<br><em>e outro respiro.</em></h2><p>Piscina, redes, sala de sinuca e natureza por perto. Encontre o ritmo que faz bem para você.</p></div></article><article>${image("nature", "Espaço de descanso cercado de natureza")}<div><p class="eyebrow">03 / Cuidar</p><h2>Um momento<br><em>só seu.</em></h2><p>A sala de massagem convida ao cuidado. Consulte a equipe para conhecer as experiências disponíveis e combinar seu horário.</p></div></article><article>${image("sunset", "O pôr do sol na Serra do Juá")}<div><p class="eyebrow">04 / Ficar</p><h2>A melhor parte<br><em>é estar aqui.</em></h2><p>Um fim de tarde na varanda, uma boa conversa perto da lareira. Há dias que a gente gostaria que durassem um pouco mais.</p></div></article></section><section class="section page-packages"><p class="eyebrow">Para marcar um encontro</p><h2>Uma ocasião especial<br><em>merece carinho.</em></h2><div class="page-three">${["Boas-Vindas", "Quarto Romântico", "Quarto Celebração"].map((p, i) => `<article><span class="category-index">0${i + 1}</span><h3>${p}</h3><p>Converse com a equipe para conhecer os detalhes, valores e disponibilidade.</p><a class="text-link" href="${whatsapp}" target="_blank" rel="noopener">Combinar os detalhes ↗</a></article>`).join("")}</div></section>` +
    cta(),
  "/bistro": () =>
    hero(
      "Forno & Serra Bistrô",
      "À mesa,<br><em>a gente se encontra.</em>",
      "Sabores para compartilhar. Um bom vinho. Conversas que não olham o relógio.",
      "bistro",
    ) +
    `<section class="section page-story bistro-story"><div><img class="bistro-page-logo" src="/assets/bistro.png" alt="Forno & Serra Bistrô"><h2>Um encontro<br><em>de bons sabores.</em></h2><p>O Forno & Serra faz parte da experiência de estar aqui. Aconchego, sabores do forno e tempo para aproveitar a companhia.</p><p>Consulte a equipe para conhecer o cardápio, os horários e as condições para visitantes.</p><a class="button" href="${whatsapp}" target="_blank" rel="noopener">Falar com a equipe ↗</a></div>${image("bistro", "Ambiente acolhedor do Forno & Serra")}</section><section class="section page-mini-gallery"><div class="section-head"><div><p class="eyebrow">Um aperitivo</p><h2>Antes de provar,<br><em>um primeiro olhar.</em></h2></div><a href="/galeria?ambiente=bistro" class="text-link">Ver todas as fotos ↗</a></div><div id="bistro-photos" class="mini-photo-grid"></div></section>` +
    cta("Bons encontros.<br><em>Dentro e fora da mesa.</em>"),
  "/contato": () =>
    hero(
      "Como chegar",
      "O caminho<br><em>até o seu descanso.</em>",
      "Estamos em Pirenópolis, Goiás. O próximo passo pode ser uma boa conversa.",
      "nature",
    ) +
    `<section class="section contact-editorial"><div><p class="eyebrow">Vamos conversar</p><h2>Estamos<br><em>por aqui.</em></h2><p>Para consultar disponibilidade, organizar uma surpresa ou tirar uma dúvida, fale com nossa equipe.</p><div class="contact-details"><a href="${whatsapp}" target="_blank" rel="noopener"><span>WhatsApp</span><strong>(62) 99171-6468 ↗</strong></a><a href="mailto:reservas@serradojua.com.br"><span>E-mail</span><strong>reservas@serradojua.com.br</strong></a><a href="https://www.instagram.com/serradojua/" target="_blank" rel="noopener"><span>Instagram</span><strong>@serradojua ↗</strong></a></div></div><aside class="address-card"><img src="/assets/tree.png" alt="" loading="lazy"><p class="eyebrow">Pirenópolis · Goiás</p><h3>Serra do Juá</h3><address>Rua Nossa Senhora Santana<br>Quadra 6, Lote 8 · Mata do Sobrado<br>Pirenópolis, GO · CEP 72986-225</address><a class="button" href="https://www.google.com/maps/search/?api=1&query=Serra+do+Ju%C3%A1+Piren%C3%B3polis" target="_blank" rel="noopener">Abrir rota no mapa ↗</a><p class="page-note">Planejando chegar entre 0h e 7h? Combine a recepção com a equipe com antecedência.</p></aside></section>` +
    cta(),
  "/politicas": () =>
    hero(
      "Antes de chegar",
      "Tudo combinado.<br><em>Descanso mais leve.</em>",
      "Algumas informações para planejar sua estadia.",
      "balcony",
    ) +
    `<section class="section stay-info"><h2>O que você precisa saber.</h2>${[
      ["Café da manhã e estacionamento", "Estão incluídos na hospedagem."],
      [
        "Pets",
        "Recebemos pets de pequeno porte, mediante taxa adicional. Consulte as condições com a equipe.",
      ],
      [
        "Crianças",
        "Crianças de até 2 anos não pagam. A partir de 3 anos, a cobrança segue a tarifa de adulto. Confirme a acomodação adequada com a equipe.",
      ],
      [
        "Chegada e saída",
        "Confirme os horários de check-in e check-out antes de reservar. Para chegar entre 0h e 7h, agende a recepção.",
      ],
      [
        "Acessibilidade",
        "A estrutura atual não conta com acessibilidade para cadeirantes. Nossa equipe pode esclarecer as condições de circulação antes da sua visita.",
      ],
      [
        "Reservas e pagamento",
        "Condições de pagamento, eventual desconto Pix, prazos e regras de cancelamento serão apresentados na consulta e na confirmação da reserva.",
      ],
    ]
      .map(
        ([title, text]) =>
          `<details><summary>${title}</summary><p>${text}</p></details>`,
      )
      .join(
        "",
      )}<a class="button" href="${whatsapp}" target="_blank" rel="noopener">Tirar uma dúvida ↗</a></section>` +
    cta(),
};
function galleryPage() {
  return (
    hero(
      "Galeria de fotos e filmes",
      "Um olhar.<br><em>Muitos jeitos de sentir.</em>",
      "Passeie pelos ambientes. Imagine os dias. A Serra já começa a acolher você.",
      "hero",
    ) +
    `<section class="section full-gallery"><div class="gallery-toolbar"><div><p class="eyebrow">O nosso lugar, por inteiro</p><h2>Escolha o seu olhar.</h2></div><a class="text-link" href="#filmes">Assistir aos filmes ↓</a></div><div id="gallery-filters" class="gallery-filters" role="group" aria-label="Filtrar fotos por ambiente"></div><p id="photo-count" class="page-note" role="status"></p><div id="photo-grid" class="photo-grid"></div><div class="gallery-more"><button class="button outline" id="load-more">Ver mais fotos</button></div></section><section class="section films-section" id="filmes"><div class="section-head"><div><p class="eyebrow">A Serra em movimento</p><h2>Um pouquinho<br><em>de estar aqui.</em></h2></div><p>O café, o pôr do sol, uma noite à mesa.<br>Instantes reais da nossa pousada.</p></div><div id="films-grid" class="films-grid"></div></section>` +
    cta()
  );
}
if (names[path]) {
  document.body.classList.add("inner-page");
  document.title = `${names[path]} · Serra do Juá | Pirenópolis`;
  const main = $("#conteudo"),
    home = document.createElement("div");
  home.hidden = true;
  home.id = "home-content";
  while (main.firstChild) home.append(main.firstChild);
  main.append(home);
  const article = document.createElement("div");
  article.id = "page-content";
  article.innerHTML = path === "/galeria" ? galleryPage() : pages[path]();
  main.append(article);
  document.querySelector('meta[name="description"]').content =
    article.querySelector(".page-hero>div>p:not(.eyebrow)")?.textContent ||
    "Conheça a Serra do Juá em Pirenópolis.";
  document.querySelectorAll("#main-nav a").forEach((a) => {
    if (a.pathname === path) {
      a.classList.add("active");
      a.setAttribute("aria-current", "page");
    }
  });
  if (path === "/bistro" || path === "/galeria") loadMedia();
}
let photos = [],
  filtered = [],
  shown = 24,
  category = "all";
async function loadMedia() {
  try {
    const response = await fetch("/gallery.json");
    if (!response.ok) throw new Error();
    const manifest = await response.json();
    photos = manifest.photos;
    if (path === "/bistro") {
      $("#bistro-photos").innerHTML = photos
        .filter((p) => p.category === "bistro")
        .filter((_, i) => [8, 24, 35, 48].includes(i))
        .slice(0, 4)
        .map(
          (p) =>
            `<a href="/galeria?ambiente=bistro"><img src="${p.thumb}" alt="${esc(p.alt)}" loading="lazy" width="${p.width}" height="${p.height}"></a>`,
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
    const videos = await (await fetch("/videos.json")).json();
    $("#films-grid").innerHTML = videos
      .map(
        (v) =>
          `<figure><div class="film-player"><video controls playsinline preload="none" poster="${v.poster}" aria-label="${esc(v.title)}"><source src="${v.src}" type="video/mp4"></video><span aria-hidden="true">Serra do Juá</span></div><figcaption>${esc(v.title)}</figcaption></figure>`,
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
let current = 0;
const lightbox = document.createElement("dialog");
lightbox.className = "media-lightbox";
lightbox.setAttribute("aria-label", "Fotografia ampliada");
lightbox.innerHTML =
  '<button class="media-close" aria-label="Fechar fotografia">×</button><figure><img alt=""><figcaption></figcaption></figure><div class="media-navigation"><button data-direction="-1" aria-label="Fotografia anterior">←</button><span role="status"></span><button data-direction="1" aria-label="Próxima fotografia">→</button><button data-lightbox-book>Planejar estadia ↗</button></div>';
document.body.append(lightbox);
function showPhoto() {
  const p = filtered[current];
  lightbox.querySelector("img").src = p.src;
  lightbox.querySelector("img").alt = p.alt;
  lightbox.querySelector("figcaption").textContent = p.alt;
  lightbox.querySelector('[role="status"]').textContent =
    `${current + 1} / ${filtered.length}`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-full-photo]");
  if (b) {
    current = +b.dataset.fullPhoto;
    showPhoto();
    lightbox.showModal();
  }
});
lightbox.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.classList.contains("media-close")) lightbox.close();
  if (b.dataset.direction) {
    current =
      (current + Number(b.dataset.direction) + filtered.length) %
      filtered.length;
    showPhoto();
  }
  if (b.hasAttribute("data-lightbox-book")) {
    lightbox.close();
    document.dispatchEvent(new Event("booking:open"));
  }
});
lightbox.addEventListener("keydown", (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    current =
      (current + (e.key === "ArrowLeft" ? -1 : 1) + filtered.length) %
      filtered.length;
    showPhoto();
  }
});
