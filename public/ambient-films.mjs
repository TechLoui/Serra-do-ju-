export function mountAmbientFilms(elements){
 const videos=[...elements],visibility=new WeakMap(),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const group=v=>v.closest('.home-films,.sunset-section');
 const allowed=v=>visibility.get(v)&&!document.hidden&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('menu-open')&&group(v)?.dataset.filmsPaused!=='true'&&((!reduce.matches&&!navigator.connection?.saveData)||group(v)?.dataset.filmsRequested==='true');
 function sync(){for(const video of videos){if(allowed(video)){video.muted=video.defaultMuted=true;video.loop=true;if(video.paused)video.play().catch(error=>{if(error.name==='AbortError')return;if(video.classList.contains('sunset-video')){group(video).classList.add('film-unavailable');if(error.name==='NotAllowedError'){group(video).dataset.filmsPaused='true';toggles.forEach(label);}}});}else video.pause();}}
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)visibility.set(entry.target,entry.isIntersecting&&entry.intersectionRatio>=.18);sync();},{threshold:[0,.18]});
 videos.forEach(v=>{v.muted=v.defaultMuted=true;v.loop=true;v.addEventListener('playing',()=>group(v).classList.remove('film-unavailable'));observer.observe(v);});
 const toggles=[...document.querySelectorAll('[data-film-toggle]')];
 const label=button=>{const section=button.closest('.home-films,.sunset-section'),paused=section.dataset.filmsPaused==='true'||((reduce.matches||navigator.connection?.saveData)&&section.dataset.filmsRequested!=='true');button.textContent=section.classList.contains('sunset-section')?(paused?'Reproduzir vídeo':'Pausar vídeo'):(paused?'Reproduzir filmes':'Pausar filmes');button.setAttribute('aria-pressed',String(paused));};
 toggles.forEach(button=>{label(button);button.addEventListener('click',()=>{const section=button.closest('.home-films,.sunset-section'),paused=button.getAttribute('aria-pressed')==='true';section.dataset.filmsPaused=String(!paused);if(paused)section.dataset.filmsRequested='true';label(button);sync();});});
 document.addEventListener('visibilitychange',sync);
 document.addEventListener('navigation:change',sync);
 reduce.addEventListener('change',()=>{sync();toggles.forEach(label);});
 for(const dialog of document.querySelectorAll('dialog'))new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open']});
 return {sync,destroy(){observer.disconnect();videos.forEach(v=>v.pause());document.removeEventListener('visibilitychange',sync);document.removeEventListener('navigation:change',sync);}};
}
