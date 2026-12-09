import { createWorkspace } from "./admin-workspace.mjs";
const $ = (selector) => document.querySelector(selector);
let session, config, workspace, toastTimer;
const errors = {
  AUTH_REQUIRED: "Entre para continuar.",
  SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
  ACCESS_DENIED:
    "Confira seu e-mail e senha. A conta também precisa ter acesso autorizado ao painel.",
  FIREBASE_NOT_CONFIGURED:
    "O acesso aguarda a conexão segura do Firebase ao servidor.",
  INVALID_ORIGIN:
    "A origem do site precisa ser validada na configuração do servidor.",
  INVALID_CSRF:
    "Sua sessão foi atualizada. Recarregue o painel antes de publicar.",
  TOO_MANY_ATTEMPTS: "Muitas tentativas. Aguarde um minuto e tente novamente.",
  REVISION_CONFLICT:
    "Outra pessoa publicou uma alteração nesta área. Seu rascunho foi preservado; copie o que deseja manter e atualize a página antes de publicar.",
  FORBIDDEN: "Seu perfil não tem permissão para esta ação.",
  INVALID_CONTENT:
    "Revise os campos. Verifique textos obrigatórios, limites, contato e números das unidades.",
  NOT_FOUND: "Este registro não foi encontrado.",
  PAYLOAD_TOO_LARGE: "O conteúdo ultrapassa o limite desta publicação.",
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
    const error = new Error(
      errors[data.error] ||
        "Não foi possível concluir. Tente novamente em instantes.",
    );
    error.code = data.error;
    error.status = response.status;
    throw error;
  }
  return data;
}
function notice(message) {
  clearTimeout(toastTimer);
  $("#admin-toast").textContent = message;
  $("#admin-toast").hidden = false;
  toastTimer = setTimeout(() => ($("#admin-toast").hidden = true), 4500);
}
function loginView(message = "") {
  workspace?.destroy();
  workspace = null;
  session = null;
  $("#dashboard").hidden = true;
  $("#login-view").hidden = false;
  $(".skip").href = "#workspace";
  $("#login-error").textContent = message;
}
async function loadSession() {
  session = await api("auth/session");
  workspace?.destroy();
  $("#login-view").hidden = true;
  $("#dashboard").hidden = false;
  $(".skip").href = "#admin-page";
  workspace = createWorkspace({
    api,
    session,
    notice,
    expired: loginView,
    previewMode: config.previewMode,
  });
}
$("#toggle-password").addEventListener("click", () => {
  const password = $("#login-password"),
    show = password.type === "password";
  password.type = show ? "text" : "password";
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
    config = await api("config");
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
  } catch (error) {
    $("#login-error").textContent = error.message;
  } finally {
    $("#login-submit").disabled = false;
  }
});
$("#logout").addEventListener("click", async () => {
  if (workspace && !(await workspace.mayLeave())) return;
  try {
    await api("auth/logout", { method: "POST", body: "{}" });
    loginView();
  } catch (error) {
    notice(error.message);
  }
});
try {
  config = await api("config");
  if (!config.authenticationReady) {
    $("#setup-state").hidden = false;
    $("#setup-state").textContent =
      "Acesso em preparação. Falta conectar a credencial do Firebase ao servidor e autorizar o primeiro administrador.";
  }
  await loadSession();
} catch (error) {
  if (error.status !== 401) $("#login-error").textContent = error.message;
}
