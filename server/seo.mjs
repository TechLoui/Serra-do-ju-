import { escapeHTML } from '../public/domain.mjs';

export const SITE_ORIGIN='https://www.serradojua.com.br';
export const PUBLIC_PAGES={
 '/':{title:'Pousada Serra do Juá em Pirenópolis | Site oficial e reservas',description:'Hospede-se na Serra do Juá, em Pirenópolis: café da manhã servido à mesa, piscina com vista para a serra, acomodações e Forno & Serra Bistrô. Consulte datas e reserve no site oficial.'},
 '/a-pousada':{title:'Conheça a Pousada Serra do Juá | Pirenópolis, Goiás',description:'Conheça a Serra do Juá, pousada em Pirenópolis com natureza, vista para a serra, café da manhã servido à mesa e acolhimento de um projeto de família.'},
 '/acomodacoes':{title:'Quartos e acomodações em Pirenópolis | Serra do Juá',description:'Conheça as acomodações da Serra do Juá em Pirenópolis: quartos com varanda, vista para a serra ou sacada para a mata. Consulte fotos, disponibilidade e tarifas.'},
 '/experiencias':{title:'Piscina, natureza e experiências em Pirenópolis | Serra do Juá',description:'Viva dias de descanso na Serra do Juá: café da manhã, piscina, redes, natureza e massagens mediante agendamento. Planeje sua estadia em Pirenópolis.'},
 '/bistro':{title:'Forno & Serra Bistrô em Pirenópolis | Serra do Juá',description:'Conheça o Forno & Serra, bistrô da Pousada Serra do Juá em Pirenópolis. Sabores, encontros à mesa e gastronomia para acompanhar sua estadia.'},
 '/galeria':{title:'Fotos e vídeos da Pousada Serra do Juá | Pirenópolis',description:'Explore fotos e vídeos da Serra do Juá: quartos, varandas, piscina, café da manhã e paisagens em Pirenópolis. Escolha suas datas e reserve no site oficial.'},
 '/politicas':{title:'Informações e políticas da hospedagem | Serra do Juá',description:'Confira as informações da hospedagem na Serra do Juá, em Pirenópolis: café da manhã, chegada, acessibilidade, pets e condições para planejar sua estadia.'},
};
export const PUBLIC_ROBOTS='index, follow, max-image-preview:large';
export function publicPage(pathname){return PUBLIC_PAGES[pathname==='/index.html'?'/':pathname];}
export function publicImage(pathname){return /^\/assets\/[^?]+\.(?:avif|webp|png|jpe?g|gif|svg)$/i.test(pathname);}
export function officialHost(host){return ['www.serradojua.com.br','serradojua.com.br'].includes(String(host||'').split(':')[0].toLowerCase());}

export function sitemapXml(){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+Object.keys(PUBLIC_PAGES).map(path=>`\n  <url><loc>${SITE_ORIGIN+path}</loc></url>`).join('')+'\n</urlset>\n';}
export const robotsTxt=()=>`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /reserva\nDisallow: /atualizar-nascimento\nDisallow: /api/\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');

export function seoDocument(pathname,html){
 const normalized=pathname==='/index.html'?'/':pathname,page=publicPage(normalized);
 if(!page)return html;
 const url=SITE_ORIGIN+normalized,esc=escapeHTML;
 const hotel={'@context':'https://schema.org','@type':'LodgingBusiness','@id':SITE_ORIGIN+'/#pousada',name:'Serra do Juá',alternateName:'Serra do Juá Pousada de Campo',url:SITE_ORIGIN+'/',description:PUBLIC_PAGES['/'].description,telephone:'+55-62-99171-6468',email:'reservas@serradojua.com.br',image:[SITE_ORIGIN+'/assets/view.webp',SITE_ORIGIN+'/assets/pool.webp'],logo:SITE_ORIGIN+'/assets/logo.png',address:{'@type':'PostalAddress',streetAddress:'Rua Nossa Senhora Santana, Quadra 6, Lote 8, Mata do Sobrado',addressLocality:'Pirenópolis',addressRegion:'GO',postalCode:'72986-225',addressCountry:'BR'},sameAs:['https://www.instagram.com/serradojua/']};
 const schema=normalized==='/'?hotel:{'@context':'https://schema.org','@type':normalized==='/galeria'?'CollectionPage':'WebPage','@id':url+'#pagina',url,name:page.title,description:page.description,about:{'@id':SITE_ORIGIN+'/#pousada'},isPartOf:{'@type':'WebSite','@id':SITE_ORIGIN+'/#site',url:SITE_ORIGIN+'/',name:'Serra do Juá'}};
 const head=`<title>${esc(page.title)}</title>\n<meta name="description" content="${esc(page.description)}">\n<meta name="robots" content="${PUBLIC_ROBOTS}">\n<link rel="canonical" href="${url}">\n<meta property="og:type" content="website">\n<meta property="og:locale" content="pt_BR">\n<meta property="og:site_name" content="Serra do Juá">\n<meta property="og:title" content="${esc(page.title)}">\n<meta property="og:description" content="${esc(page.description)}">\n<meta property="og:url" content="${url}">\n<meta property="og:image" content="${SITE_ORIGIN}/assets/view.webp">\n<meta name="twitter:card" content="summary_large_image">\n<script type="application/ld+json">${json(schema)}</script>\n`;
 return html.replace(/<title>[\s\S]*?<\/title>/gi,'').replace(/<meta\b(?=[^>]*(?:name=["'](?:description|robots|twitter:card)["']|property=["']og:[^"']*["']))[^>]*>/gi,'').replace(/<link\b(?=[^>]*rel=["']canonical["'])[^>]*>/gi,'').replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,'').replace(/<\/head>/i,head+'</head>');
}
