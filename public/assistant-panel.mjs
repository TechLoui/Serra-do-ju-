
import {chatPaymentMarkup} from './chat-payment.mjs';
const errors = {
  PIRIA_NOT_CONFIGURED: "A IA Juá está em preparação. Você pode continuar pelo formulário.",
  PIRIA_UNAVAILABLE: "A IA Juá não conseguiu responder agora. Seu preenchimento continua salvo nesta página.",
  PIRIA_RATE_LIMIT: "Aguarde um instante antes de continuar a conversa.",
  PIRIA_SCOPE_INVALID: "Não foi possível validar o atendimento da pousada. Continue pelo formulário.",
  ASSISTANT_PAYMENT_DETAILS:
    "Não envie dados de cartão, CVV, senha ou chaves de acesso na conversa.",
  ASSISTANT_RATE_LIMIT:
    "Vamos com calma. Aguarde um minuto para enviar outra mensagem.",
  ASSISTANT_DAILY_LIMIT:
    "O assistente está indisponível no momento. Você pode continuar o formulário ou falar com a equipe.",
  ASSISTANT_BUSY:
    "Seu atendimento está sendo atualizado. Seus dados continuam aqui.",
  ASSISTANT_LINK_EXPIRED:
    "Este link já foi usado ou expirou. Peça um novo link na conversa do WhatsApp.",
  ASSISTANT_INVALID_DRAFT:
    "Revise as datas e a composição dos hóspedes para salvar o resumo.",
  DEEPSEEK_BALANCE_REQUIRED:
    "O assistente está temporariamente indisponível. Continue pelo formulário ou fale com a equipe.",
  WHATSAPP_NOT_CONNECTED:
    "A continuação pelo WhatsApp ainda não está disponível.",
  ASSISTANT_CONVERSATION_LIMIT:
    "Este atendimento chegou ao limite de mensagens. A equipe pode ajudar você a continuar.",
};
let greeting =
  "Oi! Sou a IA Juá, assistente virtual da Serra do Juá. Podemos planejar sua estadia juntos. Preencha ao lado ou me conte os dias e quem vem com você.";
