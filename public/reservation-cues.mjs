import { escapeHTML as esc } from './domain.mjs';

const calendar='<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="7" width="24" height="22" rx="3"/><path d="M10 3v8m12-8v8M4 15h24m-18 6h4m4 0h4"/></svg>';
export function reservationButton(label='Consultar datas e valores') {
  return `<button class="reservation-primary" type="button" data-book>${calendar}<span>${esc(label)}</span><span aria-hidden="true">↗</span></button>`;
}
export function reservationInvitation({id,title='Seu descanso começa com uma data.',copy='Consulte a disponibilidade, conheça os quartos e escolha como pagar. Tudo aqui, no site oficial.'}={}) {
  return `<section class="reservation-invitation" ${id?`id="${esc(id)}"`:''} aria-label="Planeje sua reserva"><div class="reservation-invitation-copy"><p class="reservation-kicker">Reserve direto com a Serra do Juá</p><h2>${esc(title)}</h2><p>${esc(copy)}</p><ul class="reservation-reassurance"><li>Café da manhã incluído</li><li>Pix ou cartão</li><li>Atendimento da pousada</li></ul></div><div class="reservation-invitation-action">${reservationButton()}<small>A consulta não gera cobrança.</small></div></section>`;
}

export function mountReservationCues(doc=document) {
  if(!doc.querySelector('#public-site'))return;
  const css=new URL('./reservation-cues.css?v=20261226-datas',import.meta.url).href;
  if(!doc.querySelector('link[data-reservation-cues]')){
    const link=doc.createElement('link');link.rel='stylesheet';link.href=css;link.dataset.reservationCues='';doc.head.append(link);
  }
  const home=location.pathname==='/'||location.pathname==='/index.html';
  const replaceLabel=(node,label)=>{
    if(node&&(node.dataset.reservationLabel!==label||!node.textContent.includes(label))){node.dataset.reservationLabel=label;node.innerHTML=`<span>${esc(label)}</span><span aria-hidden="true">↗</span>`;}
  };
  function enhance() {
    const main=doc.querySelector('#conteudo');if(!main)return;
    replaceLabel(main.querySelector('.hero-reserve'),'Ver datas e reservar');
    for(const node of main.querySelectorAll('.page-hero-reserve,.page-reservation [data-book],.final-cta [data-book]')){
      node.classList.add('reservation-primary');replaceLabel(node,'Consultar datas e valores');
    }
    for(const node of main.querySelectorAll('.section-reserve,.home-films-footer [data-book],.category-card [data-book]')){
      node.classList.add('reservation-primary');replaceLabel(node,node.closest('.category-card')?'Ver datas e valores':'Consultar disponibilidade');
    }
    const addAfter=(anchor,id,options)=>{
      if(anchor&&!doc.getElementById(id))anchor.insertAdjacentHTML('afterend',reservationInvitation({id,...options}));
    };
    if(home){
      const search=main.querySelector('#search-form');
      if(search){
        search.classList.add('booking-dates-first');
        const party=search.querySelector('.booking-party');if(party)party.hidden=true;
        const title=search.querySelector('.booking-intro strong');if(title&&title.textContent!=='Escolha suas datas')title.textContent='Escolha suas datas';
        const next=search.querySelector('button[type="submit"]');if(next){next.classList.add('reservation-primary');replaceLabel(next,'Continuar');next.setAttribute('aria-haspopup','dialog');next.setAttribute('aria-controls','booking-dialog');}
      }
      addAfter(main.querySelector('.moments-section'),'reserve-primeiro-olhar',{});
      for(const card of main.querySelectorAll('.room-card'))if(!card.querySelector('[data-book]'))card.insertAdjacentHTML('beforeend',reservationButton('Ver datas e valores'));
      const bistro=main.querySelector('.bistro-copy');
      if(bistro&&!bistro.querySelector('[data-book]'))bistro.insertAdjacentHTML('beforeend',`<div class="reservation-inline">${reservationButton('Reservar minha estadia')}</div>`);
    }else{
      const gallery=main.querySelector('.full-gallery');
      const story=main.querySelector('.page-story');
      const firstExperience=main.querySelector('.experience-editorial article>div');
      const values=main.querySelector('.page-values');
      if(gallery)addAfter(gallery,'reserve-galeria',{title:'Gostou de se imaginar aqui?',copy:'Transforme esse primeiro olhar em dias na Serra. Consulte quartos e tarifas para o seu período.'});
      else if(values)addAfter(values,'reserve-pousada',{});
      else if(firstExperience&&!firstExperience.querySelector('[data-book]'))firstExperience.insertAdjacentHTML('beforeend',`<div class="reservation-inline">${reservationButton('Viver esses dias na Serra')}</div>`);
      else if(story&&location.pathname==='/bistro')addAfter(story,'reserve-bistro',{title:'Aproveite a Serra além da mesa.',copy:'Hospede-se na pousada e tenha tempo para viver a paisagem, a piscina e os encontros à mesa. Consulte suas datas.'});
    }
    const footer=doc.querySelector('.footer nav');
    if(footer&&!footer.querySelector('[data-reservation-footer]'))footer.insertAdjacentHTML('afterbegin','<a class="reservation-footer-link" href="/reserva" data-reservation-footer>Reservar hospedagem ↗</a>');
    const floating=doc.querySelector('.booking-float');
    if(floating){
      floating.setAttribute('aria-label','Reservar hospedagem: consultar datas e valores');
      if(!floating.querySelector('.booking-float-label'))floating.insertAdjacentHTML('beforeend','<span class="booking-float-label">Reservar<small>Datas e valores</small></span>');
      floating.classList.add('reservation-cue-float');
    }
  }
  enhance();
  // O conteúdo do CMS e os filmes entram depois da abertura da página.
  let queued=false;
  const refresh=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;observer.disconnect();enhance();observe();});};
  const observer=new MutationObserver(refresh);
  const observe=()=>observer.observe(doc.querySelector('#conteudo'),{childList:true,subtree:true});
  observe();
  const cookie=doc.getElementById('cookie-banner');
  if(cookie){
    const position=()=>doc.documentElement.style.setProperty('--reservation-cookie-clearance',cookie.hidden?'0px':`${Math.ceil(cookie.getBoundingClientRect().height)+16}px`);
    new ResizeObserver(position).observe(cookie);new MutationObserver(position).observe(cookie,{attributes:true,attributeFilter:['hidden']});position();
  }
  doc.addEventListener('click',event=>{
    if(!event.target.closest('[data-book],[data-reservation-footer]'))return;
    const node=event.target.closest('[data-book],[data-reservation-footer]');
    const placements=[['header','#header'],['floating','.booking-float'],['hero','.hero,.page-hero'],['room','.room-card,.category-card'],['invitation','.reservation-invitation'],['films','.home-films'],['footer','.footer'],['final','.final-cta,.page-reservation'],['gallery','.gallery-section'],['experience','.experience-hook,.experience-editorial'],['bistro','.bistro-copy']];
    const placement=placements.find(([,selector])=>node.closest(selector))?.[0]||'content';
    const paths=['/','/index.html','/a-pousada','/acomodacoes','/experiencias','/bistro','/galeria','/politicas'];
    window.dataLayer=window.dataLayer||[];
    window.dataLayer.push({event:'reservation_cta_click',reservation_cta_location:placement,reservation_page:paths.includes(location.pathname)?location.pathname:'/'});
  },{capture:true});
}
if(typeof document!=='undefined')mountReservationCues();
