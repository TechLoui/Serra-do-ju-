import { checkbox, date, esc, field, icon } from "./admin-ui.mjs";

const weekdays = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const allDays = weekdays.map((_, index) => index);
const paymentMethods = [
  ["all", "Pix e cartão"],
  ["pix", "Somente Pix"],
  ["credit", "Somente cartão de crédito"],
];

export function newPromotion() {
  return { id: "promo-" + crypto.randomUUID(), name:"", active:false, discountBps:0, start:"", end:"",
    paymentMethod:"all", weekdays:[...allDays], exceptions:[] };
}

function promotionCard(rule, index) {
  const path = "items." + index;
  return `<section class="workspace-panel promo-card" aria-labelledby="promotion-title-${index}">
    <header class="editor-card-head">
      <h2 id="promotion-title-${index}">${esc(rule.name || "Nova promoção")}</h2>
      <button type="button" class="secondary-button danger-text" data-remove="${index}">Remover regra</button>
    </header>
    <div class="form-grid promo-core">
      ${field("Nome da promoção",path+".name",rule.name,{max:80})}
      <label class="editor-field"><span>Desconto (%)</span><input type="number" required min="0.01" max="99.99" step="0.01"
        value="${rule.discountBps ? rule.discountBps/100 : ""}" data-path="${path}.discountBps" data-promo-percent></label>
      ${field("Início do período",path+".start",rule.start,{type:"date"})}
      ${field("Fim do período",path+".end",rule.end,{type:"date"})}
      <label class="editor-field"><span>Forma de pagamento</span><select data-path="${path}.paymentMethod">
        ${paymentMethods.map(([value,label]) => `<option value="${value}" ${(rule.paymentMethod??"all")===value?"selected":""}>${label}</option>`).join("")}
      </select></label>
    </div>
    <fieldset class="promo-weekdays">
      <legend>Dias da semana</legend>
      <div class="promo-presets">
        <button type="button" class="secondary-button" data-promo-preset="all" data-promo-index="${index}">Todos os dias</button>
        <button type="button" class="secondary-button" data-promo-preset="weekdays" data-promo-index="${index}">Segunda a sexta</button>
      </div>
      <div class="promo-checks">${weekdays.map((label,day)=>`<label class="editor-check">
        <input type="checkbox" data-promo-weekday="${day}" data-promo-index="${index}" ${rule.weekdays.includes(day)?"checked":""}><span>${label}</span></label>`).join("")}</div>
    </fieldset>
    <div class="promo-exception">
      <label class="editor-field" for="promo-exception-${index}"><span>Data sem desconto nesta regra</span>
        <input id="promo-exception-${index}" type="date" data-promo-exception-input min="${esc(rule.start)}" max="${esc(rule.end)}"></label>
      <button type="button" class="secondary-button" data-promo-exception-add data-promo-index="${index}">Adicionar exceção</button>
    </div>
    <div class="promo-exception-list">${rule.exceptions.map(day=>`<button type="button" class="secondary-button"
      data-promo-exception-remove="${esc(day)}" data-promo-index="${index}" aria-label="Remover exceção de ${date(day)}">${date(day)} ×</button>`).join("")}</div>
    ${checkbox("Ativar no motor do site",path+".active",rule.active)}
  </section>`;
}

export function promotionsMarkup(settings, savebar) {
  return `<form id="editor-form">
    <p class="muted-copy">O desconto vale para as diárias e formas de pagamento elegíveis. Se duas regras coincidirem, vale o maior desconto da diária.</p>
    <div class="promo-list">${settings.items.map(promotionCard).join("")}</div>
    <div class="modal-actions"><button type="button" class="secondary-button" data-add ${settings.items.length>=30?"disabled":""}>
      ${icon("plus")} Adicionar promoção</button></div>${savebar}
  </form>`;
}
