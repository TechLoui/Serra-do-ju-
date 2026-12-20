import { checkbox, sectionTitle, esc, money } from "./admin-ui.mjs";
import {
  validateInstallmentPolicy,
  installmentOptions,
} from "./installments.mjs";
const rateLabel = (bps) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
    bps / 100,
  );
const numberField = (label, path, value, min, max, step = "1", help = "") =>
  `<label class="editor-field" for="f-${path}"><span>${label}</span><input type="number" id="f-${path}" data-path="${path}" data-billing-number value="${value}" min="${min}" max="${max}" step="${step}" required>${help ? `<small>${help}</small>` : ""}</label>`;
export function billingMarkup(draft, savebar) {
  return `<div class="billing-workspace-grid"><form id="editor-form" class="workspace-panel billing-rules">${sectionTitle("Condições no cartão", "Reservas acima de R$ 1.200,00 podem ser parceladas. Até esse valor, o cartão é cobrado em 1x.")}<div class="billing-rule-banner"><span class="serra-art art-payments" aria-hidden="true"></span><div><strong>Clareza em cada parcela.</strong><p>O hóspede vê a taxa, os juros e o total antes de concluir.</p></div></div>${numberField("Máximo de parcelas", "maxInstallments", draft.maxInstallments, 1, 12, "1", "De 1 a 12 parcelas, conforme a habilitação do meio de pagamento.")}<div class="editor-divider"></div>${checkbox("Cobrar juros no parcelamento", "interestEnabled", draft.interestEnabled)}<fieldset id="billing-interest-fields" class="billing-interest-fields" ${draft.interestEnabled ? "" : "disabled"}><div class="form-grid">${numberField("Juros a partir de", "interestFrom", draft.interestFrom, 2, 12, "1", "Quantidade de parcelas do plano. Planos menores ficam sem juros.")}${numberField("Taxa mensal de juros (%)", "monthlyInterestBps", draft.monthlyInterestBps / 100, 0.01, 100, "0.01", "Ex.: 2,50 significa 2,50% ao mês.")}</div><p class="billing-calculation-note">Juros mensais calculados pela Tabela Price, com parcelas fixas. A taxa se aplica ao valor financiado inteiro quando o plano escolhido atinge o limite acima.</p></fieldset><div class="billing-policy-summary" id="billing-policy-summary" aria-live="polite"></div></form><aside class="workspace-panel billing-simulator" aria-labelledby="billing-preview-title"><p class="workspace-eyebrow">Antes de publicar</p><h2 id="billing-preview-title">Veja como fica.</h2><p>Simule um valor para conferir as opções e o total. Esta simulação não gera cobrança.</p><label class="editor-field" for="billing-preview-amount"><span>Valor para simular (R$)</span><input type="number" id="billing-preview-amount" value="1500" min="0.01" step="0.01" inputmode="decimal"></label><div id="billing-preview-table"></div><small>Parcelas são aproximadas quando há ajuste de centavos. O total é preservado.</small></aside></div>${savebar}`;
}
export function updateBillingPreview(root, draft) {
  const max = root.querySelector("#f-maxInstallments"),
    start = root.querySelector("#f-interestFrom"),
    rate = root.querySelector("#f-monthlyInterestBps");
  root.querySelector("#billing-interest-fields").disabled =
    !draft.interestEnabled;
  for (const input of [max, start, rate]) input.setCustomValidity("");
  if (draft.interestEnabled && draft.maxInstallments < 2)
    max.setCustomValidity(
      "Configure ao menos duas parcelas para cobrar juros.",
    );
  if (draft.interestEnabled && draft.interestFrom > draft.maxInstallments)
    start.setCustomValidity(
      "O início dos juros deve ser igual ou menor que o máximo de parcelas.",
    );
  if (draft.interestEnabled && !draft.monthlyInterestBps)
    rate.setCustomValidity("Informe uma taxa mensal maior que zero.");
  const summary = root.querySelector("#billing-policy-summary"),
    target = root.querySelector("#billing-preview-table");
  try {
    const rules = validateInstallmentPolicy(draft);
    summary.textContent = rules.interestEnabled
      ? `Até ${rules.maxInstallments}x · ${rateLabel(rules.monthlyInterestBps)}% ao mês nos planos a partir de ${rules.interestFrom}x.`
      : `Até ${rules.maxInstallments}x sem juros.`;
    const input = root.querySelector("#billing-preview-amount");
    if (!input.value || !input.validity.valid)
      throw new Error("INVALID_PREVIEW");
    const options = installmentOptions(Math.round(+input.value * 100), rules);
    target.innerHTML = `<div class="billing-table-scroll"><table><thead><tr><th>Plano</th><th>Por parcela</th><th>Total</th></tr></thead><tbody>${options.map((plan) => `<tr class="${plan.hasInterest ? "with-interest" : ""}"><td><strong>${plan.installments}x</strong><small>${plan.hasInterest ? "Com juros" : "Sem juros"}</small></td><td>${plan.installmentCents * plan.installments !== plan.totalCents ? "≈ " : ""}${esc(money(plan.installmentCents))}</td><td><strong>${esc(money(plan.totalCents))}</strong>${plan.hasInterest ? `<small>Juros: ${esc(money(plan.interestCents))}</small>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
  } catch (error) {
    if (error.message !== "INVALID_PREVIEW")
      summary.textContent = "Revise os limites e a taxa antes de publicar.";
    target.innerHTML =
      '<p class="billing-preview-empty">Preencha valores válidos para visualizar os planos.</p>';
  }
}
