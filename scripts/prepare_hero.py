"""Monta o filme da hero com cenas reais, sem áudio, em dois enquadramentos."""
from pathlib import Path
import subprocess
import imageio_ffmpeg

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT.parents[1]/'reference/photos/Material Kelly Vídeos'
OUT=ROOT/'public/assets/hero'
TEMP=ROOT/'tmp/hero'
OUT.mkdir(parents=True,exist_ok=True)
TEMP.mkdir(parents=True,exist_ok=True)
FF=imageio_ffmpeg.get_ffmpeg_exe()
SCENES=[('Piscina por do sol.mov',8,True),('Piscina banho .mov',7,True),('Cafe da Manha.mov',8,False),('Note piscina.mov',10,True)]
def run(args):
    subprocess.run([FF,'-hide_banner','-loglevel','error','-y',*args],check=True)
for name,w,h in [('mobile',540,960),('desktop',1280,720)]:
    clips=[]
    for i,(file,start,hdr) in enumerate(SCENES):
        clip=TEMP/f'{name}-{i}.mp4'
        tone='zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' if hdr else ''
        vf=tone+f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,fps=24,format=yuv420p'
        run(['-ss',str(start),'-i',str(SOURCE/file),'-t','6','-vf',vf,'-an','-c:v','libx264','-preset','fast','-crf','20','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(clip)])
        clips.append(clip)
    inputs=[]
    for clip in clips:inputs+=['-i',str(clip)]
    chain='[0:v][1:v]xfade=transition=fade:duration=0.6:offset=5.4[v1];[v1][2:v]xfade=transition=fade:duration=0.6:offset=10.8[v2];[v2][3:v]xfade=transition=fade:duration=0.6:offset=16.2,format=yuv420p[v]'
    run([*inputs,'-filter_complex_threads','1','-filter_complex',chain,'-map','[v]','-an','-c:v','libx264','-preset','fast','-crf','26','-movflags','+faststart','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(OUT/f'{name}.mp4')])
    run(['-ss','1','-i',str(OUT/f'{name}.mp4'),'-frames:v','1','-quality','85',str(OUT/f'{name}.webp')])
    print(name,(OUT/f'{name}.mp4').stat().st_size,flush=True)
