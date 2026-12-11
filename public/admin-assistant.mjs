import { esc, heading, icon, date } from "./admin-ui.mjs";
import {assistantSettingsMarkup,captureAssistantSettings,assistantSettingsPatch,rhythmExample} from './assistant-settings.mjs';
import {chatPaymentMarkup} from './chat-payment.mjs';
const names = {
  connection: "Integração Piria",
  whatsapp: "WhatsApp",
  simulation: "Testar conversa",
  conversations: "Atendimentos",
  settings: "Configurar agente",
};
const modeNames = {
  auto: "Assistente ativo",
  human: "Com a equipe",
  blocked: "Bloqueado",
};
export function briefingMarkup(d) {
  const rows = [
    [
      "Chegada e saída",
      d.arrival && d.departure
        ? `${date(d.arrival)} a ${date(d.departure)}`
        : "Datas a informar",
    ],
    [
      "Quem vem",
      d.adults === null
        ? "Adultos a informar"
        : `${d.adults} adulto(s) · ${d.kids === null ? "crianças a informar" : d.kids + " criança(s)"}`,
    ],
    [
      "Idades das crianças",
      d.kids
        ? d.ages
            .map((n) => (n === null ? "a informar" : n + " ano(s)"))
            .join(", ")
        : "Sem idades pendentes",
    ],
    ["Acomodação desejada", d.categoryPreference || "A escolher"],
    [
      "Titular",
      [d.first_name, d.last_name].filter(Boolean).join(" ") || "A informar",
    ],
    ["Contato", [d.email, d.phone].filter(Boolean).join(" · ") || "A informar"],
    [
      "Ocasião e preferências",
      [d.occasion, d.note].filter(Boolean).join(" · ") || "Nenhuma observação",
    ],
    [
      "Pagamento desejado",
      d.paymentMethod === "credit" ? `Cartão · ${d.installments}x` : "Pix",
    ],
  ];
  return `<dl class="assistant-briefing">${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl><p class="assistant-briefing-copy">Este resumo é um planejamento. Reserva e pagamento dependem da integração operacional com Artax e Cielo.</p>`;
}
const logMarkup = (messages) =>
  messages
    .map(
      (m) =>
        `<article class="assistant-message is-${m.role === "user" ? "guest" : "serra"}"><small>${m.role === "user" ? "Cliente" : m.role === "operator" ? "Equipe" : "Assistente virtual"}${m.channel === "whatsapp" ? " · WhatsApp" : ""}</small><p>${esc(m.attachment?.kind==='pix'?m.text.replace(m.attachment.pix,''):m.text)}</p>${chatPaymentMarkup(m.attachment)}</article>`,
    )
    .join("");
