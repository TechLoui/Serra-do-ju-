import { billingMarkup, updateBillingPreview } from "./admin-billing.mjs";
import { bookingTermsEditor, bookingTermsReview } from './admin-booking-terms.mjs';
import { newPromotion, promotionsMarkup, validatePromotionRange } from "./admin-promotions.mjs?v=periodos";
import { organizeEditor, mergeUploadedMedia } from "./admin-editor-flow.mjs";
import { createAdminFlow } from "./admin-flow.mjs";
import {
  icon,
  tabList,
  heading,
  empty,
  field,
  checkbox,
  sectionTitle,
  esc,
  badge,
  labels,
  date,
  calendarDay,
  currency,
  downloadCsv,
} from "./admin-ui.mjs?v=cupons";
import { uploadMarkup, bindUploader, fileSize } from "./admin-upload.mjs";
import { dashboardMarkup } from "./admin-dashboard.mjs";
import { mountAdminAssistant } from "./admin-assistant.mjs";
import { mountAdminCustomers } from "./admin-customers.mjs";
import { mountAdminArtax } from "./admin-artax.mjs?v=cadastro-da-reserva";
import { businessToday } from "./domain.mjs";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const names = Object.fromEntries(tabList.map(([id, label]) => [id, label]));
const editorSections = [
  "content",
  "gallery",
  "rooms",
  "settings",
  "faq",
  "billing",
  "promotions",
  "booking-terms",
];
const roleNames = {
  admin: "Administrador",
  operator: "Operação",
  finance: "Financeiro",
  editor: "Conteúdo",
};
const noteLabels = {
  breakfastNote: "Café da manhã",
  parkingNote: "Estacionamento",
  petNote: "Pets",
  childrenNote: "Crianças",
  arrivalNote: "Chegada e saída",
  accessibilityNote: "Acessibilidade",
  cancellationNote: "Pagamento e cancelamento",
};
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
export function createWorkspace({
  api,
  session,
  notice,
  expired,
  previewMode,
}) {
  let artaxBooking = session.permissions.includes("artax")
    ? /^#artax\/reserva\/(\d{1,15})$/.exec(location.hash)?.[1]
    : undefined;
  const canManageCoupons = session.permissions.includes("artax") && ["admin", "operator"].includes(session.user.role);
  const canOpen = id => id === "coupons" ? canManageCoupons : session.permissions.includes(id);
  const initialTab = artaxBooking ? "artax" : location.hash.slice(1);
  let tab = canOpen(initialTab)
    ? initialTab
    : session.permissions[0];
  let loaded,
    draft,
    dirty = false,
    request = 0,
    catalogue,
    promotionCategories = [],
    records = [],
    filtered = [],
    selected = new Set(),
    galleryPage = 1,
    rangeDays = 30,
    overview,
    historyRows = [],
    editorFlow,
    flowStep = 0,
    activeItemId = null;
  let assistantWorkspace;
  let customerWorkspace;
  let artaxWorkspace;
  let filters = {
    query: "",
    status: "",
    from: "",
    to: "",
    category: "",
    visibility: "",
  };
  const page = $("#admin-page"),
    dialog = $("#admin-dialog"),
    confirmDialog = $("#admin-confirm");
  let confirming = false,
    publishing = false;
  function modal(title, body, bind) {
    dialog.innerHTML = `<header class="admin-modal-head"><div><p class="workspace-eyebrow">Serra do Juá / Gestão</p><h2 id="modal-title">${esc(title)}</h2></div><button class="round-button" data-modal-close aria-label="Fechar janela">${icon("close")}</button></header><div class="admin-modal-body">${body}</div>`;
    if (!dialog.open) dialog.showModal();
    $("[data-modal-close]", dialog).addEventListener("click", () =>
      dialog.close(),
    );
    bind?.(dialog);
  }
  function confirm(title, copy, label = "Descartar rascunho") {
    if (confirming) return Promise.resolve(false);
    confirming = true;
    return new Promise((resolve) => {
      confirmDialog.innerHTML = `<div class="confirm-body"><p class="workspace-eyebrow">Antes de continuar</p><h2>${esc(title)}</h2><p>${esc(copy)}</p><div class="modal-actions"><button class="button outline" data-cancel>Continuar editando</button><button class="button" data-confirm>${esc(label)}</button></div></div>`;
      const done = (result) => {
        confirmDialog.close();
        confirming = false;
        resolve(result);
      };
      $("[data-cancel]", confirmDialog).onclick = () => done(false);
      $("[data-confirm]", confirmDialog).onclick = () => done(true);
      confirmDialog.oncancel = (event) => {
        event.preventDefault();
        done(false);
      };
      confirmDialog.showModal();
    });
  }
  async function mayLeave() {
    if (publishing) {
      notice("Aguarde a conclusão desta publicação.");
      return false;
    }
    return (
      !dirty ||
      (await confirm(
        "Há alterações não publicadas.",
        "Você pode continuar editando ou descartar este rascunho. O site publicado permanece como está.",
      ))
    );
  }
  async function catalogueData() {
    return (catalogue ||= await api("admin/gallery/catalog"));
  }
  async function openUpload() {
    if (publishing) return notice("Aguarde a conclusão desta publicação.");
    await catalogueData();
    modal("Enviar fotos e vídeos", uploadMarkup(catalogue), (root) =>
      bindUploader(root, {
        catalogue,
        csrf: session.csrf,
        onComplete: async () => {
          try {
            catalogue = null;
            const previous = draft;
            if (tab === "gallery" && previous) {
              const [fresh] = await Promise.all([
                api("admin/gallery"),
                catalogueData(),
              ]);
              if (tab === "gallery" && draft === previous) {
                mergeUploadedMedia(draft, loaded, fresh);
                renderEditor();
              }
            } else await render();
            notice(
              "Arquivos no acervo. Revise a galeria e publique o que desejar.",
            );
          } catch (e) {
            notice(
              e.status === 401
                ? "Sua sessão expirou. Atualize o painel para conferir os arquivos enviados."
                : "Os arquivos enviados estão no acervo. Atualize o painel para carregar a lista; o rascunho atual foi preservado.",
            );
          }
        },
      }),
    );
  }
  function setDirty() {
    dirty = JSON.stringify(draft) !== JSON.stringify(loaded);
    document.body.classList.toggle("has-draft", dirty);
    $$("[data-draft-status]").forEach(
      (n) =>
        (n.textContent = dirty
          ? "Alterações não publicadas"
          : "Tudo publicado"),
    );
    $$("[data-publish]").forEach((n) => (n.disabled = !dirty));
    const discard = $("[data-discard]");
    if (discard) {
      discard.disabled = !dirty;
      discard.hidden = !dirty;
    }
  }
  function edit(value) {
    loaded = structuredClone(value);
    draft = structuredClone(value);
    dirty = false;
    flowStep = 0;
    activeItemId = null;
    document.body.classList.remove("has-draft");
  }
  function savebar() {
    return `<div class="savebar"><div><span class="draft-indicator"></span><div><strong data-draft-status>Tudo publicado</strong><small>Versão ${draft.revision} · autoria e histórico preservados</small></div></div><div><button class="secondary-button" data-discard type="button" disabled>Descartar rascunho</button><button class="button" data-publish type="button" disabled>${icon("check")} Publicar alterações</button></div></div><p class="editor-error" id="editor-error" role="alert"></p>`;
  }
  function setValue(path, value) {
    const keys = path.split(".");
    let target = draft;
    for (const key of keys.slice(0, -1)) target = target[key];
    target[keys.at(-1)] = value;
  }
  async function publish() {
    if (publishing) return;
    if (editorFlow && !editorFlow.isLast()) return editorFlow.next();
    if (editorFlow && !editorFlow.validateAll()) return;
    const form = $("#editor-form");
    if (tab === "promotions") $$('[data-promo-range]', form).forEach(validatePromotionRange);
    if (form && !form.reportValidity()) return;
    if (tab === "rooms") {
      const units = draft.items.flatMap((r) => r.units);
      if (new Set(units).size !== units.length) {
        const seen = new Set();
        const index = draft.items.findIndex((room) =>
          room.units.some((unit) => {
            if (seen.has(unit)) return true;
            seen.add(unit);
            return false;
          }),
        );
        const input = $(`#f-items-${index}-units`);
        if (input) {
          input.setCustomValidity(
            "Uma unidade não pode aparecer em duas categorias.",
          );
          editorFlow?.reveal(input);
        }
        $("#editor-error").textContent =
          "Uma unidade não pode aparecer em duas categorias. Revise os números das UHs.";
        return;
      }
      if (!draft.items.some((r) => r.active)) {
        $("#editor-error").textContent =
          "Mantenha pelo menos uma categoria publicada.";
        return;
      }
    }
    const buttons = $$("[data-publish]");
    publishing = true;
    page.inert = true;
    page.setAttribute("aria-busy", "true");
    buttons.forEach((b) => (b.disabled = true));
    $("#editor-error").textContent = "";
    try {
      const result = await api("admin/" + tab, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      edit(result);
      notice(
        previewMode
          ? "Rascunho publicado nesta prévia local."
          : "Alterações publicadas no site.",
      );
      renderEditor();
    } catch (e) {
      if (e.status === 401) return expired(e.message);
      $("#editor-error").textContent = e.message;
      buttons.forEach((b) => (b.disabled = false));
    } finally {
      publishing = false;
      page.inert = false;
      page.removeAttribute("aria-busy");
    }
  }
  function photoPicker(selectedId, choose) {
    const photos = catalogue.photos;
    modal(
      "Escolha uma imagem do acervo",
      `<label class="search-field">${icon("search")}<input id="picker-search" type="search" placeholder="Buscar ambiente ou nome da foto" aria-label="Buscar imagem"></label><p class="muted-copy">Selecione a imagem que será apresentada no site.</p><div class="picker-grid" id="picker-grid"></div>`,
    );
    let visible = 0;
    const paint = () => {
      const q = $("#picker-search").value.trim().toLowerCase(),
        list = photos.filter((p) =>
          (p.alt + " " + p.id).toLowerCase().includes(q),
        );
      visible = Math.min(list.length, visible + 36);
      $("#picker-grid").innerHTML =
        list
          .slice(0, visible)
          .map(
            (p) =>
              `<button class="picker-photo ${p.id === selectedId ? "selected" : ""}" data-pick="${p.id}" aria-label="Escolher ${esc(p.alt)}"><img src="${p.thumb}" alt="${esc(p.alt)}" loading="lazy"><span>${esc(p.alt)}</span></button>`,
          )
          .join("") +
        (visible < list.length
          ? '<button class="secondary-button picker-more" data-picker-more>Carregar mais imagens</button>'
          : "");
    };
    $("#picker-search").oninput = () => {
      visible = 0;
      paint();
    };
    $("#picker-grid").onclick = (e) => {
      const button = e.target.closest("[data-pick]");
      if (button) {
        choose(button.dataset.pick);
        dialog.close();
      }
      if (e.target.closest("[data-picker-more]")) paint();
    };
    paint();
  }
  function contentEditor() {
    const c = draft,
      p = catalogue.photos.find((p) => p.id === c.heroPhotoId);
    return `<form id="editor-form"><div class="editor-columns"><section class="workspace-panel">${sectionTitle("A primeira impressão", "Ajuste a mensagem e o convite da página inicial.")}${field("Chamada de localização", "eyebrow", c.eyebrow, { max: 80 })}${field("Título principal", "title", c.title, { type: "textarea", max: 110, rows: 2 })}${field("Texto de acolhimento", "description", c.description, { type: "textarea", max: 220 })}${field("Texto do botão de reserva", "buttonLabel", c.buttonLabel, { max: 40 })}<div class="editor-divider"></div>${sectionTitle("Imagem e movimento")}${checkbox("Reproduzir o filme da pousada na abertura", "heroVideoEnabled", c.heroVideoEnabled)}<p class="muted-copy">O vídeo respeita movimento reduzido e economia de dados. A imagem aparece enquanto ele carrega ou quando o vídeo está desativado.</p><button type="button" class="secondary-button" data-hero-photo>${icon("gallery")} Escolher imagem de abertura</button></section><aside><div class="editor-preview"><img id="preview-photo" src="${p?.src || "/assets/hero.webp"}" alt="Prévia da abertura"><div><span id="preview-eyebrow">${esc(c.eyebrow)}</span><h2 id="preview-title">${esc(c.title)}</h2><p id="preview-description">${esc(c.description)}</p><span class="preview-button" id="preview-button">${esc(c.buttonLabel)} ↗</span></div></div><p class="muted-copy">Prévia do conteúdo · a composição se adapta à tela do visitante.</p></aside></div>${savebar()}</form>`;
  }
  function billingEditor() {
    return billingMarkup(draft, savebar());
  }
  function settingsEditor() {
    const s = draft;
    return `<form id="editor-form"><div class="settings-grid"><section class="workspace-panel">${sectionTitle("Identidade e contato", "Informações apresentadas no site e nos links de atendimento.")}${field("Nome de apresentação", "name", s.name, { max: 80 })}${field("Mensagem do rodapé", "tagline", s.tagline, { type: "textarea", max: 160, rows: 2 })}<div class="form-grid">${field("E-mail de reservas", "email", s.email, { type: "email", max: 150 })}${field("WhatsApp com DDI e DDD", "whatsapp", s.whatsapp, { type: "tel", max: 13, pattern: "55[0-9]{10,11}", help: "Somente números. Ex.: 5562999999999." })}</div>${field("Instagram, sem @", "instagram", s.instagram, { max: 30, required: false, pattern: "[a-zA-Z0-9._]*" })}</section><section class="workspace-panel">${sectionTitle("Onde estamos", "O endereço será usado para montar o link do mapa.")}${field("Rua, número e complemento", "address.street", s.address.street, { max: 180 })}${field("Bairro", "address.neighborhood", s.address.neighborhood, { max: 100 })}<div class="form-grid">${field("Cidade", "address.city", s.address.city, { max: 100 })}${field("UF", "address.state", s.address.state, { max: 2, pattern: "[A-Za-z]{2}" })}</div>${field("CEP", "address.postalCode", s.address.postalCode, { max: 9, pattern: "[0-9]{5}-?[0-9]{3}" })}</section><section class="workspace-panel wide-panel">${sectionTitle("Informações da estadia", "Revise as condições antes de publicá-las. Estes textos não alteram regras ou tarifas do Artax.")}<div class="form-grid">${Object.entries(
      noteLabels,
    )
      .map(([key, label]) =>
        field(label, key, s[key], { type: "textarea", max: 600, rows: 4 }),
      )
      .join("")}</div></section></div>${savebar()}</form>`;
  }
  function roomsEditor() {
    return `<form id="editor-form"><div class="section-callout">${icon("rooms")}<p>Este cadastro organiza a apresentação das acomodações. Tarifas, disponibilidade e confirmação de reservas serão sincronizadas com o Artax.</p></div><div class="rooms-editor-grid">${draft.items
      .map((r, i) => {
        const p = catalogue.photos.find((p) => p.id === r.photoId);
        return `<section class="workspace-panel room-editor-card"><div class="editor-card-head"><span class="item-number">${String(i + 1).padStart(2, "0")}</span><div><button class="small-icon" data-move="${i}" data-delta="-1" type="button" aria-label="Mover categoria ${i + 1} para cima" ${!i ? "disabled" : ""}>↑</button><button class="small-icon" data-move="${i}" data-delta="1" type="button" aria-label="Mover categoria ${i + 1} para baixo" ${i === draft.items.length - 1 ? "disabled" : ""}>↓</button><button class="small-icon danger-text" data-remove="${i}" type="button" aria-label="Remover categoria ${i + 1}" ${draft.items.length === 1 ? "disabled" : ""}>${icon("close")}</button></div></div>${p ? `<img class="room-editor-photo" src="${p.thumb}" alt="${esc(r.name)}" loading="lazy">` : '<div class="room-photo-placeholder">' + icon("gallery") + "<span>Imagem da categoria ainda não selecionada</span></div>"}<button type="button" class="text-link editor-photo-link" data-room-photo="${i}">Escolher imagem</button>${field("Nome da categoria", `items.${i}.name`, r.name, { max: 100 })}${field("Descrição", `items.${i}.description`, r.description, { type: "textarea", max: 450, rows: 3 })}${field("Unidades apresentadas", `items.${i}.units`, r.units.join(", "), { max: 50, required: false, pattern: "[0-9,; ]*", help: "Números de 1 a 12, separados por vírgula." })}<div class="editor-flags">${checkbox("Publicada", `items.${i}.active`, r.active)}${checkbox("Em destaque", `items.${i}.featured`, r.featured)}</div></section>`;
      })
      .join(
        "",
      )}</div><button type="button" class="secondary-button" data-add ${draft.items.length >= 12 ? "disabled" : ""}>${icon("plus")} Adicionar categoria</button>${savebar()}</form>`;
  }
  function faqEditor() {
    return `<form id="editor-form"><div class="faq-editor-list">${draft.items.map((f, i) => `<section class="workspace-panel faq-editor-card"><div class="editor-card-head"><span class="item-number">Pergunta ${String(i + 1).padStart(2, "0")}</span><div><button type="button" class="small-icon" data-move="${i}" data-delta="-1" aria-label="Mover pergunta ${i + 1} para cima" ${!i ? "disabled" : ""}>↑</button><button type="button" class="small-icon" data-move="${i}" data-delta="1" aria-label="Mover pergunta ${i + 1} para baixo" ${i === draft.items.length - 1 ? "disabled" : ""}>↓</button><button type="button" class="small-icon danger-text" data-remove="${i}" aria-label="Remover pergunta ${i + 1}">${icon("close")}</button></div></div>${field("Pergunta", `items.${i}.question`, f.question, { max: 140 })}${field("Resposta", `items.${i}.answer`, f.answer, { type: "textarea", max: 800, rows: 3 })}${checkbox("Exibir no site", `items.${i}.visible`, f.visible)}</section>`).join("") || empty("Nenhuma pergunta cadastrada.", "Adicione respostas para as dúvidas mais comuns de quem vai chegar.")}</div><button type="button" class="secondary-button" data-add ${draft.items.length >= 20 ? "disabled" : ""}>${icon("plus")} Adicionar pergunta</button>${savebar()}</form>`;
  }
  function mediaEditor() {
    return `<section class="media-upload-banner"><div><span class="serra-art art-gallery" aria-hidden="true"></span><div><p class="workspace-eyebrow">A Serra, em novas perspectivas</p><h2>O próximo olhar pode ser seu.</h2><p>Envie fotos e filmes. Revise com calma, publique com cuidado.</p></div></div><button class="button" type="button" data-open-upload>${icon("upload")} Enviar arquivos</button></section><div class="workspace-panel media-intro"><div><h2>O acervo da Serra</h2><p>Organize a página Galeria e as fotos do bistrô. Ocultar uma foto muda sua exibição; o arquivo continua público no acervo.</p></div><span class="count-chip">${draft.photos.length} fotos · ${draft.videos.length} vídeos</span></div><div class="media-toolbar"><label class="search-field">${icon("search")}<input type="search" id="media-search" placeholder="Buscar foto ou descrição" aria-label="Buscar foto" value="${esc(filters.query)}"></label><select id="media-category" aria-label="Filtrar ambiente"><option value="">Todos os ambientes</option>${Object.entries(
      catalogue.categories,
    )
      .map(
        ([key, name]) =>
          `<option value="${key}" ${filters.category === key ? "selected" : ""}>${esc(name)}</option>`,
      )
      .join(
        "",
      )}</select><select id="media-visibility" aria-label="Filtrar visibilidade"><option value="">Todas as fotos</option><option value="visible" ${filters.visibility === "visible" ? "selected" : ""}>Publicadas</option><option value="hidden" ${filters.visibility === "hidden" ? "selected" : ""}>Ocultas</option></select></div><div class="media-bulk"><label class="editor-check"><input id="select-page" type="checkbox"><span>Selecionar esta página</span></label><span id="selected-count">${selected.size} selecionadas</span><button type="button" class="text-link" data-bulk="true">Mostrar selecionadas</button><button type="button" class="text-link" data-bulk="false">Ocultar selecionadas</button></div><div class="media-library" id="media-library"></div><div class="table-footer" id="media-pagination"></div><section class="workspace-panel video-library">${sectionTitle("A Serra em movimento", "Títulos e exibição dos filmes na página Galeria.")}<div class="video-editor-grid">${[
      ...draft.videos,
    ]
      .sort((a, b) => a.order - b.order)
      .map((v) => {
        const i = draft.videos.findIndex((item) => item.id === v.id),
          asset = catalogue.videos.find((x) => x.id === v.id);
        return `<article><video controls playsinline preload="none" poster="${asset.poster}" aria-label="Prévia de ${esc(v.title)}"><source src="${asset.src}" type="${esc(asset.mimeType || "video/mp4")}"></video>${field("Título do filme", `videos.${i}.title`, v.title, { max: 100 })}${checkbox("Exibir na galeria", `videos.${i}.visible`, v.visible)}</article>`;
      })
      .join("")}</div></section>${savebar()}`;
  }
  function paintMedia() {
    const q = filters.query.trim().toLowerCase();
    filtered = [...draft.photos]
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .filter(
        (p) =>
          (!filters.category || p.category === filters.category) &&
          (!q || (p.id + " " + p.alt).toLowerCase().includes(q)) &&
          (!filters.visibility ||
            p.visible === (filters.visibility === "visible")),
      );
    const maxPage = Math.max(1, Math.ceil(filtered.length / 24));
    galleryPage = Math.min(galleryPage, maxPage);
    const photos = filtered.slice((galleryPage - 1) * 24, galleryPage * 24);
    $("#media-library").innerHTML =
      photos
        .map((p) => {
          const asset = catalogue.photos.find((a) => a.id === p.id);
          return `<article class="media-card ${p.visible ? "" : "is-hidden"}"><div class="media-card-photo"><button data-media-edit="${p.id}" aria-label="Editar ${esc(p.alt)}"><img src="${asset.thumb}" alt="${esc(p.alt)}" loading="lazy"></button><label class="media-select"><input type="checkbox" data-select="${p.id}" aria-label="Selecionar ${esc(p.alt)}" ${selected.has(p.id) ? "checked" : ""}></label><span class="visibility-pill">${p.visible ? "Publicada" : "Oculta"}</span></div><div class="media-card-caption"><span>${esc(catalogue.categories[p.category])}</span><p>${esc(p.alt)}</p><button class="text-link" data-media-edit="${p.id}">Editar foto ↗</button></div></article>`;
        })
        .join("") ||
      empty("Nenhuma foto encontrada.", "Tente outro ambiente ou descrição.");
    $("#media-pagination").innerHTML =
      `<span>${filtered.length} fotos · página ${galleryPage} de ${maxPage}</span><div><button class="secondary-button" data-media-page="-1" ${galleryPage === 1 ? "disabled" : ""}>Anterior</button><button class="secondary-button" data-media-page="1" ${galleryPage === maxPage ? "disabled" : ""}>Próxima</button></div>`;
    $("#selected-count").textContent = selected.size + " selecionadas";
    $("#select-page").checked =
      photos.length > 0 && photos.every((p) => selected.has(p.id));
    $("#select-page").indeterminate =
      photos.some((p) => selected.has(p.id)) &&
      !photos.every((p) => selected.has(p.id));
  }
  function editPhoto(id) {
    const p = draft.photos.find((p) => p.id === id),
      asset = catalogue.photos.find((p) => p.id === id);
    modal(
      "Editar fotografia",
      `<form id="photo-edit-form" class="photo-edit-layout"><img src="${asset.src}" alt="${esc(p.alt)}"><div><label class="editor-field">Descrição da imagem<textarea name="alt" maxlength="200" rows="4" required>${esc(p.alt)}</textarea><small>Usada também por leitores de tela. Descreva o ambiente de forma clara.</small></label><label class="editor-field">Ambiente<select name="category">${Object.entries(
        catalogue.categories,
      )
        .map(
          ([key, label]) =>
            `<option value="${key}" ${key === p.category ? "selected" : ""}>${esc(label)}</option>`,
        )
        .join(
          "",
        )}</select></label><label class="editor-field">Posição na galeria<input name="order" type="number" min="0" max="10000" value="${p.order}" required><small>Posições menores aparecem primeiro.</small></label><label class="editor-check"><input name="visible" type="checkbox" ${p.visible ? "checked" : ""}><span>Exibir esta foto</span></label><div class="modal-actions"><button class="secondary-button" type="button" data-feature-photo>Destacar no início</button><button class="button" type="submit">Aplicar ao rascunho</button></div></div></form>`,
      (root) => {
        let featureFirst = false;
        const form = $("#photo-edit-form", root),
          fields = form.lastElementChild,
          panels = Array.from({ length: 3 }, () =>
            document.createElement("section"),
          );
        form.noValidate = true;
        panels[0].append($('[name="alt"]', root).closest("label"));
        for (const name of ["category", "order", "visible"])
          panels[1].append($(`[name="${name}"]`, root).closest("label"));
        const actions = $(".modal-actions", root),
          apply = $('[type="submit"]', actions),
          feature = $("[data-feature-photo]", actions);
        panels[1].append(feature);
        panels[2].innerHTML =
          '<h3>Confira a fotografia.</h3><dl class="flow-review-grid" data-photo-review></dl><p class="muted-copy">Aplicar atualiza o rascunho. Publique a galeria ao concluir a revisão.</p>';
        fields.prepend(...panels);
        const photoFlow = createAdminFlow({
          root: form,
          panels,
          labels: ["Descrição", "Organização", "Conferir"],
          actionBar: actions,
          primary: apply,
          insertBefore: form.firstElementChild,
          scroll: false,
          onStep(index) {
            if (index === 2)
              $("[data-photo-review]", root).innerHTML = [
                ["Descrição", form.elements.alt.value],
                [
                  "Ambiente",
                  form.elements.category.selectedOptions[0].textContent,
                ],
                ["Posição", form.elements.order.value],
                [
                  "Exibição",
                  form.elements.visible.checked
                    ? "Visível na galeria"
                    : "Oculta na galeria",
                ],
              ]
                .map(
                  ([label, value]) =>
                    `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`,
                )
                .join("");
          },
        });
        $("[data-feature-photo]", root).onclick = () => {
          featureFirst = true;
          $('[name="order"]', root).value = 0;
        };
        $("#photo-edit-form", root).onsubmit = (e) => {
          e.preventDefault();
          if (!photoFlow.isLast()) return photoFlow.next();
          if (!photoFlow.validateAll()) return;
          const f = e.currentTarget;
          if (featureFirst && +f.elements.order.value === 0) {
            [...draft.photos]
              .filter((photo) => photo.id !== id)
              .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
              .forEach((photo, index) => {
                photo.order = index + 1;
              });
          }
          Object.assign(p, {
            alt: f.elements.alt.value.trim(),
            category: f.elements.category.value,
            order: +f.elements.order.value,
            visible: f.elements.visible.checked,
          });
          setDirty();
          paintMedia();
          dialog.close();
        };
      },
    );
  }
  function editorHeading() {
    return heading(
      {
        content: "O seu jeito de receber.",
        gallery: "A Serra, pelo seu olhar.",
        rooms: "Cada ninho, no seu lugar.",
        faq: "Respostas que acolhem.",
        settings: "Tudo bem combinado.",
        billing: "Cada escolha, bem combinada.",
        promotions: "Promoções do site",
        "booking-terms": "Condições da reserva",
      }[tab],
      {
        billing:
          "Defina parcelas e juros com clareza. Simule e confira antes de publicar.",
        promotions: "Configure descontos sobre as tarifas do Artax para as reservas feitas no site.",
        "booking-terms": "Edite os textos exibidos antes da confirmação do Pix ou cartão.",
        content: "Edite a abertura e acompanhe a prévia antes de publicar.",
        gallery:
          "Escolha o que aparece, organize os ambientes e cuide dos detalhes.",
        rooms:
          "Apresente as categorias com clareza e valorize cada experiência.",
        faq: "Organize as dúvidas mais comuns de quem vai chegar.",
        settings:
          "Mantenha contatos, endereço e informações da estadia atualizados.",
      }[tab],
      '<a href="' +
        {
          content: "/",
          gallery: "/galeria",
          rooms: "/acomodacoes",
          faq: "/#pousada",
          settings: "/#contato",
          billing: "/#planejar",
          promotions: "/reserva",
          "booking-terms": "/reserva",
        }[tab] +
        '" class="secondary-button" target="_blank" rel="noopener">' +
        icon("external") +
        "Ver no site</a>" +
        (tab === "promotions" && canManageCoupons
          ? '<button type="button" class="secondary-button" data-tab="coupons">' + icon("coupons") + "Cupons Artax</button>"
          : ""),
    );
  }
  function renderEditor() {
    page.innerHTML =
      editorHeading() +
      {
        content: contentEditor,
        gallery: mediaEditor,
        rooms: roomsEditor,
        faq: faqEditor,
        settings: settingsEditor,
        billing: billingEditor,
        promotions: () => promotionsMarkup(draft, savebar(), promotionCategories),
        'booking-terms': () => bookingTermsEditor(draft, savebar()),
      }[tab]();
    bindEditor();
    if (tab === "promotions") {
      editorFlow = null;
      setDirty();
      return;
    }
    if (tab === "rooms") validateRoomFields();
    if (tab === "billing") {
      updateBillingPreview(page, draft);
      $("#billing-preview-amount").addEventListener("input", () =>
        updateBillingPreview(page, draft),
      );
    }
    if (tab === "gallery") paintMedia();
    editorFlow = organizeEditor({
      root: page,
      tab,
      draft,
      loaded,
      initial: flowStep,
      activeItemId,
      onStep: (index) => {
        flowStep = index;
      },
      onItem: (id) => {
        activeItemId = id;
      },
    });
    setDirty();
  }
  function bindEditor() {
    if ($("#editor-form")) $("#editor-form").noValidate = true;
    $("#editor-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      publish();
    });
    page.oninput = (e) => {
      if (e.target.matches("[data-promo-weekday]")) {
        const rule = draft.items[Number(e.target.dataset.promoIndex)];
        const day = Number(e.target.dataset.promoWeekday);
        rule.weekdays = e.target.checked ? [...rule.weekdays,day].sort() : rule.weekdays.filter(value=>value!==day);
        setDirty();
        return;
      }
      const input = e.target.closest("[data-path]");
      if (!input) return;
      let value = input.type === "checkbox" ? input.checked : input.value;
      if (input.hasAttribute("data-promo-percent") || input.hasAttribute("data-promo-price")) value=Math.round(Number(input.value)*100);
      if (input.hasAttribute("data-promo-category")) value=Number(input.value);
      if (input.hasAttribute("data-promo-type")) {
        const index=Number(input.dataset.path.split(".")[1]);
        const rule=draft.items[index];
        const sameDayOnly=value==="same-day";
        Object.assign(rule,{type:sameDayOnly?"percentage":value,sameDayOnly,
          weekdays:rule.weekdays??[0,1,2,3,4,5,6]});
        if (sameDayOnly && !rule.periods[0].start) rule.periods[0].start = businessToday();
        renderEditor();
        $(`.promo-card [data-path="items.${index}.type"]`,page)?.focus();
        return;
      }
      const promotionRange = input.closest("[data-promo-range]");
      if (promotionRange) validatePromotionRange(promotionRange);
      if (input.dataset.path.endsWith(".units"))
        value = input.value
          .split(/[,;\s]+/)
          .filter(Boolean)
          .map(Number);
      if (tab === "billing" && input.hasAttribute("data-billing-number"))
        value =
          input.value === ""
            ? null
            : input.dataset.path === "monthlyInterestBps"
              ? Math.round(+input.value * 100)
              : +input.value;
      setValue(input.dataset.path, value);
      if (tab === "rooms") validateRoomFields();
      if (tab === "billing" && !draft.interestEnabled) {
        if (
          !Number.isInteger(draft.monthlyInterestBps) ||
          draft.monthlyInterestBps < 0 ||
          draft.monthlyInterestBps > 10000
        ) {
          draft.monthlyInterestBps = 0;
          $("#f-monthlyInterestBps").value = "0";
        }
        if (
          !Number.isInteger(draft.interestFrom) ||
          draft.interestFrom < 2 ||
          draft.interestFrom > 12
        ) {
          draft.interestFrom = 2;
          $("#f-interestFrom").value = "2";
        }
      }
      setDirty();
      if (tab === "billing") updateBillingPreview(page, draft);
      if (tab === "content") {
        for (const key of ["title", "description", "eyebrow", "buttonLabel"]) {
          const n = $("#preview-" + (key === "buttonLabel" ? "button" : key));
          if (n)
            n.textContent = draft[key] + (key === "buttonLabel" ? " ↗" : "");
        }
      }
    };
    if (tab === "gallery") {
      $("#media-search").oninput = (e) => {
        filters.query = e.target.value;
        galleryPage = 1;
        paintMedia();
      };
      $("#media-category").onchange = (e) => {
        filters.category = e.target.value;
        galleryPage = 1;
        paintMedia();
      };
      $("#media-visibility").onchange = (e) => {
        filters.visibility = e.target.value;
        galleryPage = 1;
        paintMedia();
      };
      $("#select-page").onchange = (e) => {
        filtered
          .slice((galleryPage - 1) * 24, galleryPage * 24)
          .forEach((p) =>
            e.target.checked ? selected.add(p.id) : selected.delete(p.id),
          );
        paintMedia();
      };
      $$("video", page).forEach((v) =>
        v.addEventListener("play", () =>
          $$("video", page).forEach((other) => {
            if (v !== other) other.pause();
          }),
        ),
      );
    }
  }
  function validateRoomFields() {
    const seen = new Set();
    draft.items.forEach((room, i) => {
      const input = $(`#f-items-${i}-units`),
        active = $(`[data-path="items.${i}.active"]`);
      input.setCustomValidity("");
      active.setCustomValidity("");
      if (
        room.units.some(
          (unit) => !Number.isInteger(unit) || unit < 1 || unit > 12,
        )
      )
        input.setCustomValidity(
          "Informe unidades de 1 a 12, separadas por vírgula.",
        );
      else
        for (const unit of room.units) {
          if (seen.has(unit))
            input.setCustomValidity(
              "Uma unidade não pode aparecer em duas categorias ou duas vezes na mesma categoria.",
            );
          seen.add(unit);
        }
    });
    if (!draft.items.some((room) => room.active))
      $('[data-path="items.0.active"]').setCustomValidity(
        "Mantenha pelo menos uma categoria publicada.",
      );
  }
  function renderOverview() {
    page.innerHTML = dashboardMarkup(overview, session.permissions, rangeDays);
    $("#overview-period").onchange = (e) => {
      rangeDays = +e.target.value;
      renderOverview();
    };
  }
  function recordTable(rows, kind = tab) {
    return `<div class="workspace-table-wrap"><table class="workspace-table"><thead><tr><th>Referência / hóspede</th><th>${kind === "payments" ? "Meio" : "Estadia"}</th><th>Valor</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><strong>${esc(r.id)}</strong><small>${esc(r.guestName || r.category || "Reserva direta")}</small></td><td>${esc(kind === "payments" ? r.method || "—" : date(r.arrival) + " → " + date(r.departure))}</td><td>${currency(r.amountCents ?? r.totalCents)}</td><td>${badge(r.state)}</td><td><button class="table-detail" data-record="${esc(r.id)}" data-kind="${kind}">Detalhes ${icon("arrow")}</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  function recordsView() {
    return (
      heading(
        tab === "bookings"
          ? "Cada chegada, acompanhada."
          : "Financeiro, com clareza.",
        tab === "bookings"
          ? "Consulte estadias, hóspedes e sincronização das reservas diretas."
          : "Acompanhe os pagamentos recebidos e as pendências de conciliação.",
        `<button class="secondary-button" data-export>${icon("download")} Exportar seleção</button>`,
      ) +
      `<section class="workspace-panel"><div class="record-filters"><label class="search-field">${icon("search")}<input type="search" id="record-search" placeholder="Referência, hóspede ou origem" aria-label="Buscar registro"></label><select id="record-status" aria-label="Filtrar status"><option value="">Todos os status</option>${[...new Set(records.map((r) => r.state).filter(Boolean))].map((s) => `<option value="${esc(s)}">${esc(labels[s] || s)}</option>`).join("")}</select><label class="filter-date">Criado de<input type="date" id="record-from"></label><label class="filter-date">Até<input type="date" id="record-to"></label></div><div id="record-table"></div><div class="table-footer"><span id="record-count"></span><span>Até 100 registros mais recentes</span></div></section><p class="muted-copy">${tab === "payments" ? "A aprovação do pagamento e a confirmação da hospedagem são acompanhadas separadamente. Estornos e cobranças serão habilitados somente após a homologação." : "Disponibilidade, tarifas e confirmação serão sincronizadas com o Artax. Este painel não altera o inventário do PMS."}</p>`
    );
  }
  function filterRecords() {
    const q = filters.query.toLowerCase();
    filtered = records.filter(
      (r) =>
        (!q ||
          [r.id, r.guestName, r.category, r.source].some((v) =>
            String(v || "")
              .toLowerCase()
              .includes(q),
          )) &&
        (!filters.status || r.state === filters.status) &&
        (!filters.from || calendarDay(r.createdAt) >= filters.from) &&
        (!filters.to ||
          (calendarDay(r.createdAt) && calendarDay(r.createdAt) <= filters.to)),
    );
    $("#record-table").innerHTML = filtered.length
      ? recordTable(filtered)
      : empty(
          records.length
            ? "Nenhum resultado encontrado."
            : "Ainda não há registros sincronizados.",
          records.length
            ? "Tente outro período, status ou termo de busca."
            : tab === "payments"
              ? "Os pagamentos serão exibidos após a conexão com a Cielo."
              : "As reservas serão exibidas após a conexão com o Artax.",
        );
    $("#record-count").textContent =
      filtered.length +
      " registro" +
      (filtered.length === 1 ? "" : "s") +
      " na seleção";
  }
  async function recordDetail(id, kind) {
    try {
      const r = await api("admin/" + kind + "/" + encodeURIComponent(id));
      modal(
        kind === "payments" ? "Detalhes do pagamento" : "Detalhes da reserva",
        `<div class="detail-reference"><span class="workspace-eyebrow">${esc(r.id)}</span>${badge(r.state)}</div><dl class="record-details">${Object.entries(
          {
            Hóspede: r.guestName,
            "E-mail": r.guestEmail,
            Telefone: r.guestPhone,
            Categoria: r.category,
            Chegada: date(r.arrival),
            Partida: date(r.departure),
            Adultos: r.adults,
            Valor: currency(r.amountCents ?? r.totalCents),
            Meio: r.method,
            Origem: r.source,
            "Criado em": date(r.createdAt, true),
            Sincronização: r.syncState,
            "Referência Artax": r.pmsId,
            "Referência do pagamento": r.paymentId,
          },
        )
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(
            ([label, value]) =>
              `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`,
          )
          .join(
            "",
          )}</dl><div class="section-callout">${icon("integrations")}<p>O status é recebido das integrações. Não há ações manuais de cobrança ou estorno nesta etapa.</p></div>`,
      );
    } catch (e) {
      notice(e.message);
    }
  }
  function integrationsView(items) {
    return (
      heading(
        "Tudo se encontra aqui.",
        "Veja o estado das conexões e o que falta para colocar cada serviço em operação.",
      ) +
      `<div class="integration-workspace-grid">${items.map((i) => `<section class="workspace-panel integration-workspace-card"><div class="integration-card-top"><span class="integration-symbol">${icon(i.id === "firebase" ? "settings" : i.id === "cielo" ? "payments" : i.id === "artax" ? "bookings" : "marketing")}</span><span class="integration-state ${esc(i.state)}">${esc(i.stateLabel || (i.state === "configured" ? "Configurado" : "Aguardando conexão"))}</span></div><h2>${esc(i.name)}</h2><p>${esc(i.detail)}</p>${i.id === "cielo" ? cieloChecks(i) : i.id === "artax" ? artaxChecks(i) : ""}</section>`).join("")}</div><div class="section-callout">${icon("integrations")}<p>Chaves e segredos são definidos no ambiente protegido do servidor. O painel apresenta o estado da configuração, sem exibir credenciais.</p></div>`
    );
  }
  function cieloChecks(item) {
    const labels = {
      query: "Consulta de transação",
      sop: "Tokenização do cartão",
      "3ds": "Autenticação 3DS",
    };
    const descriptions = {
      CIELO_3DS_REGISTRATION_MISSING:
        "Faltam dados cadastrais do estabelecimento para o teste.",
      CIELO_CREDENTIALS_MISSING: "Credenciais ainda não configuradas.",
      CIELO_NETWORK_ERROR:
        "Não foi possível conectar. Tente novamente em instantes.",
      CIELO_INVALID_RESPONSE: "O fornecedor retornou uma resposta inesperada.",
    };
    const checks = item.verification?.checks || [];
    return `<div class="integration-checks"><div><strong>Notificações</strong><span>${item.webhookReady ? "Recebimento disponível" : "Aguardando conexão"}</span></div>${checks.map((c) => `<div><strong>${esc(labels[c.id] || c.id)}</strong><span class="${c.state === "verified" ? "check-verified" : ""}">${esc(c.state === "verified" ? "Autenticação validada" : c.state === "reachable" ? "API acessível; falta validar com uma transação" : c.upstreamCode === "invalid_client" ? "Credenciais recusadas pela Cielo. Confira o par Client ID/Secret do SOP." : descriptions[c.code] || `Verificação pendente${c.httpStatus ? ` (HTTP ${c.httpStatus})` : ""}.`)}</span></div>`).join("")}${item.verification ? `<small>Última checagem: ${date(item.verification.checkedAt, true)} · nenhuma cobrança gerada</small>` : ""}${session.user.role === "admin" ? `<button class="secondary-button" data-check-cielo>${icon("integrations")} Testar conexão sem cobrar</button>` : ""}</div>`;
  }
  function artaxChecks(item) {
    const report = item.verification;
    const descriptions = {
      ARTAX_CREDENTIALS_MISSING: "Chave privada ainda não configurada.",
      ARTAX_AUTH_REJECTED:
        "O Artax recusou a chave. Confira a propriedade e a credencial privada.",
      ARTAX_RATE_LIMIT:
        "Limite do Artax atingido. As consultas foram pausadas temporariamente.",
      ARTAX_LOCAL_RATE_LIMIT: "Aguarde um minuto antes de consultar novamente.",
      ARTAX_CONNECTION_PAUSED:
        "Consultas pausadas após falha de autenticação ou limite. Confira a configuração antes de retomar.",
      ARTAX_NETWORK_ERROR:
        "Não foi possível conectar ao Artax. Tente novamente em instantes.",
      ARTAX_INVALID_RESPONSE:
        "O Artax retornou dados em um formato inesperado.",
    };
    const checks = report?.checks || [];
    return `<div class="integration-checks"><div><strong>Autenticação</strong><span class="${report?.authenticated ? "check-verified" : ""}">${report?.authenticated ? "Chave privada aceita pelo Artax" : "Aguardando teste de conexão"}</span></div>${checks.map((c) => `<div><strong>${c.id === "room-types" ? "Categorias e quartos" : "Planos tarifários"}</strong><span class="${c.state === "verified" ? "check-verified" : ""}">${esc(c.state === "verified" ? `${c.count} ${c.id === "room-types" ? "categorias disponíveis" : "planos disponíveis"}` : c.state === "empty" ? "Nenhum cadastro publicado na API" : descriptions[c.code] || `Consulta pendente${c.httpStatus ? ` (HTTP ${c.httpStatus})` : ""}.`)}</span></div>`).join("")}${checks.some((c) => c.state === "empty") ? `<p>Habilite e publique as categorias, suas unidades e os planos tarifários nas configurações da API do Artax. Depois, teste a conexão novamente.</p>` : ""}${report ? `<small>Última checagem: ${date(report.checkedAt, true)} · somente consulta, nenhuma reserva criada</small>` : ""}${session.user.role === "admin" ? `<button class="secondary-button" data-check-artax>${icon("integrations")} Testar conexão com o Artax</button>` : ""}</div>`;
  }
  function snapshot(section, value) {
    if (!value) return "<p>Sem versão anterior.</p>";
    if(section==='booking-terms')return bookingTermsReview(value);
    if (section === "billing")
      return `<h3>Até ${value.maxInstallments}x ${value.interestEnabled ? "com condições de juros" : "sem juros"}</h3><p>${value.interestEnabled ? `Juros a partir de ${value.interestFrom}x · ${new Intl.NumberFormat("pt-BR").format(value.monthlyInterestBps / 100)}% ao mês.` : "Sem acréscimo de juros no cartão."}</p>`;
    if (section === "content")
      return `<h3>${esc(value.title)}</h3><p>${esc(value.description)}</p><small>${value.heroVideoEnabled === false ? "Imagem estática" : "Vídeo na abertura"}</small>`;
    if (section === "rooms")
      return `<ul>${value.items.map((r) => `<li>${esc(r.name)} · ${r.active ? "publicada" : "oculta"}</li>`).join("")}</ul>`;
    if (section === "faq")
      return `<ul>${value.items.map((f) => `<li>${esc(f.question)} · ${f.visible ? "visível" : "oculta"}</li>`).join("")}</ul>`;
    if (section === "gallery")
      return `<h3>${value.photos.filter((p) => p.visible).length} fotos publicadas</h3><p>${value.videos.filter((v) => v.visible).length} vídeos visíveis.</p><p>Inclui a organização, as descrições e os ambientes registrados nesta versão.</p>`;
    return `<h3>${esc(value.name)}</h3><p>${esc(value.email)}<br>${esc(value.whatsapp)}<br>${esc(value.address?.street || "")}</p><p>Inclui os textos das informações de estadia dessa publicação.</p>`;
  }
  async function auditDetail(id) {
    try {
      const row = await api("admin/audit/" + id);
      if (row.action.endsWith(".upload"))
        return modal(
          "Arquivo adicionado ao acervo",
          `<div class="upload-history"><span class="serra-art art-gallery" aria-hidden="true"></span><h3>${esc(row.assetTitle || "Nova mídia")}</h3><p>${date(row.createdAt, true)} · ${esc(row.actorEmail || "Equipe Serra")}</p><p>O arquivo foi preparado para o site. Sua exibição é definida nas publicações da galeria.</p></div>`,
        );

      modal(
        "Detalhes da publicação",
        `<p class="muted-copy">${date(row.createdAt, true)} · ${esc(row.actorEmail || "Equipe Serra")} · ${esc(names[row.section])}</p><div class="audit-compare"><section><span class="workspace-eyebrow">Antes da alteração</span>${snapshot(row.section, row.before)}</section><section><span class="workspace-eyebrow">Versão publicada</span>${snapshot(row.section, row.after)}</section></div><p class="muted-copy">Restaurar cria uma nova publicação. O histórico continua preservado.</p><div class="modal-actions"><button class="secondary-button" data-restore="before">Restaurar versão anterior</button><button class="button" data-restore="after">Restaurar esta publicação</button></div>`,
        (root) => {
          $$("[data-restore]", root).forEach(
            (b) =>
              (b.onclick = async () => {
                b.disabled = true;
                try {
                  const current = await api("admin/" + row.section);
                  await api("admin/audit/" + id + "/restore", {
                    method: "POST",
                    body: JSON.stringify({
                      version: b.dataset.restore,
                      revision: current.revision,
                    }),
                  });
                  dialog.close();
                  notice("Versão restaurada com uma nova publicação.");
                  await render();
                } catch (e) {
                  notice(e.message);
                  b.disabled = false;
                }
              }),
          );
        },
      );
    } catch (e) {
      notice(e.message);
    }
  }
  async function render() {
    assistantWorkspace?.destroy();
    assistantWorkspace = null;
    customerWorkspace?.destroy();
    customerWorkspace = null;
    artaxWorkspace?.destroy();
    artaxWorkspace = null;
    editorFlow = null;
    flowStep = 0;
    activeItemId = null;
    page.classList.remove("has-editor-flow");
    document.body.dataset.adminSection = tab;
    const token = ++request;
    page.oninput = null;
    loaded = draft = null;
    dirty = false;
    filters = {
      query: "",
      status: "",
      from: "",
      to: "",
      category: "",
      visibility: "",
    };
    selected.clear();
    galleryPage = 1;
    history.replaceState(null, "", artaxBooking && tab === "artax" ? "#artax/reserva/" + artaxBooking : "#" + tab);
    $("#breadcrumb").textContent = names[tab];
    $$("#admin-nav [data-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
      b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
    });
    page.innerHTML =
      '<div class="workspace-loading" role="status"><span></span>Preparando seu espaço…</div>';
    try {
      if (editorSections.includes(tab)) {
        const [value, bookingCatalogue] = await Promise.all([
          api("admin/" + tab),
          tab === "promotions" ? api("booking/catalogue").catch(() => null) : catalogueData(),
        ]);
        if (token !== request) return;
        if (tab === "promotions") promotionCategories = bookingCatalogue?.categories || [];
        edit(value);
        renderEditor();
      } else if (tab === "overview") {
        const value = await api("admin/overview");
        if (token !== request) return;
        overview = value;
        renderOverview();
      } else if (["bookings", "payments"].includes(tab)) {
        const value = await api("admin/" + tab);
        if (token !== request) return;
        records = value.records;
        page.innerHTML = recordsView();
        if (tab === "bookings" && session.permissions.includes("artax")) {
          $(".workspace-heading .heading-action", page)?.insertAdjacentHTML(
            "afterbegin",
            '<button type="button" class="secondary-button" data-tab="artax">Ver reservas do Artax ' + icon("arrow") + "</button>",
          );
        }
        for (const [id, key] of [
          ["record-search", "query"],
          ["record-status", "status"],
          ["record-from", "from"],
          ["record-to", "to"],
        ])
          $("#" + id).addEventListener(
            id === "record-search" ? "input" : "change",
            (e) => {
              filters[key] = e.target.value;
              filterRecords();
            },
          );
        filterRecords();
      } else if (tab === "artax" || tab === "coupons") {
        artaxWorkspace = mountAdminArtax({
          root: page, api, modal, notice, expired, role: session.user.role, initialBooking: artaxBooking, couponOnly: tab === "coupons",
        });
        artaxBooking = undefined;
      } else if (tab === "customers") {
        customerWorkspace = mountAdminCustomers({ root: page, api, modal, notice, expired });
      } else if (tab === "assistant") {
        if (token !== request) return;
        page.innerHTML = "";
        assistantWorkspace = mountAdminAssistant({
          root: page,
          api,
          notice,
          onDirty: (value) => {
            dirty = value;
            document.body.classList.toggle("has-draft", value);
          },
        });
      } else if (tab === "integrations") {
        const value = await api("admin/integrations");
        if (token !== request) return;
        page.innerHTML = integrationsView(value.items);
      } else if (tab === "marketing") {
        await api("admin/marketing");
        if (token !== request) return;
        page.innerHTML =
          heading(
            "De onde vêm os encontros.",
            "Acompanhe a aquisição e as conversões quando as fontes estiverem conectadas.",
          ) +
          `<section class="workspace-panel">${empty("Acompanhe suas campanhas.", "O Google Tag Manager carrega nas páginas públicas com modo de consentimento avançado. A escolha de cookies controla o armazenamento de mensuração. Os relatórios de campanhas e investimento dependem de autorização das APIs Meta Ads e Google Ads.", '<button class="secondary-button" data-tab="integrations">Ver conexões ' + icon("arrow") + "</button>")}</section><div class="funnel-steps">${["Visita ao site", "Pesquisa de datas", "Início do checkout", "Pagamento e reserva confirmados"].map((name, i) => `<div><span>0${i + 1}</span><strong>${name}</strong>${icon("arrow")}</div>`).join("")}</div>`;
      } else if (tab === "audit") {
        const value = await api("admin/audit");
        if (token !== request) return;
        historyRows = value.records;
        page.innerHTML =
          heading(
            "Uma história bem cuidada.",
            "Consulte as publicações recentes e restaure versões com segurança.",
          ) +
          `<section class="workspace-panel">${historyRows.length ? `<div class="audit-timeline">${historyRows.map((r) => `<button data-audit="${r.id}"><span class="audit-dot">${icon(r.section)}</span><span><strong>${esc(names[r.section] || r.summary)}${r.action.endsWith("restore") ? " · versão restaurada" : ""}</strong><small>${date(r.createdAt, true)} · ${esc(r.actorEmail || "Equipe Serra")}</small></span><span class="audit-version">${r.action.endsWith(".upload") ? "Arquivo enviado" : "Versão " + r.revision}</span>${icon("arrow")}</button>`).join("")}</div>` : empty("A história começa com a primeira publicação.", "As alterações do site serão registradas aqui com data, autoria e versão.")}</section>`;
      }
    } catch (e) {
      if (token !== request) return;
      if (e.status === 401) return expired(e.message);
      page.innerHTML = `<section class="workspace-panel"><div class="workspace-error" role="alert"><h2>Não foi possível carregar esta área.</h2><p>${esc(e.message)}</p><button class="secondary-button" data-refresh>Tentar novamente</button></div></section>`;
    }
  }
  function mobileMenu(open) {
    document.body.classList.toggle("admin-menu-open", open);
    $(".admin-content").inert = open;
    $(".skip").inert = open;
    $("#admin-menu-toggle").setAttribute("aria-expanded", String(open));
    $("#admin-menu-toggle").setAttribute(
      "aria-label",
      open ? "Fechar menu do painel" : "Abrir menu do painel",
    );
    if (open) $("#admin-nav button.active")?.focus();
    else if ($(".admin-sidebar").contains(document.activeElement))
      $("#admin-menu-toggle").focus();
  }
  async function navigate(id, bookingId) {
    if (!canOpen(id) || id === tab) return;
    if (!(await mayLeave())) return;
    tab = id;
    artaxBooking = bookingId;
    if (bookingId && dialog.open) dialog.close();
    document.body.classList.remove("has-draft");
    mobileMenu(false);
    await render();
    page.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const openLinkedReservation = (e) => {
    const reservation = e.target.closest("a[data-artax-reservation]");
    if (reservation && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && session.permissions.includes("artax")) {
      e.preventDefault();
      void navigate("artax", reservation.dataset.artaxReservation);
    }
  };
  dialog.addEventListener("click", openLinkedReservation);
  const click = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) return navigate(b.dataset.tab);
    if (b.hasAttribute("data-check-artax")) {
      b.disabled = true;
      b.textContent = "Consultando o Artax…";
      try {
        await api("admin/integrations/artax-check", {
          method: "POST",
          body: "{}",
        });
        await render();
        notice("Checagem concluída. Nenhuma reserva foi criada.");
      } catch (e) {
        notice(e.message);
        b.disabled = false;
        b.textContent = "Testar conexão com o Artax";
      }
      return;
    }
    if (b.hasAttribute("data-check-cielo")) {
      b.disabled = true;
      b.textContent = "Verificando conexão…";
      try {
        await api("admin/integrations/cielo-check", {
          method: "POST",
          body: "{}",
        });
        await render();
        notice("Checagem concluída. Nenhuma cobrança foi gerada.");
      } catch (e) {
        notice(e.message);
        b.disabled = false;
        b.textContent = "Testar conexão sem cobrar";
      }
      return;
    }
    if (b.hasAttribute("data-open-upload")) return openUpload();
    if (b.hasAttribute("data-refresh")) {
      if (await mayLeave()) render();
      return;
    }
    if (b.hasAttribute("data-publish")) return publish();
    if (b.hasAttribute("data-promo-preset")) {
      const card=b.closest(".promo-card");
      const rule=draft.items[Number(b.dataset.promoIndex)];
      rule.weekdays=b.dataset.promoPreset==="all"?[0,1,2,3,4,5,6]:[1,2,3,4,5];
      for(const input of card.querySelectorAll("[data-promo-weekday]"))
        input.checked=rule.weekdays.includes(Number(input.dataset.promoWeekday));
      setDirty();
      return;
    }
    if (b.hasAttribute("data-promo-range-add") || b.hasAttribute("data-promo-range-remove")) {
      const { promoIndex, promoList, promoRangeRemove } = b.dataset;
      const ranges = draft.items[Number(promoIndex)][promoList];
      const index = promoRangeRemove === undefined ? ranges.length : Number(promoRangeRemove);
      if (promoRangeRemove === undefined) ranges.push({ start: "", end: "" });
      else ranges.splice(index, 1);
      renderEditor();
      const remaining = Math.min(index, ranges.length - 1);
      const field = $(`[data-path="items.${promoIndex}.${promoList}.${remaining}.start"]`, page);
      const addButton = $(`[data-promo-range-add][data-promo-index="${promoIndex}"][data-promo-list="${promoList}"]`, page);
      (field || addButton)?.focus();
      return;
    }
    if (b.hasAttribute("data-discard")) {
      if (await mayLeave()) {
        draft = structuredClone(loaded);
        flowStep = 0;
        activeItemId = null;
        renderEditor();
      }
      return;
    }
    if (b.hasAttribute("data-hero-photo"))
      return photoPicker(draft.heroPhotoId, (id) => {
        draft.heroPhotoId = id;
        renderEditor();
      });
    if (b.hasAttribute("data-room-photo")) {
      const i = +b.dataset.roomPhoto;
      return photoPicker(draft.items[i].photoId, (id) => {
        draft.items[i].photoId = id;
        renderEditor();
      });
    }
    if (b.hasAttribute("data-add")) {
      if (tab === "promotions" && draft.items.length < 30) {
        draft.items.push(newPromotion());
        renderEditor();
        $$(".promo-card input[type=text]",page).at(-1)?.focus();
        return;
      }
      if (tab === "rooms" && draft.items.length < 12)
        draft.items.push({
          id: "r-" + crypto.randomUUID(),
          name: "",
          description: "",
          units: [],
          active: true,
          featured: false,
          photoId: null,
        });
      if (tab === "faq" && draft.items.length < 20)
        draft.items.push({
          id: "f-" + crypto.randomUUID(),
          question: "",
          answer: "",
          visible: true,
        });
      activeItemId = draft.items.at(-1)?.id;
      flowStep = 1;
      renderEditor();
      return;
    }
    if (b.hasAttribute("data-move")) {
      const index = +b.dataset.move,
        next = index + +b.dataset.delta;
      if (next >= 0 && next < draft.items.length)
        [draft.items[index], draft.items[next]] = [
          draft.items[next],
          draft.items[index],
        ];
      renderEditor();
      return;
    }
    if (b.hasAttribute("data-remove")) {
      draft.items.splice(+b.dataset.remove, 1);
      activeItemId = draft.items[0]?.id;
      flowStep = 0;
      renderEditor();
      return;
    }
    if (b.dataset.mediaEdit) return editPhoto(b.dataset.mediaEdit);
    if (b.hasAttribute("data-media-page")) {
      galleryPage += +b.dataset.mediaPage;
      paintMedia();
      return;
    }
    if (b.hasAttribute("data-bulk")) {
      if (!selected.size)
        return notice("Selecione as fotos que deseja organizar.");
      draft.photos.forEach((p) => {
        if (selected.has(p.id)) p.visible = b.dataset.bulk === "true";
      });
      setDirty();
      paintMedia();
      return;
    }
    if (b.hasAttribute("data-export"))
      return downloadCsv(
        [
          [
            "Referência",
            "Hóspede",
            "Entrada",
            "Saída",
            "Meio",
            "Valor BRL",
            "Status",
            "Origem",
            "Criado em",
          ],
          ...filtered.map((r) => [
            r.id,
            r.guestName,
            r.arrival,
            r.departure,
            r.method,
            Number.isSafeInteger(r.amountCents ?? r.totalCents)
              ? ((r.amountCents ?? r.totalCents) / 100).toFixed(2)
              : "",
            labels[r.state] || r.state,
            r.source,
            r.createdAt,
          ]),
        ],
        `serra-do-jua-${tab}-${today()}.csv`,
      );
    if (b.dataset.record)
      return recordDetail(b.dataset.record, b.dataset.kind || tab);
    if (b.dataset.audit) return auditDetail(b.dataset.audit);
  };
  $("#dashboard").addEventListener("click", click);
  const change = (e) => {
    if (e.target.dataset.select) {
      e.target.checked
        ? selected.add(e.target.dataset.select)
        : selected.delete(e.target.dataset.select);
      paintMedia();
    }
  };
  page.addEventListener("change", change);
  const unload = (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  };
  window.addEventListener("beforeunload", unload);
  $("#admin-menu-toggle").onclick = () =>
    mobileMenu(!document.body.classList.contains("admin-menu-open"));
  $("#admin-menu-scrim").onclick = () => mobileMenu(false);
  $("#admin-menu-close").onclick = () => mobileMenu(false);
  const escape = (e) => {
    if (
      !document.body.classList.contains("admin-menu-open") ||
      dialog.open ||
      confirmDialog.open
    )
      return;
    if (e.key === "Escape") {
      mobileMenu(false);
      $("#admin-menu-toggle").focus();
    }
    if (e.key === "Tab") {
      const links = $$(
          ".admin-sidebar a,.admin-sidebar button:not(:disabled)",
        ).filter((n) => n.getClientRects().length),
        first = links[0],
        last = links.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };
  document.addEventListener("keydown", escape);
  const resize = () => {
    if (innerWidth > 980 && document.body.classList.contains("admin-menu-open"))
      mobileMenu(false);
  };
  window.addEventListener("resize", resize);
  $("#admin-nav").innerHTML = tabList
    .filter(([id]) => canOpen(id))
    .map(
      ([id, label, group], i, array) =>
        (i === 0 || array[i - 1][2] !== group
          ? `<span class="admin-nav-group">${group}</span>`
          : "") +
        `<button data-tab="${id}">${icon(id)}<span>${label}</span></button>`,
    )
    .join("");
  $("#profile-role").textContent = roleNames[session.user.role];
  $("#profile-email").textContent = session.user.email || "Equipe Serra";
  $("#admin-preview-banner").hidden = !previewMode;
  render();
  return {
    mayLeave,
    destroy() {
      assistantWorkspace?.destroy();
      customerWorkspace?.destroy();
      artaxWorkspace?.destroy();
      dialog.removeEventListener("click", openLinkedReservation);
      request++;
      $("#dashboard").removeEventListener("click", click);
      page.removeEventListener("change", change);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("resize", resize);
      document.removeEventListener("keydown", escape);
      page.oninput = null;
      mobileMenu(false);
      document.body.classList.remove("has-draft");
      dialog.close();
      confirmDialog.close();
    },
  };
}
