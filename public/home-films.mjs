import {deliveredVideo} from './video-delivery.mjs';
import {escapeHTML as esc} from './domain.mjs';
import {mountFilmStories} from './film-story.mjs';
const filmSources=v=>{const original=deliveredVideo(v.src),compatible=deliveredVideo(v.src,{compatible:true}),nativeType=(v.src==='hero-sunset'||/^\/assets\/gallery\/filme-\d+-original\.mp4$/.test(v.src))?'video/mp4; codecs="hvc1"':v.mimeType||'video/mp4';return '<source src="'+esc(original)+'" type="'+esc(nativeType)+'">'+(compatible!==original?'<source src="'+esc(compatible)+'" type="video/mp4">':'');};
export const homeFilmGroups=[
 {after:'pousada',id:'filmes-descanso',eyebrow:'Perto do verde',title:'Um lugar para <em>ficar.</em>',copy:'A varanda, a leitura e os caminhos. Um pouco do tempo que espera por você.',videos:['video-8','video-7','video-9'],theme:'rest'},
 {after:'experiencias',id:'filmes-dia',eyebrow:'O dia, no seu ritmo',title:'Da primeira luz <em>ao pôr do sol.</em>',copy:'Café sem pressa, um banho de piscina e a serra mudando de cor.',videos:['video-1','video-5','video-6'],theme:'day'},
 {after:'bistro',id:'filmes-noite',eyebrow:'Quando a noite chega',title:'O encontro <em>continua.</em>',copy:'À mesa, perto da fogueira ou sob o céu da Serra. Escolha um instante para sentir de perto.',videos:['video-3','video-2','video-4'],theme:'night'},
];
export function homeFilmMarkup(group,films){
 const items=group.videos.map(id=>films.find(v=>v.id===id)).filter(Boolean);
 if(!items.length)return '';
 return `<section class="home-films section home-films--${group.theme}" id="${group.id}" aria-labelledby="${group.id}-title"><div class="film-divider film-divider--top" aria-hidden="true"><svg viewBox="0 0 1440 100" preserveAspectRatio="none"><path d="M0 0H1440V35C1170 90 1050 10 790 48S250 105 0 30Z"/></svg></div><div class="home-films-stage"><div class="home-films-heading"><div><p class="eyebrow">${esc(group.eyebrow)}</p><h2 id="${group.id}-title">${group.title}</h2></div><p>${esc(group.copy)}</p></div><div class="home-films-grid" id="${group.id}-track" role="group" data-scroll-reveal aria-label="Filmes: ${esc(group.eyebrow)}. Os três momentos acompanham a rolagem.">${items.map((v,i)=>`<figure class="home-film" data-film-slot="${i===0?'main':i===1?'next':'previous'}"><div class="home-film-frame"><video data-ambient-film muted loop playsinline disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback" tabindex="-1" preload="none" poster="${esc(v.poster)}" width="1080" height="1920" aria-label="${esc(v.title)}">${filmSources(v)}</video></div></figure>`).join('')}</div><div class="film-story-status" aria-hidden="true"><span>Role para mudar o olhar</span><div class="film-story-dots">${items.map((_,i)=>`<i data-film-dot="${i}" class="${i===0?'is-current':''}"></i>`).join('')}</div><span class="film-story-count">01 / ${String(items.length).padStart(2,'0')}</span></div><div class="home-films-footer"><a class="text-link" href="/galeria#filmes"><span class="film-link-full">Explore todos os filmes ↗</span><span class="film-link-short">Ver filmes ↗</span></a><button class="text-link" data-book><span class="film-link-full">Venha viver a Serra ↗</span><span class="film-link-short">Reservar ↗</span></button></div></div><div class="film-divider film-divider--bottom" aria-hidden="true"><svg viewBox="0 0 1440 100" preserveAspectRatio="none"><path class="divider-contour" d="M0 45C240 98 390 8 650 42S1150 90 1440 24"/><path d="M0 62C250 115 440 20 705 56S1160 98 1440 39V100H0Z"/></svg></div></section>`;
}
if(typeof document!=='undefined'&&(location.pathname==='/'||location.pathname==='/index.html')){
 void fetch('/api/gallery').then(r=>{if(!r.ok)throw Error('GALLERY_UNAVAILABLE');return r.json();}).then(async({videos})=>{
   for(const group of homeFilmGroups){const anchor=document.getElementById(group.after);if(anchor&&!document.getElementById(group.id))anchor.insertAdjacentHTML('afterend',homeFilmMarkup(group,videos));}
   mountFilmStories(document.querySelectorAll('.home-films'));
   const sunsetFilm=videos.find(v=>v.id==='video-6');
   const sunset=document.querySelector('.sunset-section');
   if(sunset&&sunsetFilm){sunset.querySelector('img').insertAdjacentHTML('afterend',`<video class="sunset-video" data-ambient-film muted loop playsinline preload="none" poster="${esc(sunsetFilm.poster)}" aria-hidden="true" tabindex="-1">${filmSources({...sunsetFilm,src:'hero-sunset'})}</video>`);}
   const {mountAmbientFilms}=await import('./ambient-films.mjs');
   mountAmbientFilms(document.querySelectorAll('[data-ambient-film]'));
 }).catch(()=>{});
}
