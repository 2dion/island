"""OpenStreetMap(섬 윤곽, 도로, 해안선, 건물)과 Copernicus DEM(산)을 섬 좌표로 옮겨 src/site.json을 만든다.
좌표: 시네마테크 정문 안쪽이 원점, x는 동쪽, z는 남쪽(m). 높이는 섬 바닥이 0이고 바다는 -4.6.
필요: python3 -m pip install numpy rasterio shapely
"""
import glob, json, math, os
import xml.etree.ElementTree as ET
import numpy as np, rasterio
from shapely.geometry import LineString, Polygon

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
LAT0, LON0 = 35.18559946875, 128.5703435375            # 섬 윤곽의 평균점
OX, OZ = -10, 70                                        # 시네마테크를 섬의 (10, -70)에 둔다
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110950
SEA = -4.6
STEP, HALF, X0 = 110, 7150, -40                         # 산 격자의 가운데는 (-40, 0)

nodes, ways = {}, {}
for f in glob.glob(os.path.join(ROOT, 'build/raw/[0-9]*.osm')):
    r = ET.parse(f).getroot()
    for n in r.iter('node'):
        nodes[n.get('id')] = ((float(n.get('lon')) - LON0) * KX + OX, -(float(n.get('lat')) - LAT0) * KZ + OZ)
    for w in r.iter('way'):
        ways[w.get('id')] = ([x.get('ref') for x in w.findall('nd')], {t.get('k'): t.get('v') for t in w.findall('tag')})
line = lambda i: [nodes[n] for n in ways[i][0] if n in nodes]
rnd = lambda pts, d=1: [[round(x, d), round(z, d)] for x, z in pts]

outline = line('891463696')[:-1]
island = Polygon(outline).buffer(0)

# 간선도로: 상행과 하행의 가운데 선. 북쪽 다리에서 남서쪽 다리까지.
down = LineString(list(reversed(line('1576029671')))[::-1][:1] + line('1576029663'))
up = LineString(line('1576029667')[::-1])
road = []
for t in np.linspace(0, 1, 40):
    a, b = down.interpolate(t, normalized=True), up.interpolate(t, normalized=True)
    road.append(((a.x + b.x) / 2, (a.y + b.y) / 2))
road = [(-264 + OX, -660 + OZ)] + road + [(-409 + OX, 412 + OZ), (-450 + OX, 432 + OZ)]
road = list(LineString(road).simplify(0.6).coords)

# 육지: 서쪽 해안선을 이어 붙이고 먼 서쪽에서 닫는다. 동쪽은 만 건너편.
west = line('563718797') + line('563718809')[1:] + line('1290402267')[1:]
west = list(LineString(west).simplify(3).coords)
west += [(1460, -3600), (-3040, -3600), (-3040, 1900), (160, 1900)]
east = list(LineString(line('22782310') + line('477636516')[1:]).simplify(5).coords) + [(4560, 2900), (4560, -3600), (1460, -3600)]

dem = rasterio.open(os.path.join(ROOT, 'build/raw/dem.tif'))
Z = dem.read(1)
def heights(x, z, r):
    lon, lat = (x - OX) / KX + LON0, LAT0 - (z - OZ) / KZ
    row, col = dem.index(lon, lat)
    return Z[max(0, row - r):row + r + 1, max(0, col - r):col + r + 1]

def height(b, area):
    for k in ('height', 'building:height'):
        try: return float(b[k].split()[0])
        except (KeyError, ValueError): pass
    try: return float(b['building:levels']) * 2.9 + 1
    except (KeyError, ValueError): pass
    if b.get('building') in ('apartments',) or 'apartment' in str(b).lower() or '아파트' in str(b): return 44
    return 34 if 300 < area < 1100 and b.get('building') in ('residential', 'dormitory') else 13

