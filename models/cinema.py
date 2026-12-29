"""시네마테크의 실내와 외형, 가구를 도면(build/plan-out.json)에서 만들고 방마다 빛을 굽는다.
쓰는 법: node tools/plan-out.ts && python3.11 models/cinema.py [--draft] [--rooms lobby,hall,after]
방마다 빛을 두 겹으로 굽는다. 로비와 여운 길은 (조명, 낮의 창빛), GT관은 (조명, 스크린 빛). 사이트가 두 겹을 섞어 낮밤과 상영을 만든다.
"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
import numpy as np

DRAFT = '--draft' in sys.argv
ONLY = sys.argv[sys.argv.index('--layer') + 1] if '--layer' in sys.argv else None      # lamp, day, screen 가운데 하나만
BAKE = sys.argv[sys.argv.index('--rooms') + 1].split(',') if '--rooms' in sys.argv else ['lobby', 'hall', 'after']
D = json.load(open(os.path.join(ROOT, 'build/plan-out.json')))
plan, walls = D['plan'], D['walls']
rooms = {r['id']: r for r in plan['rooms']}
T = plan['wall'] / 2
reset()
M = {k: Mesh(k) for k in ('lobby', 'hall', 'after', 'ext')}
FIN = {'lobby': 'plaster', 'hall': 'hallwall', 'after': 'plaster', 'ext': 'limestone'}

def in_wall(p):
    return any(w['x0'] < p[0] < w['x1'] and w['y0'] < p[1] < w['y1'] and w['z0'] < p[2] < w['z1'] for w in walls)

def hole_room(p):
    """문이나 창의 두께 안쪽이면 그 안쪽 방."""
    for d in plan['doors']:
        u, w = (p[0], p[2]) if d['axis'] == 'z' else (p[2], p[0])
        if abs(w - d['at']) < T + .01 and abs(u - d['c']) < d['w'] / 2 and p[1] < d['h']: return d['to'] if d['to'] != 'outside' else d['from']
    for g in plan['windows']:
        u, w = (p[0], p[2]) if g['axis'] == 'z' else (p[2], p[0])
        if abs(w - g['at']) < T + .01 and g['y0'] < p[1] < g['y1'] and any(abs(u - c) < g['w'] / 2 for c in g['c']):
            return 'after' if g['at'] == 24 else 'lobby'

def where(p):
    h = hole_room(p)
    if h: return h
    for r in rooms.values():
        if r['x0'] < p[0] < r['x1'] and r['z0'] < p[2] < r['z1'] and 0 < p[1] < r['h']: return r['id']
    return 'ext'

# ---- 껍데기: 벽의 면마다 바로 앞이 어느 방인지 보고 그 방의 재질을 입힌다 ----
levels = sorted({r['h'] for r in rooms.values()})
for w in walls:
    ys = [w['y0'], *[h for h in levels if w['y0'] < h < w['y1']], w['y1']]
    for y0, y1 in zip(ys, ys[1:]):
        for ax, at, s in (('x', w['x1'], 1), ('x', w['x0'], -1), ('z', w['z1'], 1), ('z', w['z0'], -1), ('y', y1, 1), ('y', y0, -1)):
            if ax == 'y' and (at != w['y1'] if s > 0 else (at != w['y0'] or at == 0)): continue
            cx, cy, cz = (w['x0'] + w['x1']) / 2, (y0 + y1) / 2, (w['z0'] + w['z1']) / 2
            e = s * .05
            p = {'x': (at + e, cy, cz), 'y': (cx, at + e, cz), 'z': (cx, cy, at + e)}[ax]
            if in_wall(p): continue
            r = where(p)
            mat = FIN[r]
            if r == 'ext' and w['y1'] > 20: mat = 'zinc'
            if ax == 'x': M[r].rect('x', at, w['z0'], w['z1'], y0, y1, mat, s)
            elif ax == 'y': M[r].rect('y', at, w['x0'], w['x1'], w['z0'], w['z1'], mat, s)
            else: M[r].rect('z', at, w['x0'], w['x1'], y0, y1, mat, s)

FLOOR = {'lobby': 'terrazzo', 'hall': 'carpet', 'after': 'terrazzo'}
CEIL = {'lobby': 'ceiling', 'hall': 'black', 'after': 'ceiling'}
for k, r in rooms.items():
    M[k].rect('y', 0, r['x0'] + T, r['x1'] - T, r['z0'] + T, r['z1'] - T, FLOOR[k])
    M[k].rect('y', r['h'], r['x0'] + T, r['x1'] - T, r['z0'] + T, r['z1'] - T, CEIL[k], -1)
    # 지붕과 난간벽
    a, b, c, d, h = r['x0'] - T, r['x1'] + T, r['z0'] - T, r['z1'] + T, r['h']
    if k == 'lobby': c = T
    if k == 'after': a = r['x0'] + T
    cap = 'bronze'
    M['ext'].box(a, b, h, h + .5, c, d, 'zinc' if k == 'hall' else 'limestone', 'tb')
    M['ext'].rect('y', h + .3, a + .3, b - .3, c + .3, d - .3, 'roof')
    for bx in ((a, b, c, c + .3), (a, b, d - .3, d), (a, a + .3, c + .3, d - .3), (b - .3, b, c + .3, d - .3)):
        M['ext'].rect('y', h + .5, *bx, cap)
    for ax, at, u, v, s in (('z', c + .3, a + .3, b - .3, 1), ('z', d - .3, a + .3, b - .3, -1), ('x', a + .3, c + .3, d - .3, 1), ('x', b - .3, c + .3, d - .3, -1)):
        M['ext'].rect(ax, at, u, v, h + .3, h + .5, cap, s)
for d in plan['doors']:
    u0, u1, k = d['c'] - d['w'] / 2, d['c'] + d['w'] / 2, d['to'] if d['to'] != 'outside' else d['from']
    r = (u0, u1, d['at'] - T, d['at'] + T) if d['axis'] == 'z' else (d['at'] - T, d['at'] + T, u0, u1)
    M[k].rect('y', 0, *r, 'bronze')

# ---- 로비 ----
L = M['lobby']
north, south = T, 14 - T
B = plan['boards']['schedule']
# 북쪽 벽의 참나무 루버. 상영관 입구, 시간표, 포스터 자리는 비운다.
P = plan['boards']['posters']
HD = next(d for d in plan['doors'] if d['id'] == 'hall'); h0, h1 = HD['c'] - HD['w'] / 2, HD['c'] + HD['w'] / 2
gaps = [(h0 - .15, h1 + .15, 0, 3), (B['x0'] - .06, B['x1'] + .06, B['y0'] - .06, B['y1'] + .06)] + [(x - P['w'] / 2 - .06, x + P['w'] / 2 + .06, P['y0'] - .06, P['y1'] + .06) for x in P['x']]
x = -18.72
while x < 18.7:
    ys = [(.12, 5.9)]
    for a, b, c, d in gaps:
        if a < x + .05 and x < b:
            ys = [s for y0, y1 in ys for s in ((y0, min(y1, c)), (max(y0, d), y1)) if s[1] - s[0] > .02]
    first = len(L.uv)
    for y0, y1 in ys: L.box(x, x + .055, y0, y1, north, north + .07, 'oak', 'n')
    du, dv = (math.sin(x * 91.7) * 4375.85) % 1, (math.sin(x * 47.3) * 2731.19) % 1      # 살마다 다른 나무라서 결이 이어지지 않는다
    L.uv[first:] = [[(u + du, v + dv) for u, v in q] for q in L.uv[first:]]
    x += .12
for a, b, c, d in ((h0 - .18, h0, 0, 3.0), (h1, h1 + .18, 0, 3.0), (h0 - .18, h1 + .18, 2.8, 3.0)): L.box(a, b, c, d, north, north + .16, 'bronze', 'n')
L.box(B['x0'] - .06, B['x1'] + .06, B['y0'] - .06, B['y1'] + .06, north, north + .08, 'black', 'n')
for x in P['x']: L.box(x - P['w'] / 2 - .06, x + P['w'] / 2 + .06, P['y0'] - .06, P['y1'] + .06, north, north + .09, 'black', 'n')
# 걸레받이, 천장의 긴 조명 홈
for a, b in ((-18.8, -1.6), (1.6, 18.8)): L.box(a, b, 0, .1, south - .02, south, 'bronze', 's')
L.box(-18.8, -18.78, 0, .1, T, south, 'bronze', 'w'); L.box(18.78, 18.8, 0, .1, T, south, 'bronze', 'e')
LAMPS = {'lobby': [], 'hall': [], 'after': []}
for z in (2.0, 5.4, 8.8, 12.2):
    L.box(-17.6, 17.6, 5.93, 6, z - .11, z + .11, 'bronze', 'tb')
    L.rect('y', 5.95, -17.6, 17.6, z - .11, z + .11, 'lamp', -1)
    LAMPS['lobby'].append((0, 5.92, z, 35.2, .2, 400, (1, .96, .9)))
def bench(m, b):
    m.rbox(b['x0'], b['x1'], .36, .44, b['z0'], b['z1'], 'oak', .012)
    lx, lz = b['x1'] - b['x0'], b['z1'] - b['z0']
    for t in (.14, .86):
        if lx > lz: m.box(b['x0'] + lx * t - .02, b['x0'] + lx * t + .02, 0, .36, b['z0'] + .05, b['z1'] - .05, 'bronze', 't')
        else: m.box(b['x0'] + .05, b['x1'] - .05, 0, .36, b['z0'] + lz * t - .02, b['z0'] + lz * t + .02, 'bronze', 't')
for b in plan['benches']: bench(M['lobby'] if b['x0'] < 19 else M['after'], b)

# ---- 창: 틀은 방에, 유리는 따로 ----
G = Mesh('glass')
for w in D['windows']:
    ax = 'z' if w['z0'] == w['z1'] else 'x'
    at = w['z0'] if ax == 'z' else w['x0']
    a, b = (w['x0'], w['x1']) if ax == 'z' else (w['z0'], w['z1'])
    k = 'after' if at == 24 else 'lobby'
    out = 1 if at > 0 else -1
    G.rect(ax, at + out * .02, a, b, w['y0'], w['y1'], 'glass', out)
    n = 2 if b - a < 2 else 4
    bars = [(a, a + .05, w['y0'], w['y1']), (b - .05, b, w['y0'], w['y1']), (a, b, w['y0'], w['y0'] + .05), (a, b, w['y1'] - .05, w['y1'])]
    bars += [(a + (b - a) * i / n - .02, a + (b - a) * i / n + .02, w['y0'], w['y1']) for i in range(1, n)]
    for u0, u1, y0, y1 in bars:
        for mesh, s in ((M[k], -out), (M['ext'], out)):
            mesh.rect(ax, at + s * .045, u0, u1, y0, y1, 'bronze', s)

# ---- GT관 ----
H = M['hall']
Q = plan['seating']; seat = D['seating']
for s in seat['steps']:
    H.box(s['x0'], s['x1'], s['y0'], s['y1'], s['z0'], s['z1'], 'carpet', 'bsew')
    a0, a1 = Q['aisle']
    if s.get('half'):     # 세로 계단의 디딤판 옆면과 발밑 조명
        top = s['y1'] + Q['rise'] / 2
        H.rect('x', s['x0'], s['z0'], s['z1'], s['y1'], top, 'carpet', 1); H.rect('x', s['x1'], s['z0'], s['z1'], s['y1'], top, 'carpet', -1)
        H.rect('z', s['z0'] - .004, s['x0'] + .08, s['x1'] - .08, s['y1'] - .06, s['y1'] - .04, 'lamp', -1)
for g in seat['guards']:
    under = g['y1'] == Q['headroom']      # 뒷줄 밑의 통로 벽
    H.box(g['x0'], g['x1'], g['y0'], g['y1'], g['z0'], g['z1'], 'oak' if under else 'hallwall', 'bt' if under else '' if g['y0'] else 'b')
    if not under: H.rbox(g['x0'] - .02, g['x1'] + .02, g['y1'], g['y1'] + .04, g['z0'], g['z1'], 'oak', .01)
mouth = Q['z0'] + Q['wideFrom'] * Q['depth']
for s in (-1, 1):         # 옆 통로의 천장과 벽 아래 긴 조명
    a, b = sorted((s * (Q['narrow'] - .12), s * Q['wide']))
    H.rect('y', Q['headroom'], a, b, mouth, -T, 'black', -1)
    H.rect('x', s * (Q['narrow'] + .004), mouth + .2, -.5, .12, .15, 'lamp', s)
    LAMPS['hall'].append((s * (Q['narrow'] + .06), .3, mouth / 2, -mouth - 1, .06, 90, (1, .86, .7), s))
    H.rect('y', Q['headroom'] - .005, s * 17.2 - .06, s * 17.2 + .06, mouth + .5, -.7, 'lamp', -1)
    LAMPS['hall'].append((s * 17.2, Q['headroom'] - .03, mouth / 2, .12, -mouth - 1.2, 70, (1, .86, .7)))
for x, y, z in seat['bays']:   # 휠체어 자리의 바닥 표시
    for a, b, c, d in ((x - .43, x + .43, z - .7, z - .67), (x - .43, x + .43, z + .4, z + .43), (x - .43, x - .4, z - .67, z + .4), (x + .4, x + .43, z - .67, z + .4)): H.rect('y', .004, a, b, c, d, 'white')
# 뒤쪽 벽의 영사 창
H.box(-3.2, 3.2, 14.2, 15.5, -.5, -.2, 'black', 's'); H.box(-3, 3, 14.35, 15.35, -.52, -.5, 'bronze', 's')
for x in (-1.5, 1.5): H.rect('z', -.525, x - 1.1, x + 1.1, 14.5, 15.2, 'black', -1)
S = plan['screen']
sx, y0, y1, z = S['w'] / 2, S['y'], S['y'] + S['h'], S['z']
H.rect('z', z - .16, -18.8, 18.8, .0, 25.9, 'black')
for a, b, c, d in ((-sx - .5, -sx, y0 - .5, y1 + .5), (sx, sx + .5, y0 - .5, y1 + .5), (-sx, sx, y0 - .5, y0), (-sx, sx, y1, y1 + .5)): H.box(a, b, c, d, z - .05, z + .25, 'black', 'n')
H.box(-18.8, 18.8, 0, .5, -41.75, -38.5, 'black', 'nbwe')
# 옆벽: 흡음 패널과 그 사이의 세로 조명
for w in D['hall']['panels']:
    X = w['side'] * 18.8; lo, hi = sorted((X, X - w['side'] * .16)); zc = w['z']
    H.rbox(lo, hi, w['y0'], 12.2, zc - 1.25, zc + 1.25, 'hallpanel', .04)
    H.rbox(lo, hi, 12.5, 22.5, zc - 1.25, zc + 1.25, 'hallpanel', .04)
for w in D['hall']['lights']:
    X = w['side'] * 18.8; lo, hi = sorted((X, X - w['side'] * .05))
    H.box(lo, hi, w['y0'], w['y1'], w['z'] - .03, w['z'] + .03, 'lamp')
    LAMPS['hall'].append((w['side'] * 18.7, (w['y0'] + w['y1']) / 2, w['z'], .06, 3.4, 190, (1, .82, .62), -w['side']))
for x in range(-15, 16, 6):
    for zc in range(-34, 0, 6):
        H.tube(x, zc, 25.86, 26, .22, .22, 'black', 10, False)
        H.rect('y', 25.9, x - .15, x + .15, zc - .15, zc + .15, 'lamp', -1)
        LAMPS['hall'].append((x, 25.8, zc, .5, .5, 620, (1, .9, .78)))

# ---- 여운 길 ----
A = M['after']
E = plan['boards']['echo']
for zc in E['z']:
    A.box(19.2, 19.26, E['y0'] - .12, E['y1'] + .12, zc - E['w'] / 2 - .12, zc + E['w'] / 2 + .12, 'oak', 'w')
    A.box(19.2, 19.42, E['y1'] + .42, E['y1'] + .5, zc - E['w'] / 2, zc + E['w'] / 2, 'bronze', 'w')
    A.rect('y', E['y1'] + .415, 19.24, 19.4, zc - E['w'] / 2, zc + E['w'] / 2, 'lamp', -1)
    LAMPS['after'].append((19.33, E['y1'] + .4, zc, .12, E['w'], 110, (1, .92, .82)))
A.box(23.5, 23.8, 4.28, 4.34, -25.8, 13.8, 'plaster', 'e')
A.rect('y', 4.345, 23.52, 23.78, -25.8, 13.8, 'lamp', 1)
LAMPS['after'].append((23.65, 4.36, -6, .2, 39.4, 170, (1, .92, .82), 'up'))
LAMPS['after'].append((21.5, 4.3, -6, 2.6, 39, 330, (1, .94, .87)))   # 긴 홈에서 번지는 빛을 고르게 채운다
for zc in range(-24, 14, 4): A.box(19.2, 23.8, 4.34, 4.5, zc - .06, zc + .06, 'oak', 'twe')

# ---- 외형 ----
X = M['ext']
def fin(x, z, dx, dz, y0):
    X.box(x - (.05 if dx == 0 else 0) - (.16 if dx < 0 else 0), x + (.05 if dx == 0 else 0) + (.16 if dx > 0 else 0), y0, 26.5,
          z - (.05 if dz == 0 else 0) - (.16 if dz < 0 else 0), z + (.05 if dz == 0 else 0) + (.16 if dz > 0 else 0), 'zinc', 'b')
u = -18.6
while u < 18.7: fin(u, .2, 0, 1, 6.5); fin(u, -42.2, 0, -1, 0); u += .93
u = -41.6
while u < 0: fin(-19.2, u, -1, 0, 0); fin(19.2, u, 1, 0, 5 if u > -26.2 else 0); u += .93
# 정문 처마와 기둥 없는 포치
for c in plan['canopies']: X.rbox(c['x0'], c['x1'], c['y0'], c['y1'], c['z0'], c['z1'], 'bronze', .03)
c = plan['canopies'][0]
X.rect('y', c['y0'] - .002, c['x0'] + .2, c['x1'] - .2, c['z0'] + .2, c['z1'] - .2, 'timber', -1)
for xx in (-3, -1, 1, 3): X.rect('y', c['y0'] - .007, xx - .6, xx + .6, 16.2, 16.28, 'lamp', -1)

# ---- 따로 움직이거나 되풀이되는 것 ----
C = Mesh('chair')
C.rbox(-.25, .25, .36, .47, -.3, .16, 'seat', .035)
C.rbox(-.25, .25, .42, .98, .14, .25, 'seat', .035, 1, ('X', .16, (0, .45, .2)))
for s in (-1, 1):
    C.rbox(s * .285 - .025, s * .285 + .025, .56, .61, -.24, .2, 'black', .01)
    C.box(s * .285 - .015, s * .285 + .015, 0, .57, -.02, .12, 'black', 'tb')

KB, KH = Mesh('kiosk_base'), Mesh('kiosk_head')
KB.tube(0, 0, 0, .025, .27, .27, 'bronze', 28)
KB.tube(0, 0, .02, .74, .07, .07, 'steel', 20)
KH.tube(0, 0, .2, .8, .058, .058, 'white', 20)              # 오르내리는 안쪽 기둥
KH.rbox(-.22, .22, .70, 1.42, -.055, .055, 'white', .022, 3)
KH.quad([(-.19, .80, .0565), (.19, .80, .0565), (.19, 1.385, .0565), (-.19, 1.385, .0565)], 'screen', [(0, 0), (1, 0), (1, 1), (0, 1)])
KH.box(-.05, .05, .745, .758, .05, .0575, 'black', 'n')      # 표가 나오는 틈
KH.rbox(-.22, .22, .655, .69, -.055, .14, 'white', .012, 2)   # 표를 받는 턱

meshes = {k: m.make() for k, m in M.items()}
glass, chair, kb, kh = G.make(), C.make(), KB.make(), KH.make()

# ---- 빛 굽기 ----
occl = []
def link(ob, x, y, z):
    o = bpy.data.objects.new('occl', ob.data); o.location = (x, -z, y); bpy.context.scene.collection.objects.link(o); occl.append(o)
for x, y, z in D['seating']['chairs']: link(chair, x, y, z)
for k in plan['kiosks']: link(kb, k['x'], 0, k['z']); link(kh, k['x'], 0, k['z'])
for o in (glass, chair, kb, kh): o.hide_render = True

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 6
sc.cycles.sample_clamp_indirect = 8
sc.cycles.use_adaptive_sampling = False
sc.render.bake.margin = 6
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']

# 바깥 땅이 되비추는 빛
g = Mesh('ground'); g.rect('y', -.03, -120, 120, -120, 120, 'paving'); ground = g.make()

def lights(room):
    out = []
    for l in LAMPS[room]:
        x, y, z, w, d, power, col = l[:7]
        a = bpy.data.lights.new('a', 'AREA'); a.shape = 'RECTANGLE'; a.size, a.size_y, a.energy, a.color = w, d, power, col
        o = bpy.data.objects.new('a', a); o.location = (x, -z, y)
        face = l[7] if len(l) > 7 else 0
        if face == 'up': o.rotation_euler = (math.pi, 0, 0)
        elif face: o.rotation_euler = (math.pi / 2, 0, -face * math.pi / 2)   # 벽에서 x쪽으로 비춘다. w는 가로, d는 세로
        sc.collection.objects.link(o); out.append(o)
    return out

def screen_light():
    a = bpy.data.lights.new('s', 'AREA'); a.shape = 'RECTANGLE'; a.size, a.size_y, a.energy, a.color = S['w'], S['h'], 14000, (1, .97, .93)
    o = bpy.data.objects.new('s', a); o.location = (0, -(S['z'] + .3), S['y'] + S['h'] / 2); o.rotation_euler = (math.pi / 2, 0, math.pi)
    sc.collection.objects.link(o); return [o]

SIZE = {'lobby': 2048, 'hall': 2048, 'after': 2048}
SPP = 24 if DRAFT else 48
meta = {}
metaf = os.path.join(ROOT, 'src/light.json')
if os.path.exists(metaf): meta = json.load(open(metaf))

def unwrap(ob):
    me = ob.data
    if 'light' not in me.uv_layers: me.uv_layers.new(name='light')
    me.uv_layers.active = me.uv_layers['light']
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.lightmap_pack(PREF_CONTEXT='ALL_FACES', PREF_PACK_IN_ONE=True, PREF_NEW_UVLAYER=False, PREF_BOX_DIV=24, PREF_MARGIN_DIV=.12)
    bpy.ops.object.mode_set(mode='OBJECT')

def smooth(a, mask):
    """잡음만 줄이는 약한 쌍방 필터. 밝기 차이가 크면 섞지 않는다."""
    out = np.zeros_like(a); wsum = np.zeros(a.shape[:2] + (1,), np.float32)
    l = np.log(a.mean(2, keepdims=True) + .02)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            b, m, lb = (np.roll(v, (dy, dx), (0, 1)) for v in (a, mask, l))
            w = np.exp(-(dx * dx + dy * dy) / 4 - ((lb - l) / .22) ** 2) * m
            out += b * w; wsum += w
    return np.where(wsum > 0, out / np.maximum(wsum, 1e-6), a)

def denoise(rgb):
    """Blender에 든 Open Image Denoise로 잡음을 지운다."""
    import ctypes as C, glob
    lib = os.path.join(bpy.__file__.split('/bpy/')[0], 'bpy/lib')
    o = C.CDLL(sorted(glob.glob(f'{lib}/libOpenImageDenoise.so*'))[0], mode=C.RTLD_GLOBAL)
    o.oidnNewDevice.restype = o.oidnNewFilter.restype = C.c_void_p
    o.oidnGetDeviceError.argtypes = [C.c_void_p, C.POINTER(C.c_char_p)]
    d = C.c_void_p(o.oidnNewDevice(1)); o.oidnCommitDevice(d); f = C.c_void_p(o.oidnNewFilter(d, b'RT'))
    src = np.ascontiguousarray(rgb, np.float32); out = np.zeros_like(src); h, w = src.shape[:2]; z = C.c_size_t
    for n, a in ((b'color', src), (b'output', out)): o.oidnSetSharedFilterImage(f, n, a.ctypes.data_as(C.c_void_p), 3, z(w), z(h), z(0), z(0), z(0))
    o.oidnSetFilterBool(f, b'hdr', C.c_bool(True)); o.oidnCommitFilter(f); o.oidnExecuteFilter(f); e = C.c_char_p()
    if o.oidnGetDeviceError(d, C.byref(e)): raise SystemExit(f'잡음 지우기 실패: {e.value}')
    return np.maximum(out, 0)

def bake(room, layer, objs, sky):
    t = time.time()
    n = SIZE[room] // (4 if DRAFT else 1)
    ob = meshes[room]
    img = bpy.data.images.new(f'{room}_{layer}', n, n, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    for m in ob.data.materials:
        nt = m.node_tree
        node = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage'); node.name = 'bake'
        node.image = img; nt.nodes.active = node
    bg.inputs[0].default_value = (.82, .91, 1, 1); bg.inputs[1].default_value = sky
    sc.cycles.samples = SPP
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, margin=6)
    a = np.empty(n * n * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(n, n, 4)
    rgb, mask = np.maximum(a[..., :3], 0), (a[..., 3:] > 0).astype(np.float32)
    clean = denoise(rgb); rgb = clean if DRAFT else clean * .85 + smooth(rgb, mask) * .15
    top = float(np.percentile(rgb.max(2)[mask[..., 0] > 0], 99.7))
    enc = np.sqrt(np.clip(rgb / top, 0, 1))
    from PIL import Image
    Image.fromarray((enc[::-1] * 255 + .5).astype(np.uint8)).save(os.path.join(ROOT, f'public/model/{room}-{layer}.webp'), quality=86, method=6)
    med = float(np.median(rgb.mean(2)[mask[..., 0] > 0]))
    meta.setdefault(room, {})[layer] = round(top, 3)
    print(f'빛 {room} {layer}: {time.time() - t:.0f}초, 가장 밝은 값 {top:.2f}, 가운데 {med:.3f}', flush=True)
    for o in objs: bpy.data.objects.remove(o)
    bpy.data.images.remove(img)
    json.dump(meta, open(metaf, 'w'))      # 도중에 끊겨도 이미 구운 방은 쓸 수 있게

for room in ('lobby', 'hall', 'after'): unwrap(meshes[room])
for room in BAKE:
    if room == 'none': continue
    for k, o in meshes.items(): o.hide_render = False
    for layer in ('lamp', 'screen' if room == 'hall' else 'day'):
        if ONLY and layer != ONLY: continue
        bake(room, layer, {'lamp': lambda: lights(room), 'screen': screen_light, 'day': lambda: []}[layer](), 1.6 if layer == 'day' else 0)

for o in occl + [ground]: bpy.data.objects.remove(o)
export(os.path.join(ROOT, 'build/cinema.glb'), [*meshes.values(), glass, chair, kb, kh])
for k, o in meshes.items(): print(k, sum(len(p.vertices) - 2 for p in o.data.polygons), len(o.data.materials))
