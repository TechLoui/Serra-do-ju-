import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,open,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {deliveredVideos} from '../public/video-delivery-data.mjs';
import {deliveredVideo} from '../public/video-delivery.mjs';
import {homeFilmGroups,homeFilmMarkup} from '../public/home-films.mjs';
import {cachePolicy,isFresh} from '../server/static-response.mjs';

test('Originais têm prioridade e compatibilidade preserva a resolução integral com início progressivo',async()=>{
  let originals=0,desktop=0,compact=0;
  for(const[key,item]of Object.entries(deliveredVideos)){
    const original=await readFile(new URL('../public'+item.original,import.meta.url));assert.equal(createHash('sha256').update(original).digest('hex'),item.sourceSha256);
    if(key.startsWith('/'))originals+=original.length;
    for(const[name,profile]of Object.entries(item.profiles)){
      const file=new URL('../public'+profile.src,import.meta.url),bytes=await readFile(file);assert.equal(bytes.length,profile.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),profile.sha256);assert.ok(profile.src.includes(profile.sha256.slice(0,12)));
      const header=bytes.subarray(0,65536);assert.ok(header.indexOf('moov')>0&&header.indexOf('moov')<header.indexOf('mdat'));assert.ok(header.includes(Buffer.from('avc1')));assert.ok(!header.includes(Buffer.from('mp4a')));
      if(key.startsWith('/')){if(name==='desktop')desktop+=bytes.length;else compact+=bytes.length;}
    }
  }
  assert.ok(originals>0);for(const item of Object.values(deliveredVideos)){assert.equal(item.native.width,1080);assert.equal(item.native.height,1920);assert.equal(item.profiles.desktop.width,1080);assert.deepEqual(item.profiles.compact,item.profiles.desktop);assert.equal(deliveredVideo(item.original),item.original);}
  assert.ok(deliveredVideo('hero-pool').includes('-original-'));assert.equal(deliveredVideo('hero-pool',{compact:true}),deliveredVideo('hero-pool'));assert.notEqual(deliveredVideo('hero-pool',{compatible:true}),deliveredVideo('hero-pool'));
  assert.equal(deliveredVideos['hero-pool'].start,14);assert.equal(deliveredVideos['hero-sunset'].start,24);
  assert.equal(deliveredVideo('/uploaded/video.mp4'),'/uploaded/video.mp4');
});

test('Dobras oferecem original HEVC e alternativa Full HD, sem download antecipado ou botões de pausar',()=>{
  for(const group of homeFilmGroups){const html=homeFilmMarkup(group,group.videos.map(id=>({id,src:'/assets/gallery/filme-'+id.slice(6)+'-original.mp4',poster:'/poster.webp',title:id})));assert.equal((html.match(/<video\b/g)||[]).length,3);assert.ok(html.includes('/assets/gallery/'));assert.ok(html.includes('/assets/delivery/'));assert.ok(html.includes('hvc1'));assert.ok(!html.includes('data-film-toggle'));assert.ok(html.includes('preload="none"'));}
});

test('Cache exige nome versionado para imutabilidade e reconhece validadores fracos sem expor APIs',()=>{
  assert.match(cachePolicy(deliveredVideo('hero-pool'),'video/mp4',true),/immutable/);
  assert.equal(cachePolicy('/app.mjs','text/javascript',true),'no-cache');assert.equal(cachePolicy('/assets/logo.png','image/png',false),'no-cache');
  assert.ok(isFresh({headers:{'if-none-match':'W/"abc"'}},'"abc"'));assert.ok(!isFresh({headers:{'if-none-match':'"def"'}},'"abc"'));
});
