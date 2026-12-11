import {escapeHTML as esc} from './domain.mjs';

export function guestCounter({name,id=name,label,min=0,max=4,value=null}) {
  const selected=Number.isInteger(value)&&value>=min&&value<=max;
  return `<div class="guest-counter" data-guest-counter data-min="${min}" data-max="${max}"><span class="guest-counter-label" id="${esc(id)}-label">${esc(label)}</span><input type="hidden" name="${esc(name)}" id="${esc(id)}" value="${selected?value:''}"><div class="guest-counter-controls" role="group" aria-labelledby="${esc(id)}-label"><button type="button" data-guest-delta="-1" aria-label="Diminuir ${esc(label.toLowerCase())}" ${selected?value<=min?'disabled':'':min>0?'disabled':''}><span aria-hidden="true">−</span></button><output for="${esc(id)}" aria-live="polite" aria-label="Quantidade de ${esc(label.toLowerCase())}">${selected?value:'—'}</output><button type="button" data-guest-delta="1" aria-label="Aumentar ${esc(label.toLowerCase())}" ${selected&&value>=max?'disabled':''}><span aria-hidden="true">+</span></button></div></div>`;
}

export function mountGuestCounters(root) {
  for(const counter of root.querySelectorAll('[data-guest-counter]')) {
    const input=counter.querySelector('input'),output=counter.querySelector('output');
    const min=Number(counter.dataset.min),max=Number(counter.dataset.max);
    for(const button of counter.querySelectorAll('[data-guest-delta]')) button.addEventListener('click',()=>{
      const delta=Number(button.dataset.guestDelta);
      const value=input.value===''?(delta<0?min:Math.max(1,min)):Number(input.value)+delta;
      input.value=String(Math.max(min,Math.min(max,value)));
      output.textContent=input.value;
      counter.querySelector('[data-guest-delta="-1"]').disabled=Number(input.value)<=min;
      counter.querySelector('[data-guest-delta="1"]').disabled=Number(input.value)>=max;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    });
  }
}
