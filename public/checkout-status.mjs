export function checkoutPaymentView(flow,now=Date.now()) {
 const status=flow.gatewayStatus;
 if(status===2)return {kind:'paid',title:'Pagamento <em>recebido.</em>',message:'Seu Pix foi recebido e validado na Cielo.',showPix:false,note:flow.syncState==='awaiting_pms'?'A reserva está registrada no Artax. A baixa financeira no Artax ainda está pendente.':'A confirmação da hospedagem será acompanhada separadamente.'};
 if([10,11,13].includes(status)||flow.syncState==='manual_review')return {kind:'review',title:'Pagamento em <em>conferência.</em>',message:'Este pagamento precisa de conferência pela equipe.',showPix:false,note:'Não faça um novo pagamento para esta reserva.'};
 const expired=flow.pixExpiresAt&&flow.pixExpiresAt<=now;
 if(flow.state==='pix_ready')return {kind:expired?'expired':'pending',title:expired?'O Pix <em>expirou.</em>':'Seu Pix <em>está pronto.</em>',message:expired?'O prazo deste QR Code terminou. Se você já pagou, aguarde a confirmação.':'Aguardando o pagamento do Pix.',showPix:!expired,note:'A tela atualiza automaticamente após a validação da Cielo.'};
 return {kind:'progress',title:'Sua reserva, <em>passo a passo.</em>',showPix:false,note:''};
}
