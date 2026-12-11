import {escapeHTML as esc,money} from './domain.mjs';
export function chatPaymentMarkup(a){
 if(!a)return '';
 if(a.kind==='pix-review')return '<div class="chat-payment-review"><button type="button" data-chat-confirm-pix>Confirmar reserva e gerar Pix</button></div>';
 if(a.kind==='payment-status')return `<div class="chat-payment-status" role="status">${a.reservationConfirmed?'Reserva confirmada ✓':'Pagamento recebido ✓'}</div>`;
 if(a.kind!=='pix'||typeof a.pix!=='string'||a.pix.length>3000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a.qrImage||'')||a.qrImage.length>100000)return '';
 return `<div class="chat-payment"><strong>Pix · ${money(a.amountCents)}</strong>${a.paymentReceived?'<p role="status">Pagamento recebido ✓</p>':`<img src="${esc(a.qrImage)}" width="240" height="240" alt="QR Code Pix da reserva"><label>Pix copia e cola<textarea readonly rows="3">${esc(a.pix)}</textarea></label><button type="button" data-chat-copy-pix>Copiar código Pix</button>`}</div>`;
}
