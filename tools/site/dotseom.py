"""돝섬의 물가와 땅 높이를 섬 좌표로 옮겨 src/dotseom.json을 만든다. 산 격자(110 m)로는 섬 하나가 여섯 점뿐이라 따로 촘촘하게 둔다.
먼저 tools/site/fetch.sh. 필요: python3 -m pip install numpy scipy rasterio shapely
"""
import json, math, os
import xml.etree.ElementTree as ET
import numpy as np, rasterio
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely.geometry import LineString, Point, Polygon

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
LAT0, LON0 = 35.18559946875, 128.5703435375            # make.py와 같은 좌표
OX, OZ = -10, 70
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110950
SEA, STEP, LEAF = -4.6, 8, 8                            # LEAF: 위성이 잰 높이에는 나무가 들어 있어 숲에서는 그만큼 뺀다

r = ET.parse(os.path.join(ROOT, 'build/raw/dotseom.osm')).getroot()
nodes = {n.get('id'): ((float(n.get('lon')) - LON0) * KX + OX, -(float(n.get('lat')) - LAT0) * KZ + OZ) for n in r.iter('node')}
ways = {w.get('id'): [nodes[x.get('ref')] for x in w.findall('nd')] for w in r.iter('way')}
shore, walk = ways['22787049'][:-1], ways['471681878']
isle = Polygon(shore)
# 나무가 없는 곳
OPEN = {
    'lawn': [(821, 804), (875, 804), (904, 866), (792, 860)],                                  # 잔디광장
    'quay': [(907, 852), (928, 865), (975, 878), (1000, 912), (983, 915), (960, 923), (943, 891), (914, 876)],  # 배에서 내리는 곳
    'field': [(987, 753), (1016, 753), (1070, 787), (1065, 809), (1031, 782)],                  # 꼭대기의 꽃밭
    'garden': [(919, 736), (965, 733), (997, 792), (977, 792), (943, 767)],
}
opens = [Polygon(p) for p in OPEN.values()]

dem = rasterio.open(os.path.join(ROOT, 'build/raw/dem.tif')); Z = dem.read(1)
inv = ~dem.transform
def top(x, z):
    c, q = inv * ((x - OX) / KX + LON0, LAT0 - (z - OZ) / KZ)
    return float(map_coordinates(Z, [[q - .5], [c - .5]], order=1)[0])

x0, z0, x1, z1 = isle.bounds
x0, z0 = math.floor(x0 / STEP - 2) * STEP, math.floor(z0 / STEP - 2) * STEP
nx, nz = math.ceil((x1 - x0) / STEP) + 3, math.ceil((z1 - z0) / STEP) + 3
rough = gaussian_filter(np.random.default_rng(5).normal(size=(nz, nx)), 0.7); rough /= abs(rough).max()
land, deep = np.zeros((nz, nx)), np.zeros((nz, nx))
for j in range(nz):
    for i in range(nx):
        p = Point(x0 + i * STEP, z0 + j * STEP)
        deep[j, i] = (1 if isle.contains(p) else -1) * isle.exterior.distance(p) + rough[j, i] * 1.5
        land[j, i] = top(p.x, p.y) - LEAF * (0 if any(o.contains(p) for o in opens) else 1)
land = gaussian_filter(land, 0.8)
# 물가는 2.4 m 높이의 둑길이고, 거기서부터 비탈이 오른다.
bank = np.where(deep < 0, deep * 0.5, 2.4 * np.clip(deep / 5, 0, 1))
y = SEA + np.where(deep < 4, bank, np.clip(land, 2.4, 2.4 + (deep - 4) * 1.1))

rnd = lambda pts: [[round(a), round(b)] for a, b in pts]
out = {
    'source': '물가와 길: © OpenStreetMap contributors (ODbL). 높이: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.',
    'shore': rnd(shore), 'walk': rnd(LineString(walk).simplify(1).coords), 'open': OPEN,
    'x': x0, 'z': z0, 'step': STEP, 'nx': nx, 'y': [round(float(v), 1) for v in y.ravel()],
}
with open(os.path.join(ROOT, 'src/dotseom.json'), 'w') as f:
    json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
print('격자', nx, nz, '가장 높은 땅', y.max().round(1), '넓이', round(isle.area))
