import { escapeHTML as esc } from './domain.mjs';

export const emptyBookingTerms = () => ({revision:0,cancellationText:'',paymentText:'',additionalText:''});

export function validateBookingTerms(value) {
  const invalid=()=>{throw Object.assign(new Error('INVALID_CONTENT'),{status:400});};
  if(!value||!Number.isSafeInteger(value.revision)||value.revision<0)invalid();
  const result={revision:value.revision};
  for(const key of ['cancellationText','paymentText','additionalText']) {
    if(typeof value[key]!=='string'||value[key].length>2000)invalid();
    result[key]=value[key].trim();
  }
  return result;
}

// Traduções dos modelos de tarifa do Artax, preservando prazos e percentuais.
export function translateArtaxPolicy(value) {
  const text=String(value||'').trim();
  if(!/The guest|You will need|This prepayment|This booking|The reservation|No prepayment|In case of no-show/i.test(text))return text;
  return text.replace(/\s+/g,' ')
    .replace(/The guest can cancel free of charge (\d+) days? before arrival\.?/gi,
      (_,days)=>`Cancelamento gratuito até ${days} ${days==='1'?'dia':'dias'} antes da chegada.`)
    .replace(/The guest must pay ([\d.,]+)% (?:of )?(?:the )?total price in case of cancellation (?:in|within) (\d+) days? prior to arrival\.?/gi,
      (_,percent,days)=>`Em caso de cancelamento nos ${days} ${days==='1'?'dia anterior':'dias anteriores'} à chegada, será cobrado ${percent}% do valor total.`)
    .replace(/You will need to make a prepayment of ([\d.,]+)% (?:of )?the total price after booking\.?/gi,
      (_,percent)=>`É exigido pré-pagamento de ${percent}% do valor total após a reserva.`)
    .replace(/This prepayment can be charged at any time before the end of the free cancellation period\.?/gi,
      'Esse pré-pagamento pode ser cobrado a qualquer momento antes do fim do período de cancelamento gratuito.')
    .replace(/The guest will be charged the total price of the reservation if they cancel at any time\.?/gi,
      'Em caso de cancelamento a qualquer momento, será cobrado o valor total da reserva.')
    .replace(/(?:This booking|The reservation) is non-refundable\.?/gi,'Esta reserva não é reembolsável.')
    .replace(/No prepayment is needed\.?/gi,'Não é exigido pré-pagamento.')
    .replace(/In case of no-show,? the guest will be charged the total price of the reservation\.?/gi,
      'Em caso de não comparecimento, será cobrado o valor total da reserva.');
}

export function applyBookingTerms(offer, settings=emptyBookingTerms()) {
  const terms=validateBookingTerms({...emptyBookingTerms(),...settings});
  return {...offer,
    cancellationPolicy:terms.cancellationText||translateArtaxPolicy(offer.cancellationPolicy),
    prepaymentPolicy:terms.paymentText||translateArtaxPolicy(offer.prepaymentPolicy),
    additionalTerms:terms.additionalText,
    termsRevision:terms.revision,
  };
}

export function bookingTermsMarkup(offer) {
  const block=(title,text)=>text?`<section><h3>${esc(title)}</h3><p>${esc(translateArtaxPolicy(text))}</p></section>`:'';
  return `<div class="booking-terms-copy">${block('Cancelamento',offer.cancellationPolicy||'Consulte as condições de cancelamento com a pousada.')}${block('Condição de pagamento da tarifa',offer.prepaymentPolicy)}${block('Informações da pousada',offer.additionalTerms)}<p class="booking-terms-payment">Para concluir a compra pelo site, será cobrado o valor integral apresentado no resumo.</p></div>`;
}
