import { createAdminFlow } from "./admin-flow.mjs";
import { esc, icon } from "./admin-ui.mjs";
import { bookingTermsReview } from './admin-booking-terms.mjs';
const select = (root, selector) => root.querySelector(selector);
const section = (className = "workspace-panel") => {
  const el = document.createElement("section");
  el.className = className;
  return el;
};
export function mergeUploadedMedia(draft, loaded, fresh) {
  for (const key of ["photos", "videos"])
    for (const item of fresh[key]) {
      if (!draft[key].some((old) => old.id === item.id))
        draft[key].push(structuredClone(item));
      if (!loaded[key].some((old) => old.id === item.id))
        loaded[key].push(structuredClone(item));
    }
}
const rows = (values) =>
  `<dl class="flow-review-grid">${values.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value || "Não informado")}</dd></div>`).join("")}</dl>`;
const list = (items, kind) =>
  `<div class="flow-review-list">${items.map((item) => `<article><div><strong>${esc(item.name || item.question)}</strong><span>${item.active === false || item.visible === false ? "Oculto no site" : "Publicado no site"}</span></div><p>${esc(item.description || item.answer)}</p>${kind === "rooms" ? `<small>Unidades: ${esc(item.units.join(", ") || "Ainda não vinculadas")}${item.featured ? " · Em destaque" : ""}</small>` : ""}</article>`).join("")}</div>`;
export function editorReview(tab, draft, loaded) {
  if(tab==='booking-terms')return bookingTermsReview(draft);
  if (tab === "content")
    return rows([
      ["Chamada", draft.eyebrow],
      ["Título", draft.title],
      ["Texto de acolhimento", draft.description],
      ["Botão de reserva", draft.buttonLabel],
      [
        "Abertura",
        draft.heroVideoEnabled
          ? "Vídeo com imagem de apoio"
          : "Imagem estática",
      ],
    ]);
  if (tab === "settings")
    return rows([
      ["Nome da pousada", draft.name],
      ["E-mail", draft.email],
      ["WhatsApp", draft.whatsapp],
      ["Instagram", draft.instagram],
      [
        "Endereço",
        `${draft.address.street}, ${draft.address.neighborhood} · ${draft.address.city}/${draft.address.state} · ${draft.address.postalCode}`,
      ],
      ["Mensagem do rodapé", draft.tagline],
      ["Café da manhã", draft.breakfastNote],
      ["Estacionamento", draft.parkingNote],
      ["Acessibilidade", draft.accessibilityNote],
      ["Pets", draft.petNote],
      ["Crianças", draft.childrenNote],
      ["Chegada e saída", draft.arrivalNote],
      ["Pagamento e cancelamento", draft.cancellationNote],
    ]);
  if (tab === "rooms" || tab === "faq") return list(draft.items, tab);
  if (tab === "gallery") {
    const changes = ["photos", "videos"]
      .map((key) => {
        const changed = draft[key].filter(
          (item) =>
            JSON.stringify(item) !==
            JSON.stringify(loaded?.[key]?.find((old) => old.id === item.id)),
        );
        return changed.length
          ? `<details class="flow-changes"><summary>${changed.length} ${key === "photos" ? "fotografia(s)" : "filme(s)"} com alterações</summary><ul>${changed.map((item) => `<li><strong>${esc(item.alt || item.title)}</strong><span>${item.visible ? "Visível no site" : "Oculta no site"}${item.order !== undefined ? ` · posição ${item.order}` : ""}</span></li>`).join("")}</ul></details>`
          : "";
      })
      .join("");
    return (
      rows([
        [
          "Fotografias",
          `${draft.photos.filter((p) => p.visible).length} publicadas · ${draft.photos.filter((p) => !p.visible).length} ocultas`,
        ],
        [
          "Filmes",
          `${draft.videos.filter((v) => v.visible).length} publicados · ${draft.videos.filter((v) => !v.visible).length} ocultos`,
        ],
        [
          "Publicação",
          "A seleção, as descrições e a ordem serão publicadas juntas.",
        ],
      ]) + changes
    );
  }
  return "";
}
/** Distribui as áreas existentes sem recriar os campos nem perder seus listeners. */
export function organizeEditor({
  root,
  tab,
  draft,
  loaded,
  initial,
  onStep,
  activeItemId,
  onItem,
}) {
  root.classList.add("has-editor-flow");
  const savebar = select(root, ".savebar"),
    actionBar = savebar.lastElementChild;
  const discard = select(savebar, "[data-discard]");
  discard.className = "flow-discard";
  discard.textContent = "Descartar";
  savebar.firstElementChild.append(discard);
  let panels = [],
    labels = [],
    review,
    active = activeItemId || draft.items?.[0]?.id;
  const mark = (node, label) => {
    panels.push(node);
    labels.push(label);
  };
  const reviewPanel = () => {
    review = section("workspace-panel flow-review");
    review.innerHTML =
      '<p class="workspace-eyebrow">Último olhar</p><h2>Confira antes de publicar.</h2><p>Volte às etapas para ajustar qualquer detalhe. O site só muda quando você publicar.</p><div data-flow-review></div>';
    savebar.before(review);
    return review;
  };
  if (tab === "content") {
    const columns = select(root, ".editor-columns"),
      text = columns.firstElementChild,
      preview = columns.lastElementChild;
    const media = section(),
      divider = select(text, ".editor-divider");
    let node = divider.nextSibling;
    while (node) {
      const next = node.nextSibling;
      media.append(node);
      node = next;
    }
    divider.remove();
    const image = document.createElement("img");
    image.className = "flow-hero-photo";
    image.src = select(preview, "img").src;
    image.alt = "Imagem escolhida para a abertura";
    media.prepend(image);
    text.after(media);
    mark(text, "Mensagem");
    mark(media, "Imagem e movimento");
    review = reviewPanel();
    review.append(preview);
    mark(review, "Revisar");
  }
  if(tab==='booking-terms') {
    for(const panel of root.querySelectorAll('[data-terms-panel]'))mark(panel,panel.dataset.termsPanel);
    mark(reviewPanel(),'Revisar');
  }
  if (tab === "settings") {
    const grid = select(root, ".settings-grid"),
      [identity, address, stay] = [...grid.children];
    const amenities = section(),
      policies = section();
    amenities.innerHTML =
      '<h2>Comodidades e acolhimento</h2><p>Informações práticas para quem vai chegar.</p><div class="form-grid"></div>';
    policies.innerHTML =
      '<h2>Regras da estadia</h2><p>Confira as condições com a equipe da pousada antes de publicar.</p><div class="form-grid"></div>';
    stay.querySelectorAll(".editor-field").forEach((field) => {
      const key = field.querySelector("[data-path]").dataset.path;
      select(
        ["breakfastNote", "parkingNote", "accessibilityNote"].includes(key)
          ? amenities
          : policies,
        ".form-grid",
      ).append(field);
    });
    stay.replaceWith(amenities, policies);
    mark(identity, "Identidade e contato");
    mark(address, "Localização");
    mark(amenities, "Comodidades");
    mark(policies, "Políticas");
    mark(reviewPanel(), "Revisar");
  }
  let showItem = () => {},
    updateItems = () => {};
  if (tab === "rooms" || tab === "faq") {
    const cards = [
      ...root.querySelectorAll(
        tab === "rooms" ? ".room-editor-card" : ".faq-editor-card",
      ),
    ];
    const collection = section("workspace-panel flow-collection"),
      editing = section("flow-item-editing");
    const noun = tab === "rooms" ? "categoria" : "pergunta";
    collection.innerHTML = `<div class="editor-section-title"><h2>Escolha uma ${noun} para editar.</h2><p>Cuide de um cadastro por vez. A revisão reúne todas as alterações antes da publicação.</p></div><div class="flow-item-list"></div>`;
    const listRoot = select(collection, ".flow-item-list");
    draft.items.forEach((item, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "flow-item-choice";
      button.dataset.editorItem = item.id;
      button.innerHTML = `<span class="flow-item-number">${String(i + 1).padStart(2, "0")}</span><span><strong>${esc(item.name || item.question || (tab === "rooms" ? "Nova categoria" : "Nova pergunta"))}</strong><small>${(item.active ?? item.visible) ? "Visível no site" : "Oculta no site"}</small></span>${icon("arrow")}`;
      listRoot.append(button);
      cards[i].dataset.editorItem = item.id;
      editing.append(cards[i]);
    });
    if (!cards.length)
      listRoot.innerHTML =
        "<p>Nenhuma pergunta cadastrada. Adicione a primeira para começar.</p>";
    const form = select(root, "#editor-form"),
      callout = select(form, ".section-callout");
    if (callout) collection.prepend(callout);
    const add = select(root, "[data-add]");
    collection.append(add);
    const oldGrid = select(
      root,
      tab === "rooms" ? ".rooms-editor-grid" : ".faq-editor-list",
    );
    oldGrid.remove();
    form.prepend(collection, editing);
    mark(collection, tab === "rooms" ? "Categorias" : "Perguntas");
    mark(editing, "Editar cadastro");
    mark(reviewPanel(), "Revisar");
    showItem = (id) => {
      active = draft.items.some((item) => item.id === id)
        ? id
        : draft.items[0]?.id;
      cards.forEach(
        (card) => (card.hidden = card.dataset.editorItem !== active),
      );
      listRoot.querySelectorAll("button").forEach((button) => {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.editorItem === active),
        );
      });
      onItem(active);
    };
    showItem(active);
    updateItems = () =>
      listRoot
        .querySelectorAll("button[data-editor-item]")
        .forEach((button) => {
          const item = draft.items.find(
            (item) => item.id === button.dataset.editorItem,
          );
          button.querySelector("strong").textContent =
            item.name ||
            item.question ||
            (tab === "rooms" ? "Nova categoria" : "Nova pergunta");
          button.querySelector("small").textContent =
            (item.active ?? item.visible)
              ? "Visível no site"
              : "Oculta no site";
        });
    listRoot.onclick = (event) => {
      const button = event.target.closest("[data-editor-item]");
      if (button) {
        showItem(button.dataset.editorItem);
        flow.go(1, { validate: false });
      }
    };
  }
  if (tab === "gallery") {
    const photos = section("flow-photo-stage"),
      videos = select(root, ".video-library");
    let node = select(root, ".media-upload-banner");
    node.before(photos);
    while (node && node !== videos) {
      const next = node.nextSibling;
      photos.append(node);
      node = next;
    }
    mark(photos, "Fotografias");
    mark(videos, "Filmes");
    mark(reviewPanel(), "Revisar");
  }
  if (tab === "billing") {
    const form = select(root, "#editor-form"),
      simulator = select(root, ".billing-simulator"),
      grid = select(root, ".billing-workspace-grid");
    const rules = section("workspace-panel billing-rules"),
      interest = section("workspace-panel billing-rules");
    const divider = select(form, ".editor-divider"),
      fieldset = select(form, "#billing-interest-fields"),
      summary = select(form, "#billing-policy-summary");
    const checkbox = fieldset.previousElementSibling;
    while (form.firstChild && form.firstChild !== divider)
      rules.append(form.firstChild);
    divider.remove();
    rules.append(checkbox);
    interest.innerHTML =
      "<h2>Condições de juros</h2><p>Planos abaixo do limite continuam sem juros. Com a cobrança desativada, estes campos não se aplicam.</p>";
    interest.append(fieldset, summary);
    form.className = "flow-billing-form";
    form.append(rules, interest);
    grid.classList.add("flow-billing-grid");
    simulator
      .querySelector("input")
      .setAttribute("data-flow-skip-validation", "");
    mark(rules, "Parcelas");
    mark(interest, "Juros");
    mark(simulator, "Simular e revisar");
    const recap = document.createElement("div");
    recap.className = "billing-policy-summary";
    recap.dataset.billingRecap = "";
    simulator.prepend(recap);
  }
  const flow = createAdminFlow({
    root,
    panels,
    labels,
    actionBar,
    primary: select(root, "[data-publish]"),
    initial,
    insertBefore: root.querySelector(".workspace-heading").nextElementSibling,
    reveal(input) {
      const card = input.closest("[data-editor-item]");
      if (card) showItem(card.dataset.editorItem);
    },
    onStep(index) {
      if (index === 0) updateItems();
      if (review)
        select(review, "[data-flow-review]").innerHTML = editorReview(
          tab,
          draft,
          loaded,
        );
      if (tab === "billing" && index === 2)
        select(root, "[data-billing-recap]").textContent = select(
          root,
          "#billing-policy-summary",
        ).textContent;
      onStep(index);
    },
  });
  return flow;
}
