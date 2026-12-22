import { checkbox, esc, field, icon } from "./admin-ui.mjs";

const weekdays = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const allDays = weekdays.map((_, index) => index);
const paymentMethods = [
  ["all", "Pix e cartão"],
  ["pix", "Somente Pix"],
  ["credit", "Somente cartão de crédito"],
];

export function newPromotion() {
  return { id: "promo-" + crypto.randomUUID(), name:"", active:false, discountBps:0,
    paymentMethod:"all", weekdays:[...allDays], periods:[{ start: "", end: "" }], exceptionPeriods:[] };
}

export function validatePromotionRange(row) {
  const [start, end] = row.querySelectorAll('input[type="date"]');
  const fixedStay = row.hasAttribute("data-fixed-stay");
  const invalid = start.value && end.value && (end.value < start.value || fixedStay && end.value === start.value);
  end.setCustomValidity(invalid ? (fixedStay
    ? "O check-out precisa ser depois do check-in."
    : "O fim precisa ser igual ou posterior ao início.") : "");
}

function scheduleFields(rule, index, exceptions = false) {
  const list = exceptions ? "exceptionPeriods" : "periods";
  const title = exceptions ? "Períodos de exceção" : "Períodos de promoção";
  const fixed = rule.type === "fixed";
  const caption = exceptions ? (fixed
    ? "Uma diária dentro da exceção suspende o valor fixo para a estadia. Para excluir só um dia, repita a data."
    : "O desconto desta regra fica suspenso do primeiro ao último dia da exceção. Para excluir só um dia, repita a data.")
    : fixed ? "O valor fixo vale para estadias com check-in e check-out iguais aos de um dos períodos cadastrados."
    : rule.sameDayOnly ? "A regra vale para a diária de hoje, no horário da pousada. Deixe o fim em branco para manter a promoção sem data de término."
    : "O desconto vale do primeiro ao último dia de cada período, conforme os dias da semana selecionados.";
  const fixedStay = !exceptions && fixed;
  const optionalEnd = !exceptions && !fixedStay && rule.sameDayOnly === true;
  return `<fieldset class="promo-schedule ${exceptions ? "promo-schedule--exceptions" : ""}">
    <legend><span class="promo-schedule-title"><span class="promo-schedule-icon">${icon(exceptions ? "calendarException" : "calendarPromotion")}</span>${title}</span></legend>
    <p class="muted-copy">${caption}</p>
    <div class="promo-ranges">${rule[list].map(({ start, end }, row) => {
      const path = `items.${index}.${list}.${row}`;
      return `<div class="promo-range" data-promo-range${fixedStay ? ' data-fixed-stay' : ''}>
        ${field(fixedStay ? "Check-in" : "Início", path+".start", start, { type: "date" })}
        ${field(fixedStay ? "Check-out" : optionalEnd ? "Fim (opcional)" : "Fim", path+".end", end, { type: "date", required: !optionalEnd })}
        <button type="button" class="secondary-button danger-text" data-promo-range-remove="${row}"
          data-promo-list="${list}" data-promo-index="${index}" aria-label="Remover ${exceptions ? "exceção" : "período"} ${row + 1}"
          ${!exceptions && rule[list].length === 1 ? "disabled" : ""}>Remover</button>
      </div>`;
    }).join("")}</div>
    <button type="button" class="secondary-button" data-promo-range-add data-promo-list="${list}" data-promo-index="${index}"
      ${exceptions && rule[list].length >= 366 ? "disabled" : ""}>
      ${icon("plus")} ${exceptions ? "Adicionar período de exceção" : "Adicionar período de promoção"}</button>
  </fieldset>`;
}

