"""시네마테크의 실내와 외형, 가구를 도면(build/plan-out.json)에서 만들고 방마다 빛을 굽는다.
쓰는 법: node tools/plan-out.ts && python3.11 models/cinema.py [--draft] [--rooms lobby,hall,after,hall2]
방마다 빛을 두 겹으로 굽는다. 로비와 퇴장 통로는 (조명, 낮의 창빛), 상영관은 (조명, 스크린 빛). 사이트가 두 겹을 섞어 낮밤과 상영을 만든다.
"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
import numpy as np

DRAFT = '--draft' in sys.argv
ONLY = sys.argv[sys.argv.index('--layer') + 1] if '--layer' in sys.argv else None      # lamp, day, screen 가운데 하나만
BAKE = sys.argv[sys.argv.index('--rooms') + 1].split(',') if '--rooms' in sys.argv else ['lobby', 'hall', 'after', 'hall2', 'refuge']
D = json.load(open(os.path.join(ROOT, 'build/plan-out.json')))
plan, walls = D['plan'], D['walls']
rooms = {r['id']: r for r in plan['rooms']}
HALLS = ('hall', 'hall2')
T = plan['wall'] / 2
reset()
M = {k: Mesh(k) for k in ('lobby', 'hall', 'after', 'hall2', 'refuge', 'ext', 'inlay')}
FIN = {'lobby': 'plaster', 'hall': 'hallwall', 'after': 'plaster', 'hall2': 'hallwall', 'refuge': 'plaster', 'ext': 'limestone'}

def in_wall(p):
    return any(w['x0'] < p[0] < w['x1'] and w['y0'] < p[1] < w['y1'] and w['z0'] < p[2] < w['z1'] for w in walls)

def hole_room(p):
    """문이나 창의 두께 안쪽이면 그 안쪽 방."""
    for d in plan['doors']:
        u, w = (p[0], p[2]) if d['axis'] == 'z' else (p[2], p[0])
        if abs(w - d['at']) < T + .01 and abs(u - d['c']) < d['w'] / 2 and 0 < p[1] - d.get('y', 0) < d['h']: return d['to'] if d['to'] != 'outside' else d['from']
    for g in plan['windows']:
        u, w = (p[0], p[2]) if g['axis'] == 'z' else (p[2], p[0])
        if abs(w - g['at']) < T + .01 and g['y0'] < p[1] < g['y1'] and any(abs(u - c) < g['w'] / 2 for c in g['c']):
            return 'refuge' if g['at'] == -22 else 'after' if g['axis'] == 'x' and g['at'] == 24 and u < 0 else 'lobby'

def where(p):
    h = hole_room(p)
    if h: return h
    for r in rooms.values():
        if r['x0'] < p[0] < r['x1'] and r['z0'] < p[2] < r['z1'] and 0 < p[1] < r['h']: return r['id']
    return 'ext'

def covered(w, ax, s, y0, y1):
    """다른 벽의 옆면과 같은 자리에 겹치는 벽 끝이면 그리지 않는다."""
    if ax == 'y': return False
    k, u = ax + ('1' if s > 0 else '0'), 'z' if ax == 'x' else 'x'
    if w[u + '1'] - w[u + '0'] > T * 2 + .01: return False
    return all(any(o is not w and o[k] == w[k] and o['y0'] <= y0 and o['y1'] >= y1 and o[u + '0'] <= v <= o[u + '1'] and o[u + '1'] - o[u + '0'] > .41 for o in walls)
               for v in (w[u + '0'] + .01, w[u + '1'] - .01))

# ---- 껍데기: 벽의 면마다 바로 앞이 어느 방인지 보고 그 방의 재질을 입힌다 ----
levels = sorted({r['h'] for r in rooms.values()})
def faces(w):
    ys = [w['y0'], *[h for h in levels if w['y0'] < h < w['y1']], w['y1']]
    for y0, y1 in zip(ys, ys[1:]):
        for ax, at, s in (('x', w['x1'], 1), ('x', w['x0'], -1), ('z', w['z1'], 1), ('z', w['z0'], -1), ('y', y1, 1), ('y', y0, -1)):
            cut = [y0, y1]
            m, e = ((w['x0'] + w['x1']) / 2, (y0 + y1) / 2, (w['z0'] + w['z1']) / 2), s * .05
            if ax != 'y' and where((at + e, *m[1:]) if ax == 'x' else (*m[:2], at + e)) not in ('hall', 'hall2'):      # 창이나 문에 닿은 벽 끝은 그 구멍의 위아래에서도 나눈다. 나누지 않으면 구멍 모서리의 옆면이 빠진다
                u = 'z' if ax == 'x' else 'x'
                cut = sorted({y0, y1, *[o[k] for o in walls for k in ('y0', 'y1') if o is not w and y0 < o[k] < y1 and abs(o[ax + ('0' if s > 0 else '1')] - at) < .001 and o[u + '0'] < w[u + '1'] and o[u + '1'] > w[u + '0']]})
            yield from ((a, b, ax, at, s) for a, b in zip(cut, cut[1:]))
for w in walls:
    if True:
        for y0, y1, ax, at, s in faces(w):
            if ax == 'y' and (at != w['y1'] if s > 0 else (at != w['y0'] or at == 0)): continue
            cx, cy, cz = (w['x0'] + w['x1']) / 2, (y0 + y1) / 2, (w['z0'] + w['z1']) / 2
            e = s * .05
            p = {'x': (at + e, cy, cz), 'y': (cx, at + e, cz), 'z': (cx, cy, at + e)}[ax]
            if in_wall(p) and ax != 'y':      # 모서리에서 가까운 문 옆의 좁은 벽은 가운데가 옆벽에 묻힌다. 드러난 끝으로 다시 본다
                u = 'z' if ax == 'x' else 'x'
                for v in (w[u + '0'] + .03, w[u + '1'] - .03):
                    alt = (at + e, cy, v) if ax == 'x' else (v, cy, at + e)
                    if not in_wall(alt) and where(alt) == 'refuge': p = alt
            if in_wall(p) or covered(w, ax, s, y0, y1): continue
            r = where(p)
            mat = FIN[r]
            if r == 'ext' and w['y1'] > 8: mat = 'zinc'
            if ax == 'x': M[r].rect('x', at, w['z0'], w['z1'], y0, y1, mat, s)
            elif ax == 'y': M[r].rect('y', at, w['x0'], w['x1'], w['z0'], w['z1'], mat, s)
            else: M[r].rect('z', at, w['x0'], w['x1'], y0, y1, mat, s)

FLOOR = {'lobby': 'terrazzo', 'hall': 'carpet', 'after': 'terrazzo', 'hall2': 'carpet', 'refuge': 'paleconcrete'}
CEIL = {'lobby': 'ceiling', 'hall': 'black', 'after': 'ceiling', 'hall2': 'black', 'refuge': 'ceiling'}
for k, r in rooms.items():
    if k not in M: continue
    M[k].rect('y', plan['refuge']['top'] if k == 'refuge' else 0, r['x0'] + T, r['x1'] - T, r['z0'] + T, r['z1'] - T, FLOOR[k])
    M[k].rect('y', r['h'], r['x0'] + T, r['x1'] - T, r['z0'] + T, r['z1'] - T, CEIL[k], -1)
# 지붕과 난간벽. 더 높은 방의 벽 속으로는 들어가지 않는다.
for a, b, c, d, h, mat in ((-19 - T, 19 + T, -42 - T, T, 26, 'zinc'), (-19 - T, 24 + T - .01, T, 14 + T, 6, 'limestone'), (24 - T, 38.4 + T, -18 - T, 4.6 + T, 9, 'zinc'),
                           (19 + T, 24 + T, -36 - T, -18 - T, 4.5, 'limestone'), (19 + T, 24 - T, -18 - T, T, 4.5, 'limestone'), (-22 - T, -19 - T, rooms['refuge']['z0'] - T, -12 + T, 6, 'limestone')):
    X = M['ext']
    X.box(a, b, h, h + .5, c, d, mat, 'tb')
    X.rect('y', h + .3, a + .3, b - .3, c + .3, d - .3, 'roof')
    for bx in ((a, b, c, c + .3), (a, b, d - .3, d), (a, a + .3, c + .3, d - .3), (b - .3, b, c + .3, d - .3)): X.rect('y', h + .5, *bx, 'bronze')
    for ax, at, u, v, sg in (('z', c + .3, a + .3, b - .3, 1), ('z', d - .3, a + .3, b - .3, -1), ('x', a + .3, c + .3, d - .3, 1), ('x', b - .3, c + .3, d - .3, -1)):
        X.rect(ax, at, u, v, h + .3, h + .5, 'bronze', sg)
for d in plan['doors']:
    u0, u1, k = d['c'] - d['w'] / 2, d['c'] + d['w'] / 2, d['to'] if d['to'] != 'outside' else d['from']
    r = (u0, u1, d['at'] - T, d['at'] + T) if d['axis'] == 'z' else (d['at'] - T, d['at'] + T, u0, u1)
    M[k].rect('y', d.get('y', 0), *r, 'bronze')

# ---- 로비 ----
L = M['lobby']
north, south = T, 14 - T
B = plan['boards']['schedule']
# 북쪽 벽의 참나무 루버. 상영관 입구, 시간표, 포스터 자리는 비운다.
P = plan['boards']['posters']
IN = [(d['c'] - d['w'] / 2, d['c'] + d['w'] / 2) for d in plan['doors'] if d['axis'] == 'z' and d['at'] == 0]      # 1관 입구와 퇴장 통로에서 돌아오는 문
gaps = [(a - .15, b + .15, 0, 2.6) for a, b in IN] + [(B['x0'] - .06, B['x1'] + .06, B['y0'] - .06, B['y1'] + .06)] + [(x - P['w'] / 2 - .06, x + P['w'] / 2 + .06, P['y0'] - .06, P['y1'] + .06) for x in P['x']]
# 살 하나하나에 빛을 구우면 가는 줄마다 어긋나 물결무늬가 생긴다. 뒤판에만 굽고 살은 그 빛을 나눠 쓴다.
WEST, EAST, LOW, TOP = -18.78, 23.76, .12, 5.9
cells = []
xs = sorted({WEST, EAST, *[v for g in gaps for v in g[:2]]}); ys = sorted({LOW, TOP, *[min(max(v, LOW), TOP) for g in gaps for v in g[2:]]})
for x0, x1 in zip(xs, xs[1:]):
    for y0, y1 in zip(ys, ys[1:]):
        if any(a < (x0 + x1) / 2 < b and c < (y0 + y1) / 2 < d for a, b, c, d in gaps): continue
        cells.append((x0, x1, y0, y1)); L.rect('z', north + .012, x0, x1, y0, y1, 'oakback')
SL = Mesh('slats')
x = -18.72
while x < 23.7:
    ys = [(LOW, TOP)]
    for a, b, c, d in gaps:
        if a < x + .055 and x < b:
            ys = [s for y0, y1 in ys for s in ((y0, min(y1, c)), (max(y0, d), y1)) if s[1] - s[0] > .02]
    first = len(SL.uv)
    for y0, y1 in ys:
        SL.rect('z', north + .07, x, x + .055, y0, y1, 'oak')
        for at, sg in ((x, -1), (x + .055, 1)): SL.rect('x', at, north, north + .07, y0, y1, 'oakside', sg)
        SL.rect('y', y0, x, x + .055, north, north + .07, 'oakside', -1); SL.rect('y', y1, x, x + .055, north, north + .07, 'oakside')
    du, dv = (math.sin(x * 91.7) * 4375.85) % 1, (math.sin(x * 47.3) * 2731.19) % 1      # 살마다 다른 나무라서 결이 이어지지 않는다
    SL.uv[first:] = [[(u + du, v + dv) for u, v in q] for q in SL.uv[first:]]
    x += .12
for h0, h1 in IN:
    for a, b, c, d in ((h0 - .18, h0, 0, 2.58), (h1, h1 + .18, 0, 2.58), (h0, h1, 2.4, 2.58)): L.box(a, b, c, d, north, north + .16, 'bronze', 'n')
L.box(B['x0'] - .06, B['x1'] + .06, B['y0'] - .06, B['y1'] + .06, north, north + .08, 'black', 'n')
for x in P['x']: L.box(x - P['w'] / 2 - .06, x + P['w'] / 2 + .06, P['y0'] - .06, P['y1'] + .06, north, north + .09, 'black', 'n')
W = plan['boards']['wall']      # 서가 위에 걸린 큰 포스터의 틀. 루버 앞에 건다.
for x in W['x']: L.box(x - W['w'] / 2 - .04, x + W['w'] / 2 + .04, W['y0'] - .04, W['y1'] + .04, north + .07, north + .11, 'black', 'n')
# 걸레받이, 천장의 긴 조명 홈
for a, b in ((-18.8, -1.6), (1.6, 23.8)): L.box(a, b, 0, .1, south - .02, south, 'bronze', 's')
L.box(-18.8, -18.78, 0, .1, T, south, 'bronze', 'w'); 
LAMPS = {k: [] for k in ('lobby', 'hall', 'after', 'hall2', 'refuge')}
for z in (2.0, 5.4, 8.8, 12.2):
    L.box(-17.6, 22.6, 5.93, 6, z - .11, z + .11, 'bronze', 'tb')
    L.rect('y', 5.95, -17.6, 22.6, z - .11, z + .11, 'lamp', -1)
    LAMPS['lobby'].append((2.5, 5.92, z, 40.2, .2, 457, (1, .96, .9)))
def bench(m, b):
    m.rbox(b['x0'], b['x1'], .36, .44, b['z0'], b['z1'], 'oak', .012)
    lx, lz = b['x1'] - b['x0'], b['z1'] - b['z0']
    for t in (.14, .86):
        if lx > lz: m.box(b['x0'] + lx * t - .02, b['x0'] + lx * t + .02, 0, .36, b['z0'] + .05, b['z1'] - .05, 'bronze', 't')
        else: m.box(b['x0'] + .05, b['x1'] - .05, 0, .36, b['z0'] + lz * t - .02, b['z0'] + lz * t + .02, 'bronze', 't')
for b in plan['benches']: bench(M['lobby'] if b['x0'] < 19 else M['after'], b)
# 서가: 알루미늄 기둥에 얇은 철판 선반을 건다. 포스터와 DVD는 사이트가 글에 맞춰 꽂는다.
F = plan['shelf']; bw = (F['x1'] - F['x0']) / F['bays']
for i in range(F['bays'] + 1):
    x = F['x0'] + i * bw
    L.box(x - .02, x + .02, .06, 2.32, F['z0'] - .02, F['z0'] + .03, 'steel')
    L.box(x - .02, x + .02, .06, .1, F['z0'] + .03, F['z1'], 'steel', 'n')
for i in range(F['bays']):
    a, b = F['x0'] + i * bw + .025, F['x0'] + (i + 1) * bw - .025
    for y in (q['y'] for q in F['rows']):
        L.box(a, b, y - .03, y - .012, F['z0'] + .03, F['z1'] - .01, 'white'); L.box(a, b, y - .03, y + .03, F['z1'] - .01, F['z1'], 'white')
    L.box(a, b, 2.24, 2.26, F['z0'] + .03, F['z1'] - .06, 'white')
# ---- 영화 소품: 서가 가운데 줄과 그 옆의 영사기. 상표도 글자도 없는 지어낸 물건이다. 굽지 않고 방의 평균 빛으로 비춘다. ----
FP = Mesh('filmprops')
def turned(ax, c, mat, r0, r1, w0, w1, n=20):
    """ax(x, y, z)를 따라 놓인 고리나 원판."""
    at = {'x': lambda u, v, w: (c[0] + w, c[1] + v, c[2] + u), 'y': lambda u, v, w: (c[0] + u, c[1] + w, c[2] + v), 'z': lambda u, v, w: (c[0] + u, c[1] + v, c[2] + w)}[ax]
    p = lambda i, r, w: at(r * math.cos(i / n * math.tau), r * math.sin(i / n * math.tau), w)
    def face(pts, out):
        a, b, d = (Vector(q) for q in pts[:3]); FP.quad(pts if (b - a).cross(d - a).dot(Vector(out)) > 0 else pts[::-1], mat)
    o0, o1 = Vector(at(0, 0, 0)), Vector(at(0, 0, 1)) - Vector(at(0, 0, 0))
    for i in range(n):
        j, mid = i + 1, Vector(p(i + .5, 1, 0)) - o0
        face([p(i, r1, w0), p(j, r1, w0), p(j, r1, w1), p(i, r1, w1)], mid)
        if r0 > 0: face([p(i, r0, w0), p(j, r0, w0), p(j, r0, w1), p(i, r0, w1)], -mid)
        for w, s in ((w0, -1), (w1, 1)):
            face([p(i, r0, w), p(j, r0, w), p(j, r1, w), p(i, r1, w)] if r0 > 0 else [at(0, 0, w), p(i, r1, w), p(j, r1, w)], o1 * s)
def reel(ax, c, R, w, mat='steel', full=.75):
    """필름이 감긴 릴: 가운데와 테두리를 다섯 살이 잇는다."""
    turned(ax, c, 'black', 0, R * full, -w / 2 + .004, w / 2 - .004, 24)
    for s in (-1, 1):
        a, b = sorted((s * w / 2, s * (w / 2 + .004)))
        turned(ax, c, mat, 0, R * .26, a, b, 14); turned(ax, c, mat, R * .88, R, a, b, 28)
        for i in range(5):
            t = i / 5 * math.tau + .3; e = lambda q: {'x': (c[0] + (a + b) / 2, c[1] + math.sin(t) * q, c[2] + math.cos(t) * q), 'y': (c[0] + math.cos(t) * q, c[1] + (a + b) / 2, c[2] + math.sin(t) * q), 'z': (c[0] + math.cos(t) * q, c[1] + math.sin(t) * q, c[2] + (a + b) / 2)}[ax]
            p, q = Vector(e(R * .2)), Vector(e(R * .92)); d = (q - p).normalized(); n = Vector({'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[ax]); side = d.cross(n) * R * .09
            for f in (-1, 1):
                k = n * f * (b - a) / 2; quad = [p - side + k, p + side + k, q + side + k, q - side + k]
                FP.quad([tuple(v) for v in (quad if (quad[1] - quad[0]).cross(quad[2] - quad[0]).dot(n * f) > 0 else quad[::-1])], mat)
def can(x, y, z, R, h=.034, mat='steel'):
    turned('y', (x, y, z), mat, 0, R, 0, h, 28); turned('y', (x, y, z), mat, 0, R + .004, h * .45, h + .003, 28)
def spines(x, y, z, n):
    """등이 보이게 꽂은 DVD"""
    for i in range(n):
        hash_ = (i * 7 + int(x * 13)) % 9; m = ('black', 'case1', 'case2', 'case3', 'black', 'case4', 'case2', 'black', 'case1')[hash_]
        FP.box(x + i * .0215, x + i * .0215 + .019, y, y + .27, z - .19, z, m, 'b'); FP.rect('z', z + .0005, x + i * .0215 + .005, x + i * .0215 + .014, y + .19 - (hash_ % 3) * .03, y + .235, 'white')
def clapper(x, y, z):
    FP.box(x - .15, x + .15, y, y + .2, z - .012, z, 'black'); up = .3
    for yy in (.06, .115, .165): FP.rect('z', z + .001, x - .135, x + .135, y + yy, y + yy + .004, 'white')
    for xx in (-.045, .045): FP.rect('z', z + .001, x + xx, x + xx + .004, y + .06, y + .117, 'white')
    for bar, (px, py, ang) in enumerate(((x - .15, y + .203, 0), (x - .15, y + .236, up))):
        co, si = math.cos(ang), math.sin(ang); q = lambda u, v, w: (px + u * co - v * si, py + u * si + v * co, w)
        for a in range(8):      # 흰 줄과 검은 줄이 엇갈린 막대
            u0, u1 = a * .0375, (a + 1) * .0375; sk = .012
            f = lambda u, v: min(max(u + (sk if v > .015 else -sk) * (1 if bar else -1), 0), .3)
            FP.quad([q(f(u0, 0), 0, z + .002), q(f(u1, 0), 0, z + .002), q(f(u1, .03), .03, z + .002), q(f(u0, .03), .03, z + .002)], 'white' if a % 2 else 'black')
        FP.quad([q(0, .03, z + .002), q(.3, .03, z + .002), q(.3, .03, z - .014), q(0, .03, z - .014)], 'black'); FP.quad([q(.3, 0, z + .002), q(.3, 0, z - .014), q(.3, .03, z - .014), q(.3, .03, z + .002)], 'black')
        FP.quad([q(.3, 0, z - .014), q(0, 0, z - .014), q(0, .03, z - .014), q(.3, .03, z - .014)], 'black')
def cine8(x, y, z):
    """손에 드는 작은 필름 카메라"""
    FP.rbox(x - .13, x + .06, y + .08, y + .23, z - .05, z + .03, 'zinc', .012, 2); FP.box(x - .125, x + .055, y + .12, y + .19, z + .03, z + .034, 'black', 'n')
    turned('x', (x + .06, y + .165, z - .01), 'black', 0, .036, 0, .05, 18); turned('x', (x + .11, y + .165, z - .01), 'steel', .026, .042, 0, .045, 18); turned('x', (x + .11, y + .165, z - .01), 'tramglass', 0, .026, 0, .02, 18)
    FP.rbox(x - .1, x + .05, y + .23, y + .262, z - .03, z + .005, 'black', .006); FP.rbox(x - .06, x - .015, y, y + .09, z - .035, z + .015, 'black', .008)
    turned('y', (x - .038, y, z - .01), 'steel', 0, .06, 0, .008, 20); turned('z', (x - .06, y + .155, z + .034), 'steel', 0, .022, 0, .008, 14)
def horn(x, y, z):
    """감독이 쓰는 확성기. 넓은 쪽이 바닥에 닿게 세운다."""
    FP.tube(x, z, y, y + .02, .115, .112, 'black', 24, False); FP.tube(x, z, y + .02, y + .27, .11, .032, 'case1', 24, False); FP.tube(x, z, y + .27, y + .3, .034, .038, 'black', 16)
F = plan['shelf']; row = F['rows'][1]; zf = F['z1'] - .05; zm = (F['z0'] + F['z1']) / 2 + .02
for i in range(F['bays']):
    a = F['x0'] + i * bw + .06 + (bw - .12) * row['wide'] + .06; y = row['y'] - .012
    if i == 0:
        for j in range(4): can(a + .16 + .008 * (j % 2), y + j * .037, zm, .135, mat='zinc' if j == 1 else 'steel')
        reel('z', (a + .56, y + .172, zm), .168, .03); spines(a + .82, y, zf, 16)
    elif i == 1: clapper(a + .2, y, zf); spines(a + .44, y, zf, 24); can(a + 1.1, y, zm, .11); can(a + 1.1, y + .037, zm, .11, mat='zinc')
    elif i == 2:
        spines(a, y, zf, 14); cine8(a + .56, y, zm)
        for j in range(3): turned('y', (a + .78 + j * .075, y, zm + .04 * (j % 2)), ('case4', 'black', 'case1')[j], 0, .027, 0, .055, 14)
        reel('z', (a + 1.1, y + .125, zm), .12, .02, 'zinc', .6)
    elif i == 3: horn(a + .15, y, zm); reel('z', (a + .5, y + .172, zm), .168, .03, 'zinc', .55); spines(a + .76, y, zf, 20)
    else:
        spines(a, y, zf, 18)
        for j in range(3): can(a + .6, y + j * .037, zm, .135)
        clapper(a + .98, y, zf)
# 서가 옆에 전시한 35 mm 영사기. 렌즈는 동쪽을 보고, 두 릴은 로비에서 둥글게 보인다.
J = plan['projector']; jx, jz, q = J['x'], J['z'], J['half']
FP.rbox(jx - q, jx + q, 0, .1, jz - q, jz + q, 'oak', .01)
FP.rbox(jx - .2, jx + .16, .1, .16, jz - .2, jz + .2, 'black', .015); FP.rbox(jx - .13, jx + .09, .15, .92, jz - .13, jz + .11, 'zinc', .02, 2)
FP.rbox(jx - .16, jx + .16, .9, 1.34, jz - .1, jz + .08, 'zinc', .025, 2); FP.box(jx - .11, jx + .11, .97, 1.27, jz + .08, jz + .086, 'black', 'n')      # 필름이 지나는 문
FP.rbox(jx - .4, jx - .16, .98, 1.4, jz - .13, jz + .11, 'black', .03, 2)      # 등이 든 뒷몸
for i in range(5): FP.box(jx - .37, jx - .19, 1.06 + i * .05, 1.072 + i * .05, jz + .11, jz + .114, 'steel', 'n')
FP.tube(jx - .28, jz - .01, 1.39, 1.52, .05, .05, 'black', 16); FP.tube(jx - .28, jz - .01, 1.53, 1.56, .075, .06, 'black', 16)
turned('x', (jx + .16, 1.17, jz - .01), 'black', 0, .062, 0, .08, 22); turned('x', (jx + .24, 1.17, jz - .01), 'steel', .036, .052, 0, .1, 22); turned('x', (jx + .24, 1.17, jz - .01), 'tramglass', 0, .036, 0, .06, 22)
for yy, rr in ((1.02, .03), (1.12, .024), (1.22, .03)): turned('z', (jx + .03, yy, jz + .086), 'steel', 0, rr, 0, .03, 14)      # 필름을 보내는 톱니바퀴
turned('z', (jx - .07, 1.12, jz + .086), 'case1', 0, .02, 0, .02, 12)
for (cx, cy), full in (((jx + .1, 1.6), .82), ((jx + .2, .62), .5)):
    FP.beam((jx + .02, 1.3 if cy > 1 else .92, jz + .02), (cx, cy, jz + .02), .035, .035, 'steel'); reel('z', (cx, cy, jz + .125), .21, .045, 'steel', full); turned('z', (cx, cy, jz + .02), 'black', 0, .018, 0, .15, 10)
FP.beam((jx + .19, 1.44, jz + .125), (jx + .05, 1.24, jz + .115), .03, .003, 'black'); FP.beam((jx + .05, 1.0, jz + .115), (jx + .28, .74, jz + .125), .03, .003, 'black')      # 필름

# ---- 로비를 채우는 것: 매점 겸 카페, 원탁, 쉼터, 촬영 현장 전시, 화분, 천장에 매단 필름. 큰 판은 방과 함께 굽고, 둥글고 작은 것은 FP에 담는다. ----
Q = plan['lobby']; rot = lambda x, z, a: (x * math.cos(a) + z * math.sin(a), -x * math.sin(a) + z * math.cos(a))
def turn(m, start, x, z, a, y=0):
    """start 뒤에 만든 점을 a만큼 돌려 (x, y, z)에 놓는다."""
    for i in range(start, len(m.v)): p = m.v[i]; u, w = rot(p[0], p[2], a); m.v[i] = (u + x, p[1] + y, w + z)
def easy(x, z, a, mat='seat2'):      # 카페 의자: 가는 쇠다리와 천을 씌운 자리
    s = len(FP.v)
    FP.rbox(-.22, .22, .42, .47, -.22, .22, mat, .02, 2); FP.rbox(-.21, .21, .62, .86, .2, .24, mat, .018, 2, ('X', .14, (0, .6, .2)))
    for u in (-.19, .19):
        FP.beam((u, 0, -.2), (u * .85, .42, -.16), .018, .018, 'black'); FP.beam((u, 0, .24), (u, .84, .23), .018, .018, 'black')
    turn(FP, s, x, z, a)
for i, (x, z) in enumerate(Q['tables']):
    FP.tube(x, z, .72, .75, .38, .38, 'oak', 32); FP.tube(x, z, .02, .72, .028, .028, 'black', 12, False); FP.tube(x, z, 0, .02, .24, .23, 'black', 24)
    easy(x - .74, z, math.pi / 2 + .12 * (-1) ** i, ('seat2', 'seat')[i % 2]); easy(x + .74, z, -math.pi / 2 + .2 * (-1) ** i, ('seat2', 'seat')[i % 2])
    if i % 3 != 2:      # 종이컵과 팝콘 통
        FP.tube(x + .1, z - .08, .75, .86, .03, .04, 'white', 14); FP.tube(x + .1, z - .08, .86, .87, .043, .04, 'case1', 14)
    if i % 2 == 0:
        FP.tube(x - .1, z + .07, .75, .92, .055, .075, 'case1', 12)
        for k in range(16): t = k * 2.4; r = .062 * math.sqrt(k / 16); FP.rbox(x - .1 + r * math.cos(t) - .016, x - .1 + r * math.cos(t) + .016, .905 + .02 * (k % 3), .935 + .02 * (k % 3), z + .07 + r * math.sin(t) - .016, z + .07 + r * math.sin(t) + .016, 'popcorn', .01)
    FP.tube(x, z, 2.5, 6, .006, .006, 'black', 5, False); FP.tube(x, z, 2.28, 2.5, .2, .035, 'bronze', 24, False); FP.quad([(x + .19 * math.cos(-k * math.tau / 20), 2.3, z + .19 * math.sin(-k * math.tau / 20)) for k in range(20)][::-1], 'lamp')
    LAMPS['lobby'].append((x, 2.27, z, .3, .3, 9, (1, .84, .64)))

def plant(x, z, h, seed):
    """큰 화분. 잎은 가운데가 접힌 긴 잎이다."""
    import random; g = random.Random(seed)
    FP.tube(x, z, 0, .46, .2, .26, 'paleconcrete', 24, False); FP.quad([(x + .25 * math.cos(-k * math.tau / 24), .43, z + .25 * math.sin(-k * math.tau / 24)) for k in range(24)], 'bark')
    for s in range(4):
        a = s * math.tau / 4 + g.random(); top = h * (.75 + g.random() * .3); bx, bz = x + .06 * math.cos(a), z + .06 * math.sin(a); tx, tz = x + .22 * math.cos(a), z + .22 * math.sin(a)
        FP.beam((bx, .42, bz), (tx, top, tz), .016, .016, 'bark')
        for k in range(9):
            t = .3 + .7 * k / 8; px, py, pz = bx + (tx - bx) * t, .42 + (top - .42) * t, bz + (tz - bz) * t; b = k * 2.4 + a; L0 = .3 + .16 * g.random(); up = .55 - .9 * g.random()
            d = Vector((math.cos(b), up, math.sin(b))).normalized(); side = Vector((-math.sin(b), 0, math.cos(b))); n = side.cross(d).normalized(); o = Vector((px, py, pz)); P = lambda u, w, e=0: tuple(o + d * L0 * u + side * w * L0 + n * e * L0 - Vector((0, 1, 0)) * (u * u * .3 * L0))
            for f in (1, -1):
                for q in ([P(0, 0), P(.35, f * .2, .06), P(.7, f * .17, .05), P(.72, 0)], [P(.72, 0), P(.7, f * .17, .05), P(1, 0)]):
                    FP.quad(q, 'plant'); FP.quad(q[::-1], 'plant')
for i, (x, z) in enumerate(Q['plants']): plant(x, z, 1.75 + .25 * (i % 3), i + 3)

# 매점 겸 카페. 왼쪽 0.78 m 낮은 자리는 휠체어에 앉아서 쓴다.
K = Q['cafe']; x0, x1, za, zm, zb = K['x0'], K['x1'], K['z0'], K['low'], K['z1']; XB = 24 - T
def slatfront(x, z0, z1, y0, y1):
    n = round((z1 - z0) / .1)
    for i in range(n): FP.box(x - .022, x, y0, y1, z0 + (z1 - z0) * i / n + .012, z0 + (z1 - z0) * (i + 1) / n - .024, 'oak', 'eb')
L.box(x0, x1, .1, 1.05, zm, zb, 'oakside', 'tb'); L.box(x0 + .06, x1, 0, .1, zm, zb, 'black', 'tbs'); FP.rbox(x0 - .06, x1 + .04, 1.05, 1.09, zm - .02, zb, 'paleconcrete', .008); slatfront(x0, zm, zb, .1, 1.05)
L.box(x0 + .3, x1, 0, .74, za, zm, 'oakside', 'tb'); FP.rbox(x0 - .06, x1 + .04, .74, .78, za, zm + .02, 'paleconcrete', .008); L.box(x0, x1, 0, .74, za, za + .04, 'oak', 'tb'); slatfront(x0 + .3, za + .06, zm, .02, .74)
L.box(x1, XB, .1, 1.0, za, za + .05, 'oak', 'bew'); L.box(x1, XB, 1.0, 1.03, za - .01, za + .06, 'bronze', 'ew')      # 안쪽으로 드는 낮은 문
bz0, bz1 = za + .7, zb - .3
L.box(XB - .62, XB, .1, .9, bz0, bz1, 'oakside', 'tbe'); L.box(XB - .56, XB, 0, .1, bz0, bz1, 'black', 'tbe'); FP.rbox(XB - .65, XB, .9, .94, bz0 - .02, bz1 + .02, 'paleconcrete', .008)
L.box(XB - .06, XB, 0, 3.5, za - .3, zb + .05, 'oakside', 'e'); 
nn = round((zb + .35 - za) / .12)
for i in range(nn): z = za - .3 + i * .12; FP.box(XB - .1, XB - .06, 0 if z < bz0 or z > bz1 else .94, 3.5, z + .03, z + .085, 'oak', 'eb')
FP.box(XB - .13, XB - .1, 2.2, 3.1, za + .25, zb - .35, 'black', 'e')      # 차림판. 글자는 사이트가 쓴다
for z in (za + 1.2, (za + zb) / 2, zb - 1.2): FP.tube(x0 + .3, z, 2.62, 6, .006, .006, 'black', 5, False); turned('y', (x0 + .3, 2.42, z), 'bronze', 0, .11, .02, .2, 20); FP.quad([(x0 + .3 + .1 * math.cos(-k * math.tau / 16), 2.435, z + .1 * math.sin(-k * math.tau / 16)) for k in range(16)][::-1], 'lamp'); LAMPS['lobby'].append((x0 + .3, 2.4, z, .2, .2, 14, (1, .84, .64)))
# 팝콘 기계: 붉은 틀, 유리, 데운 등, 쌓인 팝콘
px, pz = XB - .34, zb - 1.0; y = .94
FP.rbox(px - .27, px + .27, y, y + .12, pz - .33, pz + .33, 'case1', .015); FP.rbox(px - .28, px + .28, y + .74, y + .86, pz - .34, pz + .34, 'case1', .02, 2)
for a in (-1, 1):
    for b in (-1, 1): FP.box(px + a * .25 - .012, px + a * .25 + .012, y + .12, y + .74, pz + b * .31 - .012, pz + b * .31 + .012, 'steel', 'tb')
FP.box(px - .22, px + .22, y + .725, y + .738, pz - .28, pz + .28, 'lamp', 't'); FP.rect('x', px + .25, pz - .31, pz + .31, y + .12, y + .74, 'popcorn', -1)
FP.tube(px + .02, pz, y + .46, y + .6, .11, .13, 'steel', 20); FP.beam((px + .02, y + .6, pz), (px + .02, y + .74, pz), .02, .02, 'steel')
import random; g = random.Random(5)
for k in range(150):
    a, b = g.uniform(-.23, .23), g.uniform(-.29, .29); h = .2 * (1 - abs(b) / .4) * (1 - abs(a) / .5) * g.random() ** .3; r = g.uniform(.014, .024)
    FP.rbox(px + a - r, px + a + r, y + .12 + h - r * .5, y + .12 + h + r * 1.4, pz + b - r, pz + b + r, 'popcorn', r * .5)
# 커피 기계, 그라인더, 잔, 과자 진열장, 계산기
cz = za + 2.3; cx = XB - .34
FP.rbox(cx - .24, cx + .26, y + .06, y + .2, cz - .42, cz + .42, 'steel', .015); FP.rbox(cx - .12, cx + .26, y + .2, y + .4, cz - .42, cz + .42, 'steel', .02, 2); FP.rbox(cx - .26, cx + .26, y + .38, y + .5, cz - .44, cz + .44, 'white', .02, 2)
for s in (-.22, .22):
    turned('y', (cx - .19, y + .3, cz + s), 'steel', 0, .035, 0, .08, 16); FP.beam((cx - .2, y + .32, cz + s), (cx - .37, y + .3, cz + s), .024, .02, 'black')
for u, v in ((-.4, .02), (.4, .02), (-.4, -.22), (.4, -.22)): turned('y', (cx + v, y, cz + u), 'black', 0, .022, 0, .06, 10)
FP.rbox(cx - .22, cx + .22, y + .185, y + .2, cz - .34, cz + .34, 'black', .004)
for i in range(18): turned('y', (cx - .14 + (i % 3) * .13, y + .5, cz - .36 + (i // 3) * .14), 'white', 0, .034, 0, .055, 12)
for s in (.62, .84): FP.rbox(cx - .1, cx + .1, y, y + .28, cz + s - .08, cz + s + .08, 'black', .015, 2); FP.tube(cx, cz + s, y + .28, y + .44, .05, .085, 'tramglass', 16); FP.tube(cx, cz + s, y + .44, y + .46, .088, .088, 'black', 16)
for j in range(4):
    for i in range(3): FP.tube(XB - .2 - i * .1, za + 1.05 + j * .1, y, y + .2 + .05 * ((i + j) % 3), .032, .042, ('white', 'case1')[(i + j) % 2], 12)
sz = zm + 1.0      # 과자 진열장은 높은 카운터 위에
FP.rbox(x0 + .06, x1 - .06, 1.09, 1.13, sz - .5, sz + .5, 'steel', .006); FP.rbox(x0 + .06, x1 - .06, 1.42, 1.45, sz - .5, sz + .5, 'steel', .006)
for a in (x0 + .07, x1 - .08):
    for b in (sz - .49, sz + .48): FP.box(a, a + .01, 1.13, 1.42, b, b + .01, 'steel', 'tb')
FP.rect('y', 1.27, x0 + .09, x1 - .09, sz - .47, sz + .47, 'white'); FP.rect('y', 1.268, x0 + .09, x1 - .09, sz - .47, sz + .47, 'white', -1); FP.box(x0 + .1, x0 + .12, 1.405, 1.42, sz - .45, sz + .45, 'lamp', 't')
for lev in (1.13, 1.27):
    for i in range(7):
        for j in range(3):
            u, v = x0 + .18 + j * .15, sz - .4 + i * .132
            if (i // 2 + (lev > 1.2)) % 2: FP.rbox(u - .05, u + .05, lev, lev + .045, v - .035, v + .035, 'pastry', .018, 2)
            else: FP.tube(u, v, lev, lev + .03, .034, .04, 'case4', 12); FP.tube(u, v, lev + .03, lev + .05, .045, .025, 'pastry', 12)
FP.rbox(x0 + .22, x0 + .36, 1.09, 1.11, zb - 1.5, zb - 1.25, 'white', .006); FP.rbox(x0 + .3, x0 + .32, 1.1, 1.36, zb - 1.55, zb - 1.2, 'white', .008, 1, ('Z', -.3, (x0 + .31, 1.1, 0))); FP.tube(x0 + .3, zb - .6, 1.09, 1.33, .09, .1, 'case2', 16)
for i in range(9): a = i * 2.4; FP.beam((x0 + .3, 1.3, zb - .6), (x0 + .3 + .05 * math.cos(a), 1.42 + .02 * (i % 3), zb - .6 + .05 * math.sin(a)), .007, .007, ('white', 'case1')[i % 2])      # 빨대

# 쉼터: 마주 보는 긴 소파 둘, 안락의자 둘, 낮은 탁자, 깔개, 책 읽는 등
R = Q['rug']; L.rect('y', .012, R['x0'], R['x1'], R['z0'], R['z1'], 'carpet'); L.rect('y', .0125, R['x0'] + .12, R['x1'] - .12, R['z0'] + .12, R['z0'] + .18, 'white'); L.rect('y', .0125, R['x0'] + .12, R['x1'] - .12, R['z1'] - .18, R['z1'] - .12, 'white')
def sofa(x, z, a, w, mat, n):
    s = len(FP.v); h = w / 2
    FP.rbox(-h, h, .14, .3, -.4, .42, mat, .03, 2); FP.rbox(-h, h, .28, .74, .24, .44, mat, .06, 3)
    for e in (-1, 1): FP.rbox(min(e * h, e * (h - .17)), max(e * h, e * (h - .17)), .28, .58, -.41, .42, mat, .05, 3); [FP.beam((e * (h - .1), 0, v), (e * (h - .1), .15, v), .03, .03, 'oakside') for v in (-.32, .34)]
    c = (w - .36) / n
    for i in range(n): FP.rbox(-h + .18 + i * c + .006, -h + .18 + (i + 1) * c - .006, .29, .45, -.42, .25, mat, .045, 3); FP.rbox(-h + .19 + i * c, -h + .17 + (i + 1) * c, .43, .76, .12, .27, mat, .05, 3, ('X', .14, (0, .45, .2)))
    turn(FP, s, x, z, a)
for x, z, a, w, n in Q['sofas']: sofa(x, z, math.radians(a), w, 'seat' if n > 1 else 'seat2', n)
tx, tz = Q['low']; FP.rbox(tx - .7, tx + .7, .34, .38, tz - .32, tz + .32, 'oak', .012, 2); [FP.beam((tx + u, 0, tz + v), (tx + u * .94, .34, tz + v * .94), .03, .03, 'oakside') for u in (-.62, .62) for v in (-.26, .26)]
for i, (dx, m) in enumerate(((-.35, 'case2'), (-.33, 'white'), (-.36, 'case4'))): FP.box(tx + dx - .11, tx + dx + .11, .38 + i * .012, .391 + i * .012, tz - .14, tz + .15, m, 'b')
can(tx + .3, .38, tz - .05, .13); reel('y', (tx + .3, .435, tz - .05), .12, .02, 'zinc', .6)
for x, z in Q['reading']: FP.tube(x, z, 0, .025, .15, .15, 'black', 24); FP.tube(x, z, .025, 1.55, .011, .011, 'black', 8, False); FP.tube(x, z, 1.4, 1.68, .2, .13, 'white', 24, False); FP.quad([(x + .19 * math.cos(-k * math.tau / 20), 1.42, z + .19 * math.sin(-k * math.tau / 20)) for k in range(20)][::-1], 'lamp'); LAMPS['lobby'].append((x, 1.38, z, .3, .3, 10, (1, .82, .6)))

# 촬영 현장: 낮은 단 위의 필름 카메라, 조명, 감독 의자
S0 = Q['set']; L.box(S0['x0'], S0['x1'], 0, .1, S0['z0'], S0['z1'], 'oak', 'b'); cx, cz, b = S0['x0'] + 1.4, S0['z0'] + 1.45, .1
s = len(FP.v)
for k in range(3): a = k * math.tau / 3 + .5; FP.beam((.5 * math.cos(a), 0, .5 * math.sin(a)), (.05 * math.cos(a), 1.12, .05 * math.sin(a)), .045, .03, 'oak'); FP.beam((.24 * math.cos(a), .5, .24 * math.sin(a)), (0, .5, 0), .012, .012, 'steel')
FP.tube(0, 0, 1.1, 1.2, .08, .08, 'black', 18); FP.rbox(-.09, .09, 1.2, 1.46, -.2, .16, 'zinc', .02, 2); FP.box(-.095, -.09, 1.24, 1.42, -.16, .12, 'black', 'e')
for z in (-.13, .13): turned('x', (0, 1.6, z), 'black', 0, .15, -.045, .045, 28); turned('x', (0, 1.6, z), 'steel', 0, .03, -.055, .055, 14)      # 필름을 담는 둥근 통 둘
FP.rbox(-.04, .04, 1.44, 1.56, -.1, .1, 'black', .01)
for i, (dx, dy, r, l) in enumerate(((0, 1.33, .05, .2), (-.055, 1.25, .028, .1), (.055, 1.25, .028, .12))): turned('z', (dx, dy, -.2), 'black', 0, r, -l, 0, 20); turned('z', (dx, dy, -.2 - l), 'steel', r * .7, r * 1.08, -.02, .01, 20); turned('z', (dx, dy, -.2 - l), 'tramglass', 0, r * .7, -.004, 0, 18)
FP.box(-.13, .13, 1.4, 1.41, -.52, -.36, 'black'); FP.rbox(-.03, .03, 1.38, 1.44, .16, .24, 'black', .01); FP.beam((.05, 1.18, .08), (.1, 1.02, .55), .02, .02, 'black'); turned('x', (.12, 1.32, .02), 'steel', .035, .045, 0, .015, 18)
turn(FP, s, cx, cz, math.radians(-35), b)
s = len(FP.v)      # 프레넬 조명
for k in range(3): a = k * math.tau / 3; FP.beam((.42 * math.cos(a), 0, .42 * math.sin(a)), (0, .55, 0), .022, .022, 'black')
FP.tube(0, 0, .3, 1.75, .016, .014, 'steel', 10, False); FP.rbox(-.17, .17, 1.72, 2.06, -.12, .18, 'black', .03, 2); turned('z', (0, 1.89, -.12), 'steel', .125, .145, -.03, 0, 26); turned('z', (0, 1.89, -.12), 'lamp', 0, .125, -.012, 0, 26)
for e in (-1, 1): FP.beam((e * .19, 1.72, .02), (e * .19, 1.92, .02), .012, .02, 'steel'); FP.quad([(e * .17, 1.74, -.13), (e * .3, 1.7, -.3), (e * .3, 2.08, -.3), (e * .17, 2.04, -.13)], 'black'); FP.quad([(e * .17, 1.74, -.13), (e * .3, 1.7, -.3), (e * .3, 2.08, -.3), (e * .17, 2.04, -.13)][::-1], 'black')
turn(FP, s, S0['x1'] - .55, S0['z0'] + .65, math.radians(75), b)
s = len(FP.v)      # 감독 의자: 엇갈린 나무 다리와 천
for z in (-.2, .2):
    FP.beam((-.27, .02, z), (.27, .6, z), .035, .022, 'oak'); FP.beam((.27, .02, z), (-.27, .6, z), .035, .022, 'oak')
    for e in (-1, 1): FP.beam((e * .28, .58, z), (e * .28, .8 if z < 0 else 1.14, z), .03, .03, 'oak')
for e in (-1, 1): FP.rbox(e * .28 - .035, e * .28 + .035, .8, .825, -.26, .24, 'oak', .008); FP.beam((e * .28, .03, -.25), (e * .28, .03, .25), .03, .03, 'oak')
FP.rbox(-.27, .27, .585, .6, -.22, .22, 'case1', .005); FP.rbox(-.3, .3, .94, 1.12, .19, .21, 'case1', .005)
turn(FP, s, S0['x1'] - 1.35, S0['z1'] - .75, math.radians(28), b); s = len(FP.v); clapper(0, 0, .0); turn(FP, s, S0['x0'] + .75, S0['z0'] + .5, math.radians(200), b)
for j in range(3): can(S0['x0'] + .5, b + j * .037, S0['z1'] - .5, .15, mat=('steel', 'zinc', 'steel')[j])

# 천장 아래를 물결치며 가로지르는 필름 한 줄
BW, N = .62, 150; X0, X1 = -15.6, 17.4; path = []
for i in range(N + 1): t = i / N; path.append((Vector((X0 + (X1 - X0) * t, 4.75 + .42 * math.sin(t * 9.5), 7.3 + 1.5 * math.sin(t * 6.4 + .6))), .75 * math.sin(t * 8 + 1)))
def across(i):
    p, a = path[i]; d = (path[min(N, i + 1)][0] - path[max(0, i - 1)][0]).normalized(); side = d.cross(Vector((0, 1, 0))).normalized(); up = side.cross(d); return p, side * math.cos(a) + up * math.sin(a), (up * math.cos(a) - side * math.sin(a))
A2 = [across(i) for i in range(N + 1)]
def strip(i, u0, u1, v0, v1, mat, lift):
    """i번째 칸에서 길이 방향 u0..u1, 폭 방향 v0..v1"""
    (p, s1, n1), (q, s2, n2) = A2[i], A2[i + 1]; at_ = lambda u, v, e: tuple(p.lerp(q, u) + s1.lerp(s2, u) * v * BW / 2 + n1.lerp(n2, u) * e)
    for e in (1, -1):
        c = [at_(u0, v0, e * lift), at_(u1, v0, e * lift), at_(u1, v1, e * lift), at_(u0, v1, e * lift)]; n = (Vector(c[1]) - Vector(c[0])).cross(Vector(c[2]) - Vector(c[0]))
        FP.quad(c if n.dot(n1 * e) > 0 else c[::-1], mat)
for i in range(N):
    strip(i, 0, 1, -1, 1, 'black', .002)
    if i % 3 < 2: strip(i, .06 if i % 3 == 0 else 0, 1 if i % 3 == 0 else .94, -.62, .62, ('case4', 'white', 'case2', 'white', 'case1')[(i // 3) % 5], .006)
    for v in (-.86, .86):
        for u in (.1, .6): strip(i, u, u + .28, v - .06, v + .06, 'white', .005)
for i in range(6, N, 23): p = A2[i][0]; FP.beam(tuple(p), (p.x, 6, p.z), .006, .006, 'black')

# ---- 창: 틀은 방에, 유리는 따로 ----
G = Mesh('glass')
for w in D['windows']:
    ax = 'z' if w['z0'] == w['z1'] else 'x'
    at = w['z0'] if ax == 'z' else w['x0']
    a, b = (w['x0'], w['x1']) if ax == 'z' else (w['z0'], w['z1'])
    k = 'refuge' if at == -22 else 'after' if at == 24 and a < 0 else 'lobby'
    out = 1 if at > 0 else -1
    G.rect(ax, at + out * .02, a, b, w['y0'], w['y1'], 'glass', out)
    n = 2 if b - a < 2 else 4
    ups = [(a, a + .05)] + [(a + (b - a) * i / n - .02, a + (b - a) * i / n + .02) for i in range(1, n)] + [(b - .05, b)]      # 세로대는 끝까지, 가로대는 세로대 사이에만. 겹치면 구운 빛이 까매진다
    bars = [(*u, w['y0'], w['y1'], i) for i, u in enumerate(ups)] + [(p[1], q[0], *y, -1) for p, q in zip(ups, ups[1:]) for y in ((w['y0'], w['y0'] + .05), (w['y1'] - .05, w['y1']))]
    for u0, u1, y0, y1, i in bars:
        for mesh, s in ((M[k], -out), (M['ext'], out)):
            lo, hi = sorted((at + out * .02, at + s * .045)); side = [(u0, -1)] * (i > 0) + [(u1, 1)] * (0 <= i < len(ups) - 1)
            mesh.rect(ax, at + s * .045, u0, u1, y0, y1, 'bronze', s)
            other = 'x' if ax == 'z' else 'z'
            for u, d in side: mesh.rect(other, u, *((lo, hi, y0, y1)), 'bronze', d)
            if i < 0: y, d = (y1, 1) if y0 == w['y0'] else (y0, -1); mesh.rect('y', y, *((u0, u1, lo, hi) if ax == 'z' else (lo, hi, u0, u1)), 'bronze', d)

# ---- 상영관 둘 ----
def hall(k):
    H, Q, D2, room = M[k], plan['halls'][k], D['halls'][k], rooms[k]
    cx, big = Q['cx'], k == 'hall'
    W0, W1, back = room['x0'] + T, room['x1'] - T, room['z0'] + T
    a0, a1 = Q['aisle']
    for s in D2['steps']:
        lim = Q['narrow'] - .05 if big and s['x0'] < 0 and s['z1'] <= Q['z0'] + Q['wideFrom'] * Q['depth'] + .01 else 99      # 단의 끝이 옆벽의 바깥 면에 닿으면 벽에 실금이 비친다
        H.box(max(s['x0'], -lim), min(s['x1'], lim), s['y0'], s['y1'], s['z0'], s['z1'], 'carpet', 'bsew')
        if s.get('half'):     # 세로 계단의 디딤판 옆면과 발밑 조명
            top = s['y1'] + Q['rise'] / 2
            H.rect('x', s['x0'], s['z0'], s['z1'], s['y1'], top, 'carpet', 1); H.rect('x', s['x1'], s['z0'], s['z1'], s['y1'], top, 'carpet', -1)
            H.rect('z', s['z0'] - .004, s['x0'] + .08, s['x1'] - .08, s['y1'] - .06, s['y1'] - .04, 'lamp', -1)
    for s in (-1, 1):       # 객석 옆의 벽: 단마다 꺾지 않고 앞에서 뒤까지 비탈 하나로 잇는다
        R = [g for g in D2['guards'] if g.get('rake') and (g['x0'] + g['x1']) * s > 0]
        if not R: continue
        x0, x1, za, zb, ya = R[0]['x0'], R[0]['x1'], R[0]['z0'], R[-1]['z1'], R[0]['y1']; yb = ya + (zb - za) / Q['depth'] * Q['rise']
        def face(f, n, mat): v = [Vector(p) for p in f]; H.quad(f if (v[1] - v[0]).cross(v[2] - v[0]).dot(Vector(n)) > 0 else f[::-1], mat)
        for x, n in ((x0, -1), (x1, 1)):
            face([(x, 0, za), (x, 0, zb), (x, yb, zb), (x, ya, za)], (n, 0, 0), 'hallwall')
            face([(x + n * .02, ya, za - .02), (x + n * .02, yb, zb), (x + n * .02, yb + .04, zb), (x + n * .02, ya + .04, za - .02)], (n, 0, 0), 'oak')
            face([(x, ya, za), (x + n * .02, ya, za), (x + n * .02, yb, zb), (x, yb, zb)], (0, -1, 0), 'oak')
        face([(x0, 0, za), (x1, 0, za), (x1, ya, za), (x0, ya, za)], (0, 0, -1), 'hallwall')
        face([(x0 - .02, ya, za - .02), (x1 + .02, ya, za - .02), (x1 + .02, ya + .04, za - .02), (x0 - .02, ya + .04, za - .02)], (0, 0, -1), 'oak')
        face([(x0 - .02, ya + .04, za - .02), (x1 + .02, ya + .04, za - .02), (x1 + .02, yb + .04, zb), (x0 - .02, yb + .04, zb)], (0, 1, 0), 'oak')
    for g in D2['guards']:
        if g.get('rake'): continue
        if g.get('shaft'): H.box(g['x0'], g['x1'], g['y0'], g['y1'], g['z0'], g['z1'], 'hallwall', 'bt'); continue
        under = g.get('under')      # 뒷줄 밑의 통로 벽
        H.box(g['x0'], g['x1'], g['y0'], g['y1'], g['z0'], g['z1'], 'oak' if under else 'hallwall', 'bt' if under else '' if g['y0'] else 'b')
        if not under and g['y1'] % 1 > .3: H.rbox(g['x0'] - .02, g['x1'] + .02, g['y1'], g['y1'] + .04, g['z0'], g['z1'], 'zinc' if abs(g['y1'] - D['liftTop'] + .02) < .001 else 'oak', .01)      # 승강기 앞 문턱은 금속
    if big:
        mouth = Q['z0'] + Q['wideFrom'] * Q['depth']
        for s in (-1,):         # 서쪽 옆 통로의 천장과 벽 아래 긴 조명
            a, b = sorted((s * (Q['narrow'] - .12), s * Q['wide']))
            H.rect('y', Q['headroom'], a, b, mouth, -T, 'black', -1)
            H.rect('x', s * (Q['narrow'] + .004), mouth + .2, -.5, .12, .15, 'lamp', s)
            LAMPS[k].append((s * (Q['narrow'] + .06), .3, mouth / 2, -mouth - 1, .06, 90, (1, .86, .7), s))
            H.rect('y', Q['headroom'] - .005, s * 17.2 - .06, s * 17.2 + .06, mouth + .5, -.7, 'lamp', -1)
            LAMPS[k].append((s * 17.2, Q['headroom'] - .03, mouth / 2, .12, -mouth - 1.2, 70, (1, .86, .7)))
        # 휠체어 승강기: 객석 밑의 통에 든다. 바닥이 타고 오르는 기둥 둘과, 통 안의 조명
        l = plan['lift']; ym = D['liftTop']
        for z in (l['z0'] + .35, l['z1'] - .4): H.box(l['x1'] - .07, l['x1'], 0, ym + .4, z, z + .06, 'steel', 'be')
        H.box(l['x1'] - .03, l['x1'], 2.3, 2.36, l['z0'] + .1, l['z1'] - .1, 'lamp', 'e')
        LAMPS[k].append((l['x1'] - .08, 2.33, (l['z0'] + l['z1']) / 2, .06, 1.3, 9, (1, .86, .7), -1))
    for x, y, z in D2['bays']:   # 휠체어 자리의 바닥 표시
        for a, b, c, d in ((x - .43, x + .43, z - .7, z - .67), (x - .43, x + .43, z + .4, z + .43), (x - .43, x - .4, z - .67, z + .4), (x + .4, x + .43, z - .67, z + .4)): H.rect('y', y + .004, a, b, c, d, 'white')
    # 뒤쪽 벽의 영사 창
    P2 = Q['port']; e = 1 if big else .5; zb = room['z1'] - T
    H.box(cx - 3.2 * e, cx + 3.2 * e, P2['y'] - .65 * e, P2['y'] + .65 * e, zb - .3, zb, 'black', 's')
    H.box(cx - 3 * e, cx + 3 * e, P2['y'] - .5 * e, P2['y'] + .5 * e, zb - .32, zb - .3, 'bronze', 's')
    for x in (-1.5 * e, 1.5 * e): H.rect('z', zb - .325, cx + x - 1.1 * e, cx + x + 1.1 * e, P2['y'] - .35 * e, P2['y'] + .35 * e, 'black', -1)
    S = Q['screen']
    sx, y0, y1, z, f = S['w'] / 2, S['y'], S['y'] + S['h'], S['z'], .5 if big else .25
    H.rect('z', z - .16, W0, W1, 0, room['h'] - .1, 'black')
    for a, b, c, d in ((-sx - f, -sx, y0 - f, y1 + f), (sx, sx + f, y0 - f, y1 + f), (-sx, sx, y0 - f, y0), (-sx, sx, y1, y1 + f)): H.box(cx + a, cx + b, c, d, z - .05, z + .25, 'black', 'n')
    st = 3 if big else 1.6
    H.box(W0, W1, 0, f, z - .15, z + st, 'black', 'nbwe')
    # 막이 걸리는 봉과 그 앞의 가림막
    H.box(cx - sx - (2.6 if big else 1.3), cx + sx + (2.6 if big else 1.3), y1 + f + .1, y1 + f + (1.4 if big else .6), z + 1, z + 1.1, 'black')
    # 옆벽: 흡음 패널과 그 사이의 세로 조명
    pw, top = Q['panel']['w'] / 2, Q['panel']['top']
    for w in D2['panels']:
        X = W1 if w['side'] > 0 else W0; lo, hi = sorted((X, X - w['side'] * .16)); zc = w['z']
        H.rbox(lo, hi, w['y0'], w.get('y1', top), zc - pw, zc + pw, 'hallpanel' if big else 'hallpanel2', .04)
        if big and 'y1' not in w: H.rbox(lo, hi, 12.5, 22.5, zc - pw, zc + pw, 'hallpanel', .04)
    for w in D2['lights']:
        X = W1 if w['side'] > 0 else W0; lo, hi = sorted((X, X - w['side'] * .05)); long = w['y1'] - w['y0']
        H.box(lo, hi, w['y0'], w['y1'], w['z'] - .03, w['z'] + .03, 'lamp')
        LAMPS[k].append((X - w['side'] * .1, (w['y0'] + w['y1']) / 2, w['z'], .06, long, 190 if big else 46, (1, .82, .62), -w['side']))
    for x, zc in ([(x, z) for x in range(-15, 16, 6) for z in range(-34, 0, 6)] if big else [(cx + x, z) for x in (-5, 0, 5) for z in (-14, -10, -6, -2, 2)]):
        h = room['h']
        H.tube(x, zc, h - .14, h, .22, .22, 'black', 10, False)
        H.rect('y', h - .1, x - .15, x + .15, zc - .15, zc + .15, 'lamp', -1)
        LAMPS[k].append((x, h - .2, zc, .5, .5, 620 if big else 95, (1, .9, .78)))
for k in HALLS: hall(k)

# ---- 퇴장 통로 ----
A = M['after']
E = plan['boards']['echo']
dusk = lambda z: .22 * (1.3 / .22) ** ((z + 35.8) / 35.6)      # 조명의 세기. 상영관 문 쪽이 가장 어둡고 로비로 갈수록 여섯 배까지 밝아져, 눈이 걸으면서 적응한다
for zc in E['z']:
    A.box(19.2, 19.26, E['y0'] - .12, E['y1'] + .12, zc - E['w'] / 2 - .12, zc + E['w'] / 2 + .12, 'oak', 'w')
    A.box(19.2, 19.42, E['y1'] + .42, E['y1'] + .5, zc - E['w'] / 2, zc + E['w'] / 2, 'bronze', 'w')
    A.rect('y', E['y1'] + .415, 19.24, 19.4, zc - E['w'] / 2, zc + E['w'] / 2, 'lamp', -1)
    LAMPS['after'].append((19.33, E['y1'] + .4, zc, .12, E['w'], 13 * dusk(zc), (1, .86, .7)))
A.box(23.5, 23.8, 4.28, 4.34, -35.8, -.2, 'plaster', 'e')
A.rect('y', 4.345, 23.52, 23.78, -35.8, -.2, 'lamp', 1)
for i in range(18): zc = -34.8 + i * 1.97; LAMPS['after'].append((23.65, 4.36, zc, .2, 1.97, 15 * dusk(zc), (1, .88, .74), 'up'))
# 긴 의자 밑에 숨긴 발밑 조명
for b in plan['benches']:
    if b['x0'] > 20: zc = (b['z0'] + b['z1']) / 2; LAMPS['after'].append(((b['x0'] + b['x1']) / 2, .34, zc, .3, b['z1'] - b['z0'] - .2, 6 * dusk(zc), (1, .82, .62)))
# 창에는 빛을 막는 천을 내려 둔다. 어두운 상영관에서 나온 눈이 바깥 빛을 바로 보지 않는다
for w in plan['windows']:
    if w['at'] == 24:
        for c in w['c']: A.box(23.74, 23.77, w['y0'] - .06, w['y1'] + .02, c - w['w'] / 2 - .08, c + w['w'] / 2 + .08, 'plaster'); A.rbox(23.7, 23.8, w['y1'] + .02, w['y1'] + .12, c - w['w'] / 2 - .1, c + w['w'] / 2 + .1, 'bronze', .01)
for zc in range(-34, 0, 4): A.box(19.2, 23.8, 4.34, 4.5, zc - .06, zc + .06, 'oak', 'twe')

# ---- 대피 공간: 뒤쪽 휠체어석과 같은 높이의 방 ----
V, Q = M['refuge'], plan['refuge']; vx0, vx1, vz0, vz1, vy = -22 + T, -19 - T, rooms['refuge']['z0'] + T, -12 - T, Q['top']
for a, b, c, d in ((vx0, vx0 + .015, vz0, vz1), (vx1 - .015, vx1, vz0, -15.55), (vx1 - .015, vx1, -14.45, vz1)): V.box(a, b, vy, vy + .1, c, d, 'bronze', 'b')
V.box(vx0, vx1, vy, vy + .1, vz1 - .015, vz1, 'bronze', 'b')
for x, z in Q['spots']:      # 휠체어가 기다리는 자리
    for a, b, c, d in ((x - .47, x + .47, z - .68, z - .63), (x - .47, x + .47, z + .63, z + .68), (x - .47, x - .42, z - .63, z + .63), (x + .42, x + .47, z - .63, z + .63)): V.rect('y', vy + .003, a, b, c, d, 'white')
b = Q['bench']; V.rbox(b['x0'], b['x0'] + .03, vy + .41, vy + .47, b['z0'], b['z1'], 'bronze', .006)   # 벽에 접혀 있는 의자 둘: 앉을 때만 내리고 일어서면 저절로 접힌다
for i in range(2): z = b['z0'] + i * .45; V.rbox(b['x0'] + .03, b['x1'], vy + .44, vy + .86, z, z + .43, 'oak', .012); V.box(b['x0'], b['x0'] + .03, vy + .47, vy + .82, z + .19, z + .24, 'bronze', 'e')
z = Q['phone']      # 인터폰: 앉아서도 서서도 닿는 높이의 붉은 단추, 말하는 구멍, 켜진 불
V.rbox(vx1 - .05, vx1, vy + .88, vy + 1.36, z - .12, z + .12, 'steel', .008); V.box(vx1 - .066, vx1 - .05, vy + .94, vy + 1.05, z - .055, z + .055, 'case1', 'e'); V.box(vx1 - .053, vx1 - .05, vy + 1.29, vy + 1.31, z - .06, z + .06, 'lamp', 'e')
for i in range(5): V.box(vx1 - .052, vx1 - .05, vy + 1.1 + i * .03, vy + 1.112 + i * .03, z - .07, z + .07, 'black', 'e')
# 문 옆의 소화기 둘
for zz in (-12.55, -12.3): V.tube(vx1 - .16, zz, vy + .04, vy + .46, .075, .075, 'case1', 18); V.tube(vx1 - .16, zz, vy + .46, vy + .54, .035, .02, 'black', 12); V.beam((vx1 - .16, vy + .53, zz), (vx1 - .28, vy + .56, zz), .02, .015, 'black')
V.rbox(-21.6, -19.4, 5.94, 6, -14.6, -14.44, 'bronze', .01); V.rect('y', 5.938, -21.55, -19.45, -14.58, -14.46, 'lamp', -1); LAMPS['refuge'].append((-20.5, 5.92, -14.52, 2.1, .12, 60, (1, .95, .87)))

# ---- 외형 ----
X = M['ext']
HOLES = [(d['axis'], d['at'], d['c'] - d['w'] / 2, d['c'] + d['w'] / 2, d.get('y', 0) + d['h']) for d in plan['doors']] + [(w['axis'], w['at'], c - w['w'] / 2, c + w['w'] / 2, w['y1']) for w in plan['windows'] for c in w['c']]
def fin(x, z, dx, dz, y0, top=26.5):
    ax, at, u = ('x', x, z) if dx else ('z', z, x)
    for a, b, c, d, h in HOLES:      # 세로 외장재가 문이나 창 앞을 지나가면 멈춘다
        assert a != ax or abs(b - at) > .3 or not c - .1 < u < d + .1 or y0 >= h, f'외장재가 문이나 창을 가린다: {ax} {at} {u:.2f}'
    X.box(x - (.05 if dx == 0 else 0) - (.16 if dx < 0 else 0), x + (.05 if dx == 0 else 0) + (.16 if dx > 0 else 0), y0, top,
          z - (.05 if dz == 0 else 0) - (.16 if dz < 0 else 0), z + (.05 if dz == 0 else 0) + (.16 if dz > 0 else 0), 'zinc', 'b')
def over(at, u):      # 포치 위에서 시작한다. 대피 공간이 붙은 곳에서는 그 지붕 위에서 시작한다
    if at == -19 and rooms['refuge']['z0'] - .3 < u < -11.7: return 6.5
    return next((c['y1'] for c in plan['canopies'] if min(abs(c['x1'] - at), abs(c['x0'] - at)) < .3 and c['z0'] - .1 < u < c['z1'] + .1), 0)
u = -18.6
while u < 18.7: fin(u, .2, 0, 1, 6.5); fin(u, -42.2, 0, -1, 0); u += .93
u = -41.6
while u < 0: fin(-19.2, u, -1, 0, over(-19, u)); fin(19.2, u, 1, 0, 5 if u > -36.2 else 0); u += .93
u = 24.4
while u < 38.5: fin(u, -18.2, 0, -1, 0, 9.5); fin(u, 4.8, 0, 1, 0 if u > 24.6 else 6.5, 9.5); u += .93
u = -17.7
while u < 4.6: fin(38.6, u, 1, 0, over(38.4, u), 9.5); fin(23.8, u, -1, 0, 5 if u < .2 else 6.5, 9.5); u += .93
# 물막이: 높이 plan['barrier']의 판은 바깥으로 난 문의 문턱 속에 서 있다가 물이 차면 곧게 올라오고, 판이 타는 홈은 문 옆 벽 속에 있다.
# 평소에는 문 앞에 1.2 cm 폭의 배수 틈만 보인다. 문턱 뚜껑의 이음매는 화면의 점보다 가늘어 점선처럼 깜빡이므로 그리지 않는다. 바닥 포장보다 위에 그려야 해서 따로 묶는다(src/cinema.ts).
for d in plan['doors']:
    if 'outside' not in (d['from'], d['to']) or d.get('y'): continue      # 3.5 m 높이의 경사로 문에는 물이 닿지 않는다
    o = 1 if d['at'] > 0 else -1
    def line(u0, u1, v0, v1):
        v = sorted((d['at'] + o * v0, d['at'] + o * v1))
        M['inlay'].rect('y', .003, *((u0, u1, *v) if d['axis'] == 'z' else (*v, u0, u1)), 'black')
    c, w = d['c'], d['w'] / 2
    line(c - w - .3, c + w + .3, T + .03, T + .042)
# ---- 경사로: 기울기 1/12, 0.7 m 내려갈 때마다 1.5 m 참. 길 양옆은 낮은 돌벽이고, 손잡이 두 줄과 발밑 조명은 벽 안쪽에 붙인다 ----
def walkway(line, half, wall, sides=(1, 1)):      # line: (x, z, 바닥 높이, 벽 윗선). sides는 왼쪽과 오른쪽 벽을 둘지
    P = [Vector((a[0], 0, a[1])) for a in line]; N = []
    for i in range(len(P)):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); N.append(Vector((t.z, 0, -t.x)))      # 가는 쪽의 왼쪽
    at = lambda i, o, y: (P[i].x + N[i].x * o, y, P[i].z + N[i].z * o)
    def q(a, b, c, d, m, up=None):
        f = [a, b, c, d]; n = (Vector(b) - Vector(a)).cross(Vector(c) - Vector(a))
        X.quad(f if n.dot(Vector(up)) > 0 else f[::-1], m)
    for i in range(len(P) - 1):
        k = i + 1; y, v, u, w = line[i][2], line[k][2], line[i][3], line[k][3]
        if (P[k] - P[i]).length < .01: continue
        q(at(i, half, y), at(i, -half, y), at(k, -half, v), at(k, half, v), 'paleconcrete', (0, 1, 0))
        for sg, on in ((1, sides[0]), (-1, sides[1])):
            n = N[i] * sg; o, e = sg * half, sg * (half + wall)
            if on != 0:      # 발밑 조명. on이 2면 벽은 옆길이 이미 세웠다
                q(at(i, o - sg * .004, y + .18), at(k, o - sg * .004, v + .18), at(k, o - sg * .004, v + .205), at(i, o - sg * .004, y + .205), 'lamp', -n)
            if on == 2: continue
            if not on: q(at(i, o, -.1), at(k, o, -.1), at(k, o, v), at(i, o, y), 'limestone', n); continue
            q(at(i, e, -.1), at(k, e, -.1), at(k, e, w), at(i, e, u), 'limestone', n); q(at(i, o, y), at(k, o, v), at(k, o, w), at(i, o, u), 'limestone', -n)
            q(at(i, e + sg * .02, u + .035), at(k, e + sg * .02, w + .035), at(k, o - sg * .02, w + .035), at(i, o - sg * .02, u + .035), 'bronze', (0, 1, 0))
            for r, nn in ((e + sg * .02, n), (o - sg * .02, -n)): q(at(i, r, u - .01), at(k, r, w - .01), at(k, r, w + .035), at(i, r, u + .035), 'bronze', nn)
    for i, back in ((0, -1), (len(P) - 1, 1)):      # 벽의 양 끝
        t = Vector((-N[i].z, 0, N[i].x)) * back; y, u = line[i][2], line[i][3]
        for sg, on in ((1, sides[0]), (-1, sides[1])):
            if on == 1:
                q(at(i, sg * half, -.1), at(i, sg * (half + wall), -.1), at(i, sg * (half + wall), u + .035), at(i, sg * half, u + .035), 'limestone', t)
                f = [Vector(at(i, sg * (half - .02), u - .01)), Vector(at(i, sg * (half + wall + .02), u - .01)), Vector(at(i, sg * (half + wall + .02), u + .035)), Vector(at(i, sg * (half - .02), u + .035))]; q(*[tuple(v + t * .002) for v in f], 'bronze', t)      # 상판의 마구리
Z, J = D['ramp'], plan['refuge']['ramp']; half, wall, tz0, tz1, ty = J['half'], J['wall'], Z['turn']['z0'], Z['turn']['z1'], Z['turn']['y']
def line(a): return [(p['x'], p['z'], p['y'], p['top']) for p in a]
split = next(i for i, p in enumerate(Z['outer']) if p['z'] >= Z['inner'][0]['z'] - .01)      # 안쪽 길과 벽 하나를 함께 쓰는 곳까지
walkway(line(Z['inner']), half, wall); walkway(line(Z['outer'][:split + 1]), half, wall, (2, 1)); # 대피 공간의 벽과 겹치는 데서는 낮은 벽과 상판을 세우지 않는다. 건물 모서리에서 다시 시작한다
low = line(Z['outer'][split:]); zs = rooms['refuge']['z1'] + T; a, b = low[0], low[1]; f = (zs - a[1]) / (b[1] - a[1]); assert 0 < f < 1
mid = tuple(u + (v - u) * f for u, v in zip(a, b)); walkway([a, mid], half, wall, (2, 1)); walkway([mid] + low[1:], half, wall)
east, west, t1, t0 = J['in'] + half + wall, J['out'] - half - wall, Z['inner'][-1]['top'], Z['outer'][0]['top']      # 도는 참
walkway([(east, (tz0 + tz1) / 2, ty, t1), (west, (tz0 + tz1) / 2, ty, t0)], half, wall, (0, 1))
for x0, x1, t in ((west, west + wall, t0), (east - wall, east, t1)):
    X.box(x0, x1, -.1, t, tz0 - wall, tz1, 'limestone', 'b'); X.box(x0 - .02, x1 + .02, t - .01, t + .035, tz0 - wall - .02, tz1, 'bronze')
def rail(path, hs=(.86, .65), s=.02):      # 손잡이 두 줄. path는 (x, 바닥 높이, z, 벽 쪽). 꺾이는 곳마다 둥글게 휘어 끊기지 않는다
    A = [Vector(p[:3]) for p in path]; P = [A[0]]
    for a, b, c in zip(A, A[1:], A[2:]):
        u, v = a - b, c - b; turn = Vector((u.x, 0, u.z)).normalized().dot(Vector((v.x, 0, v.z)).normalized()) > -.9
        if u.normalized().dot(v.normalized()) < -.99999: P.append(b); continue
        l = min(.13 if turn else .3, u.length * .48, v.length * .48); e, g = b + u.normalized() * l, b + v.normalized() * l
        P += [e * (1 - k) ** 2 + b * 2 * k * (1 - k) + g * k * k for k in (i / 8 for i in range(9))]
    P.append(A[-1]); n = 10
    for h in hs:
        rings = []
        for i, p in enumerate(P):
            t = ((p - P[i - 1]).normalized() if i else Vector()) + ((P[i + 1] - p).normalized() if i + 1 < len(P) else Vector()); t.normalize()
            o = Vector((t.z, 0, -t.x)).normalized(); up = t.cross(o); c = p + Vector((0, h, 0))
            rings.append((c, [c + (o * math.cos(k * math.tau / n) + up * math.sin(k * math.tau / n)) * s for k in range(n)]))
        for (c, R), (d, S) in zip(rings, rings[1:]):
            for j in range(n):
                k = (j + 1) % n; f = [R[j], R[k], S[k], S[j]]; mid = sum(f, Vector()) / 4 - (c + d) / 2
                X.quad([tuple(v) for v in (f if (f[1] - f[0]).cross(f[2] - f[0]).dot(mid) > 0 else f[::-1])], 'timber')
    for p, q, w in zip(path, path[1:], path):      # 벽에 붙드는 받침
        if not w[3]: continue
        d = Vector(q[:3]) - Vector(p[:3]); n = max(1, round(d.length / 1.5))
        for i in range(n):
            c = Vector(p[:3]) + d * (i + .5) / n; g = Vector(w[3])
            for h in hs: X.beam(tuple(c + Vector((0, h - .03, 0))), tuple(c + g * .08 + Vector((0, h - .03, 0))), .014, .022, 'bronze')
g, IN, OUT = .075, [(p['z'], p['y']) for p in Z['inner']], [(p['z'], p['y']) for p in Z['outer']]
def side(x, pts, w): return [(x, y, z, (w, 0, 0)) for z, y in pts]
xa, xb, xc, xd = J['in'] + half - g, J['in'] - half + g, J['out'] + half - g, J['out'] - half + g; (za, ya), (ze, ye) = IN[0], OUT[-1]; za -= .06; ze -= .06
top, low = [(za, ya)] + IN[1:], OUT[:-1] + [(ze, ye + .06 / 12)]
# 바깥 벽: 문 옆에서 시작해 참의 두 모서리를 돌아 땅까지. 가운데 벽: 벽 끝을 감싸 돈다. 네 끝은 모두 벽 쪽으로 말아 넣는다
rail([(xa + g, ya, za, 0)] + side(xa, top[:-1], 1) + side(xa, top[-1:], 1) + [(xa, ty, tz0 + g, (0, 0, -1)), (xd, ty, tz0 + g, (-1, 0, 0))] + side(xd, low[:-1], -1) + [(xd, low[-1][1], ze, 0), (xd - g, low[-1][1], ze, 0)])
rail([(xb - g, ya, za, 0)] + side(xb, top[:-1], -1) + [(xb, ty, tz1 - g, (0, 0, 1)), (xc, ty, tz1 - g, (1, 0, 0))] + side(xc, low[1:-1], 1) + [(xc, low[-1][1], ze, 0), (xc + g, low[-1][1], ze, 0)])
for x, n in ((J['in'] + half - .004, -1), (J['out'] - half + .004, 1)):      # 참의 양옆 벽에도 발밑 조명을 잇는다
    f = [(x, ty + .18, tz0), (x, ty + .18, tz1), (x, ty + .205, tz1), (x, ty + .205, tz0)]; X.quad(f[::-1] if n > 0 else f, 'lamp')
# 전기와 기계는 물이 닿지 않는 지붕 위에 둔다.
for a, b, c, d, h in ((8, 11.4, 1.4, 3.8, 1.9), (12.4, 15.8, 1.4, 3.8, 1.9), (8, 15.8, 5, 6.4, 1.2)):
    X.box(a, b, 6.45, 6.45 + h, c, d, 'zinc', 'b')
    for i in range(int(h / .2) - 1): X.box(a + .2, b - .2, 6.6 + i * .2, 6.66 + i * .2, d, d + .04, 'bronze', 'n')
# 포치: 밖으로 난 문마다 지붕을 달고 나무 천장에 조명을 넣는다. 정문은 벽에서 내밀고, 비상구도 기둥 없이 벽에서 내민다.
for i, c in enumerate(plan['canopies']):
    X.rbox(c['x0'], c['x1'], c['y0'], c['y1'], c['z0'], c['z1'], 'bronze', .03)
    m = .2 if i == 0 else .1
    X.rect('y', c['y0'] - .002, c['x0'] + m, c['x1'] - m, c['z0'] + m, c['z1'] - m, 'timber', -1)
    cx, cz = (c['x0'] + c['x1']) / 2, (c['z0'] + c['z1']) / 2
    for xx in ((-3, -1, 1, 3) if i == 0 else ()): X.rect('y', c['y0'] - .007, xx - .6, xx + .6, 16.2, 16.28, 'lamp', -1)
    if i: X.rect('y', c['y0'] - .007, *((cx - .6, cx + .6, cz - .04, cz + .04) if c['x1'] - c['x0'] > c['z1'] - c['z0'] else (cx - .04, cx + .04, cz - .6, cz + .6)), 'lamp', -1)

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

LF = Mesh('lift')       # 가운데가 원점인 승강기 바닥
l = plan['lift']; lx, lz = (l['x1'] - l['x0']) / 2 - .02, (l['z1'] - l['z0']) / 2 - .02
LF.box(-lx, lx, -.05, .006, -lz, lz, 'zinc'); LF.box(-lx, lx, .006, .01, lz - .1, lz - .04, 'tactile', 'b'); LF.box(-lx + .04, -lx + .1, .006, .01, -lz + .06, lz - .1, 'tactile', 'b')
for y0, y1 in ((1.05, 1.1), (.55, .58), (.1, .13)):      # 문이 있는 서쪽만 트인 난간
    for z in (-lz, lz - .04): LF.box(-lx, lx, y0, y1, z, z + .04, 'steel')
    LF.box(lx - .04, lx, y0, y1, -lz + .04, lz - .04, 'steel')
for x, z in ((-lx, -lz), (0, -lz), (lx - .04, -lz), (lx - .04, 0), (lx - .04, lz - .04), (0, lz - .04), (-lx, lz - .04)): LF.box(x, x + .04, 0, 1.05, z, z + .04, 'steel', 'bt')
LF.box(lx - .12, lx - .04, .82, 1.0, .1, .34, 'white'); LF.box(lx - .125, lx - .12, .88, .94, .19, .25, 'lamp')
GT, gw = Mesh('gate'), l['x1'] - l['x0']      # 승강기 문: 둘레의 낮은 벽과 같은 높이의 나무 판. 원점이 돌쩌귀이고 x쪽으로 닫힌다
GT.box(.01, gw - .01, .04, .95, -.03, .03, 'oak'); GT.rbox(0, gw, .95, .99, -.045, .045, 'oak', .008)
def drape(name, folds, deep):      # 폭 1, 높이 1인 막. 사이트가 크기를 정하고 옆으로 걷는다
    c, n = Mesh(name), folds * 8
    f = lambda i: (i / n, deep * (math.sin(i / 8 * math.tau) + .25 * math.sin(i / 8 * math.tau * .37 + 1)))
    for i in range(n):
        (xa, za), (xb, zb) = f(i), f(i + 1)
        c.quad([(xa, 0, za), (xb, 0, zb), (xb, 1, zb), (xa, 1, za)], 'curtain')
    return c
CA, CB = drape('curtain', 34, .16), drape('curtain2', 16, .09)
meshes = {k: m.make() for k, m in M.items()}
glass, chair, kb, kh, slats, *extra = [m.make() for m in (G, C, KB, KH, SL, LF, GT, FP, CA, CB)]
for o in extra[3:]:      # 막의 주름은 부드럽게
    for p in o.data.polygons: p.use_smooth = True
    o.data.validate(); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')

# ---- 빛 굽기 ----
occl = []
def link(ob, x, y, z):
    o = bpy.data.objects.new('occl', ob.data); o.location = (x, -z, y); bpy.context.scene.collection.objects.link(o); occl.append(o)
for k in HALLS:
    for x, y, z in D['halls'][k]['chairs']: link(chair, x, y, z)
for k in plan['kiosks']: link(kb, k['x'], 0, k['z']); link(kh, k['x'], 0, k['z'])
for o in (glass, chair, kb, kh, slats, *extra): o.hide_render = o.name != 'filmprops'      # 로비 가구는 바닥에 그림자를 남긴다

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

def screen_light(k):
    S = plan['halls'][k]['screen']
    a = bpy.data.lights.new('s', 'AREA'); a.shape = 'RECTANGLE'; a.size, a.size_y, a.energy, a.color = S['w'], S['h'], 19.5 * S['w'] * S['h'], (1, .97, .93)
    o = bpy.data.objects.new('s', a); o.location = (plan['halls'][k]['cx'], -(S['z'] + .3), S['y'] + S['h'] / 2); o.rotation_euler = (math.pi / 2, 0, math.pi)
    sc.collection.objects.link(o); return [o]

SIZE = {'lobby': 2048, 'hall': 2048, 'after': 2048, 'hall2': 1024, 'refuge': 1024}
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
    clean = denoise(rgb); rgb = clean if DRAFT or room == 'after' else clean * .85 + smooth(rgb, mask) * .15
    top = float(np.percentile(rgb.max(2)[mask[..., 0] > 0], 97.5 if room == 'after' else 99.7))
    enc = np.sqrt(np.clip(rgb / top, 0, 1))
    from PIL import Image
    Image.fromarray((enc[::-1] * 255 + .5).astype(np.uint8)).save(os.path.join(ROOT, f'public/model/{room}-{layer}.webp'), quality=86, method=6)
    med = float(np.median(rgb.mean(2)[mask[..., 0] > 0]))
    meta.setdefault(room, {})[layer] = round(top, 3)
    print(f'빛 {room} {layer}: {time.time() - t:.0f}초, 가장 밝은 값 {top:.2f}, 가운데 {med:.3f}', flush=True)
    for o in objs: bpy.data.objects.remove(o)
    bpy.data.images.remove(img)
    json.dump(meta, open(metaf, 'w'))      # 도중에 끊겨도 이미 구운 방은 쓸 수 있게

for room in ('lobby', 'hall', 'after', 'hall2', 'refuge'): unwrap(meshes[room])

def share_light():
    """루버의 살이 뒤판의 구운 빛을 같은 자리에서 읽게 한다."""
    me, src = slats.data, meshes['lobby'].data
    lay, mi = src.uv_layers['light'].data, src.materials.find('oakback')
    maps = []
    for p in src.polygons:
        if p.material_index != mi: continue
        pts = [(src.vertices[src.loops[i].vertex_index].co, lay[i].uv) for i in p.loop_indices]
        A = np.array([[c.x, c.z, 1] for c, _ in pts]); B = np.array([list(u) for _, u in pts])
        maps.append((A[:, 0].min(), A[:, 0].max(), A[:, 1].min(), A[:, 1].max(), np.linalg.lstsq(A, B, rcond=None)[0]))
    assert len(maps) == len(cells)
    out = me.uv_layers.new(name='light').data
    for p in me.polygons:
        c = p.center; q = min(maps, key=lambda m: max(m[0] - c.x, c.x - m[1], 0) + max(m[2] - c.z, c.z - m[3], 0))
        for i in p.loop_indices:
            v = me.vertices[me.loops[i].vertex_index].co
            out[i].uv = np.array([min(max(v.x, q[0] + .03), q[1] - .03), min(max(v.z, q[2] + .03), q[3] - .03), 1]) @ q[4]
share_light()
for room in BAKE:
    if room == 'none': continue
    for k, o in meshes.items(): o.hide_render = False
    for layer in ('lamp', 'screen' if room in HALLS else 'day'):
        if ONLY and layer != ONLY: continue
        bake(room, layer, {'lamp': lambda: lights(room), 'screen': lambda: screen_light(room), 'day': lambda: []}[layer](), 1.6 if layer == 'day' else 0)

for o in occl + [ground]: bpy.data.objects.remove(o)
export(os.path.join(ROOT, 'build/cinema.glb'), [*meshes.values(), glass, chair, kb, kh, slats, *extra])
for k, o in meshes.items(): print(k, sum(len(p.vertices) - 2 for p in o.data.polygons), len(o.data.materials))
