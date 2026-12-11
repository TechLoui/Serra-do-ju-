// Originais HEVC primeiro; cópia H264 em resolução integral somente para compatibilidade.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,rename,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile),ff=process.env.FFMPEG_PATH||'ffmpeg';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=path.join(root,'public/assets/delivery');
await mkdir(dir,{recursive:true});
const digest=async file=>{const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');};
const metadata=async file=>{const {stderr}=await run(ff,['-hide_banner','-loglevel','info','-threads','2','-i',file,'-t','0','-f','null','-'],{windowsHide:true,maxBuffer:131072});const m=/Duration: (\d+):(\d+):([\d.]+)/.exec(stderr);if(!m)throw Error('Duração ausente');return{duration:+m[1]*3600 + +m[2]*60 + +m[3],hdr:/arib-std-b67|smpte2084/.test(stderr)};};
const profiles={desktop:{width:1080,fps:30,crf:14}};
const recipe='original-first-fullhd-compatible-v2';
const specs=[{key:'hero-pool',id:6,start:14,seconds:10},{key:'hero-sunset',id:6,start:24},...Array.from({length:9},(_,i)=>({key:`/assets/gallery/filme-${i+1}-original.mp4`,id:i+1}))];
let previous={};try{previous=JSON.parse(await readFile(path.join(root,'public/video-delivery.json'),'utf8'));}catch{}
const sources=new Map(),data={};
for(const spec of specs){
  const original=`/assets/gallery/filme-${spec.id}-original.mp4`,input=path.join(root,'public',original);
  let source=sources.get(input);if(!source){source={...await metadata(input),sha256:await digest(input),bytes:(await stat(input)).size};sources.set(input,source);}
  const item={original,sourceBytes:source.bytes,sourceSha256:source.sha256,start:spec.start||0,duration:spec.seconds||source.duration-(spec.start||0),recipe,profiles:{}};
  const slug=spec.key.startsWith('/')?`filme-${spec.id}`:spec.key;
  if(spec.key.startsWith('/'))item.native={src:original,sha256:source.sha256,bytes:source.bytes,width:1080,height:1920,fps:30,codec:'hevc'};
  else{
    const temp=path.join(dir,slug+'-original.tmp.mp4');
    await run(ff,['-hide_banner','-loglevel','error','-nostdin','-y',...(spec.start?['-ss',String(spec.start)]:[]),'-i',input,...(spec.seconds?['-t',String(spec.seconds)]:[]),'-map','0:v:0','-an','-c:v','copy','-tag:v','hvc1','-movflags','+faststart',temp],{windowsHide:true,maxBuffer:131072});
    const sha256=await digest(temp),filename=slug+'-original-'+sha256.slice(0,12)+'.mp4',target=path.join(dir,filename);await rename(temp,target);
    item.native={src:'/assets/delivery/'+filename,sha256,bytes:(await stat(target)).size,width:1080,height:1920,fps:30,codec:'hevc'};
  }
  for(const[name,p]of Object.entries(profiles)){
    const old=previous[spec.key],cached=old?.profiles?.[name];
    if(old?.sourceSha256===source.sha256&&old.recipe===recipe&&old.start===item.start&&old.duration===item.duration&&cached){
      const file=path.join(root,'public',cached.src);
      if(await digest(file).then(h=>h===cached.sha256,()=>false)){item.profiles[name]=cached;console.log('Reutilizado: '+spec.key+' '+name);continue;}
    }
    const slug=spec.key.startsWith('/')?`filme-${spec.id}`:spec.key,temp=path.join(dir,`${slug}-${p.width}.tmp.mp4`);
    const scale=source.hdr?`zscale=w=${p.width}:h=-2:filter=lanczos:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`:`scale=${p.width}:-2:flags=lanczos,format=yuv420p`;
    console.log('Otimizando: '+spec.key+' '+name);
    await run(ff,['-hide_banner','-loglevel','error','-nostdin','-y','-threads','2',...(spec.start?['-ss',String(spec.start)]:[]),'-i',input,...(spec.seconds?['-t',String(spec.seconds)]:[]),'-map','0:v:0','-an','-map_metadata','-1','-filter_threads','2','-vf',scale+`,fps=${p.fps}`,'-c:v','libx264','-preset','veryfast','-crf',String(p.crf),'-threads','2','-g',String(p.fps*2),'-keyint_min',String(p.fps*2),'-sc_threshold','0','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-movflags','+faststart',temp],{windowsHide:true,maxBuffer:131072});
    const sha256=await digest(temp),nameOnDisk=`${slug}-${p.width}-${sha256.slice(0,12)}.mp4`,target=path.join(dir,nameOnDisk);
    await rename(temp,target);
    item.profiles[name]={src:'/assets/delivery/'+nameOnDisk,sha256,bytes:(await stat(target)).size,width:p.width,height:Math.round(p.width*16/9),fps:p.fps};
    console.log('Pronto: '+nameOnDisk+' · '+(item.profiles[name].bytes/1e6).toFixed(2)+' MB');
  }
  item.profiles.compact=item.profiles.desktop;
  data[spec.key]=item;
}
const posters={};
for(const name of ['desktop','compact']){
  const temp=path.join(dir,'hero-pool-poster-'+name+'.tmp.webp'),size=name==='desktop'?'1440:810':'540:960';
  await run(ff,['-hide_banner','-loglevel','error','-nostdin','-y','-i',path.join(root,'public',data['hero-pool'].profiles[name].src),'-vf','scale='+size+':force_original_aspect_ratio=increase,crop='+size,'-frames:v','1','-quality','85',temp],{windowsHide:true});
  const hash=await digest(temp),filename='hero-pool-poster-'+name+'-'+hash.slice(0,12)+'.webp';await rename(temp,path.join(dir,filename));
  posters[name]={src:'/assets/delivery/'+filename,bytes:(await stat(path.join(dir,filename))).size,sha256:hash};
}
data['hero-pool'].posters=posters;
await writeFile(path.join(root,'public/video-delivery.json'),JSON.stringify(data,null,2)+'\n');
await writeFile(path.join(root,'public/video-delivery-data.mjs'),'// Gerado por scripts/optimize-site-videos.mjs. Originais preservados.\nexport const deliveredVideos = '+JSON.stringify(data,null,2)+';\n');
console.log('Versões de exibição e manifesto concluídos.');
