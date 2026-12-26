import test from 'node:test';
import assert from 'node:assert/strict';
import { cardRecovery, cardRecoveryMarkup } from '../public/card-recovery.mjs';

const declined={state:'card_declined',paymentMethod:'credit',paymentId:'declined-payment',paymentReceived:false,pmsBookingId:null,lastError:'CIELO_CARD_DECLINED'};

test('Recusa conhecida explica o resultado e oferece novo cartão e Pix, inclusive ao reabrir a página',()=>{
  const markup=cardRecoveryMarkup(declined,'',true);
  assert.match(markup,/O cartão foi recusado/);
  assert.match(markup,/consulte seu banco/);
  assert.match(markup,/data-card-recover="credit"/);
  assert.match(markup,/data-card-recover="pix"/);
  assert.match(markup,/Suas datas, acomodações e dados do hóspede foram mantidos/);
  assert.doesNotMatch(markup,/saldo insuficiente|limite insuficiente|reserva confirmada/i);
});

test('Falha anterior à autorização oferece recuperação; autenticação não é apresentada como recusa do banco',()=>{
  const flow={state:'quoted',paymentMethod:'credit',paymentId:null};
  const markup=cardRecoveryMarkup(flow,'CIELO_CARD_3DS_FAILED',true);
  assert.match(markup,/A autenticação não foi concluída/);
  assert.doesNotMatch(markup,/O cartão foi recusado/);
  assert.ok(cardRecovery(flow,'CIELO_CARD_TOKEN_FAILED'));
  assert.equal(cardRecovery(flow,'CONTINUATION_UNAVAILABLE'),null);
  assert.equal(cardRecovery({...flow,paymentId:'pending'},'CIELO_CARD_TOKEN_FAILED'),null);
});

test('Pagamento aprovado, reserva registrada ou processamento incerto nunca oferecem outra cobrança',()=>{
  for(const flow of [null,{...declined,paymentReceived:true},{...declined,pmsBookingId:1234},
    {...declined,paymentMethod:'pix'},...['card_authorizing','card_capturing','card_review','card_captured','booking_uncertain'].map(state=>({...declined,state}))]) {
    assert.equal(cardRecoveryMarkup(flow,'CIELO_CARD_DECLINED',true),'');
  }
  assert.doesNotMatch(cardRecoveryMarkup(declined,'',false),/data-card-recover="pix"/);
});
