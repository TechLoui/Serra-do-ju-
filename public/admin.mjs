import { createWorkspace } from "./admin-workspace.mjs?v=promocoes-valor-fixo";
const $ = (selector) => document.querySelector(selector);
let session, config, workspace, toastTimer;
const errors = {
  ARTAX_ADMIN_INVALID: "Confira os campos e as opções selecionadas.",
  ARTAX_ADMIN_REFUSED: "O Artax recusou a operação. Revise os dados e tente novamente.",
  ARTAX_ADMIN_REVIEW: "A operação precisa de conferência no Artax antes de novo envio.",
  ARTAX_ADMIN_REQUEST_CONFLICT: "Este envio já foi usado para outra operação. Abra o formulário novamente.",
  ARTAX_ADMIN_STORAGE: "O histórico de operações está indisponível.",
  ARTAX_ADMIN_INVALID_FILE: "Escolha um JPG, PNG ou PDF válido de até 2 MB.",
  ARTAX_ADMIN_CHECKIN_CLOSED: "O pré-check-in já foi enviado ou a reserva está encerrada.",
  ARTAX_ADMIN_OCCUPANTS: "Confira se todos os hóspedes da reserva foram distribuídos nas unidades.",
  ARTAX_INVALID_STAY: "Confira o período da estadia, a ocupação e as idades.",
  ARTAX_DOCUMENT_TYPE_REQUIRED: "Escolha o tipo do documento informado.",
  ARTAX_INVALID_AVAILABILITY: "Confira o período e os hóspedes.",
  ARTAX_LOCAL_RATE_LIMIT: "Aguarde um minuto antes de consultar novamente.",
  ARTAX_RATE_LIMIT: "O Artax atingiu o limite de consultas. Aguarde um minuto.",
  ARTAX_AUTH_REJECTED: "A chave do Artax foi recusada. Confira a integração.",
  ARTAX_CREDENTIALS_MISSING: "A conexão com o Artax ainda precisa ser configurada.",
  ARTAX_CONNECTION_PAUSED: "A conexão com o Artax aguarda nova tentativa.",
  CUSTOMER_INVALID: "Confira o nome, o e-mail e o telefone.",
  CUSTOMER_BIRTH_DATE_INVALID: "Informe uma data de nascimento válida.",
  CUSTOMER_DUPLICATE: "Já existe um cadastro com estes dados. Localize o cliente antes de salvar.",
  CUSTOMER_CHANGED: "O cadastro foi atualizado. Feche a janela e abra o cliente novamente.",
  CUSTOMER_BIRTH_DATE_PRESENT: "O cliente já tem uma data de nascimento registrada.",
  PIRIA_NOT_CONFIGURED: "Configure a ponte privada da Piria no Railway.",
  PIRIA_WHATSAPP_NOT_CONNECTED: "Conecte o aparelho na área WhatsApp antes de ativar as respostas.",
  PIRIA_CONTEXT_CONFLICT: "Não foi possível aplicar esta configuração na Piria. Confira a conexão e atualize as informações novamente.",
  PIRIA_UNAVAILABLE: "A Piria está indisponível no momento. O preenchimento foi preservado.",
  PIRIA_RATE_LIMIT: "A Piria atingiu o limite de solicitações. Aguarde antes de continuar.",
  PIRIA_SCOPE_INVALID: "A identidade da pousada não corresponde à conexão da Piria. Revise o vínculo privado.",
  PIRIA_WHATSAPP_MANAGED_EXTERNALLY: "O WhatsApp é gerenciado diretamente na Piria.",
  ASSISTANT_REPLACED_BY_PIRIA: "Este recurso do bot anterior foi substituído pela integração Piria.",
  WHATSAPP_NOT_CONNECTED:
    "Conecte o WhatsApp pelo QR Code antes de ativar as respostas.",
  WHATSAPP_CONNECTION_FAILED:
    "Não foi possível preparar a conexão. Tente novamente em instantes.",
  DEEPSEEK_BALANCE_REQUIRED:
    "A conta DeepSeek precisa de saldo para responder. A chave permanece protegida no servidor.",
  DEEPSEEK_AUTH_REJECTED:
    "A DeepSeek recusou a chave configurada. Confira as variáveis privadas do servidor.",
  DEEPSEEK_NETWORK_ERROR:
    "A DeepSeek não respondeu no prazo. Aguarde um instante e tente novamente.",
  ASSISTANT_PAYMENT_DETAILS:
    "Não envie dados de cartão, CVV, senhas ou chaves na conversa.",
  ASSISTANT_RATE_LIMIT: "Aguarde um minuto antes de continuar os testes.",
  ASSISTANT_BUSY:
    "Este atendimento está sendo atualizado. Aguarde um instante.",
  ASSISTANT_DAILY_LIMIT:
    "O limite diário do assistente foi atingido. O formulário e o atendimento humano continuam disponíveis.",
  ASSISTANT_SESSION_EXPIRED:
    "Este atendimento expirou. Inicie uma nova conversa para testar.",
  ASSISTANT_NOT_CONFIGURED:
    "O atendimento aguarda a configuração privada do servidor.",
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
  ASSISTANT_INVALID_CONFIG:'Revise as orientações e os tempos de resposta. A duração mínima de digitação deve ser menor ou igual à máxima.',
  REVISION_CONFLICT:
    "Outra pessoa publicou uma alteração nesta área. Seu rascunho foi preservado; copie o que deseja manter e atualize a página antes de publicar.",
  FORBIDDEN: "Seu perfil não tem permissão para esta ação.",
  INVALID_CONTENT:
    "Revise os campos. Verifique textos obrigatórios, limites, contato e números das unidades.",
  INVALID_PROMOTION: "Confira o percentual, o período, os dias da semana e as datas de exceção.",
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
    error.fields = Array.isArray(data.fields) ? data.fields : [];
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
