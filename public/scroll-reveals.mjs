// Animações reversíveis, incluindo conteúdo publicado/carregado depois da abertura.
if('IntersectionObserver' in window){
 const root=document.querySelector('#public-site'),known=new WeakSet();
 const selector='.reveal,[data-scroll-reveal],#conteudo .section-head,#conteudo .faq-list details,.home-films-heading,.home-film,.home-films-footer,#page-content .page-hero>*,#page-content .page-story>*,#page-content .page-three>*,#page-content .page-intro,#page-content .page-feature>*,#page-content .story-grid>*,#page-content .category-card,#page-content .feature-card,#page-content .photo-tile,#page-content .films-grid figure,#page-content .page-reservation>div,#page-content .stay-info>*,#page-content .section>h2,#page-content .section>p';
 const observer=new IntersectionObserver(entries=>{for(const entry of entries){const el=entry.target;el.style.setProperty('--reveal-offset',entry.boundingClientRect.bottom<0?'-28px':'28px');el.classList.toggle('visible',entry.isIntersecting);}}, {threshold:0,rootMargin:'-4% 0px -4% 0px'});
 const register=()=>{for(const el of document.querySelectorAll(selector)){if(known.has(el)||!el.closest('#conteudo'))continue;known.add(el);el.classList.add('reveal');observer.observe(el);}};
 register();document.body.classList.add('motion-ready');
 if(root)new MutationObserver(records=>{for(const record of records){for(const node of record.removedNodes)if(node.nodeType===1){if(known.has(node))observer.unobserve(node);for(const child of node.querySelectorAll('.reveal'))observer.unobserve(child);}}register();}).observe(root,{childList:true,subtree:true});
}
