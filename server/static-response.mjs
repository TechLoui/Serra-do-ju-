import {createHash} from 'node:crypto';
import {brotliCompress,gzip,constants} from 'node:zlib';
import {promisify} from 'node:util';
const br=promisify(brotliCompress),gz=promisify(gzip);
const variants=new Map();let cachedBytes=0;
export const fileETag=info=>'"'+info.size.toString(16)+'-'+Math.trunc(info.mtimeMs).toString(16)+'"';
export function cachePolicy(pathname,type,production){
  if(/^\/assets\/delivery\/[\w-]+-[a-f0-9]{12}\.(?:mp4|webp)$/.test(pathname)||/^\/assets\/hero\/[a-z]+-v\d+\.mp4$/.test(pathname))return 'public, max-age=31536000, immutable';
  if(production&&type.startsWith('image/'))return 'public, max-age=3600, must-revalidate';
  if(production&&type.startsWith('font/'))return 'public, max-age=604800, must-revalidate';
  return 'no-cache';
}
export function isFresh(req,etag,modified){
  const condition=req.headers['if-none-match'];
  if(condition)return condition.split(',').some(tag=>tag.trim()==='*'||tag.trim().replace(/^W\//,'')===etag);
  const since=Date.parse(req.headers['if-modified-since']);
  return !!modified&&Number.isFinite(since)&&Math.floor(modified.getTime()/1000)<=Math.floor(since/1000);
}
function encoding(header=''){
  const accepted=new Map(header.split(',').map(part=>{const [name,...params]=part.trim().split(';');const q=params.find(p=>p.trim().startsWith('q='));return[name.trim(),q?Number(q.trim().slice(2)):1];}));
  const quality=name=>accepted.has(name)?accepted.get(name):accepted.get('*')||0;
  if(quality('br')>0&&quality('br')>=quality('gzip'))return 'br';
  return quality('gzip')>0?'gzip':null;
}
export async function sendStatic(req,res,content,type,headers,extra={}){
  const compressible=/^(text\/|application\/(?:javascript|json)|image\/svg\+xml)/.test(type),selected=compressible&&content.length>=1024?encoding(req.headers['accept-encoding']):null;
  const digest=createHash('sha256').update(content).digest('base64url'),etag='"'+digest+(selected?'-'+selected:'')+'"';
  const responseHeaders={...headers,'Content-Type':type,'Cache-Control':'no-cache',ETag:etag,...(compressible?{Vary:'Accept-Encoding'}:{}),...extra,...(selected?{'Content-Encoding':selected}:{})};
  if(isFresh(req,etag)){res.writeHead(304,responseHeaders);res.end();return;}
  let body=content;
  if(selected){
    const key=digest+'-'+selected;
    body=variants.get(key);
    if(!body){
      body=selected==='br'?await br(content,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}):await gz(content,{level:6});
      if(body.length<=1048576){while(variants.size&&(cachedBytes+body.length>8388608||variants.size>=64)){const first=variants.keys().next().value;cachedBytes-=variants.get(first).length;variants.delete(first);}variants.set(key,body);cachedBytes+=body.length;}
    }
  }
  res.writeHead(200,{...responseHeaders,'Content-Length':body.length});res.end(req.method==='HEAD'?undefined:body);
}
