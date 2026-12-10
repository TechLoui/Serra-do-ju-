"""Prepara somente posters. A hero reproduz os vídeos originais, sem montagem recodificada."""
from pathlib import Path
import subprocess
import imageio_ffmpeg
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT.parents[1]/'reference/photos/Material Kelly Vídeos/Piscina por do sol.mov'
OUT=ROOT/'public/assets/hero'
OUT.mkdir(parents=True,exist_ok=True)
FF=imageio_ffmpeg.get_ffmpeg_exe()
# O tone mapping pertence à imagem estática, nunca ao vídeo reproduzido.
tone='zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,'
for name,w,h in [('mobile',1080,1920),('desktop',1920,1080)]:
    vf=tone+f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}'
    subprocess.run([FF,'-hide_banner','-loglevel','error','-y','-ss','9','-i',str(SOURCE),'-vf',vf,'-frames:v','1','-quality','90',str(OUT/f'{name}.webp')],check=True)
