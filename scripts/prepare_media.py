"""Prepara o acervo local autorizado. Não distribui os arquivos originais."""
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw
import hashlib, json, re, subprocess, os
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parents[1] / 'reference' / 'photos'
OUT = ROOT / 'public' / 'assets' / 'gallery'
OUT.mkdir(parents=True, exist_ok=True)
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass
categories = {'piscina':'Piscina e horizonte','acomodacoes':'Acomodações','natureza':'Natureza e descanso','bistro':'Forno & Serra','cafe':'Café da manhã'}
kelly_keep = ['0059','0157','0175','0348','0366','0430','0552','1117','1118','4687','4688','4690','4694','4695','4696','4697','4698','4700','4701','4704','4706','4707','4708','4715','4718','4719','4721','4722','8189','8201','8202','8228','8230','8233','8235']
kelly_rooms = ['0552','1117','1118','4687','4688','4694','4697','4698','4700','4701','4708','4718','4719','4722','8189']
seen, manifest, report = set(), [], []
for p in sorted(SOURCE.rglob('*')):
    if p.suffix.lower() not in ['.jpg','.jpeg','.heic']: continue
    kelly = 'Kelly' in str(p.parent)
    if kelly and not any(n in p.name for n in kelly_keep):
        report.append({'file':p.name,'reason':'curadoria: repetição ou baixa exposição'}); continue
    try:
        im=ImageOps.exif_transpose(Image.open(p)).convert('RGB')
        digest=hashlib.sha256(im.resize((64,64)).tobytes()).hexdigest()
        if digest in seen:
            report.append({'file':p.name,'reason':'duplicata visual exata'}); continue
        seen.add(digest)
        if kelly:
            category = 'acomodacoes' if any(n in p.name for n in kelly_rooms) else 'cafe' if '4696' in p.name else 'natureza' if any(n in p.name for n in ['0348','0430','0366']) else 'piscina'
        else:
            n=int(re.search(r'Foto-(\d+)',p.name).group(1))
            category='cafe' if n<=24 else 'bistro' if n<49 or n>=243 else 'piscina' if 165<=n<=188 else 'natureza' if n in [159,191,194,200,201,202] else 'acomodacoes'
            if n in [25,45,230]:
                report.append({'file':p.name,'reason':'curadoria: enquadramento ou exposição'}); continue
        itemid=f'foto-{len(manifest)+1:03d}'
        large=im.copy();large.thumbnail((1600,1600));large.save(OUT/f'{itemid}.webp',quality=82,method=6)
        thumb=im.copy();thumb.thumbnail((540,540));thumb.save(OUT/f'{itemid}-thumb.webp',quality=76,method=6)
        manifest.append({'id':itemid,'category':category,'src':f'/assets/gallery/{itemid}.webp','thumb':f'/assets/gallery/{itemid}-thumb.webp','width':large.width,'height':large.height,'alt':f'{categories[category]} na Serra do Juá · imagem {len(manifest)+1}'})
    except Exception as e:
        report.append({'file':p.name,'reason':type(e).__name__})
(ROOT/'public/gallery.json').write_text(json.dumps({'categories':categories,'photos':manifest},ensure_ascii=False),encoding='utf-8')
(ROOT/'docs/media-curation.json').write_text(json.dumps({'included':len(manifest),'excluded':report},ensure_ascii=False,indent=2),encoding='utf-8')
# Vídeos preservam os fluxos originais; somente o contêiner muda.
subprocess.run(['node', str(ROOT/'scripts/prepare-videos.mjs')], check=True, env={**os.environ, 'FFMPEG_PATH': ffmpeg})
videos=json.loads((ROOT/'public/videos.json').read_text(encoding='utf-8'))
sheet=Image.new('RGB',(len(videos)*180,350),'#eee')
for i,v in enumerate(videos):
    im=Image.open(ROOT/'public'/v['poster'].lstrip('/')); im.thumbnail((174,310));sheet.paste(im,(i*180,0));ImageDraw.Draw(sheet).text((i*180,315),v['title'],fill='black')
sheet.save(ROOT/'docs/video-contact.jpg')
print(json.dumps({'photos':len(manifest),'videos':len(videos),'excluded':len(report)}))
