"""Poly Haven의 찍은 하늘(CC0)을 웹용으로 만든다. 필요: numpy, pillow. 쓰는 법: python3 tools/sky.py
  public/sky/이름.webp       위쪽 반(4096x1024), public/sky/lite/이름.webp 는 2048x512
  저장한 값 = log2(1 + 20 L) / log2(1 + 20 * 16). 해 자체는 잘라 내고 사이트의 햇빛이 대신한다.
  src/skies.json             해의 높이, 하늘빛의 색과 햇빛의 색
"""
import json, os, urllib.request
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = os.path.join(ROOT, 'build/raw/sky')
# 이름: (자료, 바닥에 닿는 하늘빛의 목표 세기)
SRC = {'high': ('kloofendal_48d_partly_cloudy_puresky', 1.7), 'low': ('table_mountain_1_puresky', 1.25), 'dusk': ('kloppenheim_06_puresky', 1.0),
       'blue': ('qwantani_dusk_2_puresky', .42), 'night': ('qwantani_moon_noon_puresky', .13)}
def read(p):
    f = open(p, 'rb').read(); i = f.index(b'\n\n') + 2; j = f.index(b'\n', i); h, w = int(f[i:j].split()[1]), int(f[i:j].split()[3])
    b = np.frombuffer(f, np.uint8); o = j + 1; out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        o += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(b[o]); o += 1
                if n > 128: out[y, x:x + n - 128, c] = b[o]; o += 1; x += n - 128
                else: out[y, x:x + n, c] = b[o:o + n]; o += n; x += n
    return out[..., :3] * np.exp2(out[..., 3:].astype(np.float32) - 136)
def one(item):
    name, (pid, want) = item; path = f'{CACHE}/{pid}.hdr'
    if not os.path.exists(path):
        u = f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/{pid}_4k.hdr'
        open(path, 'wb').write(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=120).read())
    a = read(path); h, w = a.shape[:2]; a = a[:h // 2]; y = (np.arange(h // 2) + .5) / h * np.pi; om = (np.sin(y) * np.cos(y) * (np.pi / h) * (2 * np.pi / w))[:, None, None]
    L = a.mean(2); i = np.unravel_index(np.argmax(L), L.shape)
    cap = np.percentile(L, 99.7); sky = np.minimum(a, cap * a / np.maximum(L, 1e-6)[..., None]); E = (sky * om).sum((0, 1)); S = ((a - sky) * om).sum((0, 1)); k = want / E.mean()
    sky = np.roll(sky * k, w // 2 - i[1], 1)   # 해를 그림 한가운데에 둔다
    enc = np.log2(1 + 20 * np.clip(sky, 0, 16)) / np.log2(321); enc = enc + (np.random.default_rng(1).random(enc.shape) - .5) / 255
    im = Image.fromarray((np.clip(enc, 0, 1) * 255 + .5).astype(np.uint8)); im.save(f'{ROOT}/public/sky/{name}.webp', quality=97, method=6)
    im.resize((2048, 512), Image.LANCZOS).save(f'{ROOT}/public/sky/lite/{name}.webp', quality=95, method=6)
    print(name, pid, os.path.getsize(f'{ROOT}/public/sky/{name}.webp') // 1024, os.path.getsize(f'{ROOT}/public/sky/lite/{name}.webp') // 1024, 'KB', '해/하늘', (S.mean() / E.mean()).round(2), flush=True)
    c = lambda v: [round(float(q), 4) for q in v / v.max()]
    return name, {'alt': round(90 - (i[0] + .5) / h * 180, 1), 'sky': [round(float(q), 4) for q in E * k], 'sun': c(np.maximum(S, 1e-6))}
if __name__ == '__main__':
    os.makedirs(CACHE, exist_ok=True); os.makedirs(f'{ROOT}/public/sky/lite', exist_ok=True)
    with ProcessPoolExecutor(3) as p: json.dump(dict(p.map(one, SRC.items())), open(f'{ROOT}/src/skies.json', 'w'), indent=1)
