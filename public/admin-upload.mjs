import { esc, icon } from "./admin-ui.mjs";
import { createAdminFlow } from "./admin-flow.mjs";
const messages = {
  MEDIA_STORAGE_NOT_CONFIGURED:
    "O armazenamento persistente precisa ser conectado para receber arquivos.",
  UPLOAD_BUSY: "Há outro envio sendo processado. Aguarde e tente novamente.",
  FILE_TOO_LARGE: "O arquivo ultrapassa 80 MB.",
  PHOTO_TOO_LARGE: "A foto ultrapassa 12 MB.",
  INVALID_IMAGE:
    "Não foi possível ler esta imagem. Use JPG, PNG, WebP ou AVIF.",
  UNSUPPORTED_MEDIA:
    "Formato não aceito. Use uma foto ou vídeo MP4, MOV ou WebM.",
  INVALID_VIDEO:
    "Não foi possível preparar este vídeo. Exporte uma versão MP4 e tente novamente.",
  VIDEO_CODEC_UNSUPPORTED:
    "Use MP4/MOV com H.264 ou HEVC, ou WebM com VP8, VP9 ou AV1. O vídeo é preservado sem compressão adicional.",
  VIDEO_LIMIT_EXCEEDED: "O vídeo deve ter até 2 minutos e resolução de até 4K.",
  MEDIA_QUOTA_EXCEEDED: "O armazenamento atingiu o limite disponível.",
  MEDIA_LIBRARY_FULL: "A biblioteca atingiu o limite de novos arquivos.",
  VIDEO_PROCESSOR_UNAVAILABLE:
    "O processamento de vídeos ainda não está disponível no servidor.",
  INVALID_CSRF: "Sua sessão mudou. Recarregue o painel antes de enviar.",
  SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
  INVALID_UPLOAD: "Confira o título, o ambiente e o arquivo escolhido.",
};
export const fileSize = (n) =>
  n >= 1024 ** 3
    ? (n / 1024 ** 3).toFixed(1).replace(".", ",") + " GB"
    : n >= 1024 ** 2
      ? (n / 1024 ** 2).toFixed(1).replace(".", ",") + " MB"
      : Math.ceil(n / 1024) + " KB";
