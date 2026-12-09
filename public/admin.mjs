import { escapeHTML as esc, money } from "./domain.mjs";
const $ = (s) => document.querySelector(s);
const tabs = [
  ["overview", "◈", "Visão geral"],
  ["bookings", "▦", "Reservas"],
  ["payments", "▤", "Pagamentos"],
  ["content", "✎", "Conteúdo do site"],
  ["marketing", "↗", "Marketing"],
  ["integrations", "⌁", "Integrações"],
];
let session,
  config,
  tab = "overview",
  records = [],
  content;
const errors = {
  AUTH_REQUIRED: "Entre para continuar.",
  SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
  ACCESS_DENIED:
    "Confira seu e-mail e senha. A conta também precisa ter acesso autorizado ao painel.",
  FIREBASE_NOT_CONFIGURED:
    "O acesso está aguardando a conexão segura do Firebase ao servidor.",
  INVALID_ORIGIN:
    "A origem do site precisa ser validada na configuração do servidor.",
  TOO_MANY_ATTEMPTS: "Muitas tentativas. Aguarde um minuto e tente novamente.",
  REVISION_CONFLICT:
    "Outra pessoa alterou o conteúdo. Atualize a página antes de editar novamente.",
  FORBIDDEN: "Seu perfil não tem permissão para esta ação.",
};
async function api(path, options = {}) {
  const response = await fetch("/api/" + path, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(session ? { "X-CSRF-Token": session.csrf } : {}),
      ...options.headers,
    },
  });
  const data = await response.json();
  if (!response.ok) {
    const e = new Error(
      errors[data.error] ||
        "Não foi possível concluir. Tente novamente em instantes.",
    );
    e.code = data.error;
    e.status = response.status;
    throw e;
  }
  return data;
}
function notice(message) {
  $("#admin-toast").textContent = message;
  $("#admin-toast").hidden = false;
  setTimeout(() => ($("#admin-toast").hidden = true), 4500);
}
function loginView(message = "") {
  $("#dashboard").hidden = true;
  $("#login-view").hidden = false;
  $("#login-error").textContent = message;
  session = null;
}
$("#toggle-password").addEventListener("click", () => {
  const p = $("#login-password"),
    show = p.type === "password";
  p.type = show ? "text" : "password";
  $("#toggle-password").textContent = show ? "Ocultar" : "Mostrar";
  $("#toggle-password").setAttribute(
    "aria-label",
    show ? "Ocultar senha" : "Mostrar senha",
  );
  $("#toggle-password").setAttribute("aria-pressed", String(show));
});
$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  $("#login-submit").disabled = true;
  try {
    config ||= await api("config");
    if (!config.authenticationReady)
      throw new Error(errors.FIREBASE_NOT_CONFIGURED);
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(config.firebase.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: $("#login-email").value.trim(),
          password: $("#login-password").value,
          returnSecureToken: true,
        }),
      },
    );
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        "Não foi possível entrar. Confira seu e-mail e senha ou procure o administrador.",
      );
    await api("auth/session", {
      method: "POST",
      body: JSON.stringify({ idToken: result.idToken }),
    });
    $("#login-password").value = "";
    await loadSession();
  } catch (e) {
    $("#login-error").textContent = e.message;
  } finally {
    $("#login-submit").disabled = false;
  }
});
$("#logout").addEventListener("click", async () => {
  try {
    await api("auth/logout", { method: "POST", body: "{}" });
    loginView();
  } catch (e) {
    notice(e.message);
  }
});
function heading(title, copy) {
  return `<div class="admin-heading"><div><p class="eyebrow">Gestão da hospitalidade</p><h1>${title}</h1><p>${copy}</p></div><span class="admin-muted">${new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date())}</span></div>`;
}
function empty(title, copy) {
  return `<div class="real-empty"><span class="empty-illustration" aria-hidden="true">⌁</span><h2>${title}</h2><p>${copy}</p></div>`;
}
async function loadSession() {
  session = await api("auth/session");
  $("#login-view").hidden = true;
  $("#dashboard").hidden = false;
  $("#profile-role").textContent = {
    admin: "Administrador",
    operator: "Operação",
    finance: "Financeiro",
    editor: "Conteúdo",
  }[session.user.role];
  $("#admin-nav").innerHTML = tabs
    .filter((t) => session.permissions.includes(t[0]))
    .map(
      ([id, i, title]) =>
        `<button data-tab="${id}"><span aria-hidden="true">${i}</span>${title}</button>`,
    )
    .join("");
  const desired = location.hash.slice(1);
  tab = session.permissions.includes(desired)
    ? desired
    : session.permissions[0];
  await render();
}
function table(list) {
  return `<div class="table-wrap"><table><thead><tr><th>Referência</th><th>Estadia / meio</th><th>Valor</th><th>Status</th></tr></thead><tbody>${list.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(tab === "payments" ? r.method || "—" : `${r.arrival || "—"} → ${r.departure || "—"}`)}</td><td>${Number.isSafeInteger(r.amountCents) ? money(r.amountCents) : "—"}</td><td>${esc(r.state || "A conciliar")}</td></tr>`).join("")}</tbody></table></div>`;
}
async function render() {
  history.replaceState(null, "", "#" + tab);
  $("#breadcrumb").textContent =
    "Serra do Juá / " + tabs.find((t) => t[0] === tab)[2];
  document.querySelectorAll("[data-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
    b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
  });
  const page = $("#admin-page");
  page.innerHTML = '<p role="status">Carregando…</p>';
  try {
    let html = "";
    if (tab === "overview") {
      const { items } = await api("admin/integrations");
      html =
        heading(
          "Seu olhar sobre a Serra.",
          "Cada chegada começa com cuidado. Acompanhe a preparação da operação.",
        ) +
        `<div class="dashboard-intro"><section class="dashboard-welcome"><p class="eyebrow">Tranquilidade que acolhe.</p><h2>Um lugar para cuidar<br>de todos os detalhes.</h2><p>O site e o painel se encontram aqui. As reservas diretas e os relatórios passarão a ser exibidos após a conexão das fontes.</p><a class="button light" href="/" target="_blank" rel="noopener">Visitar o site ↗</a></section><section class="panel"><h2>Preparação da operação</h2><ol class="setup-steps"><li><span>01</span> Site e acesso administrativo</li><li><span>02</span> Conectar inventário e tarifas do Artax</li><li><span>03</span> Homologar pagamentos Cielo</li><li><span>04</span> Autorizar relatórios de campanhas</li></ol></section></div><section class="panel"><div class="panel-head"><h2>Conexões da Serra</h2><button class="text-link" data-tab="integrations">Ver detalhes</button></div>${items.map((i) => `<div class="integration-item"><strong>${esc(i.name)}</strong><span class="integration-state ${i.state}">${i.state === "configured" ? "Configurado" : "Aguardando conexão"}</span></div>`).join("")}</section>`;
    } else if (["bookings", "payments"].includes(tab)) {
      ({ records } = await api("admin/" + tab));
      html =
        heading(
          tab === "bookings"
            ? "Cada chegada, no seu lugar."
            : "Pagamentos, com clareza.",
          "Registros reais recebidos pelas integrações · até 100 mais recentes.",
        ) +
        `<div class="admin-toolbar"><label class="field">Buscar referência<input id="record-search" class="admin-search" type="search" placeholder="Código da reserva ou pagamento"></label><span class="admin-muted">${records.length} registros</span></div><section class="panel" id="record-table">${records.length ? table(records) : empty("Ainda não há registros.", tab === "bookings" ? "As reservas aparecerão após a conexão com o Artax." : "Os pagamentos aparecerão após a homologação e conexão com a Cielo.")}</section>`;
    } else if (tab === "content") {
      content = await api("admin/content");
      html =
        heading(
          "O seu jeito de receber.",
          "Edite os textos da abertura. As alterações são publicadas no site e registradas no histórico.",
        ) +
        `<div class="content-grid"><section class="panel"><form class="content-form" id="content-form"><label class="field">Título principal<textarea name="title" maxlength="110" required>${esc(content.title)}</textarea></label><label class="field">Texto de acolhimento<textarea name="description" maxlength="220" required>${esc(content.description)}</textarea></label><p class="admin-muted">Versão ${content.revision} · alteração com autoria e histórico</p><p id="save-error" role="alert"></p><button class="button" type="submit">Publicar alterações</button></form></section><div class="content-preview"><img src="/assets/hero.webp" alt="Vista da pousada"><div><p class="eyebrow">Pirenópolis · Goiás</p><h2 id="preview-title">${esc(content.title)}</h2><p id="preview-description">${esc(content.description)}</p></div></div></div>`;
    } else if (tab === "marketing") {
      await api("admin/marketing");
      html =
        heading(
          "De onde vêm os encontros.",
          "Aquisição e conversões, com as fontes identificadas.",
        ) +
        `<section class="panel">${empty("Vamos conectar os caminhos.", "Os relatórios de investimento dependem de acesso às APIs Meta Ads e Google Ads. Pixel e GA4 medem eventos após consentimento. Nenhuma tag está ativa.")}</section><section class="panel"><h2>A jornada que vamos acompanhar</h2><ol class="setup-steps"><li>Visita ao site</li><li>Pesquisa de disponibilidade</li><li>Início do checkout</li><li>Pagamento aprovado e reserva confirmada</li></ol><p class="admin-muted">A conversão final será registrada somente após a confirmação das duas fontes, sem duplicação.</p></section>`;
    } else {
      const { items } = await api("admin/integrations");
      html =
        heading(
          "Tudo se encontra aqui.",
          "Acompanhe a configuração de cada serviço e os próximos passos.",
        ) +
        `<div class="integration-cards">${items.map((i) => `<section class="panel integration-card"><div class="panel-head"><h2>${esc(i.name)}</h2><span class="integration-state ${i.state}">${i.state === "configured" ? "Configurado" : "Pendente"}</span></div><p>${esc(i.detail)}</p></section>`).join("")}</div><section class="panel"><h2>Credenciais protegidas</h2><p>As chaves são configuradas no ambiente seguro do servidor. Elas não são exibidas ou solicitadas neste painel.</p></section>`;
    }
    page.innerHTML = html;
    bindPage();
  } catch (e) {
    if (e.status === 401) return loginView(e.message);
    page.innerHTML = `<div class="admin-page-error" role="alert">${esc(e.message)} <button class="text-link" id="retry">Tentar novamente</button></div>`;
    $("#retry").addEventListener("click", render);
  }
}
function bindPage() {
  $("#record-search")?.addEventListener("input", (e) => {
    const query = e.target.value.trim().toLowerCase(),
      rows = records.filter((r) => String(r.id).toLowerCase().includes(query));
    $("#record-table").innerHTML = rows.length
      ? table(rows)
      : empty("Nenhum resultado.", "Tente outra referência.");
  });
  $("#content-form")?.addEventListener("input", (e) => {
    const f = e.currentTarget;
    $("#preview-title").textContent = f.elements.title.value;
    $("#preview-description").textContent = f.elements.description.value;
  });
  $("#content-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget,
      b = f.querySelector("button");
    b.disabled = true;
    $("#save-error").textContent = "";
    try {
      content = await api("admin/content", {
        method: "PUT",
        body: JSON.stringify({
          title: f.elements.title.value,
          description: f.elements.description.value,
          revision: content.revision,
        }),
      });
      notice("Alterações publicadas no site.");
      await render();
    } catch (err) {
      $("#save-error").textContent = err.message;
      b.disabled = false;
    }
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (b && session.permissions.includes(b.dataset.tab)) {
    tab = b.dataset.tab;
    render();
  }
});
try {
  config = await api("config");
  if (!config.authenticationReady) {
    $("#setup-state").hidden = false;
    $("#setup-state").textContent =
      "Acesso em preparação. Falta concluir a conexão segura do servidor com o Firebase.";
  }
  await loadSession();
} catch (e) {
  if (e.status !== 401) $("#login-error").textContent = e.message;
}
