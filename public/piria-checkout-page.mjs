import{createTestCheckoutUI}from'./piria-checkout-ui.mjs';
const message=document.querySelector('#booking-message'),dialog=document.querySelector('#piria-booking-dialog'),content=document.querySelector('#piria-booking-content');
async function start(){
 const hash=new URLSearchParams(location.hash.slice(1)),ticket=hash.get('ticket');
 if(ticket){history.replaceState(null,'',location.pathname);const response=await fetch('/api/piria-checkout/start',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({ticket})});if(!response.ok){const value=await response.json();throw Error(value.error||'CHECKOUT_UNAVAILABLE');}}
 const session=await fetch('/api/piria-checkout/session',{credentials:'same-origin'});if(!session.ok)throw Error('PIRIA_SESSION_EXPIRED');
 message.hidden=true;await createTestCheckoutUI({dialog,content}).open();
}
dialog.addEventListener('close',()=>{message.hidden=false;message.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Sua reserva está salva neste navegador. Reabra a página para continuar ou volte à PirIA.'}));});
start().catch(error=>{message.replaceChildren();const heading=document.createElement('h1');heading.textContent='Vamos continuar sua reserva?';const text=document.createElement('p');text.textContent=/EXPIRED|INVALID|SESSION/.test(error.message)?'Este acesso expirou. Volte à PirIA e peça para continuar a reserva com as datas desejadas.':'Não conseguimos preparar a reserva agora. Volte à PirIA para consultar novamente.';const link=document.createElement('a');link.href='https://piritur.com.br/piria/';link.textContent='Conversar com a PirIA';link.className='button';message.append(heading,text,link);});
