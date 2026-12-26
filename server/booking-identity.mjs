import {createHash} from 'node:crypto';

// Identifica um mesmo pedido, sem usar nome como identidade e sem expor CPF.
// Quantidades e ocupações fazem parte da chave; tarifa, canal e pagamento não.
export function bookingIdentity({guest,stay,selection}) {
  const document=String(guest?.document||'').replace(/\D/g,'');
  if(!/^\d{11}$/.test(document)||!stay?.arrival||!stay?.departure||!selection)return null;
  const rooms=(selection.rooms||[{...stay,...selection}]).map(room=>({
    category:Number(room.roomTypeId),adults:Number(room.adults),kids:Number(room.kids||0),
    ages:[...(room.ages||[])].sort((a,b)=>a-b),
  })).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if(!rooms.length||rooms.some(room=>!Number.isSafeInteger(room.category)||room.category<1||!Number.isInteger(room.adults)||room.adults<1))return null;
  return createHash('sha256').update(JSON.stringify(['serra-booking-v1',document,stay.arrival,stay.departure,rooms])).digest('hex');
}

export const safelyUnregistered=flow=>!!flow&&!flow.pmsBookingId&&['card_declined','booking_failed','superseded'].includes(flow.state);
