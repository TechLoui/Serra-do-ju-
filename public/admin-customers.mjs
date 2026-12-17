import { calendarDay, date, empty, esc, heading, icon } from "./admin-ui.mjs";

const months = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(2024, i, 12))),
);

export function mountAdminCustomers({ root, api, modal, notice, expired }) {
  let view = "all";
  let month = Number(calendarDay(Date.now()).slice(5, 7));
  let query = "";
  let page = 1;
  let request = 0;
  let active = true;
  let records = [];
  const views = [
    ["all", "Clientes cadastrados"],
    ["birthdays", "Aniversariantes do mês"],
    ["missing", "Nascimentos pendentes"],
  ];
  root.innerHTML = heading(
    "Clientes e aniversariantes",
    "Consulte os contatos e acompanhe os aniversários dos hóspedes.",
    '<button type="button" class="button" data-customer-new>' + icon("plus") + " Novo cliente</button>",
  ) + `
    <div class="customer-views" aria-label="Visualização do cadastro">
      ${views.map(([key, label]) => `<button type="button" data-customer-view="${key}" aria-pressed="${view === key}"><span>${label}</span><strong data-customer-count="${key}">—</strong></button>`).join("")}
    </div>
    <section class="workspace-panel customer-directory">
      <form class="customer-filters">
        <label class="editor-field"><span>Buscar cliente</span><input name="query" type="search" maxlength="254" placeholder="Nome, e-mail ou telefone"></label>
        <label class="editor-field" data-month-filter hidden><span>Mês do aniversário</span><select name="month">${months.map((label, i) => `<option value="${i+1}" ${month === i+1 ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <button class="secondary-button" type="submit">${icon("search")} Buscar</button>
      </form>
      <div data-customer-results aria-live="polite"></div>
    </section>`;

  const form = root.querySelector(".customer-filters");
  const result = root.querySelector("[data-customer-results]");
  async function load() {
    const version = ++request;
    result.setAttribute("aria-busy", "true");
    const settings = new URLSearchParams({ view, month, query, page });
    try {
      const data = await api("admin/customers?" + settings);
      if (!active || request !== version) return;
      records = data.records;
      for (const [key] of views)
        root.querySelector(`[data-customer-count="${key}"]`).textContent = data.counts[key];
      if (!records.length) {
        result.innerHTML = view === "birthdays" && !query
          ? empty("Nenhum aniversário neste mês.", "As datas preenchidas aparecem aqui.", '<button type="button" class="secondary-button" data-customer-view="missing">Ver nascimentos pendentes</button>')
          : empty("Nenhum cliente nesta seleção.", query ? "Experimente buscar por outro nome ou contato." : "Os cadastros correspondentes aparecem aqui.");
        return;
      }
      const pageCount = Math.ceil(data.matching / data.pageSize);
      result.innerHTML = `<ul class="customer-list">${records.map((item) => {
        const birthday = item.birthDate && item.birthDate.slice(8, 10) + "/" + item.birthDate.slice(5, 7);
        return `<li>
          <div class="customer-person"><span class="customer-avatar" aria-hidden="true">${esc(item.name.split(/\s+/).slice(0, 2).map((name) => name[0]).join(""))}</span><div><strong>${esc(item.name)}</strong><span>${item.reservationIds.length ? `${item.reservationIds.length} ${item.reservationIds.length === 1 ? "reserva vinculada" : "reservas vinculadas"}` : "Cadastro de cliente"}</span></div></div>
          <div class="customer-contact">${item.email ? `<span>${esc(item.email)}</span>` : ""}${item.phone ? `<span>${esc(item.phone)}</span>` : ""}${!item.email && !item.phone ? "<span>Contato pendente</span>" : ""}</div>
          <div class="customer-birthday"><span class="state-badge ${birthday ? "success" : "neutral"}">${birthday ? "Aniversário " + birthday : "Nascimento pendente"}</span></div>
          <button class="secondary-button" type="button" data-customer-edit="${esc(item.id)}" aria-label="Editar cadastro de ${esc(item.name)}">Editar ${icon("arrow")}</button>
        </li>`;
      }).join("")}</ul>
      <nav class="customer-pagination" aria-label="Páginas de clientes"><span>${data.matching} ${data.matching === 1 ? "cliente" : "clientes"} na seleção</span><div><button type="button" class="secondary-button" data-customer-page="${page-1}" ${page <= 1 ? "disabled" : ""}>Anterior</button><span>${page} de ${pageCount}</span><button type="button" class="secondary-button" data-customer-page="${page+1}" ${page >= pageCount ? "disabled" : ""}>Próxima</button></div></nav>`;
    } catch (error) {
      if (!active || request !== version) return;
      if (error.status === 401) return expired(error.message);
      result.innerHTML = empty("Não foi possível carregar os clientes.", esc(error.message), '<button type="button" class="secondary-button" data-customer-page="1">Tentar novamente</button>');
    } finally {
      if (active && request === version) result.removeAttribute("aria-busy");
    }
  }

  function edit(item) {
    const field = (label, name, type, options = "") =>
      `<label class="editor-field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(item?.[name] || "")}" ${options}></label>`;
    const pending = item && !item.birthDate;
    modal(item ? "Cadastro do hóspede" : "Novo cliente", `
      <form class="customer-editor">
        ${field("Nome completo", "name", "text", 'autocomplete="name" maxlength="180" required')}
        ${field("E-mail", "email", "email", 'autocomplete="email" maxlength="254"')}
        ${field("Telefone", "phone", "tel", 'autocomplete="tel" maxlength="25"')}
        ${field("Data de nascimento", "birthDate", "date", `autocomplete="bday" min="1900-01-01" max="${calendarDay(Date.now())}"`)}
        ${item?.reservationIds.length ? `<div class="customer-editor-reservations"><strong>Reservas vinculadas</strong><div>${item.reservationIds.map((id) => `<a href="/admin#artax/reserva/${encodeURIComponent(id)}" data-artax-reservation="${esc(id)}">Reserva #${esc(id)} ${icon("arrow")}</a>`).join("")}</div></div>` : ""}
        <p class="editor-error" role="alert"></p>
        <div class="modal-actions">${pending ? '<button class="secondary-button" data-birthday-link type="button">Gerar link de nascimento</button>' : ""}<button class="button" type="submit">Salvar cadastro</button></div>
        ${pending ? '<section data-birthday-share hidden></section>' : ""}
      </form>`, (dialog) => {
      const editor = dialog.querySelector("form");
      const alert = editor.querySelector("[role=alert]");
      function showError(error) {
        if (error.status === 401) return expired(error.message);
        alert.textContent = error.message;
      }
      editor.onsubmit = async (event) => {
        event.preventDefault();
        alert.textContent = "";
        const button = editor.querySelector("[type=submit]");
        button.disabled = true;
        try {
          const data = Object.fromEntries(new FormData(editor));
          if (item) data.revision = item.revision;
          await api("admin/customers" + (item ? "/" + item.id : ""), {
            method: item ? "PUT" : "POST",
            body: JSON.stringify(data),
          });
          if (!dialog.contains(editor)) return;
          dialog.close();
          notice("Cadastro salvo.");
          if (active) void load();
        } catch (error) {
          showError(error);
          if (error.code === "CUSTOMER_CHANGED") void load();
        } finally { button.disabled = false; }
      };
      const linkButton = editor.querySelector("[data-birthday-link]");
      if (linkButton) linkButton.onclick = async () => {
        linkButton.disabled = true;
        alert.textContent = "";
        try {
          const data = await api("admin/customers/" + item.id + "/birthday-link", { method: "POST", body: "{}" });
          if (!dialog.contains(editor)) return;
          const panel = editor.querySelector("[data-birthday-share]");
          const url = new URL(data.url, location.origin).href;
          panel.hidden = false;
          panel.innerHTML = `<label class="editor-field"><span>Link para o hóspede informar a data</span><input readonly value="${esc(url)}"></label><p>Válido até ${date(data.expiresAt, true)} para um único preenchimento.</p><button type="button" class="secondary-button">Copiar link</button>`;
          const input = panel.querySelector("input");
          panel.querySelector("button").onclick = async () => {
            try {
              await navigator.clipboard.writeText(url);
              notice("Link copiado.");
            } catch {
              input.select();
              notice("Link selecionado para copiar.");
            }
          };
        } catch (error) { showError(error); }
        finally { linkButton.disabled = false; }
      };
    });
  }
  function click(event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-customer-new")) return edit(null);
    if (button.dataset.customerEdit) {
      const item = records.find((entry) => entry.id === button.dataset.customerEdit);
      if (item) edit(item);
    }
    if (button.dataset.customerView) {
      view = button.dataset.customerView;
      page = 1;
      form.querySelector("[data-month-filter]").hidden = view !== "birthdays";
      root.querySelectorAll(".customer-views button").forEach((tab) =>
        tab.setAttribute("aria-pressed", String(tab.dataset.customerView === view)),
      );
      void load();
    }
    if (button.dataset.customerPage) {
      page = Number(button.dataset.customerPage);
      void load();
    }
  }
  root.addEventListener("click", click);
  form.onsubmit = (event) => {
    event.preventDefault();
    query = form.elements.query.value;
    page = 1;
    void load();
  };
  form.elements.month.onchange = () => {
    month = Number(form.elements.month.value);
    page = 1;
    void load();
  };
  void load();
  return { destroy() { active = false; root.removeEventListener("click", click); } };
}
