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
      ${field(fixed?"Check-in":"Início do período",path+".start",rule.start,{type:"date"})}
      ${field(fixed?"Check-out":"Fim do período",path+".end",rule.end,{
        type:"date",required:!lastMinute,help:lastMinute?"Deixe em branco para manter a promoção sem data de término.":"",
      })}
      <label class="editor-field"><span>Forma de pagamento</span><select data-path="${path}.paymentMethod">
        ${paymentMethods.map(([value,label]) => `<option value="${value}" ${(rule.paymentMethod??"all")===value?"selected":""}>${label}</option>`).join("")}
      </select></label>
    </div>
    ${fixed?`<p class="muted-copy">Vale para a categoria e as datas exatas da estadia, conforme a disponibilidade do Artax.</p>`:`
    ${lastMinute?'<p class="muted-copy">Aplica o desconto só à diária de hoje. À meia-noite, no horário da pousada, o desconto passa para a nova diária.</p>':""}
    <fieldset class="promo-weekdays">
      <legend>Dias da semana</legend>
      <div class="promo-presets">
        <button type="button" class="secondary-button" data-promo-preset="all" data-promo-index="${index}">Todos os dias</button>
        <button type="button" class="secondary-button" data-promo-preset="weekdays" data-promo-index="${index}">Segunda a sexta</button>
      </div>
      <div class="promo-checks">${weekdays.map((label,day)=>`<label class="editor-check">
        <input type="checkbox" data-promo-weekday="${day}" data-promo-index="${index}" ${(rule.weekdays||allDays).includes(day)?"checked":""}><span>${label}</span></label>`).join("")}</div>
    </fieldset>
    <div class="promo-exception">
      <label class="editor-field" for="promo-exception-${index}"><span>Data sem desconto nesta regra</span>
        <input id="promo-exception-${index}" type="date" data-promo-exception-input min="${esc(rule.start)}" max="${esc(rule.end)}"></label>
      <button type="button" class="secondary-button" data-promo-exception-add data-promo-index="${index}">Adicionar exceção</button>
    </div>
    <div class="promo-exception-list">${(rule.exceptions||[]).map(day=>`<button type="button" class="secondary-button"
      data-promo-exception-remove="${esc(day)}" data-promo-index="${index}" aria-label="Remover exceção de ${date(day)}">${date(day)} ×</button>`).join("")}</div>`}
    ${checkbox("Ativar no motor do site",path+".active",rule.active)}
  </section>`;
}

export function promotionsMarkup(settings, savebar, categories) {
  return `<form id="editor-form">
    <p class="muted-copy">O motor usa o menor valor disponível entre as promoções elegíveis para a estadia.</p>
    <div class="promo-list">${settings.items.map((rule,index)=>promotionCard(rule,index,categories)).join("")}</div>
    <div class="modal-actions"><button type="button" class="secondary-button" data-add ${settings.items.length>=30?"disabled":""}>
      ${icon("plus")} Adicionar promoção</button></div>${savebar}
  </form>`;
}
