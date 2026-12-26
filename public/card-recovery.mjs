const explanations = {
  CIELO_CARD_DECLINED: ['O cartão foi recusado', 'O pagamento não foi autorizado. Confira os dados ou consulte seu banco para saber o motivo da recusa.'],
  CIELO_CARD_3DS_FAILED: ['A autenticação não foi concluída', 'O banco não confirmou a autenticação do cartão. Confira as orientações no aplicativo do banco ou tente novamente.'],
  CIELO_CARD_3DS_UNAVAILABLE: ['Não foi possível autenticar este cartão', 'Este cartão não está habilitado para a autenticação solicitada pelo banco. Use outro cartão ou escolha Pix.'],
  CIELO_CARD_AMEX_UNAVAILABLE: ['Use outro cartão ou Pix', 'A autenticação American Express está indisponível neste momento.'],
  CIELO_CARD_3DS_CONNECTION: ['A conexão com o banco falhou', 'Não foi possível iniciar a autenticação. Confira sua conexão antes de tentar novamente.'],
  CIELO_CARD_SCRIPT_FAILED: ['A conexão segura não foi iniciada', 'Não foi possível carregar o processamento seguro do cartão. Tente novamente.'],
  CIELO_CARD_TIMEOUT: ['O tempo de autenticação terminou', 'A confirmação do banco não foi concluída dentro do prazo. Você pode iniciar uma nova tentativa.'],
  CIELO_CARD_INVALID: ['Confira os dados do cartão', 'Não foi possível validar o número, a validade ou o código de segurança. Digite os dados novamente.'],
  CIELO_CARD_TOKEN_FAILED: ['Os dados do cartão não foram validados', 'A Cielo não conseguiu processar os dados informados. Confira os campos e tente novamente.'],
  CIELO_CARD_AUTHENTICATION_INVALID: ['A autenticação está incompleta', 'Não foi possível concluir a autenticação do cartão. Inicie uma nova tentativa.'],
  BOOKING_CARD_SESSION_EXPIRED: ['A sessão do cartão expirou', 'Inicie uma nova tentativa para continuar com segurança.'],
};

// Só libera outra tentativa antes de registrar a hospedagem e com recusa conhecida.
export function cardRecovery(flow, code) {
  if (!flow || flow.paymentMethod !== 'credit' || flow.pmsBookingId || flow.paymentReceived) return null;
  if (flow.state === 'card_declined') {
    const reason = flow.lastError || code;
    return explanations[reason] || ['O pagamento não foi concluído', 'A tentativa foi encerrada sem concluir a reserva. Você pode preencher outro cartão ou escolher Pix.'];
  }
  if (flow.state === 'quoted' && !flow.paymentId && explanations[code]) return explanations[code];
  return null;
}

export function cardRecoveryMarkup(flow, code, pixEnabled) {
  const explanation = cardRecovery(flow, code);
  if (!explanation) return '';
  return `<section class="checkout-card-recovery" aria-labelledby="card-recovery-title">
    <div class="checkout-card-recovery-message" role="alert" tabindex="-1" id="card-recovery-message">
      <span class="checkout-step-label">Pagamento não concluído</span>
      <h2 id="card-recovery-title">${explanation[0]}</h2>
      <p>${explanation[1]}</p>
    </div>
    <p>Suas datas, acomodações e dados do hóspede foram mantidos. Escolha como continuar:</p>
    <div class="checkout-card-recovery-actions">
      <button type="button" class="primary" data-card-recover="credit">Preencher cartão novamente ↗</button>
      ${pixEnabled ? '<button type="button" class="secondary" data-card-recover="pix">Pagar com Pix ↗</button>' : '<p>O Pix está indisponível no momento.</p>'}
    </div>
    <p class="muted">Ao escolher Pix, confira o valor e as condições antes de gerar o código.</p>
  </section>`;
}
