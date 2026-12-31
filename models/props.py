"""섬에 되풀이해서 놓는 소품: 나무 두 가지, 가로등, 벤치, 정류장, 안내판, 난간, 그리고 마창대교.
쓰는 법: python3.11 models/props.py
"""
import sys, os, random
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from mathutils import noise
reset()
out = []

def blob(m, x, y, z, rx, ry, mat, seed, detail=2):
    """울퉁불퉁한 잎 덩어리."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    for v in bm.verts:
        k = 1 + .34 * noise.noise(v.co * 1.7 + Vector((seed * 3.1, seed, 0)))
        v.co = Vector((x + v.co.x * rx * k, y + v.co.y * ry * k, z + v.co.z * rx * k))
    m.poly(bm, mat)

# 느티나무처럼 넓은 나무와 해송. 높이 1이 아니라 실제 크기(8 m 안팎)로 만든다.
m = Mesh('tree_broad')
m.tube(0, 0, 0, 2.6, .2, .13, 'bark', 7, False)
for i, (dx, dz) in enumerate(((1.2, .3), (-.9, .8), (-.2, -1.2))): m.beam((0, 2.3, 0), (dx, 4.2, dz), .11, .11, 'bark')
for i, (x, y, z, r, h) in enumerate(((0, 6.1, 0, 2.1, 1.7), (1.5, 4.9, .4, 1.6, 1.25), (-1.3, 5.1, .9, 1.6, 1.3), (-.3, 4.8, -1.5, 1.5, 1.2))): blob(m, x, y, z, r, h, 'leaf', i + 1, 2)
out.append(m)
m = Mesh('tree_pine')
m.beam((0, 0, 0), (.35, 3.4, .1), .3, .3, 'bark'); m.beam((.35, 3.4, .1), (.1, 7.4, -.1), .2, .2, 'bark')
for i, (x, y, z, r, h) in enumerate(((1.2, 5, .5, 1.5, .5), (-1.1, 5.8, .2, 1.5, .5), (.5, 6.7, -.8, 1.4, .5), (.1, 7.7, 0, 1.3, .6))): blob(m, x, y, z, r, h, 'pine', i + 7, 2)
out.append(m)

m = Mesh('lamp')
m.tube(0, 0, 0, .9, .09, .08, 'bronze', 10, False); m.tube(0, 0, .9, 4.4, .05, .045, 'bronze', 8, False)
m.rbox(-.2, .2, 4.36, 4.44, -.2, .2, 'bronze', .02); m.rect('y', 4.355, -.15, .15, -.15, .15, 'lamp', -1)
out.append(m)

m = Mesh('bench')
for i in range(4): m.rbox(-1, 1, .42, .46, -.24 + i * .125, -.135 + i * .125, 'timber', .01)
for x in (-.75, .75): m.box(x - .03, x + .03, 0, .42, -.2, .22, 'bronze', 't')
out.append(m)

# 정류장: 승강장, 뒤쪽 벽, 지붕. 선로는 서쪽(-x)이다. 원점은 승강장 가운데의 땅. 뒤와 양 끝은 1/12 비탈이라 턱이 없다.
m = Mesh('stop')
T, L, W, S = .28, 20, 1.75, 3.4
m.box(-W, -W + .3, 0, T, -L, L, 'granite', 'be'); m.box(-W - .03, -W, T - .07, T, -L, L, 'granite', 'e')
m.rect('y', T, -W + .3, W, -L, L, 'paving')
m.quad([(W, T, -L), (W, T, L), (W + S, 0, L), (W + S, 0, -L)], 'paving')
for s in (-1, 1):
    q = [(-W, T, s * L), (W, T, s * L), (W, 0, s * (L + S)), (-W, 0, s * (L + S))]; m.quad(q[::-1] if s > 0 else q, 'paving')
    q = [(W, T, s * L), (W + S, 0, s * L), (W, 0, s * (L + S))]; m.quad(q[::-1] if s > 0 else q, 'paving')
    q = [(-W, T, s * L), (-W, 0, s * L), (-W, 0, s * (L + S))]; m.quad(q if s > 0 else q[::-1], 'granite')
m.rect('y', T + .002, -W + .02, -W + .1, -L, L, 'white')
m.rect('y', T + .004, -W + .42, -W + 1.02, -L, L, 'tactile')      # 점자블록 두 줄
for z in (-6.1, -1.5, 1.5, 6.1):
    m.tube(1.2, z, T, 3.2, .055, .055, 'bronze', 14, False); m.tube(1.2, z, T, T + .02, .12, .12, 'bronze', 14)
    m.beam((1.2, 2.95, z), (-1.2, 3.2, z), .07, .1, 'bronze')
m.rbox(-1.55, 1.7, 3.22, 3.36, -8, 8, 'bronze', .04, 2); m.rbox(-1.62, -1.5, 3.2, 3.4, -8.05, 8.05, 'bronze', .03, 2)
for i in range(32): m.rbox(-1.45, 1.6, 3.18, 3.22, -7.85 + i * .492, -7.85 + i * .492 + .44, 'timber', .008)
m.box(.05, .13, 3.165, 3.18, -7.6, 7.6, 'lamp', 't'); m.rbox(1.62, 1.78, 3.1, 3.24, -8, 8, 'steel', .03)
m.tube(1.7, 7.7, T - .05, 3.1, .04, .04, 'steel', 10, False)          # 지붕의 빗물 홈통
for a, b in ((-5.95, -1.6), (1.6, 5.95)):
    n = 26
    for i in range(n): z = a + (b - a) * (i + .5) / n; m.rbox(1.17, 1.23, T + .12, 2.75, z - .062, z + .062, 'timber', .008)
    for y in (T + .3, 2.55): m.box(1.23, 1.26, y, y + .06, a, b, 'bronze')
    for i in range(4): m.rbox(.62 + i * .125, .73 + i * .125, T + .43, T + .47, a + .3, b - .3, 'timber', .01)
    for z in (a + .8, (a + b) / 2, b - .8): m.box(.66, 1.08, T + .39, T + .43, z - .03, z + .03, 'bronze'); m.box(.84, .9, T, T + .39, z - .03, z + .03, 'bronze', 'tb')
m.rbox(.95, 1.15, T, 1.75, -7.4, -6.6, 'bronze', .02); m.rbox(-1.62, -1.56, 2.72, 3.06, -1.1, 1.1, 'bronze', .015)     # 안내 기둥과 매단 이름판
for z in (-.9, .9): m.box(-1.6, -1.58, 3.06, 3.24, z - .02, z + .02, 'bronze', 'tb')
m.rbox(.75, 1.1, T, T + .85, 7.0, 7.4, 'steel', .04, 2); m.box(.735, .752, T + .58, T + .7, 7.08, 7.32, 'black')          # 휴지통
out.append(m)

m = Mesh('ring')     # 중앙광장의 느티나무를 두르는 둥근 의자. 돌 화분 턱에 나무 살을 얹었다.
def hoop(r0, r1, y0, y1, mat, n=48, gap=0.):
    p = lambda r, i, y: (r * math.cos(i * math.tau / n), y, r * math.sin(i * math.tau / n))
    for i in range(n):
        a, b = i + gap, i + 1 - gap
        m.quad([p(r0, a, y1), p(r0, b, y1), p(r1, b, y1), p(r1, a, y1)], mat); m.quad([p(r1, a, y0), p(r1, a, y1), p(r1, b, y1), p(r1, b, y0)], mat); m.quad([p(r0, b, y0), p(r0, b, y1), p(r0, a, y1), p(r0, a, y0)], mat)
        if gap: m.quad([p(r0, a, y0), p(r0, a, y1), p(r1, a, y1), p(r1, a, y0)], mat); m.quad([p(r1, b, y0), p(r1, b, y1), p(r0, b, y1), p(r0, b, y0)], mat)
hoop(1.62, 2.3, 0, .38, 'granite'); hoop(1.9, 2.5, .38, .44, 'timber', 144, .07)
m.quad([(1.63 * math.cos(-i * math.tau / 24), .3, 1.63 * math.sin(-i * math.tau / 24)) for i in range(24)], 'bark')
out.append(m)

m = Mesh('street')   # 가로등 8 m. 팔은 -x(차도) 쪽으로 뻗는다.
m.rbox(-.22, .22, 0, .1, -.22, .22, 'concrete', .02); m.tube(0, 0, .1, .75, .115, .105, 'pole', 14, False); m.tube(0, 0, .75, .8, .105, .075, 'pole', 14, False); m.tube(0, 0, .8, 7.7, .075, .05, 'pole', 12, False)
P = [(0, 7.7), (-.06, 7.95), (-.25, 8.12), (-.6, 8.2), (-1.5, 8.26)]
for (x0, y0), (x1, y1) in zip(P, P[1:]): m.beam((x0, y0, 0), (x1, y1, 0), .08, .08, 'pole')
m.rbox(-2.15, -1.4, 8.24, 8.32, -.16, .16, 'pole', .03, 2); m.rect('y', 8.237, -2.08, -1.55, -.12, .12, 'lamp', -1)
m.box(.075, .09, .3, .6, -.05, .05, 'black')
out.append(m)

def lights(m, x, y, z, cols, r=.15, dark=()):
    """가로로 늘어선 신호등 머리. 앞은 +z."""
    n = len(cols); w = r * 2.6
    m.rbox(x - n * w / 2 - .04, x + n * w / 2 + .04, y - r * 1.35, y + r * 1.35, z - .1, z + .08, 'black', .04, 2)
    for i, c in enumerate(cols):
        cx = x + (i - (n - 1) / 2) * w; ring = [(cx + r * math.cos(k * math.tau / 20), y + r * math.sin(k * math.tau / 20), z + .085) for k in range(20)]; m.quad(ring, c)
        hood = [(cx + r * 1.12 * math.cos(a), y + r * 1.12 * math.sin(a)) for a in [math.pi * (-.1 + 1.2 * k / 10) for k in range(11)]]
        for (a, b), (c1, d) in zip(hood, hood[1:]):
            q = [(a, b, z + .08), (a, b, z + .27), (c1, d, z + .27), (c1, d, z + .08)]; m.quad(q, 'black'); m.quad(q[::-1], 'black')

m = Mesh('signal')   # 차량 신호등. 앞(-z)으로 가는 차가 보도록 머리는 +z를 본다. 팔은 차도 쪽(-x)으로 뻗는다.
m.rbox(-.25, .25, 0, .08, -.25, .25, 'concrete', .02); m.tube(0, 0, .08, 6.3, .12, .085, 'pole', 14); m.beam((0, 5.9, 0), (-6.2, 6.15, 0), .13, .13, 'pole'); m.beam((0, 5.2, 0), (-1.3, 5.92, 0), .06, .06, 'pole')
for x in (-3.0, -5.8): m.box(x - .03, x + .03, 5.75, 6.1, -.04, .04, 'pole'); lights(m, x, 5.6, .06, ('sigoff', 'sigoff', 'sigoff', 'siggreen'))
m.rbox(.09, .32, 1.1, 1.75, -.14, .14, 'steel', .02)      # 제어함
out.append(m)
m = Mesh('pedestrian')   # 보행 신호등
m.tube(0, 0, 0, 3.0, .055, .055, 'pole', 12); m.rbox(-.16, .16, 2.35, 2.95, .05, .25, 'black', .03, 2)
m.rect('z', .253, -.11, .11, 2.68, 2.9, 'sigred'); m.rect('z', .253, -.11, .11, 2.4, 2.62, 'sigoff')
m.rbox(-.07, .07, 1.0, 1.2, .05, .11, 'lampost', .015); m.rbox(-.025, .025, 1.06, 1.12, .11, .125, 'steel', .008)
out.append(m)

m = Mesh('sign')     # 건물 앞 안내판. 글자는 사이트가 앞면(+z)에 쓴다.
m.box(-.8, .8, .0, .08, -.16, .16, 'bronze', 'b'); m.rbox(-.75, .75, .08, 1.75, -.05, .05, 'bronze', .012)
out.append(m)

m = Mesh('rail')     # 물가 난간 한 칸 3 m
for x in (-1.5,): m.box(x - .03, x + .03, 0, 1.08, -.03, .03, 'bronze', 'b')
m.rbox(-1.5, 1.5, 1.06, 1.12, -.05, .05, 'timber', .012)
for y in (.25, .5, .75): m.box(-1.5, 1.5, y - .008, y + .008, -.008, .008, 'steel', 'ew')
out.append(m)

# 마창대교: 두 주탑 사이가 400 m인 사장교. 자리는 세계 좌표 그대로다.
S = json.load(open(os.path.join(ROOT, 'src/site.json')))
a, b = (Vector((p[0], 0, p[1])) for p in S['machang'])
d = (b - a).normalized(); side = Vector((-d.z, 0, d.x)); mid = (a + b) / 2; sea = S['sea']
at = lambda s, y, w=0: tuple(mid + d * s + side * w + Vector((0, y, 0)))
m = Mesh('machang')
DECK = sea + 64
for s0, s1 in ((-870, -370), (-370, 370), (370, 870)):
    drop = lambda s: DECK - max(0, abs(s) - 370) * .045
    m.beam(at(s0, drop(s0)), at(s1, drop(s1)), 21, 3, 'white')
for s in (-200, 200):
    for w in (-1, 1):
        m.beam(at(s, sea, w * 14), at(s, DECK, w * 13), 6, 6, 'white'); m.beam(at(s, DECK, w * 13), at(s, sea + 164, w * 3), 4.5, 5, 'white')
    m.beam(at(s, DECK - 5, -13), at(s, DECK - 5, 13), 4, 4, 'white')
    for k in range(1, 11):
        for e in (-1, 1):
            for w in (-1, 1): m.beam(at(s, sea + 162 - (10 - k) * 5, w * 2), at(s + e * k * 17.5, DECK + 1, w * 9), .5, .5, 'white')
for s in (-820, -730, -640, -550, -460, 460, 550, 640, 730, 820): m.beam(at(s, sea - 2), at(s, DECK - 12 if abs(s) > 500 else DECK - 5), 6, 7, 'concrete')
out.append(m)
export(os.path.join(ROOT, 'build/props.glb'), [o.make() for o in out])
for o in out: print(o.name, sum(len(f) - 2 for f in o.f))
