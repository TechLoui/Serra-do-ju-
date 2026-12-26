import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import {stat} from 'node:fs/promises';
import {createApp} from '../server/app.mjs';
import {PUBLIC_PAGES,SITE_ORIGIN,seoDocument,sitemapXml,robotsTxt} from '../server/seo.mjs';
import {PUBLIC_PAGE_IMAGES,seoStructuredData} from '../public/seo-data.mjs';

test('Metadados são específicos por página e usam URL canônica sem parâmetros',()=>{
 const source='<html><head><title>Anterior</title><meta name="description" content="Anterior"><meta property="og:title" content="Anterior"></head><body>Conteúdo</body></html>';
 const descriptions=[];
 for(const [path,page]of Object.entries(PUBLIC_PAGES)){
  const html=seoDocument(path,source);assert.match(html,/Conteúdo/);
  assert.equal((html.match(/<title>/g)||[]).length,1);assert.equal((html.match(/name="description"/g)||[]).length,1);
  assert.ok(html.includes(`href="${SITE_ORIGIN+path}"`));assert.ok(html.includes(page.title));descriptions.push(page.description);
  const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.ok(data['@graph'].some(node=>node['@type']==='LodgingBusiness'));
  for(const node of data['@graph']){assert.equal(node.aggregateRating,undefined);assert.equal(node.priceRange,undefined);}
  const webPage=data['@graph'].find(node=>['WebPage','CollectionPage'].includes(node['@type']));assert.equal(webPage.url,SITE_ORIGIN+path);
  const crumb=data['@graph'].find(node=>node['@type']==='BreadcrumbList');
  if(path!=='/'){assert.equal(crumb.itemListElement.at(-1).item,SITE_ORIGIN+path);assert.equal(webPage.breadcrumb['@id'],crumb['@id']);}
  else assert.equal(crumb,undefined);
  const repeated=seoDocument(path,html);assert.equal((repeated.match(/rel="canonical"/g)||[]).length,1);assert.equal((repeated.match(/application\/ld\+json/g)||[]).length,1);
 }
 assert.equal(new Set(descriptions).size,Object.keys(PUBLIC_PAGES).length);assert.equal(seoDocument('/admin',source),source);
});

test('Sitemap contém conteúdo público e robots preserva caminhos privados',()=>{
 const xml=sitemapXml();for(const path of Object.keys(PUBLIC_PAGES))assert.ok(xml.includes('<loc>'+SITE_ORIGIN+path+'</loc>'));
 assert.doesNotMatch(xml,/\/reserva|\/admin|railway|localhost/);assert.match(robotsTxt(),/Disallow: \/api\//);
 assert.match(robotsTxt(),/Sitemap: https:\/\/www\.serradojua\.com\.br\/sitemap.xml/);
 assert.equal(seoStructuredData('/reserva'),null);
});

test('Imagens do sitemap existem e dados estruturados referenciam a mesma pousada',async()=>{
 const xml=sitemapXml();assert.match(xml,/xmlns:image=/);assert.equal((xml.match(/<loc>/g)||[]).length,7);
 for(const images of Object.values(PUBLIC_PAGE_IMAGES))for(const image of images){const file=await stat(new URL('../public/assets/'+image+'.webp',import.meta.url));assert.ok(file.isFile());assert.ok(xml.includes(SITE_ORIGIN+'/assets/'+image+'.webp'));}
 const entityIds=Object.keys(PUBLIC_PAGES).map(path=>seoStructuredData(path)['@graph'].find(n=>n['@type']==='LodgingBusiness')['@id']);
 assert.equal(new Set(entityIds).size,1);
});

test('Domínio oficial permite indexação e painel e Railway continuam bloqueados',async()=>{
 const app=await createApp({services:null,env:{NODE_ENV:'test'}});app.listen(0,'127.0.0.1');await once(app,'listening');
 const url='http://127.0.0.1:'+app.address().port;
 const request=(path,host='www.serradojua.com.br')=>new Promise((resolve,reject)=>{http.get(url+path,{headers:{Host:host}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,robots:res.headers['x-robots-tag'],body:Buffer.concat(chunks).toString('utf8')}));}).on('error',reject);});
 try{
  for(const path of ['/','/acomodacoes','/robots.txt','/sitemap.xml','/assets/view.webp']){const response=await request(path);assert.equal(response.status,200);assert.match(response.robots,/^index, follow/,path);}
  for(const path of ['/admin','/reserva','/atualizar-nascimento','/api/config']){const response=await request(path);assert.match(response.robots,/noindex/,path);}
  const preview=await request('/','serra-do-ju-production.up.railway.app');assert.match(preview.robots,/noindex/);
  assert.equal(await(await fetch(url+'/robots.txt')).text(),'User-agent: *\nDisallow: /\n');
  const internal=await(await fetch(url+'/acomodacoes',{headers:{Host:'www.serradojua.com.br'}})).text();assert.ok(internal.includes(PUBLIC_PAGES['/acomodacoes'].description));
 }finally{app.closeAllConnections();await new Promise(resolve=>app.close(resolve));}
});