function promotionCard(rule, index, categories) {
  const path = "items." + index;
  const fixed = rule.type === "fixed";
  const lastMinute = !fixed && rule.sameDayOnly === true;
  const listed = categories.some(category => Number(category.id) === rule.roomTypeId);
  const categoryOptions = [
    ...(!listed && rule.roomTypeId ? [{ id: rule.roomTypeId, name: "Categoria " + rule.roomTypeId }] : []),
    ...categories,
  ];
  return `<section class="workspace-panel promo-card" aria-labelledby="promotion-title-${index}">
    <header class="editor-card-head">
      <h2 id="promotion-title-${index}">${esc(rule.name || "Nova promoção")}</h2>
      <button type="button" class="secondary-button danger-text" data-remove="${index}">Remover regra</button>
    </header>
    <div class="form-grid promo-core">
      ${field("Nome da promoção",path+".name",rule.name,{max:80})}
      <label class="editor-field"><span>Tipo da promoção</span><select data-path="${path}.type" data-promo-type>
        <option value="percentage" ${fixed||lastMinute?"":"selected"}>Desconto percentual</option>
        <option value="same-day" ${lastMinute?"selected":""}>Última hora · diária de hoje</option>
        <option value="fixed" ${fixed?"selected":""}>Valor fixo por acomodação</option>
      </select></label>
      ${fixed?`<label class="editor-field"><span>Categoria Artax</span><select data-path="${path}.roomTypeId" data-promo-category required>
        <option value="">Escolher categoria</option>
        ${categoryOptions.map(({ id, name })=>`<option value="${esc(id)}" ${rule.roomTypeId===Number(id)?"selected":""}>${esc(name)}</option>`).join("")}
      </select></label>
      <label class="editor-field"><span>Valor total da estadia por acomodação (R$)</span><input type="number" required min="1" max="1000000" step="1"
        value="${rule.fixedAmountCents ? rule.fixedAmountCents/100 : ""}" data-path="${path}.fixedAmountCents" data-promo-price></label>`:
      `<label class="editor-field"><span>Desconto (%)</span><input type="number" required min="0.01" max="99.99" step="0.01"
        value="${rule.discountBps ? rule.discountBps/100 : ""}" data-path="${path}.discountBps" data-promo-percent></label>`}
      <label class="editor-field"><span>Forma de pagamento</span><select data-path="${path}.paymentMethod">
        ${paymentMethods.map(([value,label]) => `<option value="${value}" ${(rule.paymentMethod??"all")===value?"selected":""}>${label}</option>`).join("")}
      </select></label>
    </div>
    ${scheduleFields(rule, index)}
    ${fixed ? "" : `
    <fieldset class="promo-weekdays">
      <legend>Dias da semana</legend>
      <div class="promo-presets">
        <button type="button" class="secondary-button" data-promo-preset="all" data-promo-index="${index}">Todos os dias</button>
        <button type="button" class="secondary-button" data-promo-preset="weekdays" data-promo-index="${index}">Segunda a sexta</button>
      </div>
      <div class="promo-checks">${weekdays.map((label,day)=>`<label class="editor-check">
        <input type="checkbox" data-promo-weekday="${day}" data-promo-index="${index}" ${(rule.weekdays||allDays).includes(day)?"checked":""}><span>${label}</span></label>`).join("")}</div>
    </fieldset>`}
    ${scheduleFields(rule, index, true)}
    ${checkbox("Ativar no motor do site",path+".active",rule.active)}
  </section>`;
}

export function promotionsMarkup(settings, savebar, categories) {
  return `<form id="editor-form">
    <p class="muted-copy">No Pix, os descontos percentuais elegíveis são aplicados em sequência a cada diária. No cartão, vale o maior percentual elegível. Quando houver valor fixo, o motor usa o menor total.</p>
    <div class="promo-list">${settings.items.map((rule,index)=>promotionCard(rule,index,categories)).join("")}</div>
    <div class="modal-actions"><button type="button" class="secondary-button" data-add ${settings.items.length>=30?"disabled":""}>
      ${icon("plus")} Adicionar promoção</button></div>${savebar}
  </form>`;
}
