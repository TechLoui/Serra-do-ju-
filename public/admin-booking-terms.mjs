import { field, sectionTitle, esc } from './admin-ui.mjs';

export function bookingTermsEditor(draft, savebar) {
  return `<form id="editor-form" class="booking-terms-editor">
    <section class="workspace-panel" data-terms-panel="Cancelamento">${sectionTitle('Condições de cancelamento','Deixe em branco para usar a política da tarifa do Artax, traduzida para português. O texto publicado aqui substitui a apresentação no site; não altera as regras no PMS.')}${field('Texto de cancelamento no checkout','cancellationText',draft.cancellationText,{type:'textarea',required:false,max:2000,rows:7,help:'Mantenha os prazos e percentuais alinhados com as condições comerciais da pousada.'})}</section>
    <section class="workspace-panel" data-terms-panel="Pagamento">${sectionTitle('Condições de pagamento','O motor cobra o valor integral apresentado ao hóspede. Este editor altera o texto, sem mudar o cálculo ou o tarifário do Artax.')}${field('Texto de pagamento no checkout','paymentText',draft.paymentText,{type:'textarea',required:false,max:2000,rows:7,help:'Em branco, usa a condição da tarifa do Artax em português.'})}</section>
    <section class="workspace-panel" data-terms-panel="Informações adicionais">${sectionTitle('Antes de confirmar','Acrescente orientações que o hóspede deve conhecer antes de pagar.')}${field('Informações adicionais da reserva','additionalText',draft.additionalText,{type:'textarea',required:false,max:2000,rows:7,help:'Opcional. O texto aparece dentro de Condições da reserva, antes do aceite.'})}</section>
  </form>${savebar}`;
}

export function bookingTermsReview(draft) {
  return `<dl class="flow-review-grid">${[['Cancelamento',draft.cancellationText||'Usar condição da tarifa do Artax, em português.'],['Pagamento',draft.paymentText||'Usar condição da tarifa do Artax, em português.'],['Informações adicionais',draft.additionalText||'Sem texto adicional.']].map(([title,text])=>`<div><dt>${esc(title)}</dt><dd style="white-space:pre-line">${esc(text)}</dd></div>`).join('')}</dl>`;
}
