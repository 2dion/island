"""시네마테크가 아닌 일곱 건물의 외형과 수소트램. 들어가지 않으므로 바깥에서 보이는 면만 만든다.
쓰는 법: python3.11 models/town.py   (좌표는 건물 가운데가 원점, 정면의 방향은 src/places.json의 yaw와 같다)
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
reset()
out = []

def spread(a, b, n, w):
    """a~b를 n칸으로 나눠 가운데에 폭 w인 창을 둔다."""
    s = (b - a) / n
    return [(a + s * (i + .5) - w / 2, a + s * (i + .5) + w / 2) for i in range(n)]

def roof(m, x0, x1, z0, z1, h, wall, cap='bronze', p=.7):
    m.rect('y', h - p, x0 + .3, x1 - .3, z0 + .3, z1 - .3, 'roof')
    for b in ((x0, x1, z0, z0 + .3), (x0, x1, z1 - .3, z1), (x0, x0 + .3, z0 + .3, z1 - .3), (x1 - .3, x1, z0 + .3, z1 - .3)): m.rect('y', h, *b, cap)
    for ax, at, a, b, s in (('z', z0 + .3, x0, x1, 1), ('z', z1 - .3, x0, x1, -1), ('x', x0 + .3, z0, z1, 1), ('x', x1 - .3, z0, z1, -1)): m.rect(ax, at, a, b, h - p, h, wall, s)

def block(m, x0, x1, z0, z1, y0, y1, mat, cols, rows, depth=.4, top=True, only='nsew', **k):
    """네 면이 창 있는 벽인 덩어리. cols는 {'ns': 목록, 'ew': 목록}."""
    for s in 'nsew':
        ns = s in 'ns'
        a0, a1 = (x0, x1) if ns else (z0, z1)
        at = {'n': z0, 's': z1, 'w': x0, 'e': x1}[s]
        c = cols.get(s, cols.get('ns' if ns else 'ew', [])) if s in only else []
        r = rows.get(s, rows.get('', [])) if isinstance(rows, dict) else rows
        m.facade(s, at, a0, a1, y0, y1, c, r if c else [], mat, depth, **k)
    if top: roof(m, x0, x1, z0, z1, y1, mat)
    if y0 > .1: m.rect('y', y0, x0, x1, z0, z1, mat, -1)

def door(m, side, at, c, w=4.8, h=3.4, mat='timber'):
    """닫힌 정문과 처마. 나무 문짝 넷."""
    s = 1 if side in 'se' else -1
    ax = 'z' if side in 'ns' else 'x'
    m.rect(ax, at + s * .02, c - w / 2 - .25, c + w / 2 + .25, 0, h + .25, 'bronze', s)
    for i in range(4):
        a = c - w / 2 + w * i / 4
        m.rect(ax, at + s * .05, a + .04, a + w / 4 - .04, .05, h, mat, s)
        m.rect(ax, at + s * .07, a + w / 4 - .3, a + w / 4 - .16, 1, 2.2, 'glass', s)

# ---- 도서관: 벽돌 덩어리에 책장처럼 고른 깊은 창 ----
m = Mesh('library')
rows = [(1.2, 4.0), (5.6, 8.4), (10, 12.8)]
cols = {'ns': spread(-29, 29, 15, 1.7), 'ew': spread(-19, 19, 10, 1.7)}
south = [c for c in cols['ns'] if abs(sum(c) / 2) > 4.2]
block(m, -30, 30, -22, 20, 0, 14.6, 'brick', {**cols, 's': south}, rows, .7)
m.facade('s', 20.02, -4.2, 4.2, 5.2, 13.2, [(-3.4, 3.4)], [(5.6, 12.8)], 'brick', .9)
door(m, 's', 20, 0)
m.rbox(-6, 6, 3.9, 4.25, 20, 24, 'bronze', .04)
for x in (-5.5, 5.5): m.box(x - .16, x + .16, 0, 3.9, 23.3, 23.62, 'bronze', 'tb')
for y in (4.7, 9.1): m.box(-30.06, 30.06, y, y + .22, -22.06, 20.06, 'paleconcrete')
for i in range(6):     # 북쪽 빛을 받는 톱니 지붕
    a = -24 + i * 8
    m.quad([(a, 13.9, -16), (a, 13.9, 14), (a + 6.4, 17.6, 14), (a + 6.4, 17.6, -16)], 'copper')
    m.quad([(a + 6.4, 13.9, 14), (a + 6.4, 13.9, -16), (a + 6.4, 17.6, -16), (a + 6.4, 17.6, 14)], 'glass')
    m.quad([(a, 13.9, 14), (a + 6.4, 13.9, 14), (a + 6.4, 17.6, 14)], 'copper'); m.quad([(a + 6.4, 13.9, -16), (a, 13.9, -16), (a + 6.4, 17.6, -16)], 'copper')
out.append(m)

# ---- 미술관: 창이 거의 없는 흰 콘크리트 상자 셋을 어긋나게 쌓고, 지붕에서 빛을 받는다. 정면은 서쪽 ----
m = Mesh('museum')
block(m, -30, 36, -22, 22, 0, 6.2, 'paleconcrete', {'w': [(-18, -8), (9, 19)], 's': [(-22, 4)], 'n': [(6, 28)]}, [(.6, 4.6)], .9)
block(m, -36, 8, -16, 8, 6.2, 14.4, 'paleconcrete', {'w': [(-9, 1)], 's': spread(-30, 4, 1, 14)}, [(7.6, 12.6)], 1.2)
block(m, 2, 30, -20, 18, 6.2, 11.4, 'paleconcrete', {'e': [(-8, 6)]}, [(7.4, 10.4)], .9)
for i in range(4):
    z = -13 + i * 5.4
    m.quad([(-33, 13.7, z), (-33, 16.6, z + 2.6), (5, 16.6, z + 2.6), (5, 13.7, z)][::-1], 'zinc')
    m.quad([(-33, 13.7, z + 2.6), (5, 13.7, z + 2.6), (5, 16.6, z + 2.6), (-33, 16.6, z + 2.6)], 'glass')
    for x, f in ((-33, 1), (5, -1)):
        p = [(x, 13.7, z), (x, 13.7, z + 2.6), (x, 16.6, z + 2.6)]; m.quad(p if f > 0 else p[::-1], 'zinc')
door(m, 'w', -30, 0, 4.8, 3.2, 'bronze')
m.box(-47, -37.5, 0, .35, 6, 24, 'concrete', 'b'); m.rect('y', .36, -46.6, -37.9, 6.4, 23.6, 'pool')
out.append(m)

# ---- 컨벤션 센터: 접은 금속 지붕과 긴 기둥 회랑. 정면은 서쪽 ----
m = Mesh('convention')
block(m, -56, 62, -26, 26, 0, 13, 'limestone', {'w': [c for c in spread(-24, 24, 10, 2.8) if abs(sum(c) / 2) > 3], 's': spread(-52, 58, 22, 2.8), 'n': spread(-52, 58, 11, 2.8), 'e': []}, [(1, 5.2), (7, 11)], .8, top=False)
n = 12
for i in range(n):
    a, b = -64 + i * 130 / n, -64 + (i + 1) * 130 / n; c = (a + b) / 2
    for u0, y0, u1, y1 in ((a, 14, c, 19), (c, 19, b, 14)):
        m.quad([(u0, y0, 33), (u1, y1, 33), (u1, y1, -33), (u0, y0, -33)], 'zinc')
        m.quad([(u0, y0 - .5, -33), (u1, y1 - .5, -33), (u1, y1 - .5, 33), (u0, y0 - .5, 33)], 'timber')
        for z, f in ((33, 1), (-33, -1)):
            p = [(u0, y0 - .5, z), (u1, y1 - .5, z), (u1, y1, z), (u0, y0, z)]; m.quad(p if f > 0 else p[::-1], 'bronze')
    for z, f in ((26, 1), (-26, -1)):
        p = [(a, 13, z), (b, 13, z), (c, 18.5, z)] if -56 <= a and b <= 62 else []
        if p: m.quad(p if f > 0 else p[::-1], 'glass')
    for z in (31, -31): m.tube(a + .3, z, 0, 13.6, .32, .32, 'paleconcrete', 10, False)
for z in range(-24, 25, 8): m.tube(-62, z, 0, 14.4, .32, .32, 'paleconcrete', 10, False)
for x, s in ((-56, -1), (62, 1)): m.rect('x', x, -26, 26, 13, 13.8, 'bronze', s)
door(m, 'w', -56, 0, 6.4, 3.6)
out.append(m)

# ---- 메가 아레나: 바깥으로 기운 둥근 그릇을 세로 날개 120장이 감싼다 ----
m = Mesh('arena')
N = 60
ring = lambda r, y, k=1.0: [(r * math.cos(i * math.tau / N) * k, y, r * math.sin(i * math.tau / N)) for i in range(N)]
def lathe(rings, mat):
    for a, b in zip(rings, rings[1:]):
        for i in range(N): m.quad([a[(i + 1) % N], a[i], b[i], b[(i + 1) % N]], mat)
lathe([ring(48, 0), ring(48, 5.2)], 'glass')
lathe([ring(48, 5.2), ring(55, 5.6), ring(58, 23)], 'zinc')
lathe([ring(58, 23), ring(56.5, 24), ring(44, 27.5), ring(26, 30.4), ring(8, 31.4)], 'white')
m.quad(ring(8, 31.4)[::-1], 'glass')
for i in range(120):
    t = i * math.tau / 120; c, s = math.cos(t), math.sin(t)
    lift = 2.2 * math.sin(3 * t) + 2.2
    m.beam((c * 55.6, 5.4 + lift * .4, s * 55.6), (c * 60, 20 + lift, s * 60), .35, 1.3, 'white')
for i in range(30):
    t = i * math.tau / 30; m.tube(math.cos(t) * 52, math.sin(t) * 52, 0, 5.5, .38, .38, 'concrete', 8, False)
m.box(-62, -47, 4.2, 4.7, -9, 9, 'bronze'); door(m, 'w', -48.4, 0, 7.2, 3.6, 'bronze')
out.append(m)

# ---- 웰니스 센터: 나무 아치가 받치는 체육관과 낮은 수영장 동. 정면은 북쪽 ----
m = Mesh('wellness')
K = 14
arc = [(math.cos(math.pi * (1 - i / K)) * 23, 4 + math.sin(math.pi * i / K) * 12) for i in range(K + 1)]
for (z0, y0), (z1, y1) in zip(arc, arc[1:]):
    m.quad([(-42, y0, z0), (-42, y1, z1), (12, y1, z1), (12, y0, z0)], 'zinc')
for x, f in ((-42, -1), (12, 1)):
    p = [(x, y, z) for z, y in arc]
    m.quad(p if f > 0 else p[::-1], 'timber')
    pts = [(x + f * .05, 4 + (y - 4) * .72, z * .8) for z, y in arc]
    m.quad(pts if f > 0 else pts[::-1], 'glass')
block(m, -42, 12, -23, 23, 0, 4, 'tile', {'ns': [c for c in spread(-40, 10, 14, 2.4) if True], 'ew': spread(-20, 20, 9, 2.4)}, [(.8, 3.2)], .5, top=False)
for i in range(10):
    x = -42 + i * 6
    for (z0, y0), (z1, y1) in zip(arc, arc[1:]): m.beam((x, y0 + .3, z0 * 1.02), (x, y1 + .3, z1 * 1.02), .4, .7, 'timber')
    for s in (-1, 1): m.beam((x, 0, s * 26), (x, 4.4, s * 23.3), .4, .7, 'timber')
block(m, 12, 45, -18, 18, 0, 6.4, 'tile', {'n': [c for c in spread(14, 43, 8, 2.4) if c[0] > 21], 's': spread(14, 43, 8, 2.4), 'e': spread(-16, 16, 8, 2.4)}, [(.8, 4.6)], .5)
door(m, 'n', -18, 17, 4.8, 3.2); m.rbox(12.6, 21.4, 3.6, 3.85, -21.5, -18, 'timber', .03)
out.append(m)

# ---- 전망대: 가늘어지는 콘크리트 기둥과 160 m의 원반 ----
m = Mesh('observatory')
m.tube(0, 0, 0, 5.4, 13, 13, 'glass', 32, False); m.tube(0, 0, 5.4, 6.2, 14.6, 14.6, 'paleconcrete', 32)
for i in range(16):
    t = i * math.tau / 16; m.tube(math.cos(t) * 13.6, math.sin(t) * 13.6, 0, 5.4, .3, .3, 'paleconcrete', 8, False)
prev = (6.2, 5.6)
for y, r in ((40, 4.3), (80, 3.5), (120, 3.3), (138, 3.9), (142, 5)):
    m.tube(0, 0, prev[0], y, prev[1], r, 'paleconcrete', 16, False); prev = (y, r)
for i in range(4):
    t = i * math.tau / 4 + math.pi / 4; c, s = math.cos(t), math.sin(t)
    for (y0, r0), (y1, r1) in zip(((6.2, 11), (30, 6.6), (70, 4.4)), ((30, 6.6), (70, 4.4), (118, 3.6))): m.beam((c * r0, y0, s * r0), (c * r1, y1, s * r1), 1, 1.4, 'white')
for r0, y0, r1, y1, mt in ((5, 142, 13.5, 146, 'white'), (13.5, 146, 14.2, 146.6, 'white'), (14.2, 146.6, 14.6, 150.4, 'glass'), (14.6, 150.4, 14.6, 151.2, 'white'), (12.4, 151.2, 12.6, 154.6, 'glass'), (12.6, 154.6, 11, 156, 'white')):
    m.tube(0, 0, y0, y1, r0, r1, mt, 32, False)
m.rect('y', 151.2, -10, 10, -10, 10, 'roof'); m.tube(0, 0, 151.15, 151.2, 14.6, 14.6, 'roof', 32); m.tube(0, 0, 155.9, 156, 11, 11, 'roof', 32)
m.tube(0, 0, 156, 160, 1.2, .8, 'white', 10); m.tube(0, 0, 160, 178, .3, .1, 'white', 8)
door(m, 's', 13.1, 0, 4.4, 3.2, 'bronze')
out.append(m)

# ---- 여객 터미널: 물결 지붕. 정면은 서쪽(섬 쪽), 뒤는 바다 ----
m = Mesh('port')
block(m, -13, 12, -44, 44, 0, 7, 'tile', {'w': [c for c in spread(-42, 42, 17, 3) if abs(sum(c) / 2) > 4], 'e': spread(-42, 42, 17, 3.6), 'ns': spread(-11, 10, 3, 3)}, [(.9, 5.6)], .6, top=False)
K = 44
wave = [(-48 + i * 96 / K, 8.8 + 1.5 * math.sin(i * math.tau / 11)) for i in range(K + 1)]
for (z0, y0), (z1, y1) in zip(wave, wave[1:]):
    m.quad([(-17, y0, z0), (-17, y1, z1), (16, y1, z1), (16, y0, z0)], 'white')
    m.quad([(-17, y0 - .4, z0), (16, y0 - .4, z0), (16, y1 - .4, z1), (-17, y1 - .4, z1)], 'timber')
    for x, f in ((-17, -1), (16, 1)):
        p = [(x, y0 - .4, z1 * 0 + z0), (x, y1 - .4, z1), (x, y1, z1), (x, y0, z0)]; m.quad(p[::-1] if f > 0 else p, 'white')
    if -44 <= z0 and z1 <= 44:
        for x, f in ((-13, -1), (12, 1)):
            p = [(x, 7, z0), (x, 7, z1), (x, y1 - .4, z1), (x, y0 - .4, z0)]; m.quad(p[::-1] if f > 0 else p, 'glass')
for z in range(-44, 45, 8):
    for x in (-16, 15): m.tube(x, z, 0, 8.5 + 1.5 * math.sin((z + 48) * math.tau / 24), .22, .22, 'white', 8, False)
door(m, 'w', -13, 0, 6, 3.4)
out.append(m)

# ---- 수소트램: 앞뒤가 같은 다섯 칸. 앞 칸(cab)과 가운데 칸(mid)만 만들어 되풀이한다. 앞은 -z ----
def car(name, cab):
    m = Mesh(name)
    w, l0, l1, floor, top = 1.32, (-4.9 if cab else -3.4), 3.4, .35, 3.45
    # 옆벽: 아래판, 창 기둥, 위판. 안쪽에서도 보이도록 두께를 준다.
    front = -3.5 if cab else l0
    for s in (-1, 1):
        a, b = sorted((s * w, s * (w - .07)))
        m.box(a, b, .22, 1.05, front, l1, 'tramgreen'); m.box(a, b, 2.65, top - .12, front, l1, 'tramwhite')
        for z in (front, -1.35, 1.2, l1 - .14): m.box(a, b, 1.05, 2.65, z, z + .14, 'bronze', 'tb')
        m.rect('x', s * (w - .03), front, l1, 1.05, 2.65, 'pane', s)
        # 문 자리의 세로 줄
        m.rect('x', s * (w + .004), -1.2, 1.2, .3, 1.04, 'tramwhite', s)
        for z in (-1.2, 0, 1.2): m.rect('x', s * (w + .008), z - .015, z + .015, .3, 2.6, 'bronze', s)
    m.rbox(-w, w, top - .12, top + .02, front, l1, 'tramwhite', .05)
    m.rbox(-.95, .95, top, top + .32, -2.4 if cab else -2.8, 2.8, 'steel', .08)
    m.box(-w + .05, w - .05, .22, floor, front, l1, 'black')
    m.rect('y', floor + .004, -w + .07, w - .07, front, l1, 'carpet')
    m.rect('y', top - .14, -w + .07, w - .07, front, l1, 'white', -1)
    m.rect('y', top - .15, -.12, .12, front + .2, l1 - .2, 'lamp', -1)
    for s in (-1, 1):
        for z in ((1.7, 2.6) if cab else (-2.7, -1.9, 1.7, 2.6)):
            m.rbox(s * .82 - .4, s * .82 + .4, .72, .8, z - .22, z + .22, 'tramseat', .03)
            m.rbox(s * .82 - .4, s * .82 + .4, .8, 1.35, z + .17, z + .24, 'tramseat', .03)
            m.box(s * .82 - .05, s * .82 + .05, floor, .72, z - .05, z + .05, 'steel', 'tb')
        for z in (-1.25, 1.25): m.tube(s * .55, z, floor, top - .14, .018, .018, 'lampost', 8, False)
        m.tube(s * .6, 0, .02, .3, .3, .3, 'black', 12)
    for s in (-1, 1): m.beam((s * .55, 2.1, front + .3), (s * .55, 2.1, l1 - .2), .03, .03, 'lampost')
    if cab:   # 둥글게 기운 앞머리
        prof = [(-3.5, 1.32), (-4.1, 1.27), (-4.6, 1.05), (-4.9, .7)]
        for (z0, a0), (z1, a1) in zip(prof, prof[1:]):
            for s in (-1, 1):
                k = lambda z, y: z + max(0, y - 1.05) * .2 * (-3.5 - z) / 1.4
                def side(y0, y1, mt):
                    p = [(s * a0, y0, k(z0, y0)), (s * a1, y0, k(z1, y0)), (s * a1, y1, k(z1, y1)), (s * a0, y1, k(z0, y1))]
                    m.quad(p if s > 0 else p[::-1], mt)
                side(.22, 1.05, 'tramgreen'); side(1.05, 2.65, 'pane'); side(2.65, top - .1, 'tramwhite')
        k = lambda y: -4.9 + max(0, y - 1.05) * .2
        for y0, y1, mt in ((.22, 1.05, 'tramgreen'), (1.05, 2.65, 'pane'), (2.65, top - .1, 'tramwhite')):
            m.quad([(.7, y0, k(y0)), (-.7, y0, k(y0)), (-.7, y1, k(y1)), (.7, y1, k(y1))], mt)
        tp = [(-1.32, -3.5), (-1.27, -4.02), (-1.05, -4.33), (-.7, -4.44), (.7, -4.44), (1.05, -4.33), (1.27, -4.02), (1.32, -3.5)]
        m.quad([(x, top - .1, z) for x, z in tp][::-1], 'tramwhite')
        m.quad([(x, floor, z) for x, z in ((-1.3, -3.5), (-1.27, -4.1), (-1.05, -4.6), (-.7, -4.86), (.7, -4.86), (1.05, -4.6), (1.27, -4.1), (1.3, -3.5))][::-1], 'black')
        for s in (-1, 1): m.rect('z', -4.905, s * .5 - .14, s * .5 + .14, .72, .8, 'lamp', -1)
        m.rbox(-1.1, 1.1, .5, 1.12, -4.5, -4.15, 'black', .05)
    for z in ((l1,) if cab else (l0, l1)):   # 칸 사이의 주름막
        s = 1 if z > 0 else -1
        for x0, x1, y0, y1 in ((-w + .1, -.62, .3, top - .1), (.62, w - .1, .3, top - .1), (-.62, .62, 2.3, top - .1)):
            a, b = sorted((z, z + s * .36)); m.box(x0, x1, y0, y1, a, b, 'black')
        a, b = sorted((z, z + s * .36)); m.box(-.62, .62, .22, floor, a, b, 'black')
    return m
out += [car('tram_cab', True), car('tram_mid', False)]

export(os.path.join(ROOT, 'build/town.glb'), [m.make() for m in out])
for m in out: print(m.name, sum(len(f) - 2 for f in m.f))
