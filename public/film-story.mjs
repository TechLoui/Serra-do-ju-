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
 const items=[...sections].map(section=>({section,heading:section.querySelector('.home-films-heading'),stage:section.querySelector('.home-films-stage'),board:section.querySelector('.home-films-grid'),cards:[...section.querySelectorAll('.home-film')],current:-1}));
 const compact=matchMedia('(max-width:760px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let frame=0;
 function focus(item,active){
  if(active===item.current)return;
  item.current=active;
  item.section.dataset.activeFilm=String(active);
  const slots=filmSlots(active,item.cards.length);
  item.cards.forEach((card,index)=>{card.dataset.filmSlot=slots[index];});
 }
 function measure(){
  for(const item of items){
   const {section,stage,board,cards}=item;
   section.dataset.filmCount=String(cards.length);
   const enabled=compact.matches&&!reduce.matches&&innerHeight>520&&cards.length>1;
   section.classList.toggle('has-film-story',enabled);
   // Com teclado ampliado ou uma tela muito baixa, a composição vira estática.
   const natural=(stage.clientWidth-10)*.72*16/9+12;
   const available=enabled?stage.clientHeight-stage.querySelector('.home-films-footer').offsetHeight-40:Math.max(240,innerHeight*.68);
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
   const headingHeight=item.heading.offsetHeight+(parseFloat(getComputedStyle(item.heading).marginBottom)||0);
   const range=item.section.clientHeight-paddingTop-paddingBottom-headingHeight-item.stage.offsetHeight;
   const progress=range>0?(top-rect.top-paddingTop-headingHeight)/range:0;
   focus(item,filmFocusAtProgress(progress,item.cards.length));
  }
 }
 function queue(){if(!frame)frame=requestAnimationFrame(paint);}
 const resize=new ResizeObserver(measure);
 // Largura/altura do palco independem das dimensões interpoladas dos cards.
 items.forEach(item=>{resize.observe(item.stage);resize.observe(item.heading);});
 window.addEventListener('scroll',queue,{passive:true});
 window.addEventListener('resize',measure,{passive:true});
 compact.addEventListener('change',measure);
 reduce.addEventListener('change',measure);
 document.fonts?.ready.then(measure);
 measure();
 return {destroy(){resize.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',queue);window.removeEventListener('resize',measure);compact.removeEventListener('change',measure);reduce.removeEventListener('change',measure);}};
}
