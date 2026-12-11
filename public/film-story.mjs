const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

export function filmFocusAtProgress(progress,count){
 return count>0?clamp(Math.floor(clamp(progress,0,1)*count),0,count-1):0;
}

export function filmSlots(active,count){
 return Array.from({length:count},(_,index)=>index===active?'main':(index-active+count)%count===1?'next':'previous');
}

// O navegador mantém a rolagem nativa. A posição na dobra determina o destaque,
// portanto subir refaz a sequência sem temporizadores nem deslocar a página.
export function mountFilmStories(sections){
 const items=[...sections].map(section=>({section,stage:section.querySelector('.home-films-stage'),board:section.querySelector('.home-films-grid'),cards:[...section.querySelectorAll('.home-film')],current:-1}));
 const compact=matchMedia('(max-width:760px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let frame=0;
 function focus(item,active){
  if(active===item.current)return;
  item.current=active;
  item.section.dataset.activeFilm=String(active);
  const slots=filmSlots(active,item.cards.length);
  item.cards.forEach((card,index)=>{card.dataset.filmSlot=slots[index];});
  item.section.querySelectorAll('[data-film-dot]').forEach((dot,index)=>dot.classList.toggle('is-current',index===active));
  item.section.querySelector('.film-story-count').textContent=`${String(active+1).padStart(2,'0')} / ${String(item.cards.length).padStart(2,'0')}`;
 }
 function measure(){
  for(const item of items){
   const {section,stage,board,cards}=item;
   section.dataset.filmCount=String(cards.length);
   const enabled=compact.matches&&!reduce.matches&&innerHeight>520&&cards.length>1;
   section.classList.toggle('has-film-story',enabled);
   // Com teclado ampliado ou uma tela muito baixa, a composição vira estática.
   const natural=(stage.clientWidth-12)*32/27+12;
   const available=enabled?stage.clientHeight-stage.querySelector('.home-films-heading').offsetHeight-stage.querySelector('.home-films-footer').offsetHeight-stage.querySelector('.film-story-status').offsetHeight-72:innerHeight*.54;
   board.style.setProperty('--film-board-height',`${Math.max(160,Math.min(natural,available))}px`);
   focus(item,enabled&&item.current>=0?item.current:0);
  }
  queue();
 }
 function paint(){
  frame=0;
  for(const item of items){
   if(!item.section.classList.contains('has-film-story'))continue;
   const rect=item.section.getBoundingClientRect();
   if(rect.bottom<0||rect.top>innerHeight)continue;
   const style=getComputedStyle(item.section),top=parseFloat(getComputedStyle(item.stage).top)||82;
   const paddingTop=parseFloat(style.paddingTop),paddingBottom=parseFloat(style.paddingBottom);
   const range=item.section.clientHeight-paddingTop-paddingBottom-item.stage.offsetHeight;
   const progress=range>0?(top-rect.top-paddingTop)/range:0;
   focus(item,filmFocusAtProgress(progress,item.cards.length));
  }
 }
 function queue(){if(!frame)frame=requestAnimationFrame(paint);}
 const resize=new ResizeObserver(measure);
 // Largura/altura do palco independem das dimensões interpoladas dos cards.
 items.forEach(item=>{resize.observe(item.stage);resize.observe(item.stage.querySelector('.home-films-heading'));});
 window.addEventListener('scroll',queue,{passive:true});
 window.addEventListener('resize',measure,{passive:true});
 compact.addEventListener('change',measure);
 reduce.addEventListener('change',measure);
 document.fonts?.ready.then(measure);
 measure();
 return {destroy(){resize.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',queue);window.removeEventListener('resize',measure);compact.removeEventListener('change',measure);reduce.removeEventListener('change',measure);}};
}