export function mountAdminAssistant({ root, api, notice, onDirty = () => {} }) {
  let active = "connection",
    data,
    simulation,
    detailId = null,
    poll,
    destroyed = false,
    busy = false,
    sequence = 0,
    settingsDraft,
    settingsDirty = false,
    settingsStep=0,
    lastSimRequest;
  root.innerHTML =
    heading(
      "Hospitalidade que acompanha.",
      "A IA Juá acompanha o planejamento e a reserva exclusiva da Serra do Juá.",
    ) +
    `<nav class="assistant-admin-tabs" aria-label="Áreas do atendimento">${Object.entries(
      names,
    )
      .map(
        ([id, name]) =>
          `<button type="button" data-assistant-view="${id}" aria-selected="${id === active}">${name}</button>`,
      )
      .join(
        "",
      )}</nav><div id="assistant-admin-content" aria-live="polite"></div>`;
  const content = root.querySelector("#assistant-admin-content"),
    $ = (s) => content.querySelector(s);
  const post = (path, value = {}) =>
    api("admin/assistant/" + path, {
      method: "POST",
      body: JSON.stringify(value),
    });
  async function load() {
    data = await api("admin/assistant");
    settingsDraft ||= { ...data.config, ...(data.whatsapp.configured?{whatsappEnabled:data.whatsapp.enabled,whatsappDailyLimit:data.whatsapp.dailyLimit}:{}) };
  }
  function connectionView() {
    const ready=data.piria.configured;
    return `<div class="assistant-admin-grid"><section class="workspace-panel"><span class="assistant-admin-status">${ready?'Ponte configurada':'Aguardando configuração privada'}</span><h2>A IA Juá recebe com a Serra.</h2><p>O atendimento do site usa a IA Juá ao lado do formulário. Datas, hóspedes e preferências acompanham cada etapa; cobranças e confirmações dependem do checkout validado.</p><div class="modal-actions"><button class="button" data-assistant-action="check-model">${icon('integrations')} Testar conexão com a IA Juá</button><button class="secondary-button" data-assistant-view="simulation">Testar conversa ${icon('arrow')}</button></div><p>O WhatsApp da pousada pode ser conectado aqui, na área WhatsApp. A sessão pertence ao cliente Serra do Juá na IA Juá.</p></section><section class="workspace-panel"><p class="workspace-eyebrow">Atendimento exclusivo</p><h2>Sempre pela Serra do Juá.</h2><ul class="assistant-setup-steps"><li>Somente a pousada e seus serviços podem ser oferecidos.</li><li>Não indica outras hospedagens ou estabelecimentos que ofereçam serviços equivalentes, mesmo se não houver vagas.</li><li>As regras de exclusividade não podem ser removidas pelo texto configurado no painel ou por mensagens do visitante.</li></ul><button class="secondary-button" data-assistant-view="settings">Ajustar comportamento ${icon('arrow')}</button></section></div>`;
  }
  function whatsappView(){
    return `<div class="assistant-admin-grid"><section class="workspace-panel piria-whatsapp-card"><p class="workspace-eyebrow">WhatsApp da pousada</p><span class="assistant-admin-status" id="piria-wa-status">Conferindo conexão…</span><h2>A Serra também atende por aqui.</h2><p id="piria-wa-phone">Nenhum número conectado.</p><div class="piria-qr-stage"><div id="piria-qr-placeholder">${icon('assistant')}<strong>Seu WhatsApp, conectado à Piria.</strong><span>Gere o código para vincular o número da pousada.</span></div><img class="assistant-qr" id="piria-wa-qr" alt="QR Code para conectar o WhatsApp da pousada à Piria" hidden></div><p id="piria-wa-note" role="status"></p><div class="modal-actions"><button class="button" data-assistant-action="connect-whatsapp">Gerar QR Code</button><button class="secondary-button" data-assistant-action="refresh-whatsapp">Atualizar status</button><button class="secondary-button" data-assistant-action="disconnect-whatsapp">Desconectar</button></div></section><section class="workspace-panel"><p class="workspace-eyebrow">Conectar e receber</p><h2>O mesmo cuidado, em outra conversa.</h2><ol class="assistant-setup-steps"><li>Gere o QR Code nesta tela.</li><li>No celular da pousada, abra WhatsApp → Aparelhos conectados → Conectar aparelho e leia o código.</li><li>Em Configurar agente, revise o comportamento e ative as respostas no WhatsApp.</li></ol><p>A IA Juá usa as informações publicadas do site, perguntas frequentes, categorias e regras de parcelamento, além das orientações do agente. Não recebe dados de cartão ou chaves dos sistemas.</p><div class="piria-context-status"><strong>Informações do site</strong><p id="piria-context-time">Conferindo atualização…</p><button class="secondary-button" data-assistant-action="sync-context">Atualizar informações agora</button></div><div class="modal-actions"><button class="secondary-button" data-assistant-view="settings">Configurar agente ${icon('arrow')}</button></div><p class="assistant-briefing-copy">O atendimento é exclusivo da Serra do Juá e dos serviços da pousada. Conectar o aparelho não envia mensagens a contatos.</p></section></div>`;
  }
  function updateWhatsApp(value){
    data.whatsapp={...value.connection,enabled:value.agent?.enabled===true,dailyLimit:value.agent?.dailyLimit||20};data.piria.context=value.context;
    const c=value.connection||{},state=c.status||'unavailable',qr=typeof c.qrDataUrl==='string'&&c.qrDataUrl.length<100000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(c.qrDataUrl)?c.qrDataUrl:null;
    const states={disconnected:'Desconectado',connecting:'Preparando conexão…',qr:'Leia o QR Code',connected:'WhatsApp conectado',reconnecting:'Reconectando…',error:'A conexão precisa de atenção',not_configured:'Conexão a configurar',unavailable:'Não foi possível consultar a conexão'};
    const label=$('#piria-wa-status');if(!label)return;label.textContent=states[state]||states.unavailable;
    const img=$('#piria-wa-qr');img.hidden=!qr;if(qr)img.src=qr;else img.removeAttribute('src');$('#piria-qr-placeholder').hidden=!!qr;
    $('#piria-wa-phone').textContent=c.phoneMasked?'Número conectado: '+c.phoneMasked:'Nenhum número conectado.';
    $('#piria-wa-note').textContent=state==='connected'?(value.agent?.enabled?'Piria ativa para responder às novas mensagens.':'Aparelho conectado. Ative as respostas em Configurar agente.') : state==='qr'?'O código se renova automaticamente. Mantenha esta tela aberta para ler pelo celular.':c.configured===false?'A conexão deste cliente precisa ser habilitada na IA Juá.':'Gere o QR Code e vincule o aparelho da pousada.';
    const connect=$('[data-assistant-action="connect-whatsapp"]');connect.disabled=c.configured===false||state==='connected';connect.textContent=state==='connected'?'Aparelho conectado':'Gerar QR Code';
    $('[data-assistant-action="disconnect-whatsapp"]').disabled=!['connected','qr','connecting','reconnecting'].includes(state);
    $('#piria-context-time').textContent=value.context?.updatedAt?'Atualizado em '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value.context.updatedAt))+'. Publicações são verificadas automaticamente a cada minuto.':'Informações ainda não sincronizadas. Clique abaixo para atualizar.';
  }
  function simulationView() {
    return `<div class="assistant-admin-grid"><section class="workspace-panel assistant-admin-chat"><p class="workspace-eyebrow">Ambiente de teste</p><h2>Converse antes de receber.</h2><p>Este teste usa as integrações reais. Confirmar o Pix registra uma reserva e emite uma cobrança real. A conversa de teste não envia mensagens para telefones.</p><div class="assistant-messages" role="log" aria-label="Conversa de teste">${simulation ? logMarkup(simulation.messages) : ""}</div><form id="assistant-simulation-form" class="assistant-compose"><label class="sr-only" for="assistant-simulation-message">Mensagem de teste</label><textarea id="assistant-simulation-message" rows="2" maxlength="1800" placeholder="Ex.: somos 2 adultos e uma criança de 7 anos…" required></textarea><button type="submit" aria-label="Enviar mensagem de teste">${icon("arrow")}</button></form><p id="assistant-simulation-status" class="assistant-status">${simulation?.mode === "human" ? "O teste foi encaminhado ao modo humano. Inicie uma nova conversa para testar o agente novamente." : "As respostas são fornecidas pela IA Juá com as informações publicadas da pousada."}</p><button class="secondary-button" data-assistant-action="new-simulation">Nova conversa</button></section><section class="workspace-panel"><p class="workspace-eyebrow">Briefing do atendimento</p><h2>Cada detalhe, no lugar.</h2><div id="assistant-simulation-briefing">${simulation ? briefingMarkup(simulation.draft) : "<p>O resumo aparecerá conforme o cliente informar os detalhes.</p>"}</div></section></div>`;
  }
  function conversationsView() {
    return `<section class="workspace-panel"><div class="section-head"><div><p class="workspace-eyebrow">Continuidade do atendimento</p><h2>Quem está planejando chegar.</h2></div><button class="secondary-button" data-assistant-action="refresh">Atualizar ${icon("arrow")}</button></div><p>Até 50 atendimentos recentes. A equipe pode assumir a conversa, retomar o assistente ou bloquear respostas automáticas.</p><div class="assistant-conversations">${data.sessions.length ? data.sessions.map((s) => `<button type="button" data-assistant-session="${esc(s.id)}"><strong>${esc(s.name)}</strong><span>${esc(modeNames[s.mode] || s.mode)}</span><small>${s.channel === "whatsapp" ? "WhatsApp" : s.channel === "simulation" ? "Simulação" : "Site"} · ${date(s.updatedAt, true)}</small><small>${s.arrival ? date(s.arrival) : "Datas a informar"}${s.handoffRequested ? " · Solicitou equipe" : ""}</small></button>`).join("") : "<p>Os atendimentos aparecerão aqui quando alguém iniciar a conversa no site ou no WhatsApp.</p>"}</div></section>`;
  }
  function settingsView() {
    const c = settingsDraft;
    return assistantSettingsMarkup({config:c,step:settingsStep,connected:data.whatsapp.status==='connected',configured:data.piria.configured});

  }
  async function render() {
    const token = ++sequence;
    clearInterval(poll);
    for (const b of root.querySelectorAll("[data-assistant-view]"))
      b.setAttribute(
        "aria-selected",
        String(b.dataset.assistantView === active),
      );
    content.innerHTML = '<p role="status">Preparando o atendimento…</p>';
    try {
      await load();
      if (destroyed || token !== sequence) return;
      if (active === "simulation" && !simulation)
        simulation = (await post("simulate")).session;
      if (destroyed || token !== sequence) return;
      content.innerHTML =
        active === "connection"
          ? connectionView()
          : active === "whatsapp"
            ? whatsappView()
          : active === "simulation"
            ? simulationView()
            : active === "conversations"
              ? conversationsView()
              : settingsView();
      if(active==='whatsapp'){
        updateWhatsApp({connection:data.whatsapp,agent:{enabled:data.whatsapp.enabled,dailyLimit:data.whatsapp.dailyLimit},context:data.piria.context});
        poll=setInterval(async()=>{if(busy||document.hidden)return;try{const value=await api('admin/assistant/whatsapp/status');if(!destroyed&&active==='whatsapp')updateWhatsApp(value);}catch{const note=$('#piria-wa-note');if(note)note.textContent='Não conseguimos atualizar agora. Tente Atualizar status.';}},6000);
      }
      if (active === "simulation"){
        $("#assistant-simulation-form").addEventListener("submit", simulate);
        poll=setInterval(async()=>{if(busy||!simulation||document.hidden)return;try{const value=await api("admin/assistant/sessions/"+simulation.id);if(!destroyed&&active==="simulation"&&value.session.revision!==simulation.revision){simulation=value.session;$(".assistant-messages").innerHTML=logMarkup(simulation.messages);$("#assistant-simulation-briefing").innerHTML=briefingMarkup(simulation.draft);}}catch{}},5000);
      }
      if (active === "settings") {
        const form = $("#assistant-settings-form");
        form.addEventListener("input", () => {
          settingsDraft = captureAssistantSettings(form,settingsDraft);
          const preview=form.querySelector('[data-rhythm-preview]');if(preview)preview.textContent=rhythmExample(settingsDraft);
          settingsDirty = true;
          onDirty(true);
        });
        form.addEventListener("submit", saveSettings);
      }
    } catch (e) {
      if (!destroyed && token === sequence)
        content.innerHTML = `<section class="workspace-panel"><p role="alert">${esc(e.message)}</p></section>`;
    }
  }
  async function simulate(event) {
    event.preventDefault();
    if (busy) return;
    const input = $("#assistant-simulation-message"),
      button = $("#assistant-simulation-form button"),
      text = input.value.trim();
    if (!text) return;
    busy = true;
    button.disabled = true;
    $("#assistant-simulation-status").textContent =
      "O assistente está respondendo…";
    const id =
      lastSimRequest?.text === text ? lastSimRequest.id : crypto.randomUUID();
    lastSimRequest = { text, id };
    try {
      const value = await post("simulate/" + simulation.id + "/chat", {
        message: text,
        requestId: id,
      });
      simulation = value.session;
      lastSimRequest = null;
      if (destroyed || active !== "simulation") return;
      input.value = "";
      $(".assistant-messages").innerHTML = logMarkup(simulation.messages);
      $(".assistant-messages").scrollTop = $(
        ".assistant-messages",
      ).scrollHeight;
      $("#assistant-simulation-briefing").innerHTML = briefingMarkup(
        simulation.draft,
      );
      $("#assistant-simulation-status").textContent =
        simulation.mode === "human"
          ? "Modo humano solicitado no teste. Nenhuma mensagem externa foi enviada."
          : value.session.messages.some(m=>m.attachment?.kind==='pix')?"Pix emitido. O recebimento será acompanhado automaticamente.":"Resumo atualizado. Confira as informações antes de confirmar.";
    } catch (e) {
      if (!destroyed && active === "simulation")
        $("#assistant-simulation-status").textContent = e.message;
    } finally {
      busy = false;
      if (button.isConnected) button.disabled = false;
    }
  }
  async function saveSettings(event) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const button = event.currentTarget.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const value = await post("settings", {
        revision: settingsDraft.revision,
        patch: assistantSettingsPatch(settingsDraft),
      });
      settingsDraft = { ...value };
      settingsDirty = false;
      onDirty(false);
      notice(value.piriaSync==='pending'?'Configuração salva no site. A atualização do WhatsApp está pendente; tente Atualizar informações agora.':'Orientações e canais atualizados na IA Juá.');
    } catch (e) {
      notice(e.message);
    } finally {
      busy = false;
      if (button.isConnected) button.disabled = false;
    }
  }
  async function detail(id) {
    detailId = id;
    clearInterval(poll);
    const value = await api("admin/assistant/sessions/" + id);
    if (destroyed || active !== "conversations") return;
    const s = value.session;
    content.innerHTML = `<button class="secondary-button" data-assistant-action="list-conversations">← Voltar aos atendimentos</button><div class="assistant-mode-actions">${[
      ["human", "Assumir atendimento"],
      ["auto", "Retomar assistente"],
      ["blocked", "Bloquear respostas"],
    ]
      .map(
        ([mode, label]) =>
          `<button class="${mode === s.mode ? "button" : "secondary-button"}" data-assistant-mode="${mode}" ${mode === s.mode ? "disabled" : ""}>${label}</button>`,
      )
      .join(
        "",
      )}</div><div class="assistant-admin-grid"><section class="workspace-panel"><h2>Uma conversa, vários caminhos.</h2><p id="assistant-detail-mode">${esc(modeNames[s.mode])}</p><div class="assistant-dialog-log" role="log">${logMarkup(s.messages)}</div></section><section class="workspace-panel"><h2>Resumo da estadia</h2><div id="assistant-detail-briefing">${briefingMarkup(s.draft)}</div></section></div>`;
    poll = setInterval(async () => {
      try {
        const value = await api("admin/assistant/sessions/" + id);
        if (destroyed || active !== "conversations" || detailId !== id) return;
        $(".assistant-dialog-log").innerHTML = logMarkup(
          value.session.messages,
        );
        $("#assistant-detail-briefing").innerHTML = briefingMarkup(
          value.session.draft,
        );
        $("#assistant-detail-mode").textContent = modeNames[value.session.mode];
      } catch {}
    }, 6000);
  }
  async function click(event) {
    const b = event.target.closest("button");
    if (!b || busy) return;
    if(b.hasAttribute("data-chat-confirm-pix")){$("#assistant-simulation-message").value="CONFIRMAR PIX";$("#assistant-simulation-form").requestSubmit();return;}
    if(b.hasAttribute("data-chat-copy-pix")){void navigator.clipboard.writeText(b.closest(".chat-payment").querySelector("textarea").value).then(()=>b.textContent="Código copiado ✓");return;}
    if (b.dataset.assistantView) {
      active = b.dataset.assistantView;
      detailId = null;
      await render();
      return;
    }
    if(b.dataset.assistantSettingsStep!==undefined){
      const form=$('#assistant-settings-form');if(form&&!form.reportValidity())return;
      if(settingsDraft.typingMinMs>settingsDraft.typingMaxMs){notice('A duração mínima da digitação deve ser menor ou igual à máxima.');return;}
      settingsStep=Number(b.dataset.assistantSettingsStep);await render();return;
    }
    if (b.dataset.assistantSession) {
      try {
        await detail(b.dataset.assistantSession);
      } catch (e) {
        notice(e.message);
      }
      return;
    }
    if (b.dataset.assistantMode && detailId) {
      try {
        await post("sessions/" + detailId + "/mode", {
          mode: b.dataset.assistantMode,
        });
        await detail(detailId);
      } catch (e) {
        notice(e.message);
      }
      return;
    }
    const action = b.dataset.assistantAction;
    if (!action) return;
    b.disabled = true;
    busy = true;
    try {
      if(action==='connect-whatsapp'||action==='disconnect-whatsapp'){
        if(action==='disconnect-whatsapp'&&!confirm('Desconectar o WhatsApp da pousada da IA Juá? Será necessário ler o QR Code para conectar novamente.'))return;
        updateWhatsApp(await post('whatsapp/'+(action==='connect-whatsapp'?'connect':'disconnect'),{confirm:true}));
      } else if(action==='refresh-whatsapp'){
        updateWhatsApp(await api('admin/assistant/whatsapp/status'));
      } else if(action==='sync-context'){
        updateWhatsApp(await post('sync-context'));notice('Informações publicadas do site e comportamento atualizados na IA Juá.');
      } else if (action === "check-model") {
        const value = await post("connection-check");
        notice(value.authenticated && value.modelAvailable ? "Piria conectada ao atendimento exclusivo da Serra do Juá." : "A IA Juá ainda precisa ser ativada no backend.");
      } else if (action === "new-simulation") {
        simulation = null;
        lastSimRequest = null;
        await render();
      } else if (action === "refresh" || action === "list-conversations") {
        detailId = null;
        await render();
      }
    } catch (e) {
      notice(e.message);
    } finally {
      busy=false;
      if (b.isConnected) b.disabled = false;
      if(active==='whatsapp'&&!destroyed)updateWhatsApp({connection:data.whatsapp,agent:{enabled:data.whatsapp.enabled,dailyLimit:data.whatsapp.dailyLimit},context:data.piria.context});
    }
  }
  root.addEventListener("click", click);
  void render();
  return {
    destroy() {
      destroyed = true;
      sequence++;
      clearInterval(poll);
      root.removeEventListener("click", click);
    },
  };
}
