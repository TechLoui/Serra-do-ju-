import {businessToday,addDays,nightsBetween,validateParty,money,escapeHTML as esc} from './domain.mjs';
const cache=new Map(),mounts=new WeakMap();let sequence=0;
const shortPrice = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const legend = [
  ["is-cheapest", "Menor preço"],
  ["is-highest", "Maior preço"],
  ["is-neutral", "Sem destaque"],
  ["is-unavailable", "Sem vaga ou fechado"],
];

function calendarDay(date, { row, minimum, maximum, today, busy, day, monthLabel, selected }) {
  const past = date < today;
  const price = row?.amountCents;
  const available = !past && !busy && row?.state === "available" && Number.isSafeInteger(price) && price > 0;
  const unavailable = !past && !busy && row?.state === "unavailable";
  const kind = unavailable ? "is-unavailable" :
    available && price === minimum ? "is-cheapest" :
    available && price === maximum ? "is-highest" : "is-neutral";
  let detail = past ? "data passada" : busy ? "em consulta" : "valor a confirmar";
  if (available) {
    detail = "total " + money(price);
    if (kind === "is-cheapest") detail += ", menor preço do mês";
    if (kind === "is-highest") detail += ", maior preço do mês";
  } else if (unavailable) {
    detail = "sem vaga ou fechado para esta estadia";
  } else if (row?.state === "multiple_rooms") {
    detail = "a consulta precisa de mais de uma acomodação";
  }
  const caption = available ? shortPrice.format(price / 100) : busy && !past ? "…" : "";
  return '<button type="button" data-calendar-date="' + date + '" class="' + kind + (selected ? ' is-selected' : '') + '"' +
    (available ? '' : ' disabled') + (selected ? ' aria-pressed="true"' : '') +
    ' aria-label="' + esc(day + " de " + monthLabel + ", " + detail) + '">' +
    '<span>' + day + '</span>' + (caption ? '<small>' + caption + '</small>' : '') + '</button>';
}
export function priceCalendarMarkup(){return '<button type="button" class="price-calendar-trigger" aria-haspopup="dialog"><span>Consultar datas e valores</span><span aria-hidden="true">↗</span></button>';}
export function mountPriceCalendar(scope,{readStay,onSelect}){
 mounts.get(scope)?.();
 const node=scope.querySelector('.price-calendar-trigger');if(!node)return;
 const controller=new AbortController(),signal=controller.signal,parent=scope.closest('dialog');
 const dialog=document.createElement('dialog'),title='price-calendar-title-'+(++sequence);
 dialog.id='price-calendar-dialog-'+sequence;dialog.className='price-calendar price-calendar-modal';dialog.setAttribute('aria-labelledby',title);
 dialog.innerHTML='<header class="price-calendar-modal-header"><div><p>Encontre seu próximo descanso</p><h2 id="'+title+'">Escolha seus dias na Serra.</h2></div><button type="button" data-calendar-close aria-label="Fechar consulta de datas">×</button></header><div class="price-calendar-content"></div><footer class="price-calendar-modal-footer"><span>Toque em uma data com valor para escolher a estadia.</span><button type="button" data-calendar-close>Voltar ao planejamento</button></footer>';
 document.body.append(dialog);const content=dialog.querySelector('.price-calendar-content');node.setAttribute('aria-controls',dialog.id);
 let month=(readStay().arrival||businessToday()).slice(0,7),nights=Math.max(1,nightsBetween(readStay().arrival,readStay().departure)||1),busy=false,result=null,error='',request=0,fetchController;
 mounts.set(scope,()=>{request++;fetchController?.abort();controller.abort();dialog.remove();});
 function draw() {
  const start = month + '-01';
  const today = businessToday();
  const monthDate = new Date(start + 'T12:00:00Z');
  const offset = monthDate.getUTCDay();
  const length = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthDate);
  const party = readStay();
  const rows = new Map((result?.days || []).map(day => [day.date, day]));
  const prices = [...rows.values()].filter(row => row.state === 'available' && Number.isSafeInteger(row.amountCents))
    .map(row => row.amountCents);
  const minimum = prices.length ? Math.min(...prices) : null;
  const maximum = prices.length ? Math.max(...prices) : null;
  const status = busy ? 'Consultando tarifas no Artax…' : error ||
    (result?.requiresMultipleRooms ? 'O grupo precisa de mais de uma acomodação. Consulte a equipe para dividir os hóspedes.' :
      prices.length ? '' : 'Nenhuma tarifa disponível na consulta. Você pode escolher outro mês ou duração.');
  const days = Array.from({ length }, (_, index) => {
    const day = index + 1;
    const date = month + '-' + String(day).padStart(2, '0');
    return calendarDay(date, { row: rows.get(date), minimum, maximum, today, busy, day, monthLabel, selected: party.arrival === date });
  }).join('');
  content.innerHTML = `
    <div class="price-calendar-toolbar">
      <button type="button" data-calendar-month="-1" aria-label="Mês anterior" ${busy || month <= today.slice(0, 7) ? 'disabled' : ''}>‹</button>
      <strong>${esc(monthLabel)}</strong>
      <button type="button" data-calendar-month="1" aria-label="Próximo mês" ${busy || month >= addDays(today, 365).slice(0, 7) ? 'disabled' : ''}>›</button>
    </div>
    <label class="price-calendar-nights">Duração da estadia
      <select aria-label="Noites para comparar preços" ${busy ? 'disabled' : ''}>
        ${Array.from({length:30},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===nights?'selected':''}>${n} noite${n>1?'s':''}</option>`).join('')}
      </select>
    </label>
    <p class="price-calendar-note">Menor total disponível para ${nights} noite${nights>1?'s':''}, ${party.adults??'—'} adulto${party.adults===1?'':'s'} e ${party.kids??'—'} criança${party.kids===1?'':'s'}. Valores em reais.</p>
    <p class="price-calendar-status" role="status">${esc(status)}</p>
    <ul class="price-calendar-legend" aria-label="Legenda de preços e disponibilidade">
      ${legend.map(([kind,label]) => `<li><span class="${kind}" aria-hidden="true"></span>${label}</li>`).join('')}
    </ul>
    <div class="price-calendar-grid" role="group" aria-label="Datas e menores preços">
      <div class="price-calendar-weekdays">${['D','S','T','Q','Q','S','S'].map(d=>`<span>${d}</span>`).join('')}</div>
      ${'<span aria-hidden="true"></span>'.repeat(offset)}${days}
    </div>
    <p class="price-calendar-note">${result?.checkedAt?'Consulta às '+new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'}).format(new Date(result.checkedAt))+'. ':''}Tarifa sujeita a nova consulta antes da confirmação.</p>`;
 }
 async function load(){const revision=++request;fetchController?.abort();fetchController=new AbortController();busy=false;result=null;error='';const stay=readStay();if(validateParty(stay)){error='Selecione adultos, crianças e as idades para comparar as mesmas condições.';draw();return;}
  const payload={month,nights,adults:stay.adults,kids:stay.kids,ages:stay.ages},key=JSON.stringify([businessToday(),payload]),old=cache.get(key);if(old?.expiresAt>Date.now()){result=old;draw();return;}
  busy=true;draw();try{const response=await fetch('/api/booking/calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:fetchController.signal});const data=await response.json();if(!response.ok)throw Error(data.error);if(revision!==request||!node.isConnected||!dialog.open)return;result=data;cache.set(key,data);while(cache.size>20)cache.delete(cache.keys().next().value);}catch(e){if(revision!==request)return;error=e.message==='BOOKING_CALENDAR_BUSY'?'Há muitas consultas de datas agora. Aguarde um minuto e tente novamente.':'Não conseguimos consultar as tarifas agora. Volte ao planejamento para informar as datas diretamente.';}finally{if(revision===request){busy=false;if(node.isConnected&&dialog.open)draw();}}
 }
 node.addEventListener('click',()=>{const stay=readStay();month=(stay.arrival||businessToday()).slice(0,7);nights=Math.max(1,nightsBetween(stay.arrival,stay.departure)||1);dialog.showModal();void load();},{signal});
 dialog.addEventListener('close',()=>{request++;fetchController?.abort();busy=false;},{signal});
 parent?.addEventListener('close',()=>{if(dialog.open)dialog.close();},{signal});
 dialog.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.hasAttribute('data-calendar-close')){dialog.close();return;}if(busy)return;if(button.dataset.calendarMonth){const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+Number(button.dataset.calendarMonth));month=date.toISOString().slice(0,7);void load();}if(button.dataset.calendarDate){const arrival=button.dataset.calendarDate;dialog.close();onSelect({arrival,departure:addDays(arrival,nights)});}},{signal});
 dialog.addEventListener('change',event=>{if(event.target.tagName==='SELECT'){nights=Number(event.target.value);void load();}},{signal});
}