export function uploadMarkup(catalogue) {
  const info = catalogue.uploads || {};
  return `<div class="upload-intro"><span class="serra-art art-gallery" aria-hidden="true"></span><div><h3>Novos olhares para a Serra.</h3><p>Envie os arquivos, revise as descrições e depois escolha o que publicar na galeria.</p></div></div>${!info.ready ? '<div class="section-callout">' + icon("integrations") + "<p>O armazenamento persistente ainda precisa ser conectado ao servidor. O envio ficará disponível após essa configuração.</p></div>" : ""}<label class="upload-drop" id="upload-drop"><input type="file" id="media-files" multiple accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/quicktime,video/webm" ${!info.ready ? "disabled" : ""}>${icon("upload")}<strong>Escolher fotos e vídeos</strong><span>Ou arraste seus arquivos até aqui</span><small>Fotos até 12 MB · vídeos até 80 MB e 2 minutos · até 10 arquivos por lote</small></label><div class="upload-settings"><label class="editor-field"><span>Ambiente dos novos arquivos</span><select id="upload-category">${Object.entries(
    catalogue.categories,
  )
    .map(([id, name]) => `<option value="${id}">${esc(name)}</option>`)
    .join(
      "",
    )}</select></label><p>Fotos recebem versões otimizadas. Vídeos mantêm a qualidade, a resolução, os quadros e o áudio originais. Criamos apenas uma imagem de capa.</p></div><div id="upload-queue" class="upload-queue"></div><p id="upload-status" class="upload-status" role="status">${info.ready ? fileSize(info.usedBytes) + " de " + fileSize(info.quotaBytes) + " utilizados" : "Aguardando armazenamento"}</p><div class="upload-footer"><button class="secondary-button" id="upload-cancel" type="button" hidden>Interromper fila</button><button class="button" id="upload-start" type="button" disabled>${icon("upload")} Enviar arquivos</button></div>`;
}
export function bindUploader(root, { catalogue, csrf, onComplete }) {
  const $ = (s) => root.querySelector(s),
    queue = [];
  let busy = false,
    stopped = false,
    current,
    completed = 0,
    disposed = false;
  const panels = Array.from({ length: 3 }, () =>
    document.createElement("section"),
  );
  const footer = $(".upload-footer"),
    dropArea = $("#upload-drop"),
    settings = $(".upload-settings"),
    queueRoot = $("#upload-queue"),
    status = $("#upload-status");
  const intro = $(".upload-intro");
  panels[0].append(dropArea);
  panels[1].append(settings, queueRoot);
  panels[2].innerHTML =
    '<div class="upload-final-summary"><h3>Pronto para enviar?</h3><p data-upload-review></p><p>Os arquivos entram no acervo sem publicação. Você decide o que vai para o site na revisão da galeria.</p></div><div data-upload-results></div>';
  panels[2].append(status);
  footer.before(...panels);
  const flow = createAdminFlow({
    root,
    panels,
    labels: ["Selecionar arquivos", "Organizar", "Enviar"],
    actionBar: footer,
    primary: $("#upload-start"),
    insertBefore: intro,
    scroll: false,
    beforeMove(from, to) {
      if (to <= from) return true;
      if (!queue.length) return "Escolha pelo menos um arquivo para continuar.";
      if (queue.some((q) => !q.title.trim()))
        return "Escreva uma descrição para cada arquivo antes de continuar.";
      return true;
    },
    onStep(index) {
      if (index === 1) panels[1].append(queueRoot);
      if (index === 2) {
        $("[data-upload-review]").textContent =
          `${queue.length} arquivo(s) · ${fileSize(queue.reduce((total, q) => total + q.file.size, 0))} · ${$("#upload-category").selectedOptions[0].textContent}`;
        $("[data-upload-results]").append(queueRoot);
      }
    },
  });
  const video = (file) =>
    /^video\//.test(file.type) || /\.(mp4|mov|webm)$/i.test(file.name);
  const paint = () => {
    $("#upload-queue").innerHTML = queue
      .map(
        (q, i) =>
          `<article class="upload-item ${q.state}"><div class="upload-preview">${q.video ? icon("film") : `<img src="${q.preview}" alt="">`}</div><div class="upload-item-content"><div><span>${esc(q.file.name)}</span><small>${fileSize(q.file.size)}</small></div><label><span class="sr-only">Descrição de ${esc(q.file.name)}</span><input data-upload-title="${i}" value="${esc(q.title)}" maxlength="100" ${busy || q.state === "done" ? "disabled" : ""} aria-label="Descrição de ${esc(q.file.name)}"></label><div class="upload-progress"><span style="width:${q.progress}%"></span></div><p>${esc(q.message || "Pronto para enviar")}</p></div>${!busy && q.state !== "done" ? `<button class="small-icon" data-remove-upload="${i}" aria-label="Remover ${esc(q.file.name)} da fila">${icon("close")}</button>` : q.state === "done" ? `<span class="upload-done">${icon("check")}</span>` : ""}</article>`,
      )
      .join("");
    $("#upload-start").disabled =
      busy ||
      !catalogue.uploads?.ready ||
      !queue.some((q) => ["queued", "error"].includes(q.state));
    flow.lock(busy);
    $("#upload-start").innerHTML =
      icon("upload") +
      (busy
        ? "Processando envio…"
        : queue.some((q) => q.state === "error")
          ? "Tentar arquivos pendentes"
          : "Enviar arquivos");
    $("#upload-cancel").hidden = !busy;
    $("#media-files").disabled = busy || !catalogue.uploads?.ready;
    $("#upload-category").disabled = busy;
    root.querySelector("[data-modal-close]").disabled = busy;
  };
  function add(files) {
    if (busy) return;
    let rejected = 0;
    for (const file of files) {
      if (queue.length >= 10) {
        rejected++;
        continue;
      }
      const isVideo = video(file);
      if (file.size > (isVideo ? 80 : 12) * 1024 ** 2 || !file.size) {
        rejected++;
        continue;
      }
      queue.push({
        file,
        video: isVideo,
        id: crypto.randomUUID(),
        preview: isVideo ? "" : URL.createObjectURL(file),
        title: file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .slice(0, 100),
        state: "queued",
        progress: 0,
      });
    }
    $("#upload-status").textContent = rejected
      ? "Alguns arquivos excedem os limites do lote ou de tamanho. Revise os itens adicionados."
      : queue.length +
        " arquivo(s) no lote. Revise as descrições antes de enviar.";
    paint();
    if (queue.length) flow.go(1, { focus: false });
    if (rejected)
      flow.error(
        "Alguns arquivos excedem os limites do lote ou de tamanho. Revise os itens adicionados.",
      );
  }
  $("#media-files").onchange = (e) => {
    add(e.target.files);
    e.target.value = "";
  };
  const drop = $("#upload-drop");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("drag-over");
  };
  drop.ondragleave = () => drop.classList.remove("drag-over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("drag-over");
    if (catalogue.uploads?.ready) add(e.dataTransfer.files);
  };
  $("#upload-queue").oninput = (e) => {
    if (e.target.dataset.uploadTitle !== undefined)
      queue[+e.target.dataset.uploadTitle].title = e.target.value;
  };
  $("#upload-queue").onclick = (e) => {
    const b = e.target.closest("[data-remove-upload]");
    if (!b) return;
    const [q] = queue.splice(+b.dataset.removeUpload, 1);
    if (q.preview) URL.revokeObjectURL(q.preview);
    paint();
  };
  function send(q) {
    return new Promise((resolve, reject) => {
      const xhr = (current = new XMLHttpRequest());
      xhr.open("POST", "/api/admin/gallery/upload");
      xhr.setRequestHeader("X-CSRF-Token", csrf);
      xhr.setRequestHeader("X-Upload-ID", q.id);
      xhr.timeout = 240000;
      xhr.upload.onprogress = (e) => {
        q.progress = e.lengthComputable
          ? Math.min(95, Math.round((e.loaded / e.total) * 95))
          : 10;
        q.message =
          q.progress === 95
            ? "Arquivo recebido. Preparando versões para o site…"
            : "Enviando " + q.progress + "%";
        paint();
      };
      xhr.onload = () => {
        let result;
        try {
          result = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status === 201 && result?.asset) return resolve(result.asset);
        reject(
          new Error(
            messages[result?.error] ||
              "Não foi possível concluir este arquivo. Tente novamente.",
          ),
        );
      };
      xhr.onerror = () =>
        reject(
          new Error(
            "A conexão foi interrompida. Tente novamente este arquivo.",
          ),
        );
      xhr.ontimeout = () =>
        reject(
          new Error(
            "O processamento demorou mais que o esperado. Tente novamente para conferir o envio.",
          ),
        );
      xhr.onabort = () =>
        reject(
          new Error(
            "Envio interrompido. O arquivo pode ser tentado novamente.",
          ),
        );
      const form = new FormData();
      form.append("title", q.title.trim());
      form.append("category", $("#upload-category").value);
      form.append("file", q.file);
      xhr.send(form);
    });
  }
  $("#upload-start").onclick = async () => {
    if (!flow.isLast()) return flow.next();
    if (busy || !queue.length) return;
    if (queue.some((q) => !q.title.trim())) {
      $("#upload-status").textContent =
        "Escreva uma descrição para cada arquivo.";
      return;
    }
    busy = true;
    stopped = false;
    paint();
    for (const q of queue) {
      if (stopped || disposed) break;
      if (q.state === "done") continue;
      q.state = "sending";
      q.message = "Preparando envio…";
      paint();
      try {
        q.asset = await send(q);
        q.state = "done";
        q.progress = 100;
        q.message = "No acervo · ainda não publicada";
        completed++;
      } catch (e) {
        q.state = "error";
        q.progress = 0;
        q.message = e.message;
      }
      paint();
    }
    busy = false;
    current = null;
    paint();
    $("#upload-status").textContent = completed
      ? completed +
        " arquivo(s) no acervo. Feche esta janela e revise a galeria para publicar."
      : "Nenhum arquivo concluído. Revise as mensagens e tente novamente.";
  };
  $("#upload-cancel").onclick = () => {
    stopped = true;
    current?.abort();
  };
  const cancel = (e) => {
    if (busy) {
      e.preventDefault();
      $("#upload-status").textContent =
        "Use “Interromper fila” antes de fechar a janela.";
    }
  };
  const close = () => {
    disposed = true;
    current?.abort();
    for (const q of queue) if (q.preview) URL.revokeObjectURL(q.preview);
    root.removeEventListener("cancel", cancel);
    root.removeEventListener("close", close);
    if (completed) onComplete();
  };
  root.addEventListener("cancel", cancel);
  root.addEventListener("close", close);
  paint();
}
