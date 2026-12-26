import {createHash} from 'node:crypto';
import {validCPF} from './pix-client.mjs';
import {money,dateLabel,partyLabel} from '../public/domain.mjs';
import {missingDraft} from './assistant-domain.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bquarto\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const owner=id=>'assistant:'+id;
const intent=text=>/pix|pagar|pagamento|fechar|concluir|confirmar.*reserva/iu.test(text);
const confirmation=text=>/^\s*confirmar\s+pix[.!]?\s*$/iu.test(text);
export function createChatBookingStore(db,{now=Date.now}={}){
 const ref=id=>{if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('ASSISTANT_INVALID_SESSION');return db.doc('assistantBookingSessions/'+id);};
 return{
  async get(id){return(await ref(id).get()).data()||{};},
  async save(id,patch){return db.runTransaction(async tx=>{const r=ref(id),old=(await tx.get(r)).data()||{},next={...old,...patch,sessionId:id,updatedAt:now(),deleteAt:new Date(now()+7*86400000)};tx.set(r,next);return next;});},
  async watch(){return(await db.collection('assistantBookingSessions').where('watchPayment','==',true).limit(50).get()).docs.map(d=>d.data()).filter(r=>r.watchPayment&&r.nextCheckAt<=now());},
  async notice(id,key,reply,attachment=null){const delivery=hash(id+'|'+key);return db.runTransaction(async tx=>{const n=db.doc('assistantPaymentNotices/'+delivery),s=db.doc('assistantSessions/'+id),r=ref(id);const[existing,session,record]=await Promise.all([tx.get(n),tx.get(s),tx.get(r)]);if(existing.exists)return;const value=session.data(),privateState=record.data();if(!value||value.mode==='blocked')return;const at=new Date(now()).toISOString();if(!value.messages.some(m=>m.id===delivery)){const messages=value.messages.map(m=>m.attachment?.kind==='pix'&&m.attachment.flowId===attachment?.flowId?{...m,text:'Pagamento Pix de '+money(attachment.amountCents)+' recebido.',attachment:{...m.attachment,paymentReceived:true}}:m);tx.set(s,{...value,messages:[...messages,{id:delivery,role:'assistant',text:reply,at,channel:privateState?.source||'site',...(attachment?{attachment}:{})}],revision:value.revision+1,updatedAt:now()});}tx.set(n,{id:delivery,sessionId:id,reply,conversationId:privateState?.deliveryConversationId||null,state:privateState?.deliveryConversationId?'pending':'local',createdAt:now(),deleteAt:new Date(now()+7*86400000)});});},
  async notices(){return(await db.collection('assistantPaymentNotices').where('state','==','pending').limit(30).get()).docs.map(d=>d.data()).filter(r=>r.state==='pending'&&(!r.availableAt||r.availableAt<=now()));},
  async sent(id){await db.doc('assistantPaymentNotices/'+id).set({state:'sent',sentAt:now()},{merge:true});},
  async defer(id){await db.runTransaction(async tx=>{const r=db.doc('assistantPaymentNotices/'+id),old=(await tx.get(r)).data();if(!old||old.state!=='pending')return;const attempts=(old.attempts||0)+1;tx.set(r,{...old,attempts,state:attempts>=8?'manual_review':'pending',availableAt:now()+Math.min(300000,5000*2**attempts)});});},
  async cleanup(){for(const collection of ['assistantBookingSessions','assistantPaymentNotices']){const rows=await db.collection(collection).where('deleteAt','<=',new Date(now())).limit(50).get();await Promise.all(rows.docs.map(d=>d.ref.delete()));}},
 };
}
export function createChatBooking({store,realBooking,catalogue,sendNotice,now=Date.now}){
 let running=false,cleanedAt=0,pmsWindow=now(),pmsChecks=0;
 const paymentAttachment=f=>({kind:'pix',flowId:f.id,amountCents:f.amountCents,pmsBookingId:f.pmsBookingId,pix:f.pix,qrImage:f.qrImage,expiresAt:f.pixExpiresAt,paymentReceived:f.paymentReceived});
 async function currentReply(record,id){const flow=await realBooking.get(record.flowId,owner(id));if(flow.paymentReceived){const checked=await realBooking.confirmation(record.flowId,owner(id));return{reply:checked.reservationConfirmed?`Pagamento de ${money(flow.amountCents)} recebido. Reserva confirmada com sucesso! Número Artax: ${flow.pmsBookingId}.`:`Recebemos seu Pix de ${money(flow.amountCents)}. A reserva ${flow.pmsBookingId} está registrada e aguardando a confirmação final do Artax. Avisaremos por aqui.`,attachment:paymentAttachment(flow)};}
  if(flow.pix)return{reply:`Seu Pix de ${money(flow.amountCents)} está pronto. Reserva Artax: ${flow.pmsBookingId}. Envio o QR Code e o código copia e cola abaixo. Assim que o pagamento for identificado, aviso por aqui.\n\n${flow.pix}`,attachment:paymentAttachment(flow)};
  if(flow.pixExpired)return{reply:`O prazo do Pix da reserva ${flow.pmsBookingId} terminou. Se você pagou perto do vencimento, confira com a pousada antes de tentar um novo pagamento.`};
  if(flow.state==='booking_registered'&&flow.lastError)return{reply:'Sua pré-reserva já está no Artax. Estamos conferindo as acomodações para liberar o Pix. Responda CONFIRMAR PIX para consultar novamente o mesmo pedido.'};
  return{reply:flow.lastError?'Esta tentativa precisa de conferência pela equipe antes de continuar. Não gere outro pagamento.':'Sua solicitação está em processamento. Não é necessário confirmar novamente.'};
 }
 return{
  async bind(id,{deliveryConversationId,contactPhone,source}){if(!store)return;if(deliveryConversationId&&!/^wa-[a-f0-9]{64}$/.test(deliveryConversationId))throw Error('ASSISTANT_INVALID_CHANNEL');if(contactPhone&&!/^\+?\d{8,15}$/.test(contactPhone))throw Error('ASSISTANT_INVALID_CHANNEL');await store.save(id,{...(deliveryConversationId?{deliveryConversationId}:{}),...(contactPhone?{contactPhone}:{}),source:source||'site'});},
  async sanitize(id,text){if(!store)return text;const r=await store.get(id);const match=/^\s*(?:cpf\s*:?\s*)?(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\s*$/iu.exec(text);if(match&&(r.awaitingDocument||/^\s*cpf/iu.test(text)||/[.-]/.test(match[1]))){const document=match[1].replace(/\D/g,'');await store.save(id,{document:validCPF(document)?document:'',invalidDocument:!validCPF(document),awaitingDocument:true});return validCPF(document)?'CPF do titular recebido com segurança.':'CPF do titular inválido; preciso informar novamente.';}return text.replace(/\bCPF\s*:?\s*\d[\d. -]{9,20}/giu,'CPF informado separadamente');},
  async status(id){const r=await store?.get(id);if(!r?.flowId)return null;const f=await realBooking.get(r.flowId,owner(id));return{state:f.state,pmsBookingId:f.pmsBookingId,amountCents:f.amountCents,paymentReceived:f.paymentReceived,reservationConfirmed:f.reservationConfirmed};},
  async advance({id,draft,text,requested=false,availability}){
   if(!store||!realBooking?.readiness().enabled)return null;let r=await store.get(id);
   if(r.contactPhone&&!draft.phone)draft.phone=r.contactPhone;
   if(r.flowId){
    let f=await realBooking.get(r.flowId,owner(id));
    if(f.state==='booking_registered'&&confirmation(text)){
     f=await realBooking.generatePix(f.id,owner(id));
     if(f.paymentId)await store.save(id,{paymentId:f.paymentId,watchPayment:true,nextCheckAt:now(),watchUntil:now()+24*3600000});
    }
    if(f.state!=='quoted')return currentReply(r,id);
   }
   if(draft.paymentMethod==='credit'){if(r.collecting)await store.save(id,{collecting:false,awaitingDocument:false});return null;}
   if(!r.collecting&&!requested&&!intent(text))return null;r=await store.save(id,{collecting:true});
   const missing=missingDraft(draft);if(missing.length)return{reply:'Para continuar por Pix, me informe '+missing[0]+'.'};
   const data=availability||await catalogue.availability(Object.fromEntries(['arrival','departure','adults','kids','ages'].map(k=>[k,draft[k]])));
   const named=data.offers.filter(o=>fold(o.name)===fold(draft.categoryPreference)),options=named.length?named:data.offers;
   if(!options.length)return{reply:'O Artax não retornou oferta para estas datas e hóspedes. Podemos consultar outro período.'};
   if(options.length>1)return{reply:'Qual acomodação você prefere?\n'+options.map(o=>o.name+' — '+money(o.amountCents)+' no total.').join('\n')};
   const offer=options[0],selection={roomTypeId:Number(offer.roomTypeId),rateplanId:Number(offer.rateplanId)};draft.categoryPreference=offer.name;
   const offeredKey=hash(JSON.stringify([draft.arrival,draft.departure,draft.adults,draft.kids,draft.ages,selection,offer.amountCents])),intro=r.offeredKey!==offeredKey?offer.name+' — '+money(offer.amountCents)+' no total da estadia.\n\n':'';
   if(intro)await store.save(id,{offeredKey});
   if(!draft.first_name||!draft.last_name)return{reply:intro+'Qual é o nome completo do titular da reserva?'};
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email))return{reply:intro+'Qual e-mail usamos para a reserva?'};
   if(!/^\d{8,15}$/.test(draft.phone.replace(/\D/g,'')))return{reply:intro+'Qual é o celular com DDD do titular?'};
   if(!r.document){await store.save(id,{awaitingDocument:true});return{reply:intro+(r.invalidDocument?'O CPF informado não é válido. Envie apenas o CPF do titular para continuarmos.':'Para emitir o Pix, envie apenas o CPF do titular. Ele será tratado pelo sistema de pagamento e não enviado ao modelo de IA.')};}
   const fingerprint=hash(JSON.stringify([draft.arrival,draft.departure,draft.adults,draft.kids,draft.ages,draft.first_name,draft.last_name,draft.email,draft.phone,selection,offer.amountCents,offer.cancellationPolicy,offer.prepaymentPolicy,offer.additionalTerms,offer.termsRevision,r.document]));
   let flow=r.flowId&&r.fingerprint===fingerprint?await realBooking.get(r.flowId,owner(id)):null;
   if(flow&&confirmation(text)&&r.awaitingConfirmation){
    try{flow=await realBooking.reserve(flow.id,owner(id),{acceptedTerms:true});}
    catch(error){if(error.code==='BOOKING_DUPLICATE_ACTIVE')return{reply:'Já existe um pedido para este titular, período e quartos. Retome o pagamento original ou fale com a pousada para conferir. Não vou criar outra reserva nem outro Pix para o mesmo pedido.'};throw error;}
    if(flow.state==='booking_registered')flow=await realBooking.generatePix(flow.id,owner(id));
    await store.save(id,{awaitingConfirmation:false,awaitingDocument:false,paymentId:flow.paymentId,watchPayment:!!flow.paymentId,nextCheckAt:now(),watchUntil:now()+24*3600000});return currentReply({flowId:flow.id},id);
   }
   if(!flow){flow=await realBooking.quote({draft,selection,document:r.document,owner:owner(id),source:r.source||'site'});await store.save(id,{flowId:flow.id,fingerprint,awaitingConfirmation:true,awaitingDocument:false});}
   return{reply:`Confira antes de confirmar:\n${offer.name}\n${dateLabel(draft.arrival)} a ${dateLabel(draft.departure)} · ${partyLabel(draft)}\nTitular: ${draft.first_name} ${draft.last_name}\nTotal da reserva e do Pix: ${money(flow.amountCents)}.\n${offer.cancellationPolicy||''}\n${offer.prepaymentPolicy||''}\n${offer.additionalTerms||''}\n\nSe estiver de acordo com os dados, o pagamento integral e as condições, responda CONFIRMAR PIX. Só então registrarei a reserva e emitirei o Pix.`,attachment:{kind:'pix-review',amountCents:flow.amountCents,flowId:flow.id}};
  },
  async tick(){if(running||!store)return;running=true;try{
   if(now()-cleanedAt>3600000){await store.cleanup();cleanedAt=now();}if(now()-pmsWindow>=60000){pmsWindow=now();pmsChecks=0;}
   for(const r of await store.watch()){if(r.watchUntil<now()){await store.save(r.sessionId,{watchPayment:false});continue;}await store.save(r.sessionId,{nextCheckAt:now()+15000});try{const flow=await realBooking.refresh(r.flowId,owner(r.sessionId));if(!flow.paymentReceived)continue;if(pmsChecks>=8)continue;pmsChecks++;const checked=await realBooking.confirmation(r.flowId,owner(r.sessionId));const confirmed=checked.reservationConfirmed;
    await store.notice(r.sessionId,confirmed?'confirmed:'+flow.id:'paid:'+flow.id,confirmed?`Pagamento de ${money(flow.amountCents)} recebido. Reserva confirmada com sucesso! Número Artax: ${flow.pmsBookingId}. Esperamos você na Serra do Juá.`:`Recebemos seu Pix de ${money(flow.amountCents)}. A reserva ${flow.pmsBookingId} está registrada; aguardamos a confirmação final do Artax e avisaremos por aqui.`,{kind:'payment-status',flowId:flow.id,amountCents:flow.amountCents,pmsBookingId:flow.pmsBookingId,paymentReceived:true,reservationConfirmed:confirmed});if(confirmed)await store.save(r.sessionId,{watchPayment:false});
   }catch{/* Consultas incertas não geram confirmação nem nova cobrança. */}}
   if(sendNotice)for(const notice of await store.notices()){try{await sendNotice({conversationId:notice.conversationId,noticeId:notice.id,reply:notice.reply});await store.sent(notice.id);}catch{await store.defer(notice.id);}}
  }finally{running=false;}},
 };
}
