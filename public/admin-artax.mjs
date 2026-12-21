import { calendarDay, currency, date, empty, esc, icon } from "./admin-ui.mjs";
import { createAdminFlow } from "./admin-flow.mjs";
import { addDays, parseDate } from "./domain.mjs";
import { artaxHeading, artaxStats, bookingList, bookingStatuses as states, bookingSummary } from "./admin-artax-layout.mjs";

const today = () => calendarDay(Date.now());
const time = () => new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(new Date());
const el = (root, selector) => root.querySelector(selector);
const all = (root, selector) => [...root.querySelectorAll(selector)];
const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
const field = (label, name, type = "text", attrs = "") =>
  `<label class="editor-field"><span>${label}</span><input name="${name}" type="${type}" ${attrs}></label>`;
const select = (label, name, options, attrs = "") =>
  `<label class="editor-field"><span>${label}</span><select name="${name}" ${attrs}>${options}</select></label>`;
const artaxUrl = (id) => "https://artaxnet.com/bookings/" + encodeURIComponent(id);
const button = (label, attrs = "") => `<button type="button" class="secondary-button" ${attrs}>${label}</button>`;
const submit = (label) => `<button type="submit" class="button">${label}</button>`;
const errorPanel = '<p class="editor-error" role="alert"></p>';
const data = (form) => Object.fromEntries(new FormData(form));
const ageInputs = (count, previous) => Array.from({ length: count }, (_, index) =>
  field("Idade da criança " + (index + 1), "age", "number", `min="0" max="17" value="${esc(previous[index] ?? "")}" required`),
).join("");
const updateAges = (target, value) => {
  const previous = all(target, '[name="age"]').map((input) => input.value);
  target.innerHTML = ageInputs(Math.min(4, Math.max(0, Number(value))), previous);
};
const withAges = (form) => new FormData(form).getAll("age").map(Number);
const table = (headers, rows) => `<div class="workspace-table-wrap artax-table"><table class="workspace-table" role="table"><thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((cells) => `<tr role="row">${cells.map((cell, i) => `<td role="cell"><span class="artax-cell-label" aria-hidden="true">${esc(headers[i])}</span>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const formStep = (label, content) => `<section class="artax-form-step" data-artax-step="${esc(label)}">${content}</section>`;
function pager(value) {
  const count = value.total ?? 0;
  return `<nav class="table-footer artax-pagination" aria-label="Páginas de resultados"><span>${count} ${count === 1 ? "registro" : "registros"}</span><div>${button("Anterior", `data-artax-page="${value.page - 1}" ${value.page <= 1 ? "disabled" : ""}`)}<span>Página ${value.page || 1} de ${Math.max(1, value.pages || 1)}</span>${button("Próxima", `data-artax-page="${value.page + 1}" ${value.page >= value.pages || !value.pages ? "disabled" : ""}`)}</div></nav>`;
}

export function mountAdminArtax({ root, api, modal, notice, expired, role, initialBooking, couponOnly = false }) {
  const ops = role !== "finance", financial = role !== "operator";
  const tabs = [["bookings", "Reservas"],
    ...(ops ? [["availability", "Disponibilidade"], ["catalog", "Categorias e tarifas"], ["housekeeping", "Governança"], ["coupons", "Cupons"]] : []),
    ...(financial ? [["finance", "Financeiro"]] : []),
    ...(role === "admin" ? [["history", "Histórico"]] : []),
  ];
  const call = (resource, options) => api("admin/artax/" + resource, options);
  let active = true, current = couponOnly ? "coupons" : "bookings", page = 1, version = 0, currentUnits = [], catalogue;
  let shownTab = "", bookingVersion = 0;
  const filterValues = new Map();
  const request = (resource, value, method = "POST") => call(resource, { method, body: JSON.stringify(value) });
  const getCatalog = async () => catalogue ||= await call("catalog");

  const icons = { bookings: "bookings", availability: "search", catalog: "rooms", housekeeping: "check", coupons: "content", finance: "payments", history: "audit" };
  const couponHeading = '<div class="workspace-heading"><div><h1>Cupons Artax</h1><p>Cadastre códigos de desconto e consulte os cupons disponíveis para cada período.</p></div></div>';
  root.innerHTML = (couponOnly ? couponHeading : artaxHeading() + `
    <nav class="artax-nav" aria-label="Áreas do Artax">${tabs.map(([id, label]) =>
      `<button type="button" data-artax-tab="${id}" aria-pressed="${id === current}">${icon(icons[id])}<span>${label}</span></button>`).join("")}</nav>`) + `
    <section class="workspace-panel artax-panel">
      <div data-artax-controls></div>
      <div data-artax-output aria-live="polite"></div>
    </section>`;
  const controls = el(root, "[data-artax-controls]"), output = el(root, "[data-artax-output]");
  const freshness = el(root, "[data-artax-freshness]");
  const inlineMessage = (error) => {
    if (error.status === 401) return expired(error.message);
    return esc(error.message);
  };

  function installControls() {
    const form = (contents) => `<form class="artax-filters">${contents}</form>`;
    if (current === "bookings") {
      controls.innerHTML = `<div class="artax-bar"><h2>Reservas no Artax</h2><div class="artax-actions">
        ${button(icon("audit") + '<span class="artax-refresh-label">Atualizar</span>', 'data-artax-reload aria-label="Atualizar reservas" title="Atualizar reservas"')}
        ${ops ? '<button type="button" class="button" data-artax-new>' + icon("plus") + ' Nova pré-reserva</button>' : ""}</div></div>
        <div class="artax-quickbar"><div class="artax-quick-filters" role="group" aria-label="Filtros rápidos">
          ${button("Todas", 'data-artax-quick="all"')}${button("Chegadas hoje", 'data-artax-quick="checkin"')}${button("Saídas hoje", 'data-artax-quick="checkout"')}
        </div><form data-artax-lookup class="artax-lookup">
          <label class="artax-lookup-field">${icon("search")}<input name="bookingId" aria-label="Número da reserva" placeholder="Nº da reserva" inputmode="numeric" pattern="[0-9]{1,15}" required></label>
          <button type="submit" class="secondary-button">Buscar</button>
        </form></div>
        <details class="artax-filter-panel"><summary>Filtrar reservas</summary>` + form(
        select("Status", "status", option("", "Todos") + Object.entries(states).map(([code, value]) => option(code, value)).join("")) +
        field("Chegada", "checkin", "date") + field("Saída", "checkout", "date") +
        field("Criada em", "created", "date") +
        `<div class="artax-filter-more">
          ${field("Início do período", "period_one", "date")}${field("Fim do período", "period_two", "date")}
          ${field("ID do hóspede", "guest", "text", 'pattern="[0-9]{1,15}" inputmode="numeric"')}
        </div><div class="artax-filter-actions">${button("Limpar", 'data-artax-quick="all"')}${submit("Aplicar filtros")}</div>`,
      ) + "</details>";
    }
    if (current === "availability") {
      controls.innerHTML = '<div class="artax-bar"><h2>Tarifas e disponibilidade</h2></div>' + form(
        field("Chegada", "arrival", "date", `required min="${today()}"`) +
        field("Saída", "departure", "date", `required min="${today()}"`) +
        field("Adultos", "adults", "number", 'min="1" max="12" value="2" required') +
        field("Crianças", "kids", "number", 'min="0" max="4" value="0" required') +
        '<div class="artax-ages" data-artax-ages></div>' + submit("Consultar"),
      );
    }
    if (current === "catalog") controls.innerHTML = '<div class="artax-bar"><h2>Categorias e planos do Artax</h2></div>';
    if (current === "housekeeping") controls.innerHTML = `<div class="artax-bar"><h2>Governança</h2><div class="artax-actions">${button("Atualizar limpeza em lote", "data-artax-bulk")}${button("Criar ordem de limpeza", "data-artax-order")}</div></div>` +
      form(select("Limpeza", "status", option("", "Todas") + option("clean", "Limpas") + option("dirty", "Sujas")) +
        select("Categoria", "room_type", option("", "Todas"), "data-artax-category-filter") + submit("Filtrar"));
    if (current === "finance") controls.innerHTML = '<div class="artax-bar"><h2>Cadastros financeiros</h2></div>';
    if (current === "history") controls.innerHTML = '<div class="artax-bar"><h2>Alterações enviadas ao Artax</h2></div>';
    if (current === "coupons") controls.innerHTML = `<div class="artax-bar"><h2>Cupons cadastrados</h2><button type="button" class="button" data-artax-coupon>${icon("plus")} Criar cupom</button></div>` + form(
      field("Chegada", "arrival", "date") + field("Saída", "departure", "date") + submit("Consultar por período") + button("Ver todos", "data-artax-clear-coupon-filter"),
    );
    if (current === "bookings") {
      const saved = filterValues.get(current);
      if (saved) {
        const form = el(controls, ".artax-filters");
        Object.entries(saved).forEach(([name, value]) => { if (form.elements[name]) form.elements[name].value = value; });
      }
    }
  }

  async function load() {
    const tab = current, sequence = ++version;
    const valid = () => active && version === sequence;
    output.setAttribute("aria-busy", "true");
    if (shownTab !== tab || !output.children.length) {
      output.innerHTML = '<div class="artax-loading" role="status"><span></span>Consultando o Artax…</div>';
    }
    const form = el(controls, ".artax-filters");
    const filters = tab === "bookings" ? filterValues.get(tab) || {} : form ? data(form) : {};
    try {
      if (tab === "bookings") {
        const keys = Object.keys(filters).filter((key) => filters[key]);
        const preset = keys.length === 0 ? "all" : keys.length === 1 && filters[keys[0]] === today() ? keys[0] : "";
        all(controls, ".artax-quick-filters button").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.artaxQuick === preset)));
        const result = await call("bookings?" + new URLSearchParams({ ...filters, page }));
        if (!valid()) return;
        const filterLabels = { status: "Status", checkin: "Chegada", checkout: "Saída", created: "Criada em", period_one: "De", period_two: "Até", guest: "Hóspede" };
        const chips = keys.map((key) => `<li>${filterLabels[key]} <strong>${esc(key === "status" ? states[filters[key]] : key === "guest" ? filters[key] : date(filters[key]))}</strong></li>`);
        output.innerHTML = (chips.length ? `<ul class="artax-filter-chips" aria-label="Filtros aplicados">${chips.join("")}</ul>` : "") +
          (result.records.length ? bookingList(result.records) : empty("Nenhuma reserva encontrada.", "Ajuste o status ou as datas.", button("Ver todas as reservas", 'data-artax-quick="all"'))) + pager(result);
      } else if (tab === "availability") {
        if (!form.checkValidity()) {
          output.innerHTML = empty("Selecione o período", "Informe as datas e a ocupação para ver os valores retornados pelo Artax.");
          return;
        }
        const [result, catalog] = await Promise.all([
          request("availability", { arrival: filters.arrival, departure: filters.departure, adults: +filters.adults, kids: +filters.kids, ages: withAges(form) }),
          getCatalog(),
        ]);
        if (!valid()) return;
        const category = (value) => catalog.categories.find((row) => row.id === value)?.name;
        output.innerHTML = result.offers.length ? table(["Categoria", "Tarifa", "Disponíveis", "Valor da estadia", "Condições"], result.offers.map((offer) => [
          esc(category(offer.categoryId) || offer.category || offer.categoryId), esc(offer.plan), esc(offer.available), currency(offer.amountCents),
          esc([offer.cancellation, offer.prepayment].filter(Boolean).join(" · ") || "Consulte a tarifa no Artax"),
        ])) : empty("Sem oferta para esta consulta", "Experimente mudar as datas ou a ocupação.");
      } else if (tab === "housekeeping") {
        const query = new URLSearchParams({ page, status: filters.status || "" });
        if (filters.room_type) query.set("room_type", filters.room_type);
        const [result, catalog] = await Promise.all([call("housekeeping?" + query), getCatalog()]);
        if (!valid()) return;
        const categories = el(controls, "[data-artax-category-filter]");
        categories.innerHTML = option("", "Todas") + catalog.categories.map((category) => option(category.id, category.name)).join("");
        categories.value = filters.room_type || "";
        currentUnits = result.rooms;
        const cleaningSummary = currentUnits.length ? artaxStats([
          ["UHs nesta página", currentUnits.length],
          ["Limpas", currentUnits.filter((unit) => unit.status === "clean").length],
          ["Sujas", currentUnits.filter((unit) => unit.status === "dirty").length],
        ]) : "";
        output.innerHTML = cleaningSummary + (currentUnits.length ? table(["Unidade", "Categoria", "Limpeza", "Ordens", "Ações"], currentUnits.map((unit) => [
          `<strong>${esc(unit.name)}</strong>`, esc(unit.category), `<span class="artax-status ${unit.status === "clean" ? "artax-status-2" : "artax-status-1"}">${esc({ clean: "Limpa", dirty: "Suja" }[unit.status] || "Sem status")}</span>`,
          unit.orders.length ? unit.orders.map((job) => `<small>${esc([job.open, job.employee, job.obs].filter(Boolean).join(" · "))}</small>`).join("") : "—",
          `<div class="artax-actions">${["clean", "dirty"].includes(unit.status) ? button(unit.status === "clean" ? "Marcar suja" : "Marcar limpa", `data-artax-clean="${esc(unit.id)}"`) : ""}${button("Encerrar ordem", `data-artax-close="${esc(unit.id)}"`)}</div>`,
        ])) : empty("Sem unidades de governança", "As unidades publicadas no Artax aparecem aqui.")) + pager(result);
      } else if (tab === "catalog") {
        const catalog = await getCatalog();
        if (!valid()) return;
        output.innerHTML = `<div class="artax-finance-grid"><div><h3>Categorias e UHs</h3>${table(["Categoria", "Capacidade", "UHs"], catalog.categories.map((item) => [
          esc(item.name), esc(item.partyMax ?? "—") + " hóspedes", esc(item.units.map((unit) => unit.name).join(", ") || "—"),
        ]))}</div><div><h3>Planos tarifários</h3>${table(["ID", "Plano"], catalog.plans.map((plan) => [esc(plan.id), esc(plan.name)]))}</div></div>`;
      } else if (tab === "coupons") {
        const result = await call("coupons?" + new URLSearchParams(filters));
        if (!valid()) return;
        const period = (start, end) => [start && date(start), end && date(end)].filter(Boolean).join(" a ") || "—";
        output.innerHTML = result.records.length ? table(["Código", "Desconto", "Quantidade", "Vigência", "Datas da estadia", "Categorias e tarifas"], result.records.map((coupon) => [
          "<strong>" + esc(coupon.code) + "</strong>", coupon.type === "percentage" ? esc(coupon.value + "%") : currency(Math.round(Number(coupon.value) * 100)),
          esc(coupon.quantity ?? "—"),
          esc(period(coupon.startsAt, coupon.expiresAt)), esc(period(coupon.periodStart, coupon.periodEnd)),
          esc(coupon.roomTypes.join(", ") || "Todas as categorias") + "<br>" + esc(coupon.rateplans.join(", ") || "Todos os planos"),
        ])) : empty("Nenhum cupom retornado", "Cupons válidos para a consulta aparecem aqui.");
      } else if (tab === "finance") {
        const result = await call("finance");
        if (!valid()) return;
        output.innerHTML = '<div class="artax-finance-grid"><div><h3>Meios de pagamento</h3>' + table(["Nome", "Tipo"], result.methods.map((method) =>
          [esc(method.name), esc({ in: "Entrada", out: "Saída", both: "Entrada e saída" }[method.type] || method.type)])) +
          '</div><div><h3>Centros de custo</h3>' + table(["Código", "Nome"], result.centers.map((center) =>
          [esc(center.code || "—"), esc(center.name)])) + '</div></div>';
      } else if (tab === "history") {
        const { records } = await call("history");
        if (!valid()) return;
        const operations = {
          "booking.create": "Pré-reserva", "booking.payments": "Lançamento financeiro", "booking.checkin": "Pré-check-in",
          "booking.attachment": "Anexo", "coupon.create": "Cupom", "housekeeping.status": "Status de limpeza",
          "housekeeping.create": "Ordem de limpeza", "housekeeping.close": "Encerramento de ordem",
        };
        const statuses = { sending: "Envio iniciado", saved: "Registrado", refused: "Recusado", review: "Conferir no Artax" };
        output.innerHTML = records.length ? table(["Operação", "Data", "Referência", "Estado"], records.map((item) => [
          esc(operations[item.operation] || item.operation), date(item.createdAt, true),
          esc(item.result?.id || item.target || item.result?.code || "—"), esc(statuses[item.state] || item.state),
        ])) : empty("Nenhuma alteração registrada", "As ações realizadas neste painel aparecem aqui.");
      }
      shownTab = tab;
      if (freshness && tab !== "history") freshness.textContent = "Consultado às " + time();
    } catch (error) {
      if (!valid()) return;
      if (freshness && tab !== "history") freshness.textContent = "Consulta indisponível";
      output.innerHTML = empty("Não foi possível concluir a consulta", inlineMessage(error) || "", button("Tentar novamente", "data-artax-reload"));
    } finally {
      if (valid()) output.removeAttribute("aria-busy");
    }
  }

  function writeForm(title, markup, onSave, after, onMount) {
    modal(title, `<form class="artax-editor">${markup}${errorPanel}</form>`, (dialog) => {
      const form = el(dialog, "form");
      let requestId = crypto.randomUUID();
      const errorNode = el(form, "[role=alert]");
      const reviewStep = onMount?.(form);
      const panels = all(form, "[data-artax-step]");
      const primary = el(form, "[type=submit]");
      let flow;
      if (panels.length > 1) {
        form.noValidate = true;
        flow = createAdminFlow({ root: form, panels, labels: panels.map((panel) => panel.dataset.artaxStep),
          actionBar: primary.parentElement, primary, onStep: (index) => reviewStep?.(index), reveal: (control) => {
            const details = control.closest("details");
            if (details) details.open = true;
          },
        });
      }
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (primary.disabled) return;
        if (flow && !flow.isLast()) return flow.next();
        if (flow && !flow.validateAll()) return;
        const approval = el(form, "[data-artax-approval]");
        if (approval && !approval.reportValidity()) return;
        primary.disabled = true;
        flow?.lock(true);
        const label = primary.textContent;
        primary.textContent = "Enviando ao Artax…";
        form.setAttribute("aria-busy", "true");
        const close = el(dialog, "[data-modal-close]");
        if (close) close.disabled = true;
        const protect = (event) => event.preventDefault();
        dialog.addEventListener("cancel", protect);
        errorNode.textContent = "";
        let succeeded = false;
        let review = false;
        try {
          const result = await onSave(form, requestId);
          succeeded = true;
          if (dialog.contains(form)) dialog.close();
          if (active) await after?.(result);
        } catch (error) {
          if (error.status === 401) return expired(error.message);
          if (succeeded) return notice(error.message);
          review = error.code === "ARTAX_ADMIN_REVIEW";
          if (error.status === 422 || error.status === 429) requestId = crypto.randomUUID();
          errorNode.textContent = error.message + (error.fields?.length ? " Campos indicados pelo Artax: " + error.fields.join(", ") : "");
        } finally {
          flow?.lock(false);
          primary.disabled = succeeded || review;
          primary.textContent = label;
          form.removeAttribute("aria-busy");
          if (close) close.disabled = false;
          dialog.removeEventListener("cancel", protect);
        }
      };
    });
  }

  async function viewBooking(id) {
    const request = ++bookingVersion;
    const reservation = await call("bookings/" + encodeURIComponent(id));
    if (!active || request !== bookingVersion) return;
    const address = reservation.holderAddress;
    modal("Reserva #" + reservation.id, `
      <div class="artax-detail">
        ${bookingSummary(reservation)}
        <dl class="record-details">
          <div><dt>Ocupação</dt><dd>${esc(reservation.adults ?? "—")} adultos · ${esc(reservation.kids ?? "—")} crianças</dd></div>
          <div><dt>Pré-check-in</dt><dd>${reservation.checkinSubmittedAt ? date(reservation.checkinSubmittedAt, true) : "Pendente"}</dd></div>
          ${reservation.birthDate ? `<div><dt>Nascimento do titular</dt><dd>${date(reservation.birthDate)}</dd></div>` : ""}
          ${address ? `<div><dt>Endereço do titular</dt><dd>${esc([address.street, address.street_number, address.neighborhood, address.city + " / " + address.state, address.zip_code, address.country].join(", "))}</dd></div>` : ""}
          ${reservation.email ? `<div><dt>E-mail</dt><dd>${esc(reservation.email)}</dd></div>` : ""}
          ${reservation.phones?.length ? `<div><dt>Telefone</dt><dd>${esc(reservation.phones.filter((value) => typeof value === "string").join(" · "))}</dd></div>` : ""}
        </dl>
        ${table(["UH", "Categoria", "Tarifa", "Diárias"], reservation.rooms.map((room) => [esc(room.name), esc(room.category), esc(room.rateplan), currency(room.amountCents)]))}
        ${reservation.comment ? `<details><summary>Observações da reserva</summary><p>${esc(reservation.comment)}</p></details>` : ""}
        <div class="artax-booking-actions">
          ${reservation.checkinUrl ? `<a class="secondary-button" href="${esc(reservation.checkinUrl)}" target="_blank" rel="noopener noreferrer">Link de pré-check-in ↗</a>` : ""}
          ${ops && !reservation.checkinSubmittedAt && ![4, 5, 6].includes(reservation.status) ? button("Registrar pré-check-in", "data-artax-checkin") : ""}
          ${ops ? button("Anexar arquivo", "data-artax-attach") : ""}
          ${financial && ![5, 6].includes(reservation.status) ? button("Lançar pagamento", "data-artax-add-payment") : ""}
        </div>
        <a class="artax-native-link" href="${artaxUrl(reservation.id)}" target="_blank" rel="noopener noreferrer">Abrir registro no Artax ↗</a>
      </div>`, (dialog) => {
      if (location.hash.startsWith("#artax/reserva/")) {
        dialog.addEventListener("close", () => {
          if (location.hash.startsWith("#artax/reserva/")) history.replaceState(null, "", "#artax");
        }, { once: true });
      }
      const link = el(dialog, "[data-artax-add-payment]");
      if (link) link.onclick = () => void handle(() => payment(reservation));
      el(dialog, "[data-artax-checkin]")?.addEventListener("click", () => checkin(reservation));
      el(dialog, "[data-artax-attach]")?.addEventListener("click", () => attachment(reservation));
    });
  }

  async function newBooking() {
    const { categories, plans } = await getCatalog();
    if (!active) return;
    const block = () => `<fieldset class="artax-room-block"><legend>Categoria e ocupação</legend><div class="form-grid">
      ${select("Categoria", "categoryId", option("", "Selecione") + categories.map((category) => option(category.id, category.name)).join(""), "required")}
      ${field("Unidades", "quantity", "number", 'min="1" max="20" value="1" required')}
      ${field("Adultos por unidade", "adults", "number", 'min="1" max="12" value="2" required')}
      ${field("Crianças por unidade", "kids", "number", 'min="0" max="4" value="0" required')}
      <div class="artax-ages" data-artax-ages></div>
      ${field("Valor por unidade em reais inteiros (opcional)", "price", "number", 'min="1" max="1000000"')}
      </div>${button("Remover categoria", "data-artax-remove")}</fieldset>`;
    writeForm("Nova pré-reserva", `${formStep("Estadia", `
      <div class="form-grid">
        ${field("Chegada", "arrival", "date", `min="${today()}" required`)}
        ${field("Saída", "departure", "date", `min="${today()}" required`)}
        ${select("Plano tarifário", "rateplanId", option("", "Selecione") + plans.map((plan) => option(plan.id, plan.name)).join(""), "required")}
        ${field("Cupom (opcional)", "couponCode", "text", 'maxlength="8" pattern="[A-Za-z0-9]{1,8}"')}
      </div>
      <div data-artax-room-blocks>${block()}</div>${button("Adicionar categoria", "data-artax-add-room")}
      `)}${formStep("Titular", `<div class="form-grid">
        ${select("Cadastro", "type", option("guest", "Pessoa física") + option("company", "Empresa"))}
        ${field("Nome ou razão social", "first_name", "text", 'maxlength="100" required')}
        ${field("Sobrenome", "last_name", "text", 'maxlength="100"')}
        ${field("E-mail", "email", "email", 'maxlength="254"')}
        ${field("Telefone", "phone", "tel", 'maxlength="25"')}
        ${select("Tipo de documento", "document_type", option("", "Selecione") + Object.entries({ cpf:"CPF", rg:"RG", passport:"Passaporte", drive_license:"CNH", nie:"NIE", dni:"DNI", cedula:"Cédula", cnpj:"CNPJ" }).map(([code, label]) => option(code, label)).join(""))}
        ${field("Documento", "document", "text", 'maxlength="40"')}
      </div>`)}${formStep("Revisão", `
      <div data-artax-preview></div>
      <label class="editor-field"><span>Observações</span><textarea name="comment" maxlength="500" rows="2"></textarea></label>
      <label class="editor-check"><input type="checkbox" required data-artax-approval data-flow-skip-validation><span>Confirmo o cadastro desta pré-reserva no Artax.</span></label>
      `)}
      <div class="modal-actions">${submit("Registrar pré-reserva")}</div>`,
    (form, requestId) => {
      const values = data(form), guest = {};
      for (const key of ["type", "first_name", "last_name", "email", "phone", "document_type", "document"]) guest[key] = values[key];
      const rooms = all(form, ".artax-room-block").map((group) => {
        const value = (name) => el(group, `[name="${name}"]`).value;
        return { categoryId: +value("categoryId"), quantity: +value("quantity"), adults: +value("adults"), kids: +value("kids"),
          ages: all(group, '[name="age"]').map((input) => +input.value), ...(value("price") ? { price: +value("price") } : {}) };
      });
      return request("bookings", { requestId, guest, rooms, arrival: values.arrival, departure: values.departure,
        rateplanId: +values.rateplanId, couponCode: values.couponCode, comment: values.comment });
    }, async ({ id }) => { notice("Pré-reserva registrada no Artax."); await load(); await viewBooking(id); }, (form) => {
      const departure = form.elements.departure;
      const arrival = form.elements.arrival;
      const constrainDates = () => { departure.min = parseDate(arrival.value) ? addDays(arrival.value, 1) : today(); };
      constrainDates();
      form.onclick = (event) => {
        const blocks = el(form, "[data-artax-room-blocks]");
        if (event.target.closest("[data-artax-add-room]") && blocks.children.length < categories.length) blocks.insertAdjacentHTML("beforeend", block());
        if (event.target.closest("[data-artax-remove]") && blocks.children.length > 1) event.target.closest("fieldset").remove();
      };
      form.onchange = (event) => {
        const target = event.target;
        if (target === arrival) constrainDates();
        const group = target.closest(".artax-room-block");
        if (!group) return;
        const adults = el(group, '[name="adults"]'), kids = el(group, '[name="kids"]');
        const category = categories.find((item) => String(item.id) === el(group, '[name="categoryId"]').value);
        if (category) {
          el(group, '[name="quantity"]').max = category.units.length;
          adults.max = category.adultsMax;
          kids.max = category.kidsMax;
        }
        kids.setCustomValidity(category && Number(adults.value) + Number(kids.value) > category.partyMax
          ? `Esta categoria comporta até ${category.partyMax} hóspedes por unidade.` : "");
        if (target === kids) updateAges(el(group, "[data-artax-ages]"), kids.value);
      };
      return (index) => {
        if (index !== 2) return;
        const values = data(form);
        const rooms = all(form, ".artax-room-block").map((group) => {
          const category = el(group, '[name="categoryId"]').selectedOptions[0]?.text;
          const qty = Number(el(group, '[name="quantity"]').value);
          return `${qty} × ${category}`;
        });
        el(form, "[data-artax-preview]").innerHTML = artaxStats([
          ["Titular", [values.first_name, values.last_name].filter(Boolean).join(" ")],
          ["Estadia", date(values.arrival) + " a " + date(values.departure)],
          ["Acomodações", rooms.join(" · ")],
        ]);
      };
    });
  }

  async function payment(reservation) {
    const { methods, centers } = await call("finance");
    if (!active) return;
    const block = () => `<fieldset class="artax-room-block"><legend>Lançamento</legend><div class="form-grid">
      ${select("Meio", "methodId", option("", "Selecione") + methods.filter(({ type }) => ["in", "both"].includes(type)).map(({ id, name }) => option(id, name)).join(""), "required")}
      ${select("Centro de custo", "centerId", option("", "Padrão do Artax") + centers.map(({ id, name }) => option(id, name)).join(""))}
      ${field("Valor em reais", "amount", "number", 'min="0.01" max="1000000" step="0.01" required')}
      ${field("Parcelas", "installments", "number", 'min="1" max="120" value="1" required')}
      ${field("Vencimento", "dueDate", "date", `value="${today()}" required`)}
      ${field("Observação", "observation", "text", 'maxlength="500"')}
      </div><label class="editor-check"><input type="checkbox" name="confirmed"><span>Já recebido. Confirmar o lançamento no Artax.</span></label>
      ${button("Remover lançamento", "data-artax-remove")}</fieldset>`;
    writeForm("Pagamentos da reserva #" + reservation.id, `${formStep("Lançamentos", `
      <p>Valor da reserva ${currency(reservation.totalCents)} · Pago ${currency(reservation.paidCents)}.</p>
      <div data-artax-payments>${block()}</div>${button("Adicionar lançamento", "data-artax-add-payment-row")}
      `)}${formStep("Revisão", `
      <div data-artax-preview></div>
      <p>O lançamento registra o valor no Artax. A cobrança pelo meio escolhido é feita separadamente.</p>
      <label class="editor-check"><input type="checkbox" required data-artax-approval data-flow-skip-validation><span>Revisei valores e vencimentos.</span></label>`)}
      <div class="modal-actions">${submit("Registrar no Artax")}</div>`,
    (form, requestId) => request("bookings/" + reservation.id + "/payments", {
      requestId, payments: all(form, "fieldset").map((group) => {
        const value = (name) => el(group, `[name="${name}"]`).value;
        return { methodId: +value("methodId"), centerId: +value("centerId"), cents: Math.round(+value("amount") * 100),
          installments: +value("installments"), dueDate: value("dueDate"), observation: value("observation"),
          confirmed: el(group, '[name="confirmed"]').checked };
      }),
    }), async () => { notice("Lançamento registrado no Artax."); await viewBooking(reservation.id); }, (form) => {
      form.onclick = (event) => {
        const blocks = el(form, "[data-artax-payments]");
        if (event.target.closest("[data-artax-add-payment-row]") && blocks.children.length < 10) blocks.insertAdjacentHTML("beforeend", block());
        if (event.target.closest("[data-artax-remove]") && blocks.children.length > 1) event.target.closest("fieldset").remove();
      };
      return (index) => {
        if (index !== 1) return;
        const entries = all(form, "[data-artax-payments] fieldset");
        const amount = (group) => Math.round(Number(el(group, '[name="amount"]').value) * 100);
        el(form, "[data-artax-preview]").innerHTML = artaxStats([
          ["Total a lançar", currency(entries.reduce((total, group) => total + amount(group), 0))],
          ["Recebido", currency(entries.filter((group) => el(group, '[name="confirmed"]').checked).reduce((total, group) => total + amount(group), 0))],
        ]) + table(["Meio", "Valor", "Vencimento", "Parcelas"], entries.map((group) => [
          esc(el(group, '[name="methodId"]').selectedOptions[0]?.text), currency(amount(group)),
          date(el(group, '[name="dueDate"]').value), esc(el(group, '[name="installments"]').value),
        ]));
      };
    });
  }

  async function coupon() {
    const { categories, plans } = await getCatalog();
    if (!active) return;
    writeForm("Criar cupom", `${formStep("Desconto", `<div class="form-grid">
      ${field("Nome", "name", "text", 'required maxlength="120"')}
      ${field("Código (opcional)", "coupon", "text", 'maxlength="8" pattern="[A-Za-z0-9]{1,8}"')}
      ${select("Desconto", "type", option("percentage", "Percentual") + option("absolute", "Valor fixo em reais"))}
      ${field("Valor do desconto", "value", "number", 'step="0.01" min="0.01" required')}
      ${field("Quantidade de usos (opcional)", "quantity", "number", 'min="1" max="100000"')}
      </div>`)}${formStep("Restrições", `<div class="form-grid">
      ${select("Tipo de documento do beneficiário", "documentType", option("", "Sem restrição") + option("cpf", "CPF") + option("cnpj", "CNPJ") + option("passport", "Passaporte"))}
      ${field("Documento do beneficiário (opcional)", "document", "text", 'maxlength="40"')}
      ${select("Restringir às categorias", "roomTypes", categories.map(({ id, name }) => option(id, name)).join(""), "multiple")}
      ${select("Restringir aos planos", "rateplans", plans.map(({ id, name }) => option(id, name)).join(""), "multiple")}
      </div><p>Deixe categorias e planos sem seleção para aplicar o cupom a todos.</p>`)}
      <div class="modal-actions">${submit("Criar cupom no Artax")}</div>`,
    (form, requestId) => {
      const value = data(form), selections = new FormData(form);
      return request("coupons", { requestId, name: value.name, coupon: value.coupon, quantity: value.quantity ? +value.quantity : null,
        type: value.type, value: +value.value, document: value.document, documentType: value.documentType,
        roomTypes: selections.getAll("roomTypes").map(Number), rateplans: selections.getAll("rateplans").map(Number) });
    }, async ({ code }) => {
      notice("Cupom " + code + " criado no Artax.");
      el(controls, ".artax-filters")?.reset();
      await load();
    });
  }

  function checkin(reservation) {
    const rooms = [...reservation.rooms].sort((a, b) => Number(a.id) - Number(b.id));
    if (!rooms.length || rooms.some((room) => !/^\d+$/.test(room.id))) return notice("O Artax ainda não retornou as unidades desta reserva.");
    const [first, ...last] = reservation.holder.trim().split(/\s+/);
    const address = reservation.holderAddress || {};
    const addressValue = (key, fallback = "") => `value="${esc(address[key] || fallback)}"`;
    const birthAttrs = `min="1900-01-01" max="${today()}" autocomplete="bday" required`;
    const docs = option("", "Selecione") + option("cpf", "CPF") + option("passport", "Passaporte");
    const occupant = () => `<fieldset class="artax-room-block" data-artax-occupant><legend>Acompanhante</legend><div class="form-grid">
      ${field("Nome", "first_name", "text", 'required maxlength="100"')}
      ${field("Sobrenome", "last_name", "text", 'required maxlength="100"')}
      ${field("Data de nascimento", "birthdate", "date", birthAttrs)}
      ${select("Gênero (opcional)", "gender", option("", "Não informado") + option("0", "Feminino") + option("1", "Masculino") + option("2", "Outro"))}
      ${select("Tipo de documento", "document_type", docs)}
      ${field("Documento", "document", "text", 'maxlength="40"')}
      ${field("E-mail", "email", "email", 'maxlength="254"')}
      ${field("Telefone", "phone", "tel", 'maxlength="25"')}
      </div>${button("Remover acompanhante", "data-artax-remove-person")}</fieldset>`;
    writeForm("Pré-check-in #" + reservation.id, `${formStep("Titular", `
      <fieldset class="artax-room-block" data-artax-holder><legend>Titular</legend><div class="form-grid">
        ${field("Nome", "first_name", "text", `required maxlength="100" value="${esc(first || "")}"`)}
        ${field("Sobrenome", "last_name", "text", `required maxlength="100" value="${esc(last.join(" "))}"`)}
        ${field("Data de nascimento", "birthdate", "date", birthAttrs + ` value="${esc(reservation.birthDate || "")}"`)}
        ${field("E-mail", "email", "email", `required maxlength="254" value="${esc(reservation.email || "")}"`)}
        ${field("Telefone", "phone", "tel", 'required maxlength="25"')}
        ${select("Tipo de documento", "document_type", docs, "required")}
        ${field("Documento", "document", "text", 'required maxlength="40"')}
        ${field("Ocupação (opcional)", "occupation", "text", 'maxlength="100"')}
      </div><label class="editor-check"><input type="checkbox" name="is_guest" checked><span>Titular ficará hospedado na primeira UH (${esc(rooms[0].name)}).</span></label></fieldset>
      `)}${formStep("Endereço", `
      <fieldset class="artax-room-block" data-artax-address><legend>Endereço do titular</legend><div class="form-grid">
        ${field("CEP", "zip_code", "text", 'required maxlength="15" ' + addressValue("zip_code"))}
        ${field("Rua", "street", "text", 'required maxlength="150" ' + addressValue("street"))}
        ${field("Número", "street_number", "text", 'required maxlength="25" ' + addressValue("street_number"))}
        ${field("Bairro", "neighborhood", "text", 'required maxlength="100" ' + addressValue("neighborhood"))}
        ${field("Cidade", "city", "text", 'required maxlength="100" ' + addressValue("city"))}
        ${field("UF", "state", "text", 'required maxlength="2" minlength="2" placeholder="GO" ' + addressValue("state"))}
        ${field("Código do país", "country", "text", 'required maxlength="3" minlength="3" ' + addressValue("country", "BRA"))}
      </div></fieldset>
      `)}${formStep("Hóspedes", `
      <section aria-label="Hóspedes por unidade"><p>Distribua os demais hóspedes nas unidades. A reserva tem ${esc(reservation.adults ?? "—")} adultos e ${esc(reservation.kids ?? "—")} crianças.</p>
        ${rooms.map((room) => `<div class="artax-unit-guests" data-artax-occupants="${esc(room.id)}"><h3>${esc(room.name)}</h3><div data-people></div>
          ${button("Adicionar acompanhante", "data-artax-add-person")}</div>`).join("")}</section>
      `)}${formStep("Revisão", `
      <div data-artax-preview></div>
      <details><summary>Detalhes da viagem (opcional)</summary><div class="form-grid">
        ${field("De onde vem", "arriving_from", "text", 'maxlength="150"')}
        ${field("Próximo destino", "next_destination", "text", 'maxlength="150"')}
        ${select("Motivo", "trip_purpose", option("", "Selecione") + Object.entries({
          shopping:"Compras", conference_trade_show:"Congresso ou feira", studies_courses:"Estudos", leisure_vocation:"Lazer ou férias",
          business:"Negócios", family_friends:"Visita a familiares ou amigos", religion:"Religião", health:"Saúde", other:"Outro",
        }).map(([key, label]) => option(key, label)).join(""))}
        ${select("Transporte", "arriving_by", option("", "Selecione") + Object.entries({
          plane:"Avião", car:"Automóvel", bus:"Ônibus", motorcycle:"Moto", ship_ferry_boat:"Navio ou barco",
          train:"Trem", bicycle:"Bicicleta", on_foot:"A pé", other:"Outro",
        }).map(([key, label]) => option(key, label)).join(""))}
        ${field("Placa", "license_plate", "text", 'maxlength="20"')}
        ${field("Modelo do veículo", "model", "text", 'maxlength="100"')}
        ${field("Cor do veículo", "color_car", "text", 'maxlength="60"')}
      </div></details>
      <label class="editor-check"><input type="checkbox" required data-artax-approval data-flow-skip-validation><span>Revisei os dados do titular e dos hóspedes.</span></label>`)}
      <div class="modal-actions">${submit("Registrar pré-check-in")}</div>`,
    (form, requestId) => {
      const fields = (group) => Object.fromEntries(all(group, "input[name],select[name]").filter((field) =>
        field.type !== "checkbox" && field.value !== "").map((field) => [field.name, field.name === "gender" ? +field.value : field.value]));
      const holder = el(form, "[data-artax-holder]");
      const guest = { ...fields(holder), ...fields(el(form, "[data-artax-address]")), is_guest: el(holder, '[name="is_guest"]').checked };
      guest.state = guest.state.toUpperCase();
      guest.country = guest.country.toUpperCase();
      const occupied_units = Object.fromEntries(all(form, "[data-artax-occupants]").map((group) =>
        [group.dataset.artaxOccupants, all(group, "[data-artax-occupant]").map(fields)]));
      return request("bookings/" + reservation.id + "/checkin", { requestId, guest, occupied_units, ...fields(el(form, "details")) });
    }, async () => { notice("Pré-check-in registrado no Artax."); await viewBooking(reservation.id); }, (form) => {
      form.onclick = (event) => {
        const add = event.target.closest("[data-artax-add-person]");
        if (add) {
          const people = el(add.closest("[data-artax-occupants]"), "[data-people]");
          if (people.children.length < 20) people.insertAdjacentHTML("beforeend", occupant());
        }
        if (event.target.closest("[data-artax-remove-person]")) event.target.closest("[data-artax-occupant]").remove();
      };
      return (index) => {
        if (index !== 3) return;
        const holder = el(form, "[data-artax-holder]");
        const names = [el(holder, '[name="first_name"]').value, el(holder, '[name="last_name"]').value];
        const count = Number(el(holder, '[name="is_guest"]').checked) + all(form, "[data-artax-occupant]").length;
        el(form, "[data-artax-preview]").innerHTML = artaxStats([
          ["Titular", names.join(" ")], ["Hóspedes na estadia", count], ["Unidades", rooms.length],
        ]);
      };
    });
  }

  function attachment(reservation) {
    writeForm("Anexo da reserva #" + reservation.id, `
      ${field("Arquivo JPG, PNG ou PDF de até 2 MB", "file", "file", 'accept=".jpg,.jpeg,.png,.pdf"')}
      <label class="editor-field"><span>Ou até quatro URLs HTTPS, uma por linha</span><textarea name="urls" rows="3" maxlength="8200"></textarea></label>
      <div class="modal-actions">${submit("Anexar no Artax")}</div>`, async (form, requestId) => {
      const file = form.elements.file.files[0];
      const urls = form.elements.urls.value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
      if ((!file && !urls.length) || (file && urls.length) || urls.length > 4) throw Error("Escolha um arquivo ou informe até quatro URLs.");
      if (file) {
        if (!file.size || file.size > 2 * 1024 * 1024) throw Error("O arquivo deve ter até 2 MB.");
        const content = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = () => reject(Error("Não foi possível ler o arquivo."));
          reader.readAsDataURL(file);
        });
        return request("bookings/" + reservation.id + "/attachments", { requestId, file: { name: file.name, base64: content } });
      }
      return request("bookings/" + reservation.id + "/attachments", { requestId, urls });
    }, async ({ count }) => { notice(count === 1 ? "Arquivo anexado." : `${count} anexos registrados no Artax.`); await viewBooking(reservation.id); });
  }

  function bulkStatus() {
    if (!currentUnits.length) return notice("Consulte as unidades antes de alterar o status.");
    writeForm("Atualizar limpeza em lote", `
      ${select("Unidades", "units", currentUnits.map(({ id, name }) => option(id, name)).join(""), "required multiple")}
      ${select("Novo status", "status", option("clean", "Limpa") + option("dirty", "Suja"))}
      <div class="modal-actions">${submit("Atualizar unidades")}</div>`,
    (form, requestId) => request("housekeeping/status", { requestId, units: new FormData(form).getAll("units").map((id) =>
      ({ id: +id, status: form.elements.status.value })) }, "PATCH"),
    async () => { notice("Status atualizado no Artax."); await load(); });
  }

  function selectedUnit(id) { return currentUnits.find((unit) => +unit.id === +id); }
  function changeRoomStatus(id) {
    const unit = selectedUnit(id);
    if (!unit) return;
    const status = unit.status === "clean" ? "dirty" : "clean";
    writeForm("Atualizar limpeza", `<p>${esc(unit.name)} ficará marcada como ${status === "clean" ? "limpa" : "suja"}.</p>
      <div class="modal-actions">${submit("Atualizar status")}</div>`,
    (_, requestId) => request("housekeeping/status", { requestId, units: [{ id: +id, status }] }, "PATCH"),
    async () => { notice("Status atualizado no Artax."); await load(); });
  }
  function housekeepingOrder(unit) {
    const closing = !!unit;
    const units = closing ? `<p>${esc(unit.name)}</p>` : select("Unidades", "units", currentUnits.map((row) => option(row.id, row.name + " · " + row.category)).join(""), "required multiple");
    const open = closing && unit.orders.find((order) => /^\d{4}-\d{2}-\d{2}/.test(order.open || ""))?.open.slice(0, 10);
    if (!closing && !currentUnits.length) return notice("Consulte uma página com unidades antes de criar a ordem.");
    writeForm(closing ? "Encerrar ordem de limpeza" : "Criar ordem de limpeza", `
      ${units}<div class="form-grid">${field("Data de abertura", "startDate", "date", `value="${open || today()}" required`)}
      ${closing ? field("Data de encerramento", "endDate", "date", `value="${today()}" required`) : ""}
      ${field("Horário", "time", "time", `value="${time()}" required`)}
      ${closing ? "" : field("ID do funcionário no Artax (opcional)", "employeeId", "number", 'min="1"')}
      ${field("Observação", "observation", "text", 'maxlength="500"')}</div>
      <div class="modal-actions">${submit(closing ? "Encerrar no Artax" : "Criar no Artax")}</div>`, (form, requestId) => {
      const values = data(form);
      const changes = { requestId, startDate: values.startDate, time: values.time, observation: values.observation };
      if (closing) return request("housekeeping/" + unit.id + "/close", { ...changes, endDate: values.endDate }, "PUT");
      return request("housekeeping/orders", { ...changes, units: new FormData(form).getAll("units").map(Number), employeeId: +values.employeeId });
    }, async () => { notice(closing ? "Ordem encerrada no Artax." : "Ordem criada no Artax."); await load(); });
  }

  async function handle(job) {
    try { await job(); }
    catch (error) { if (error.status === 401) expired(error.message); else notice(error.message); }
  }
  const click = (event) => {
    const control = event.target.closest("button");
    if (!control) return;
    const item = control.dataset;
    if (item.artaxTab) {
      if (current === item.artaxTab) return;
      current = item.artaxTab;
      bookingVersion++;
      page = 1;
      currentUnits = [];
      all(root, "[data-artax-tab]").forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.artaxTab === current)));
      installControls();
      void load();
    } else if (item.artaxQuick) {
      const filters = item.artaxQuick === "all" ? {} : { [item.artaxQuick]: today() };
      filterValues.set("bookings", filters);
      const form = el(controls, ".artax-filters");
      form.reset();
      Object.entries(filters).forEach(([key, value]) => { form.elements[key].value = value; });
      el(controls, ".artax-filter-panel").open = false;
      page = 1;
      void load();
    } else if (item.artaxPage) { page = +item.artaxPage; void load(); }
    else if (item.artaxBooking) { void handle(() => viewBooking(item.artaxBooking)); }
    else if (item.artaxClean) { changeRoomStatus(item.artaxClean); }
    else if (item.artaxClose) { const unit = selectedUnit(item.artaxClose); if (unit) housekeepingOrder(unit); }
    else if ("artaxNew" in item) { void handle(newBooking); }
    else if ("artaxCoupon" in item) { void handle(coupon); }
    else if ("artaxClearCouponFilter" in item) { el(controls, ".artax-filters").reset(); void load(); }
    else if ("artaxBulk" in item) { bulkStatus(); }
    else if ("artaxOrder" in item) { housekeepingOrder(); }
    else if ("artaxReload" in item) { void load(); }
  };
  const onSubmit = (event) => {
    if (event.target.matches("form.artax-filters")) {
      event.preventDefault();
      if (current === "bookings") {
        filterValues.set(current, data(event.target));
        el(controls, ".artax-filter-panel").open = false;
      }
      page = 1;
      void load();
    } else if (event.target.matches("[data-artax-lookup]")) {
      event.preventDefault();
      void handle(() => viewBooking(data(event.target).bookingId));
    }
  };
  const onChange = (event) => {
    if (event.target.name === "kids") updateAges(el(controls, "[data-artax-ages]"), event.target.value);
  };
  installControls();
  root.addEventListener("click", click);
  controls.addEventListener("submit", onSubmit);
  controls.addEventListener("change", onChange);
  void load();
  if (initialBooking) void handle(() => viewBooking(initialBooking));
  return { destroy() { active = false; root.removeEventListener("click", click); } };
}
