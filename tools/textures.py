"""재질 사진(모두 CC0)을 받아 512px webp로 만든다. 밝기의 평균을 가운데로 맞춰, 색은 src/materials.json이 정하고 사진은 결만 준다.
필요: numpy, pillow
"""
import io, os, urllib.request, zipfile
import numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'tex')
PH = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_diff_1k.jpg'
SRC = {'plaster': ('white_plaster_02', .5), 'oak': ('oak_veneer_01', 1), 'concrete': ('concrete_wall_008', .8), 'grass': ('leafy_grass', .75),
       'paving': ('granite_tile_03', .7), 'slab': ('granite_tile', .7), 'brick': ('brick_wall_13', 1.3), 'asphalt': ('clean_asphalt', 1.3), 'tile': ('long_white_tiles', .8)}
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=60).read()
def save(name, im, k, gray):
    a = np.asarray(im.convert('RGB').resize((512, 512), Image.LANCZOS), dtype=np.float32) / 255
    if gray: a = np.repeat(a.mean(2, keepdims=True), 3, 2)
    a = 1 + (a / a.mean((0, 1)) - 1) * k
    Image.fromarray((np.clip(a * .5, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=72)
os.makedirs(OUT, exist_ok=True)
for name, (pid, k) in SRC.items():
    save(name, Image.open(io.BytesIO(get(PH.format(pid)))), k, name not in ('oak', 'grass'))
z = zipfile.ZipFile(io.BytesIO(get('https://ambientcg.com/get?file=Terrazzo012_1K-JPG.zip')))
save('terrazzo', Image.open(z.open('Terrazzo012_1K-JPG_Color.jpg')), .75, False)
