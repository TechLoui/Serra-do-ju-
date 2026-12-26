import { escapeHTML } from '../public/domain.mjs';
import {SITE_ORIGIN,PUBLIC_PAGES,PUBLIC_PAGE_IMAGES,seoStructuredData} from '../public/seo-data.mjs';
export {SITE_ORIGIN,PUBLIC_PAGES};
export const PUBLIC_ROBOTS='index, follow, max-image-preview:large';
export function publicPage(pathname){return PUBLIC_PAGES[pathname==='/index.html'?'/':pathname];}
export function publicImage(pathname){return /^\/assets\/[^?]+\.(?:avif|webp|png|jpe?g|gif|svg)$/i.test(pathname);}
export function officialHost(host){return ['www.serradojua.com.br','serradojua.com.br'].includes(String(host||'').split(':')[0].toLowerCase());}

export function sitemapXml(){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+Object.keys(PUBLIC_PAGES).map(path=>`\n  <url>\n    <loc>${SITE_ORIGIN+path}</loc>${(PUBLIC_PAGE_IMAGES[path]||[]).map(image=>`\n    <image:image><image:loc>${SITE_ORIGIN}/assets/${image}.webp</image:loc></image:image>`).join('')}\n  </url>`).join('')+'\n</urlset>\n';}
// As páginas privadas já respondem com noindex. Permitir o rastreamento delas
// deixa o buscador ler essa instrução; APIs continuam fora do rastreamento.
export const robotsTxt=()=>`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');

export function seoDocument(pathname,html){
 const normalized=pathname==='/index.html'?'/':pathname,page=publicPage(normalized);
 if(!page)return html;
 const url=SITE_ORIGIN+normalized,esc=escapeHTML;
 const schema=seoStructuredData(normalized);
 const head=`<title>${esc(page.title)}</title>\n<meta name="description" content="${esc(page.description)}">\n<meta name="robots" content="${PUBLIC_ROBOTS}">\n<link rel="canonical" href="${url}">\n<meta property="og:type" content="website">\n<meta property="og:locale" content="pt_BR">\n<meta property="og:site_name" content="Serra do Juá">\n<meta property="og:title" content="${esc(page.title)}">\n<meta property="og:description" content="${esc(page.description)}">\n<meta property="og:url" content="${url}">\n<meta property="og:image" content="${SITE_ORIGIN}/assets/${page.image}.webp">\n<meta property="og:image:alt" content="${esc(page.name)} — Serra do Juá em Pirenópolis">\n<meta name="twitter:card" content="summary_large_image">\n<script type="application/ld+json">${json(schema)}</script>\n`;
 return html.replace(/<title>[\s\S]*?<\/title>/gi,'').replace(/<meta\b(?=[^>]*(?:name=["'](?:description|robots|twitter:card)["']|property=["']og:[^"']*["']))[^>]*>/gi,'').replace(/<link\b(?=[^>]*rel=["']canonical["'])[^>]*>/gi,'').replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,'').replace(/<\/head>/i,head+'</head>');
}