export function mountAssistantPanel({
  dialog,
  getDraft,
  applyDraft,
  openBooking,
}) {
  const panel = document.querySelector("#booking-assistant");
  if (!panel) return;
  panel.innerHTML = `<header class="stay-assistant-header"><span class="assistant-avatar" aria-hidden="true">✳</span><div><strong>Com você, em cada detalhe.</strong><span>IA Juá · Serra do Juá</span></div><span class="assistant-online">IA</span></header><p class="assistant-stage-note">Você preenche. A gente acompanha.</p><div class="assistant-messages" role="log" aria-label="Conversa com o assistente" aria-live="polite"></div><div class="assistant-status" role="status"></div><form class="assistant-compose"><label class="sr-only" for="stay-assistant-message">Sua mensagem para o assistente</label><textarea id="stay-assistant-message" maxlength="1800" rows="2" placeholder="Conte como imagina sua estadia…"></textarea><button type="submit" aria-label="Enviar mensagem ao assistente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 17 8-17 8 3-8-3-8Zm3 8h14"/></svg></button></form><div class="assistant-continuation" hidden><button type="button">Continuar no WhatsApp ↗</button><a hidden target="_blank" rel="noopener">Abrir WhatsApp com meu resumo ↗</a></div><p class="assistant-privacy">Ao iniciar o atendimento, sua conversa e seu resumo serão salvos por até 7 dias para acompanhar o planejamento da sua reserva com a IA Juá. Não envie dados de cartão.</p>`;
  const $ = (s) => panel.querySelector(s),
    log = $(".assistant-messages"),
    status = $(".assistant-status"),
    form = $("form"),
    input = $("textarea"),
    send = $("button[type=submit]");
  const tabs = document.createElement("nav");
  tabs.className = "assistant-mobile-tabs";
  tabs.setAttribute("aria-label", "Planejamento e conversa");
  tabs.innerHTML = `<button type="button" data-stay-view="form" aria-selected="true">Seu planejamento</button><button type="button" data-stay-view="chat" aria-selected="false">Conversar com a IA Juá</button><button type="button" data-close-booking aria-label="Fechar reserva">×</button>`;
  dialog.prepend(tabs);
  let session,
    csrf,
    enabled = false,
    initializing,
    busy = false,
    saving = false,
    pending = {},
    baseline = {},
    poll,
    saveTimer,
    optimistic,
    lastRequest,
    errorMessage = "";
  let typingEnabled=true;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const typing=document.createElement('div');
  typing.className='assistant-typing-bubble';typing.setAttribute('role','status');typing.setAttribute('aria-label','A IA Juá está digitando');
  typing.innerHTML='<span aria-hidden="true"><i></i><i></i><i></i></span><small>Preparando sua resposta</small>';
  let linkToken = /^#assist=([\w-]{32})$/.exec(location.hash)?.[1] || null;
  if (linkToken)
    history.replaceState(
      null,
      "",
      location.pathname + location.search + "#planejar",
    );
  function note(text) {
    status.textContent = text;
  }
  async function api(path, { method = "GET", data } = {}) {
    const r = await fetch("/api/piria-assistant/" + path, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? { "X-Assistant-CSRF": csrf } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const value = await r.json();
    if (!r.ok) {
      if (
        ["ASSISTANT_SESSION_EXPIRED", "ASSISTANT_AUTH_REQUIRED"].includes(
          value.error,
        )
      ) {
        session = null;
        csrf = null;
      }
      const e = new Error(
        errors[value.error] ||
          "Não conseguimos atualizar o atendimento agora. Seus dados preenchidos continuam nesta página.",
      );
      e.code = value.error;
      e.status = r.status;
      throw e;
    }
    if (value.csrf) csrf = value.csrf;
    return value;
  }
  function messageNode(message) {
    const item = document.createElement("article");
    item.className =
      "assistant-message is-" + (message.role === "user" ? "guest" : "serra");
    item.dataset.messageId=message.id;
    item.dataset.messageText=message.text;
    item.classList.add('chat-arriving');
    item.addEventListener('animationend',()=>item.classList.remove('chat-arriving'),{once:true});
    const label = document.createElement("small");
    label.textContent =
      message.role === "user"
        ? "Você"
        : message.role === "operator"
          ? "Equipe da Serra"
          : "IA Juá · Serra do Juá";
    const text = document.createElement("p");
    const parts = (message.attachment?.kind==='pix'?message.text.replace(message.attachment.pix,''):message.text).split(/(https?:\/\/[^\s<>]+)/g);
    for (const part of parts) {
      try {
        const url = new URL(part.replace(/[).,]+$/g, ""));
        if (url.origin === location.origin) {
          const a = document.createElement("a");
          a.href = url.href;
          a.textContent = "Continuar no site da Serra ↗";
          text.append(a);
          continue;
        }
      } catch {}
      text.append(document.createTextNode(part));
    }
    item.append(label, text);
    item.insertAdjacentHTML('beforeend',chatPaymentMarkup(message.attachment));
    return item;
  }
  function drawMessages(messages){
    const nearBottom=log.scrollHeight-log.scrollTop-log.clientHeight<100;
    const existing=new Map([...log.querySelectorAll('[data-message-id]')].map(node=>[node.dataset.messageId,node]));
    const retained=new Set();let added=false;
    for(const message of messages){
      let node=existing.get(message.id);
      if(!node&&message.role==='assistant'&&message.text===greeting&&existing.has('welcome'))node=existing.get('welcome');
      if(node&&node.dataset.messageText!==message.text){node.remove();node=null;}
      if(!node){node=messageNode(message);log.insertBefore(node,typing.isConnected?typing:null);added=true;}
      node.dataset.messageId=message.id;retained.add(node);
      node.classList.toggle('is-pending',message.delivery==='sending');node.classList.toggle('is-failed',message.delivery==='failed');
      if(message.role==='user')node.querySelector('small').textContent=message.delivery==='sending'?'Você · enviando…':message.delivery==='failed'?'Você · envio não concluído':'Você';
    }
    for(const node of existing.values())if(!retained.has(node))node.remove();
    const showTyping=busy&&typingEnabled;
    if(showTyping&&!typing.isConnected){log.append(typing);added=true;}else if(!showTyping&&typing.isConnected)typing.remove();
    if(added&&(nearBottom||optimistic?.delivery==='sending'))requestAnimationFrame(()=>log.scrollTo({top:log.scrollHeight,behavior:reduce.matches?'auto':'smooth'}));
  }
  function draw() {
    const current = getDraft();
    $(".assistant-stage-note").textContent =
      [
        "Vamos escolher os dias e quem vem com você.",
        "Agora, encontre a acomodação que combina com vocês.",
        "Seus detalhes ficam ao lado. Me chame se precisar.",
        "Confira o resumo e as condições antes de avançar.",
        "Você conheceu o fluxo. A equipe pode ajudar com a reserva real.",
      ][current.stage] || "Você preenche. A gente acompanha.";
    const messages = [...(session?.messages || [
      { id: "welcome", role: "assistant", text: greeting },
    ])];
    if(optimistic&&!messages.some(m=>m.id===optimistic.id))messages.push(optimistic);
    drawMessages(messages);
    send.disabled = busy || session?.mode === "blocked";
    input.readOnly = busy;
    input.disabled = session?.mode === "blocked";
    panel.setAttribute("aria-busy", String(busy));
    status.classList.toggle('is-typing',busy&&typingEnabled);
    if (busy) note(typingEnabled?"A IA Juá está digitando…":"A IA Juá está preparando sua resposta…");
    else if (errorMessage) note(errorMessage);
    else if (session?.mode === "human")
      note(
        "Atendimento com a equipe. O assistente automático está pausado nesta conversa.",
      );
    else if (session?.mode === "blocked")
      note(
        "As respostas automáticas estão pausadas. Continue pelo formulário ou procure a equipe.",
      );
    else if (!Object.keys(pending).length)
      note(
        session
          ? "Seu resumo acompanha esta conversa."
          : "A assistência começa quando você envia sua primeira mensagem.",
      );
  }
  function accept(value, { restore = true } = {}) {
    session = value.session;
    if (restore) {
      const local = getDraft(),
        draft = { ...session.draft };
      for (const k of Object.keys(pending)) draft[k] = local[k];
      applyDraft(draft);
    }
    baseline = getDraft();
    draw();
  }
  async function ensureSession() {
    if (session) return session;
    if (initializing) return initializing;
    initializing = (async () => {
      const snapshot = getDraft(),
        value = await api("session", {
          method: "POST",
          data: linkToken ? { linkToken } : {newSession:true},
        });
      const incoming = !!linkToken;
      linkToken = null;
      accept(value, { restore: incoming });
      if (!incoming) pending = { ...snapshot, ...pending };
      return session;
    })().finally(() => (initializing = null));
    return initializing;
  }
  function scheduleSave(delay = 500) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flush();
    }, delay);
  }
  async function flush({duringSend=false}={}) {
    if (!session || (busy&&!duringSend) || saving || !Object.keys(pending).length)
      return !Object.keys(pending).length;
    saving = true;
    const patch = pending;
    pending = {};
    try {
      const value = await api("draft", {
        method: "PATCH",
        data: { patch, revision: session.revision },
      });
      errorMessage = "";
      accept(value);
      if (Object.keys(pending).length) scheduleSave();
      return !Object.keys(pending).length;
    } catch (e) {
      pending = { ...patch, ...pending };
      if (e.code === "REVISION_CONFLICT" || e.code === "ASSISTANT_BUSY") {
        try {
          accept(await api("session"));
        } catch {}
        scheduleSave(1200);
      }
      errorMessage = e.message;
      note(e.message);
      return false;
    } finally {
      saving = false;
    }
  }
  function localChange() {
    if (!session || !dialog.open) return;
    const value = getDraft();
    for (const k of Object.keys(value))
      if (JSON.stringify(value[k]) !== JSON.stringify(baseline[k]))
        pending[k] = value[k];
    baseline = structuredClone(value);
    if (Object.keys(pending).length) {
      errorMessage = "";
      note("Atualizando os detalhes da sua estadia…");
      scheduleSave();
    }
  }
  async function sendMessage(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    if(saving){note('Aguarde salvarmos o preenchimento antes de enviar.');return;}
    const requestId=lastRequest?.text===text?lastRequest.id:crypto.randomUUID();
    lastRequest={text,id:requestId};optimistic={id:requestId,role:'user',text,delivery:'sending'};
    busy=true;errorMessage='';input.value='';draw();
    try {
      await ensureSession();
      if(Object.keys(pending).length&&!(await flush({duringSend:true})))throw new Error('Não conseguimos salvar os dados agora. Tente enviar novamente.');
      const value = await api("chat", {
        method: "POST",
        data: { message: text, requestId },
      });
      optimistic=null;
      lastRequest = null;
      accept(value);
    } catch (e) {
      if(optimistic)optimistic.delivery='failed';
      input.value=text;
      errorMessage = e.message;
      note(e.message);
    } finally {
      busy = false;
      draw();
      if (Object.keys(pending).length) void flush();
      input.focus({ preventScroll: true });
    }
  }
  panel.addEventListener("click",event=>{const b=event.target.closest("button");if(!b)return;if(b.hasAttribute("data-chat-confirm-pix")){input.value="CONFIRMAR PIX";form.requestSubmit();}if(b.hasAttribute("data-chat-copy-pix")){const value=b.closest(".chat-payment").querySelector("textarea").value;void navigator.clipboard.writeText(value).then(()=>b.textContent="Código copiado ✓");}});
  form.addEventListener("submit", sendMessage);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  dialog.addEventListener("input", (event) => {
    if (!panel.contains(event.target)) localChange();
  });
  dialog.addEventListener("change", (event) => {
    if (!panel.contains(event.target)) localChange();
  });
  dialog.addEventListener("booking:render", () => {
    if (dialog.open) queueMicrotask(localChange);
  });
  tabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-stay-view]");
    if (!button) return;
    const chat = button.dataset.stayView === "chat";
    dialog.classList.toggle("show-assistant-chat", chat);
    for (const b of tabs.querySelectorAll("[data-stay-view]"))
      b.setAttribute("aria-selected", String(b === button));
    if (chat) input.focus({ preventScroll: true });
  });
  $(".assistant-continuation button").addEventListener(
    "click",
    async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await ensureSession();
        if (!(await flush())) return;
        const value = await api("link", { method: "POST", data: {} });
        const a = $(".assistant-continuation a");
        a.href = value.url;
        a.hidden = false;
        button.hidden = true;
        note(
          "Abra o WhatsApp e envie a mensagem de continuação para vincular o mesmo resumo.",
        );
      } catch (e) {
        note(e.message);
      } finally {
        button.disabled = false;
      }
    },
  );
  async function onOpen(fromSearch = false) {
    try {
      const config = await api("status");
      enabled = config.enabled;
      if(config.greeting)greeting=config.greeting;
      typingEnabled=config.typingEnabled;
      dialog.classList.toggle("assisted-booking", enabled);
      panel.hidden = !enabled;
      tabs.hidden = !enabled;
      if (!enabled) return;
      $(".assistant-continuation").hidden = !config.whatsappAvailable;
      const current = getDraft();
      if (fromSearch)
        for (const k of [
          "arrival",
          "departure",
          "adults",
          "kids",
          "ages",
          "stage",
        ])
          pending[k] = current[k];
      if (linkToken) {
        await ensureSession();
      }
      if (session && fromSearch) {
        applyDraft({ ...session.draft, ...pending });
        baseline = getDraft();
        void flush();
      } else if (session) accept({ session });
      baseline = getDraft();
      draw();
      clearInterval(poll);
      poll = setInterval(async () => {
        if (!session || !dialog.open || busy || saving) return;
        try {
          const value = await api("session");
          if (value.session.revision !== session?.revision) accept(value);
        } catch {}
      }, 5000);
    } catch (e) {
      note(e.message);
    }
  }
  dialog.addEventListener("booking:open", (event) => {
    void onOpen(event.detail?.fromSearch);
  });
  dialog.addEventListener("close", () => {
    clearInterval(poll);
    clearTimeout(saveTimer);
    void flush();
  });
  draw();
  if (linkToken) {
    openBooking();
  }
  return { refresh: localChange };
}
