import { calendarDay, currency, date, empty, esc, heading, icon } from "./admin-ui.mjs";

const states = {
  1: "Pré-reserva", 2: "Confirmada", 3: "Hospedado", 4: "Check-out", 5: "Cancelada", 6: "Não compareceu",
};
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
const badge = (code) => `<span class="state-badge ${code === 2 || code === 3 ? "success" : code >= 5 ? "danger" : "neutral"}">${esc(states[code] || "Status " + code)}</span>`;
const reference = (booking) => button("#" + esc(booking.id), `data-artax-booking="${esc(booking.id)}"`);
const ageInputs = (count) => Array.from({ length: count }, (_, index) =>
  field("Idade da criança " + (index + 1), "age", "number", 'min="0" max="17" required'),
).join("");
const withAges = (form) => new FormData(form).getAll("age").map(Number);
const table = (headers, rows) => `<div class="workspace-table-wrap"><table class="workspace-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
function pager(value) {
  return `<div class="table-footer artax-pagination"><span>${value.total ?? 0} registros</span><div>${button("Anterior", `data-artax-page="${value.page - 1}" ${value.page <= 1 ? "disabled" : ""}`)}<span>${value.page || 1} de ${Math.max(1, value.pages || 1)}</span>${button("Próxima", `data-artax-page="${value.page + 1}" ${value.page >= value.pages || !value.pages ? "disabled" : ""}`)}</div></div>`;
}

export function mountAdminArtax({ root, api, modal, notice, expired, role }) {
  const ops = role !== "finance", financial = role !== "operator";
  const tabs = [["bookings", "Reservas"],
    ...(ops ? [["availability", "Disponibilidade"], ["catalog", "Categorias e tarifas"], ["housekeeping", "Governança"], ["coupons", "Cupons"]] : []),
    ...(financial ? [["finance", "Financeiro"]] : []),
    ...(role === "admin" ? [["history", "Histórico"]] : []),
  ];
  const call = (resource, options) => api("admin/artax/" + resource, options);
  let active = true, current = "bookings", page = 1, version = 0, currentUnits = [], catalogue;
  const request = (resource, value, method = "POST") => call(resource, { method, body: JSON.stringify(value) });
  const getCatalog = async () => catalogue ||= await call("catalog");

  root.innerHTML = heading("Operação Artax", "Acompanhe a ocupação e as rotinas da pousada com os dados do Artax.") + `
    <div class="artax-nav" role="group" aria-label="Áreas do Artax">${tabs.map(([id, label]) =>
      button(label, `data-artax-tab="${id}" aria-pressed="${id === current}"`)).join("")}</div>
    <section class="workspace-panel artax-panel">
      <div data-artax-controls></div>
      <div data-artax-output aria-live="polite"></div>
    </section>`;
  const controls = el(root, "[data-artax-controls]"), output = el(root, "[data-artax-output]");
  const inlineMessage = (error) => {
    if (error.status === 401) return expired(error.message);
    return esc(error.message);
  };

  function installControls() {
    const form = (contents) => `<form class="artax-filters">${contents}</form>`;
    if (current === "bookings") {
      controls.innerHTML = `<div class="artax-bar"><h2>Reservas no Artax</h2>${ops ? button("Nova pré-reserva", "data-artax-new") : ""}</div>` + form(
        select("Status", "status", option("", "Todos") + Object.entries(states).map(([code, value]) => option(code, value)).join("")) +
        field("Chegada", "checkin", "date") + field("Saída", "checkout", "date") +
        field("Criada em", "created", "date") + submit("Filtrar") +
        `<details class="artax-extra-filters"><summary>Mais filtros</summary><div class="form-grid">
          ${field("Início do período", "period_one", "date")}${field("Fim do período", "period_two", "date")}
          ${field("ID do hóspede", "guest", "text", 'pattern="[0-9]{1,15}" inputmode="numeric"')}
        </div></details>`,
      ) + `<form data-artax-lookup class="artax-lookup">${field("Número da reserva", "bookingId", "text", 'inputmode="numeric" pattern="[0-9]{1,15}" required')}${submit("Abrir reserva")}</form>`;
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
    if (current === "coupons") controls.innerHTML = `<div class="artax-bar"><h2>Cupons</h2>${button("Criar cupom", "data-artax-coupon")}</div>` + form(
      field("Chegada", "arrival", "date") + field("Saída", "departure", "date") + submit("Ver cupons para o período"),
    );
  }

  async function load() {
    const tab = current, sequence = ++version;
    const valid = () => active && version === sequence;
    output.setAttribute("aria-busy", "true");
    output.innerHTML = '<p class="artax-loading" role="status">Consultando o Artax…</p>';
    const form = el(controls, ".artax-filters");
    const filters = form ? data(form) : {};
    try {
      if (tab === "bookings") {
        const result = await call("bookings?" + new URLSearchParams({ ...filters, page }));
        if (!valid()) return;
        output.innerHTML = (result.records.length ? table(["Reserva / titular", "Estadia", "UH", "Origem", "Status"], result.records.map((booking) => [
          reference(booking) + `<small>${esc(booking.holder || "Titular a informar")}</small>`,
          `${date(booking.arrival)} → ${date(booking.departure)}`, esc(booking.units || "—"), esc(booking.provider || "—"), badge(booking.status),
        ])) : empty("Nenhuma reserva encontrada.", "Ajuste o status ou as datas.")) + pager(result);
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
        output.innerHTML = (currentUnits.length ? table(["Unidade", "Categoria", "Limpeza", "Ordens", "Ações"], currentUnits.map((unit) => [
          esc(unit.name), esc(unit.category), esc({ clean: "Limpa", dirty: "Suja" }[unit.status] || "Sem status"),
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
        output.innerHTML = result.records.length ? table(["Código", "Desconto", "Categorias", "Tarifas"], result.records.map((coupon) => [
          esc(coupon.code), esc(coupon.type === "percentage" ? coupon.value + "%" : coupon.value ?? "—"),
          esc(coupon.roomTypes.length ? coupon.roomTypes.join(", ") : "Todas"), esc(coupon.rateplans.length ? coupon.rateplans.join(", ") : "Todas"),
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
    } catch (error) {
      if (!valid()) return;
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
      onMount?.(form);
      form.onsubmit = async (event) => {
        event.preventDefault();
        const submit = el(form, "[type=submit]");
        if (submit.disabled) return;
        submit.disabled = true;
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
          submit.disabled = succeeded || review;
        }
      };
    });
  }

  async function viewBooking(id) {
    const reservation = await call("bookings/" + encodeURIComponent(id));
    if (!active) return;
    modal("Reserva #" + reservation.id, `
      <div class="artax-detail">
        <div class="artax-bar"><h3>${esc(reservation.holder)}</h3>${badge(reservation.status)}</div>
        <dl class="record-details">
          <div><dt>Estadia</dt><dd>${date(reservation.arrival)} a ${date(reservation.departure)}</dd></div>
          <div><dt>Ocupação</dt><dd>${esc(reservation.adults ?? "—")} adultos · ${esc(reservation.kids ?? "—")} crianças</dd></div>
          <div><dt>Total</dt><dd>${currency(reservation.totalCents)}</dd></div>
          <div><dt>Pago no Artax</dt><dd>${currency(reservation.paidCents)}</dd></div>
          <div><dt>Pré-check-in</dt><dd>${reservation.checkinSubmittedAt ? date(reservation.checkinSubmittedAt, true) : "Pendente"}</dd></div>
          ${reservation.email ? `<div><dt>E-mail</dt><dd>${esc(reservation.email)}</dd></div>` : ""}
        </dl>
        ${table(["UH", "Categoria", "Tarifa", "Diárias"], reservation.rooms.map((room) => [esc(room.name), esc(room.category), esc(room.rateplan), currency(room.amountCents)]))}
        ${reservation.comment ? `<details><summary>Observações da reserva</summary><p>${esc(reservation.comment)}</p></details>` : ""}
        <div class="modal-actions">
          <a class="secondary-button" href="${artaxUrl(reservation.id)}" target="_blank" rel="noopener noreferrer">Abrir no Artax ↗</a>
          ${reservation.checkinUrl ? `<a class="secondary-button" href="${esc(reservation.checkinUrl)}" target="_blank" rel="noopener noreferrer">Link de pré-check-in ↗</a>` : ""}
          ${ops && !reservation.checkinSubmittedAt && ![4, 5, 6].includes(reservation.status) ? button("Registrar pré-check-in", "data-artax-checkin") : ""}
          ${ops ? button("Anexar arquivo", "data-artax-attach") : ""}
          ${financial && ![5, 6].includes(reservation.status) ? button("Lançar pagamento", "data-artax-add-payment") : ""}
        </div>
      </div>`, (dialog) => {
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
    writeForm("Nova pré-reserva", `
      <div class="form-grid">
        ${field("Chegada", "arrival", "date", `min="${today()}" required`)}
        ${field("Saída", "departure", "date", `min="${today()}" required`)}
        ${select("Plano tarifário", "rateplanId", option("", "Selecione") + plans.map((plan) => option(plan.id, plan.name)).join(""), "required")}
        ${field("Cupom (opcional)", "couponCode", "text", 'maxlength="8" pattern="[A-Za-z0-9]{1,8}"')}
      </div>
      <h3>Titular</h3><div class="form-grid">
        ${select("Cadastro", "type", option("guest", "Pessoa física") + option("company", "Empresa"))}
        ${field("Nome ou razão social", "first_name", "text", 'maxlength="100" required')}
        ${field("Sobrenome", "last_name", "text", 'maxlength="100"')}
        ${field("E-mail", "email", "email", 'maxlength="254"')}
        ${field("Telefone", "phone", "tel", 'maxlength="25"')}
        ${select("Tipo de documento", "document_type", option("", "Selecione") + Object.entries({ cpf:"CPF", rg:"RG", passport:"Passaporte", drive_license:"CNH", nie:"NIE", dni:"DNI", cedula:"Cédula", cnpj:"CNPJ" }).map(([code, label]) => option(code, label)).join(""))}
        ${field("Documento", "document", "text", 'maxlength="40"')}
      </div>
      <div data-artax-room-blocks>${block()}</div>${button("Adicionar categoria", "data-artax-add-room")}
      <label class="editor-field"><span>Observações</span><textarea name="comment" maxlength="500" rows="2"></textarea></label>
      <label class="editor-check"><input type="checkbox" required><span>Confirmo o cadastro desta pré-reserva no Artax.</span></label>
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
      form.onclick = (event) => {
        const blocks = el(form, "[data-artax-room-blocks]");
        if (event.target.closest("[data-artax-add-room]") && blocks.children.length < categories.length) blocks.insertAdjacentHTML("beforeend", block());
        if (event.target.closest("[data-artax-remove]") && blocks.children.length > 1) event.target.closest("fieldset").remove();
      };
      form.onchange = (event) => {
        if (event.target.name !== "kids") return;
        el(event.target.closest("fieldset"), "[data-artax-ages]").innerHTML = ageInputs(Math.min(4, Math.max(0, +event.target.value)));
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
    writeForm("Pagamentos da reserva #" + reservation.id, `
      <p>Valor da reserva ${currency(reservation.totalCents)} · Pago ${currency(reservation.paidCents)}.</p>
      <p>O lançamento registra o valor no Artax. A cobrança pelo meio escolhido é feita separadamente.</p>
      <div data-artax-payments>${block()}</div>${button("Adicionar lançamento", "data-artax-add-payment-row")}
      <label class="editor-check"><input type="checkbox" required><span>Revisei valores e vencimentos.</span></label>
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
    });
  }

  async function coupon() {
    const { categories, plans } = await getCatalog();
    if (!active) return;
    writeForm("Criar cupom", `<div class="form-grid">
      ${field("Nome", "name", "text", 'required maxlength="120"')}
      ${field("Código (opcional)", "coupon", "text", 'maxlength="8" pattern="[A-Za-z0-9]{1,8}"')}
      ${select("Desconto", "type", option("percentage", "Percentual") + option("absolute", "Valor fixo em reais"))}
      ${field("Valor do desconto", "value", "number", 'step="0.01" min="0.01" required')}
      ${field("Quantidade de usos (opcional)", "quantity", "number", 'min="1" max="100000"')}
      ${select("Tipo de documento do beneficiário", "documentType", option("", "Sem restrição") + option("cpf", "CPF") + option("cnpj", "CNPJ") + option("passport", "Passaporte"))}
      ${field("Documento do beneficiário (opcional)", "document", "text", 'maxlength="40"')}
      ${select("Restringir às categorias", "roomTypes", categories.map(({ id, name }) => option(id, name)).join(""), "multiple")}
      ${select("Restringir aos planos", "rateplans", plans.map(({ id, name }) => option(id, name)).join(""), "multiple")}
      </div><p>Deixe categorias e planos sem seleção para aplicar o cupom a todos.</p>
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
    writeForm("Pré-check-in #" + reservation.id, `
      <fieldset class="artax-room-block" data-artax-holder><legend>Titular</legend><div class="form-grid">
        ${field("Nome", "first_name", "text", `required maxlength="100" value="${esc(first || "")}"`)}
        ${field("Sobrenome", "last_name", "text", `required maxlength="100" value="${esc(last.join(" "))}"`)}
        ${field("Data de nascimento", "birthdate", "date", birthAttrs + ` value="${esc(reservation.birthDate || "")}"`)}
        ${field("E-mail", "email", "email", `required maxlength="254" value="${esc(reservation.email || "")}"`)}
        ${field("Telefone", "phone", "tel", 'required maxlength="25"')}
        ${select("Tipo de documento", "document_type", docs, "required")}
        ${field("Documento", "document", "text", 'required maxlength="40"')}
        ${field("Ocupação (opcional)", "occupation", "text", 'maxlength="100"')}
        ${field("CEP", "zip_code", "text", 'required maxlength="15"')}
        ${field("Rua", "street", "text", 'required maxlength="150"')}
        ${field("Número", "street_number", "text", 'required maxlength="25"')}
        ${field("Bairro", "neighborhood", "text", 'required maxlength="100"')}
        ${field("Cidade", "city", "text", 'required maxlength="100"')}
        ${field("UF", "state", "text", 'required maxlength="2" minlength="2" placeholder="GO"')}
        ${field("Código do país", "country", "text", 'required maxlength="3" minlength="3" value="BRA"')}
      </div><label class="editor-check"><input type="checkbox" name="is_guest" checked><span>Titular ficará hospedado na primeira UH (${esc(rooms[0].name)}).</span></label></fieldset>
      <section aria-label="Hóspedes por unidade"><p>Distribua os demais hóspedes nas unidades. A reserva tem ${esc(reservation.adults ?? "—")} adultos e ${esc(reservation.kids ?? "—")} crianças.</p>
        ${rooms.map((room) => `<div class="artax-unit-guests" data-artax-occupants="${esc(room.id)}"><h3>${esc(room.name)}</h3><div data-people></div>
          ${button("Adicionar acompanhante", "data-artax-add-person")}</div>`).join("")}</section>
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
      <label class="editor-check"><input type="checkbox" required><span>Revisei os dados do titular e dos hóspedes.</span></label>
      <div class="modal-actions">${submit("Registrar pré-check-in")}</div>`,
    (form, requestId) => {
      const fields = (group) => Object.fromEntries(all(group, "input[name],select[name]").filter((field) =>
        field.type !== "checkbox" && field.value !== "").map((field) => [field.name, field.name === "gender" ? +field.value : field.value]));
      const holder = el(form, "[data-artax-holder]");
      const guest = { ...fields(holder), is_guest: el(holder, '[name="is_guest"]').checked };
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
      current = item.artaxTab;
      page = 1;
      currentUnits = [];
      all(root, "[data-artax-tab]").forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.artaxTab === current)));
      installControls();
      void load();
    } else if (item.artaxPage) { page = +item.artaxPage; void load(); }
    else if (item.artaxBooking) { void handle(() => viewBooking(item.artaxBooking)); }
    else if (item.artaxClean) { changeRoomStatus(item.artaxClean); }
    else if (item.artaxClose) { const unit = selectedUnit(item.artaxClose); if (unit) housekeepingOrder(unit); }
    else if ("artaxNew" in item) { void handle(newBooking); }
    else if ("artaxCoupon" in item) { void handle(coupon); }
    else if ("artaxBulk" in item) { bulkStatus(); }
    else if ("artaxOrder" in item) { housekeepingOrder(); }
    else if ("artaxReload" in item) { void load(); }
  };
  const onSubmit = (event) => {
    if (event.target.matches("form.artax-filters")) {
      event.preventDefault();
      page = 1;
      void load();
    } else if (event.target.matches("[data-artax-lookup]")) {
      event.preventDefault();
      void handle(() => viewBooking(data(event.target).bookingId));
    }
  };
  const onChange = (event) => {
    if (event.target.name === "kids") el(controls, "[data-artax-ages]").innerHTML = ageInputs(Math.min(4, Math.max(0, +event.target.value)));
  };
  installControls();
  root.addEventListener("click", click);
  controls.addEventListener("submit", onSubmit);
  controls.addEventListener("change", onChange);
  void load();
  return { destroy() { active = false; root.removeEventListener("click", click); } };
}