town = []
for nd, t in ways.values():
    if 'building' not in t or len(nd) < 4: continue
    p = Polygon([nodes[n] for n in nd if n in nodes]).buffer(0).simplify(1.2)
    if p.is_empty or p.geom_type != 'Polygon' or p.area < 60 or p.intersects(island): continue
    c = p.centroid
    base = max(-2.2, float(np.percentile(heights(c.x, c.y, 1), 20)) + SEA)
    town.append([round(base, 1), round(height(t, p.area), 1)] + [round(v) for q in list(p.exterior.coords)[:-1] for v in q])

# OpenStreetMap에 건물이 없는 주택가는 길을 따라 이름 없는 집으로 채운다.
from shapely.strtree import STRtree
rng = np.random.default_rng(7)
land = Polygon(west).buffer(0)
streets = [LineString(line(i)) for i, (nd, t) in ways.items() if t.get('highway') in ('residential', 'tertiary', 'secondary', 'primary', 'unclassified', 'living_street') and len(line(i)) > 1]
taken = [Polygon([(b[k], b[k + 1]) for k in range(2, len(b), 2)]).buffer(5) for b in town] + [s.buffer(4.5) for s in streets]
tree, homes, mine = STRtree(taken), [], []
for s in streets:
    d = 8
    while d < s.length:
        a, b = s.interpolate(d), s.interpolate(d + .5)
        dx, dz = (b.x - a.x) * 2, (b.y - a.y) * 2
        for side in (-1, 1):
            w, l, h = rng.uniform(8, 12), rng.uniform(8, 13), float(rng.choice([4, 6.5, 9.5, 12.5], p=[.3, .35, .25, .1]))
            off = 5.4 + l / 2 + rng.uniform(0, 2)
            x, z = a.x - dz * side * off, a.y + dx * side * off
            q = Polygon([(x + dx * u * w / 2 - dz * v * l / 2, z + dz * u * w / 2 + dx * v * l / 2) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if math.hypot(x + 40, z) > 1500 or not land.buffer(-14).contains(q) or any(taken[i].intersects(q) for i in tree.query(q)) or any(m.distance(q) < 1.2 for m in mine[-400:]): continue
            mine.append(q); base = max(-2.2, float(np.percentile(heights(x, z, 1), 20)) + SEA)
            if base < 60: homes.append([round(x), round(z), round(math.degrees(math.atan2(dz, dx))) % 180, round(w), round(l), round(h, 1), round(base)])
        d += 14
rng.shuffle(homes); homes = homes[:1700]

n = 2 * HALF // STEP + 1
grid = []
for j in range(n):
    for i in range(n):
        x, z = X0 - HALF + i * STEP, -HALF + j * STEP
        h = heights(x, z, 1)
        v = float(np.percentile(h, 25)) if h.max() < 60 else float(h.mean())
        near = math.hypot(x - 20, z - 70) < 900 and v < 25 or (700 < x < 1260 and 640 < z < 1040)  # 돝섬은 dotseom.py가 따로 만든다
        grid.append(-12 if v < 1.2 or near else round(v + SEA))

out = {
    'source': '윤곽, 도로, 해안선, 건물: © OpenStreetMap contributors (ODbL). 산: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.',
    'sea': SEA, 'outline': rnd(outline), 'road': rnd(road),
    'land': [rnd(west, 0), rnd(east, 0)],
    'machang': [[round((lon - LON0) * KX + OX), round(-(lat - LAT0) * KZ + OZ)] for lat, lon in ((35.1613, 128.5908), (35.1649, 128.5978))],
    'town': town, 'homes': homes, 'hills': {'step': STEP, 'half': HALF, 'x': X0, 'y': grid},
}
with open(os.path.join(ROOT, 'src/site.json'), 'w') as f:
    json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
print('건물', len(town), '집', len(homes), '격자', n, '가장 높은 곳', max(grid), os.path.getsize(os.path.join(ROOT, 'src/site.json')) // 1024, 'KB')
print('도로', rnd(road, 0))
