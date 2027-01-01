"""재질 사진(모두 CC0)을 받아 웹용으로 만든다. 필요: numpy, pillow
  public/tex/이름.webp      색의 결. 평균으로 나눈 값이라 실제 색은 src/materials.json이 정한다. 저장한 값 = sqrt(밝기 비 / 4)
  public/tex/이름-n.webp    요철의 기울기(R, G)와 거칠기(B)
  public/tex/lite/이름.webp  가벼운 화질에서 쓰는 512px 색
"""
import io, os, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex')
PH = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_{1}_1k.jpg'
CG = 'https://ambientcg.com/get?file={0}_1K-JPG.zip'
# 이름: (자료, 색을 살리는 정도, 대비)
SRC = {'plaster': ('painted_plaster_wall', .2, .5), 'oak': ('oak_veneer_01', 1, 1), 'concrete': ('concrete_wall_008', .4, .9), 'grass': ('leafy_grass', 1, .9),
       'paving': ('granite_tile_03', .5, .8), 'slab': ('granite_tile', .3, .8), 'brick': ('red_brick', 1, 1), 'asphalt': ('clean_asphalt', .3, 1.2), 'tile': ('long_white_tiles', .5, 1),
       'cloth': ('dirty_carpet', 0, .7), 'terrazzo': ('Terrazzo012', .8, .62), 'bark': ('bark_brown_02', 1, 1)}
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=90).read()
def fetch(pid):
    if pid[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(get(CG.format(pid))))
        return [Image.open(z.open(f'{pid}_1K-JPG_{k}.jpg')) for k in ('Color', 'NormalGL', 'Roughness')]
    out = []
    for names in (('diff', 'diffuse', 'col', 'col_1'), ('nor_gl',), ('rough',)):
        for n in names:
            try: out.append(Image.open(io.BytesIO(get(PH.format(pid, n))))); break
            except urllib.error.HTTPError: pass
        else: raise SystemExit(f'{pid} {names} 없음')
    return out
def lin(im): a = np.asarray(im.convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255; return np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def one(item):
    name, (pid, sat, con) = item
    d, n, r = fetch(pid)
    a = lin(d); g = a.mean(2, keepdims=True); a = g + (a / a.mean((0, 1)) * g.mean() - g) * sat
    a = np.maximum(a / a.mean((0, 1)), 1e-3) ** con; a /= a.mean((0, 1))
    c = Image.fromarray((np.clip(np.sqrt(a / 4), 0, 1) * 255 + .5).astype(np.uint8))
    c.save(f'{OUT}/{name}.webp', quality=80, method=6)
    c.resize((512, 512), Image.LANCZOS).save(f'{OUT}/lite/{name}.webp', quality=72, method=6)
    nn = np.asarray(n.convert('RGB').resize((1024, 1024), Image.LANCZOS)); rr = np.asarray(r.convert('L').resize((1024, 1024), Image.LANCZOS))
    Image.fromarray(np.dstack([nn[..., 0], nn[..., 1], rr])).save(f'{OUT}/{name}-n.webp', quality=84, method=6)
    return name, pid, 'rough', round(float(rr.mean()) / 255, 2), [os.path.getsize(f'{OUT}/{p}') // 1024 for p in (f'{name}.webp', f'{name}-n.webp', f'lite/{name}.webp')], (lin(d).mean((0, 1)) ** (1 / 2.2) * 255).astype(int)
if __name__ == '__main__':
    os.makedirs(f'{OUT}/lite', exist_ok=True)
    want = sys.argv[1:] or list(SRC)
    with ThreadPoolExecutor(4) as p:
        for r in p.map(one, [(k, SRC[k]) for k in want]): print(*r)
