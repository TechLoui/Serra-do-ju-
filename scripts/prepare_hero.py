"""Prepara somente posters, alinhados ao primeiro quadro do trecho de abertura."""
from pathlib import Path
import subprocess
import imageio_ffmpeg
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'public/assets/hero/natureza-v1.mp4'
OUT=ROOT/'public/assets/hero'
OUT.mkdir(parents=True,exist_ok=True)
FF=imageio_ffmpeg.get_ffmpeg_exe()
# O tone mapping pertence à imagem estática, nunca ao vídeo reproduzido.
tone=''
for name,w,h in [('mobile',1080,1920),('desktop',1920,1080)]:
    vf=tone+f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}'
    subprocess.run([FF,'-hide_banner','-loglevel','error','-y','-ss','0','-i',str(SOURCE),'-vf',vf,'-frames:v','1','-quality','90',str(OUT/f'{name}.webp')],check=True)
