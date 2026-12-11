// Railway's upload limit is below the original media bundle. Restore identical,
// tracked public videos from the pinned source commit during the Docker build.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
const manifest=JSON.parse(await readFile(new URL('./release-videos.json',import.meta.url),'utf8'));
for(const entry of manifest.files){
 if(!/^public\/assets\/(?:gallery|hero)\/[a-z0-9-]+\.mp4$/.test(entry.path)||!Number.isSafeInteger(entry.size)||entry.size<1||!/^[a-f0-9]{64}$/.test(entry.sha256))throw Error('Invalid release media manifest');
 const file=resolve(entry.path);let bytes;
 try{bytes=await readFile(file);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!bytes){
  const response=await fetch('https://raw.githubusercontent.com/TechLoui/Serra-do-ju-/'+manifest.commit+'/'+entry.path,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Error('Release media unavailable: '+entry.path);
  bytes=Buffer.from(await response.arrayBuffer());
 }
 if(bytes.length!==entry.size||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Release media checksum mismatch: '+entry.path);
 await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes);
 console.log('Verified release video: '+entry.path);
}
