"""무인 수소트램. 옛 섬의 트램(3D Builds로 설계한 35 m 다섯 칸)의 디자인을 옮기고 운전실을 없앴다. 앞은 -z, 바닥은 레일 윗면이다.
칸은 세 가지다: 앞뒤 칸(cab 7.3 m), 문 칸(mid 7.2 m), 가운데 칸(cen 4.2 m). 칸 사이는 0.45 m, 너비 2.65 m, 높이 3.7 m.
은색 차체에 옆면 전체를 덮는 검은 유리 띠, 띠를 두르는 파란 선과 흩어지는 마름모, 얼굴 양쪽에 선 빛 줄, 흰 실내와 주황 좌석이 옛 디자인이다.
운전대가 있던 앞머리는 앞을 보는 좌석이 되었고, 거울과 와이퍼 자리에는 카메라와 라이다, 자율주행을 알리는 청록 등이 있다.
쓰는 법: python3.11 models/tram.py && node tools/pack.mjs tram
"""
import sys, os, random
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from mathutils.bvhtree import BVHTree
reset()

FLOOR, ZS, TOPN = .35, -2.4, 3.245      # 바닥 높이, 앞머리가 굽기 시작하는 자리, 위를 보는 지붕이 시작하는 높이
def shoulder(y): return .995 + math.sqrt(max(0, .33 ** 2 - (y - 2.92) ** 2))
# 높이마다의 (반너비, 앞머리 길이). 앞머리는 허리에서 가장 앞으로 나오고 위로 갈수록 눕는다.
PROF = [(.2, 1.295, 1.0), (.3, 1.312, 1.045), (.48, 1.325, 1.1), (.64, 1.325, 1.145), (.85, 1.325, 1.2), (1.0, 1.325, 1.222), (1.27, 1.325, 1.188), (1.6, 1.325, 1.085), (1.95, 1.325, .97), (2.2, 1.325, .888), (2.45, 1.325, .806),
        (2.66, 1.325, .738), (2.85, 1.325, .677), *[(y, shoulder(y), l) for y, l in ((2.95, .642), (3.04, .6), (3.1, .55), (3.16, .47), (3.21, .36), (3.24, .22))], (3.25, 0, 0)]
YS = [p[0] for p in PROF]
def prof(y):
    """제원의 점을 부드럽게(캣멀롬) 잇는다."""
    y = max(YS[0], min(YS[-1], y)); i = max(j for j in range(len(YS) - 1) if YS[j] <= y + 1e-9); t = (y - YS[i]) / (YS[i + 1] - YS[i])
    def at(k):
        slope = lambda j: (PROF[min(j + 1, len(PROF) - 1)][k] - PROF[max(j - 1, 0)][k]) / (YS[min(j + 1, len(YS) - 1)] - YS[max(j - 1, 0)])
        a, b, h = PROF[i][k], PROF[i + 1][k], YS[i + 1] - YS[i]
        if i >= len(YS) - 3: return a + (b - a) * t
        return (2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * h * slope(i) + (3 * t**2 - 2 * t**3) * b + (t**3 - t**2) * h * slope(i + 1)
    return at(1), at(2)
def skin(s, u, y):
    """겉면의 점. u가 양수면 z, 음수면 앞머리의 각(라디안)이다."""
    w, l = prof(y)
    if u[0] == 'z': return Vector((s * w, y, u[1]))
    c, d = max(0, math.cos(u[1])), math.sin(u[1]); r = (c ** 6 + d ** 6) ** (-1 / 6)    # 모서리를 크게 둥글린 네모
    return Vector((s * w * c * r, y, ZS - l * d * r))
def normal(s, u, y):
    e = .004
    y0, y1 = max(YS[0], y - e), min(YS[-1] - .001, y + e); dy = skin(s, u, y1) - skin(s, u, y0)
    if u[0] == 'z': du = Vector((0, 0, -1))
    else: a0, a1 = max(0, u[1] - .02), min(math.pi / 2, u[1] + .02); du = skin(s, ('a', a1), y) - skin(s, ('a', a0), y)
    if y > TOPN: return Vector((0, 1, 0))
    n = du.cross(dy)
    if n.length < 1e-9: return Vector((0, 1, 0))
    n.normalize()
    if u[0] == 'a' and u[1] > 1.2: return n if n.z < 0 else -n
    return n if n.x * s > 1e-4 or (abs(n.x) <= 1e-4 and (n.z < 0 or n.y > 0)) else -n

def face(m, pts, nors, mat, flip=False):
    a, b, c = pts[0], pts[1], pts[2]
    f = (b - a).cross(c - a)
    if f.length < 1e-8 and len(pts) > 3: f = (c - a).cross(pts[3] - a)
    s = sum(nors, Vector())
    if flip: nors = [-n for n in nors]; s = -s
    if f.dot(s) < 0: pts, nors = pts[::-1], nors[::-1]
    keep = [i for i in range(len(pts)) if (pts[i] - pts[i - 1]).length > 1e-5]
    if len(keep) > 2: m.quad([tuple(pts[i]) for i in keep], mat, nor=[tuple(nors[i]) for i in keep])
def cell(m, s, u0, u1, y0, y1, mat, off=0., flip=False):
    c = [(u0, y0), (u1, y0), (u1, y1), (u0, y1)]; n = [normal(s, *q) for q in c]
    face(m, [skin(s, *q) + k * off for q, k in zip(c, n)], n, mat, flip)
def patch(m, s, a0, a1, y0, y1, mat, off=.006, na=4, ny=1):
    """앞머리 겉면을 따라 붙인 조각."""
    lerp = lambda a, b, t: a + (b - a) * t
    for i in range(na):
        for j in range(ny): cell(m, s, ('a', lerp(a0, a1, i / na)), ('a', lerp(a0, a1, (i + 1) / na)), lerp(y0, y1, j / ny), lerp(y0, y1, (j + 1) / ny), mat, off)
def strip(m, s, z0, z1, y0, y1, mat, off=.004): cell(m, s, ('z', z0), ('z', z1), y0, y1, mat, off)

def cyl(m, p, q, r, mat, n=12, caps=True, r1=None):
    p, q = Vector(p), Vector(q); d = (q - p).normalized(); r1 = r if r1 is None else r1
    a = d.cross(Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))).normalized(); b = d.cross(a)
    ring = [a * math.cos(i * math.tau / n) + b * math.sin(i * math.tau / n) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n; face(m, [p + ring[i] * r, p + ring[j] * r, q + ring[j] * r1, q + ring[i] * r1], [ring[i], ring[j], ring[j], ring[i]], mat)
    if caps:
        for o, e, k in ((p, -d, r), (q, d, r1)): face(m, [o + c * k for c in ring], [e] * n, mat)
def soft(m, x0, x1, y0, y1, z0, z1, mat, r=.04, seg=3, rot=None):
    """둥글고 매끈한 상자."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, affect='EDGES', profile=.5)
    if rot: bmesh.ops.rotate(bm, verts=bm.verts, cent=rot[2], matrix=Matrix.Rotation(rot[1], 3, rot[0]))
    bm.normal_update()
    big = {f for f in bm.faces if f.calc_area() > r * r * 1.5 and sum(abs(c) > .999 for c in ((Matrix.Rotation(-rot[1], 3, rot[0]) @ f.normal) if rot else f.normal)) == 1}
    # 넓은 면은 평평하게, 모서리만 둥글게 보이도록 넓은 면의 법선을 따른다.
    def nor(v):
        n = [f.normal for f in v.link_faces if f in big]
        return (n[0] if n else v.normal).copy()
    for f in bm.faces: face(m, [v.co.copy() for v in f.verts], [f.normal.copy()] * len(f.verts) if f in big else [nor(v) for v in f.verts], mat)
    bm.free()
def sheet(m, x0, x1, z0, z1, y, mat, up=1, step=.42):
    """구석의 그늘을 담을 수 있게 잘게 나눈 바닥판. y는 x의 함수여도 된다."""
    f = y if callable(y) else (lambda x: y); nx, nz = max(1, round((x1 - x0) / step)), max(1, round((z1 - z0) / step))
    X = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]; Z = [z0 + (z1 - z0) * i / nz for i in range(nz + 1)]
    def n(x): d = (f(x + .01) - f(x - .01)) / .02; return Vector((-d, 1, 0)).normalized() * up
    for a, b in zip(X, X[1:]):
        for c, d in zip(Z, Z[1:]): face(m, [Vector((a, f(a), c)), Vector((a, f(a), d)), Vector((b, f(b), d)), Vector((b, f(b), c))], [n(a), n(a), n(b), n(b)], mat)

FACE, BAND, SIDEWIN = .845, .64, .5      # 앞머리의 각: 검은 얼굴이 시작하는 자리, 옆 띠가 끝나는 자리, 앞쪽 옆창이 끝나는 자리
def ang(x, y):
    c = min(1, abs(x) / prof(y)[0]); return math.atan2((1 - c ** 6) ** (1 / 6), c)
def on(x, y, off=0.):
    """얼굴 위의 점"""
    s, u = (1 if x >= 0 else -1), ('a', min(math.pi / 2 - .0005, ang(x, y))); return skin(s, u, y) + normal(s, u, y) * off
ARC = [(0, 0.)]
for i in range(1, 60):
    a = i * math.pi / 118; ARC.append((a, ARC[-1][1] + (skin(1, ('a', a), 1.) - skin(1, ('a', ARC[-1][0]), 1.)).length))
arc = lambda a: next(p[1] + (q[1] - p[1]) * (a - p[0]) / (q[0] - p[0]) for p, q in zip(ARC, ARC[1:]) if q[0] >= a - 1e-9)

CARS = {'cab': dict(z0=ZS, z1=3.65, door=(-1.4, -.1), win=[(.1, 1.24), (1.3, 2.44), (2.5, 3.42)]),
        'mid': dict(z0=-3.6, z1=3.6, door=(-.65, .65), win=[(-3.4, -2.18), (-2.12, -.9), (.9, 2.12), (2.18, 3.4)]),
        'cen': dict(z0=-2.1, z1=2.1, door=None, win=[(-1.85, -.64), (-.58, .58), (.64, 1.85)])}
W0, W1 = 1.0, 2.45      # 창의 아래와 위
def body(m, s, u0, u1, y0, y1, q0, q1, mat='trambody'):
    """차체의 겉면. 무늬 좌표에 검은 띠의 끝에서 잰 거리와 높이를 담아, 띠와 파란 선을 재질이 또렷하게 그린다."""
    c = [(u0, y0, q0), (u1, y0, q1), (u1, y1, q1), (u0, y1, q0)]; p = [skin(s, u, y) for u, y, _ in c]; n = [normal(s, u, y) for u, y, _ in c]; t = [((q + 1) / 8, y / 4) for _, y, q in c]
    f = (p[1] - p[0]).cross(p[2] - p[0])
    if f.length < 1e-8: f = (p[2] - p[0]).cross(p[3] - p[0])
    o = [0, 1, 2, 3] if f.dot(sum(n, Vector())) > 0 else [3, 2, 1, 0]
    o = [i for k, i in enumerate(o) if (p[i] - p[o[k - 1]]).length > 1e-5]
    if len(o) > 2: m.quad([tuple(p[i]) for i in o], mat, [t[i] for i in o], nor=[tuple(n[i]) for i in o])

def seat(m, x, z, y=.756, w=.42):
    """한 자리. 흰 틀에 주황 방석과 등받이. 앞(-z)을 본다."""
    r = ('X', .17, Vector((x, y + .1, z + .2)))
    soft(m, x - w / 2, x + w / 2, y, y + .065, z - .235, z + .25, 'cabin', .025, 2)
    soft(m, x - w / 2 + .012, x + w / 2 - .012, y + .06, y + .125, z - .225, z + .18, 'tramseat', .03, 3)
    soft(m, x - w / 2 + .012, x + w / 2 - .012, y + .1, y + .66, z + .17, z + .235, 'tramseat', .03, 3, r)
    soft(m, x - w / 2, x + w / 2, y + .04, y + .69, z + .23, z + .262, 'cabin', .014, 1, r)
def pair(m, s, z, y=.756):
    for x in (.585, 1.013): seat(m, s * x, z, y)
    a, b = Vector((s * .4, y + .6, z + .335)), Vector((s * .4, y + .8, z + .37))      # 통로 쪽 손잡이
    c, d = Vector((s * .5, y + .8, z + .37)), Vector((s * .5, y + .62, z + .335))
    for p, q in ((a, b), (b, c), (c, d)): cyl(m, p, q, .012, 'tramrail', 8)
def strap(m, x, z):
    m.beam((x, 2.13, z), (x, 1.98, z), .03, .012, 'tramorange')
    # 이어진 고리 하나. 짧은 원통을 이으면 마디의 바깥쪽이 벌어져 끊겨 보인다.
    N, K = 18, 6; c, e, r = Vector((x, 1.925, z)), lambda i: Vector((0, math.cos(i * math.tau / N), math.sin(i * math.tau / N))), lambda i, k: e(i) * math.cos(k * math.tau / K) + Vector((math.sin(k * math.tau / K), 0, 0))
    for i in range(N):
        for k in range(K): q = ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)); face(m, [c + e(a) * .055 + r(a, b) * .011 for a, b in q], [r(a, b) for a, b in q], 'tramorange')
def rail(m, x, z0, z1):
    cyl(m, (x, 2.13, z0), (x, 2.13, z1), .016, 'tramrail', 10)
    for z in (z0, z1): cyl(m, (x, 2.13, z), (x, 2.75, z), .016, 'tramrail', 10, False)
def line(m, pts, w=.026):
    """바닥의 주황 안내선"""
    for (a, b), (c, d) in zip(pts, pts[1:]):
        v = Vector((c - a, 0, d - b)).normalized() * w / 2; n = Vector((-v.z, 0, v.x)); p, q = Vector((a, FLOOR + .003, b)) - v, Vector((c, FLOOR + .003, d)) + v
        face(m, [p + n, q + n, q - n, p - n], [Vector((0, 1, 0))] * 4, 'tramorange')
def round_rect(cx, cz, w, l, r, n=6):
    out = []
    for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for k in range(n + 1): a = math.pi / 2 * (i + k / n); out.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (l / 2 - r) + r * math.sin(a)))
    return out
def wheels(m, z, d=.8):
    for a in (-d, d):
        for s in (-1, 1): cyl(m, (s * .655, .3, z + a), (s * .78, .3, z + a), .3, 'tramsteel', 20); cyl(m, (s * .64, .3, z + a), (s * .68, .3, z + a), .325, 'tramsteel', 20)
    for s in (-1, 1): m.box(s * .95 - .06, s * .95 + .06, .1, .24, z - 1.2, z + 1.2, 'tramskirt')

def car(name):
    d = CARS[name]; m = Mesh('tram_' + name); cab = name == 'cab'; l0, L1, door = d['z0'], d['z1'], d['door']
    cols = []; at = l0
    for a, b, k in sorted([(a, b, 'win') for a, b in d['win']] + ([(*door, 'door')] if door else []) + ([(ZS, -1.5, 'win')] if cab else [])):
        if a > at + 1e-6: cols.append((at, a, 'post'))
        cols.append((a, b, k)); at = b
    cols.append((at, L1, 'post'))
    q = lambda z: L1 - .045 - z if not cab and z > 0 or cab and z > -.75 else arc(BAND) + z - ZS if cab else z - l0 - .045
    for s in (-1, 1):
        for a, b, k in cols:
            u0, u1 = ('z', a), ('z', b); front = cab and b < 0; qa, qb = q(a + 1e-6 if k != 'door' else a), q(b - 1e-6)
            if k == 'door' and cab: qa = qb = 2.
            for y0, y1 in zip(YS, YS[1:]):
                if k == 'door' and y0 < 2.4 and y1 > .3: continue
                glass = k == 'win' and W0 <= y0 < W1 - .01
                if glass: cell(m, s, u0, u1, y0, y1, 'tramglass')
                elif y1 < .31: cell(m, s, u0, u1, y0, y1, 'tramskirt')
                else: body(m, s, u0, u1, y0, y1, qa, qb, 'trambodyf' if front else 'trambody')
                if not glass and .3 <= y0 < 2.6: cell(m, s, u0, u1, y0, y1, 'cabin', -.075, True)
            if k == 'win':   # 창틀 안쪽 턱
                x = lambda o: s * (1.325 - o); R = lambda P, n, mt='cabin': face(m, [Vector(p) for p in P], [Vector(n)] * 4, mt)
                for y, n in ((W0, 1), (W1, -1)): R([(x(.075), y, a), (x(.075), y, b), (x(.003), y, b), (x(.003), y, a)], (0, n, 0))
                for z, n in ((a, 1), (b, -1)):
                    if cab and z == ZS: continue
                    R([(x(.075), W0, z), (x(.003), W0, z), (x(.003), W1, z), (x(.075), W1, z)], (0, 0, n))
        for z in {'cab': (2.47, -1.45), 'mid': (-2.15, 2.15), 'cen': ()}[name]: strip(m, s, z - .004, z + .004, .3, .64, 'tramskirt', .003)     # 판 사이의 이음 줄
        if door: doors(m, s, *door)
        # 비스듬한 안내 화면이 놓이는 벽과 천장 사이
        z0 = l0 if not cab else -2.95; n = Vector((-s * .68, -.73, 0)); P = lambda t, z, o=0.: Vector((s * (1.245 - .315 * t), 2.45 + .29 * t, z)) + n * o; N = 10
        for i in range(N):
            a, b = z0 + (L1 - z0) * i / N, z0 + (L1 - z0) * (i + 1) / N; face(m, [P(0, a), P(0, b), P(1, b), P(1, a)], [n] * 4, 'cabin')
        mid, half = ((z0 + L1) / 2, (L1 - z0) / 2 - .35)
        face(m, [P(.14, mid - half, .012), P(.14, mid + half, .012), P(.86, mid + half, .012), P(.86, mid - half, .012)], [n] * 4, 'tramblack')
        for c in ((mid,) if name == 'cen' else (mid - half / 2, mid + half / 2)):
            a, b = c - s * 1.15, c + s * 1.15; m.quad([tuple(P(.16, a, .015)), tuple(P(.16, b, .015)), tuple(P(.84, b, .015)), tuple(P(.84, a, .015))], 'traminfo', [(0, 0), (1, 0), (1, 1), (0, 1)])
    # 바닥과 천장, 등
    f0 = l0 if not cab else -3.02; CE = 2.74
    sheet(m, -1.25, 1.25, f0, L1, FLOOR, 'tramfloor'); sheet(m, -.93, .93, l0 - (.62 if cab else 0), L1, CE, 'cabin', -1)
    c0, c1 = (-2.6 if cab else l0 + .15), L1 - .15
    out, inn = round_rect(0, (c0 + c1) / 2, 1.72, c1 - c0, .26), round_rect(0, (c0 + c1) / 2, 1.66, c1 - c0 - .06, .23)
    for i in range(len(out)): j = (i + 1) % len(out); face(m, [Vector((x, CE - .006, z)) for x, z in (out[i], out[j], inn[j], inn[i])], [Vector((0, -1, 0))] * 4, 'tramcyan')     # 천장을 두르는 하늘색 띠
    k = 1 if name == 'cen' else 2; seg = (c1 - c0 - .2) / k
    for i in range(k):
        cz = c0 + .1 + seg * (i + .5)
        for w, y, mt in ((.68, CE - .008, 'tramrail'), (.62, CE - .012, 'tramlamp')): r = round_rect(0, cz, w, seg - .2 + w - .62, .28 + (w - .62) / 2, 8); face(m, [Vector((x, y, z)) for x, z in r], [Vector((0, -1, 0))] * len(r), mt)
    m.box(-1.24, 1.24, .16, .33, l0, L1, 'tramskirt')
    # 앉는 자리. 바퀴 위에는 상자를 덮고 좌석을 앞을 보게 놓았다.
    box, rows, rails = {'cab': ((.62, 3.03), (1.01, 1.91), (.2, 2.8)), 'cen': ((-1.31, 1.31), (-.86, 0, .86), (-1.5, 1.5)), 'mid': (None, (), ())}[name]
    if box:
        wheels(m, sum(box) / 2 - (.025 if cab else 0))
        for s in (-1, 1):
            soft(m, *sorted((s * .37, s * 1.25)), FLOOR - .02, .757, *box, 'cabin', .04, 3); soft(m, *sorted((s * .366, s * .372)), FLOOR, FLOOR + .07, box[0] + .05, box[1] - .05, 'tramskirt', .002, 1)
            for z in rows: pair(m, s, z)
            if cab:
                for x in (.42, 1.2): cyl(m, (s * x, .756, 2.92), (s * x, 1.1, 2.92), .014, 'tramrail', 10)      # 짐을 올리는 자리
                for y in (.92, 1.1): cyl(m, (s * .42, y, 2.92), (s * 1.2, y, 2.92), .014, 'tramrail', 10)
        for x in (-.4, .4):
            rail(m, x, *rails)
            for i in range(5): strap(m, x, rails[0] + (rails[1] - rails[0]) * (i + .5) / 5)
        for s in (-1, 1): line(m, [(s * 1.19, -.05), (s * .32, .5), (s * .32, 3.5)] if cab else [(s * .32, -2.05), (s * .32, 2.05)])
    else:
        for e in (-1, 1):
            for s in (-1, 1): line(m, [(s * 1.19, e * .7), (s * .42, e * 1.1), (s * .42, e * 3.55)])
            # 서서 기대는 기둥
            z = e * 2.0; pts = [(-.105, FLOOR), (.105, FLOOR), (.095, 1.0), (.022, 1.36), (-.022, 1.36), (-.095, 1.0)]
            for (a, b), (c, f) in zip(pts, pts[1:] + pts[:1]): n = Vector((f - b, a - c, 0)).normalized(); face(m, [Vector((a, b, z - .26)), Vector((a, b, z + .26)), Vector((c, f, z + .26)), Vector((c, f, z - .26))], [n] * 4, 'cabin')
            for g in (-1, 1): face(m, [Vector((a, b, z + g * .26)) for a, b in pts], [Vector((0, 0, g))] * 6, 'cabin')
            for s in (-1, 1): soft(m, *sorted((s * .06, s * .1)), 1.0, 1.35, z - .23, z + .23, 'tramseat', .018, 2, ('Z', s * .2, Vector((s * .08, 1.18, z))))
            cyl(m, (0, 1.43, z - .22), (0, 1.43, z + .22), .02, 'tramorange', 12)
            for g in (-.15, .15): cyl(m, (0, 1.34, z + g), (0, 1.43, z + g), .013, 'tramrail', 8)
            for x in (-.64, .64):
                rail(m, x, z - 1.1, z + 1.1)
                for g in (-.7, -.3, .3, .7): strap(m, x, z + g)
        for s, zs in ((1, (-2.95, -2.45, 2.45)), (-1, (2.95, 2.45))):      # 벽에 접어 두는 좌석. 맞은편 빈자리는 휠체어와 유아차 자리다.
            for z in zs:
                X = s * 1.24; soft(m, *sorted((X, X - s * .03)), .62, 1.28, z - .23, z + .23, 'cabin', .012, 1); soft(m, *sorted((X - s * .03, X - s * .075)), .86, 1.27, z - .215, z + .215, 'tramseat', .02, 2); soft(m, *sorted((X - s * .03, X - s * .43)), .79, .85, z - .215, z + .215, 'tramseat', .024, 2)
        for s, z in ((1, -1.0), (-1, 1.0)): soft(m, *sorted((s * 1.13, s * 1.25)), 1.32, 1.6, z - .075, z + .075, 'tramblack', .025, 2); m.rect('x', s * 1.128, z - .05, z + .05, 1.47, 1.56, 'tramcyan', -s)     # 승차권 단말
    if cab: nose(m)
    # 칸 사이의 통로: 둥근 문과 주름막
    for z, s in ((L1, 1),) if cab else ((L1, 1), (l0, -1)):
        A, B, T, R = 1.24, .78, 2.38, .24; g = Vector((0, 0, -s)); z1 = z - s * .04
        port = [(B, FLOOR), (B, T - R)] + [(B - R + R * math.cos(i * math.pi / 12), T - R + R * math.sin(i * math.pi / 12)) for i in range(1, 7)]
        for e in (-1, 1):
            for (a, b), (c, f) in zip(port, port[1:]):
                p0, p1 = (A, b), (A, f)
                if f > T - R + .001: p0, p1 = (a, 2.8), (c, 2.8)
                face(m, [Vector((e * a, b, z1)), Vector((e * c, f, z1)), Vector((e * p1[0], p1[1], z1)), Vector((e * p0[0], p0[1], z1))], [g] * 4, 'cabin')
                n = Vector((-(f - b) * e, c - a, 0)).normalized(); n = -n if n.dot(Vector((-e * a, 1.2 - b, 0))) < 0 else n
                face(m, [Vector((e * a, b, z1)), Vector((e * c, f, z1)), Vector((e * c, f, z + s * .225)), Vector((e * a, b, z + s * .225))], [n] * 4, 'tramskirt')
            face(m, [Vector((e * B, T - R, z1)), Vector((e * A, T - R, z1)), Vector((e * A, 2.8, z1)), Vector((e * B, 2.8, z1))], [g] * 4, 'cabin')
        face(m, [Vector((x, T, z1)) if y == 0 else Vector((x, 2.8, z1)) for x, y in ((-B + R, 0), (B - R, 0), (B - R, 1), (-B + R, 1))], [g] * 4, 'cabin')
        a, b = sorted((z1, z + s * .225)); m.rect('y', T, -B + R, B - R, a, b, 'tramskirt', -1); m.rect('y', FLOOR + .002, -B, B, a, b, 'tramsteel', 1)
        x = .62; m.quad([(s * x, 2.44, z1 - s * .01), (-s * x, 2.44, z1 - s * .01), (-s * x, 2.6, z1 - s * .01), (s * x, 2.6, z1 - s * .01)], 'traminfo', [(0, 0), (1, 0), (1, 1), (0, 1)])
        for i in range(5):
            a, b = sorted((z + s * .225 * i / 5, z + s * .225 * (i + .62) / 5)); o = 0 if i % 2 else .03
            for x0, x1, y0, y1 in ((-1.2 - o, -.84, .26, 3.0 + o), (.84, 1.2 + o, .26, 3.0 + o), (-.84, .84, 2.46, 3.0 + o)): m.box(x0, x1, y0, y1, a, b, 'tramskirt')
        a, b = sorted((z, z + s * .225))
        for e in (-1, 1): m.rect('x', e * 1.15, a, b, .28, 2.96, 'tramskirt', e)
        m.rect('y', 2.96, -1.15, 1.15, a, b, 'tramskirt', 1)
    roof(m, name, l0, L1)
    dots(m, name)
    return m

def doors(m, s, d0, d1):
    """두 짝 문. 문짝은 사이트가 따로 움직이도록 tram_leaf로 떼어 낸다(leaf). 검은 틀에 위아래 두 장의 유리. 옆에 손잡이 봉과 단추가 있다."""
    mid = (d0 + d1) / 2; X = 1.3
    start = len(m.f)
    for a, b in ((d0 + .012, mid - .002), (mid + .002, d1 - .012)):
        I = [(.35, .46), (.90, 1.02), (2.36, 2.46)]; G = [(.46, .90), (1.02, 2.36)]
        for x, mt, n in ((X, 'tramblack', s), (X - .05, 'cabin', -s)):
            for y0, y1 in I: m.rect('x', s * x, a, b, y0, y1, mt, n)
            for z0, z1 in ((a, a + .062), (b - .062, b)):
                for y0, y1 in G: m.rect('x', s * x, z0, z1, y0, y1, mt, n)
        for y0, y1 in G:
            m.rect('x', s * (X - .02), a + .062, b - .062, y0, y1, 'tramglass', s)
            for z, n in ((a + .062, 1), (b - .062, -1)): m.rect('z', z, *sorted((s * X, s * (X - .05))), y0, y1, 'tramskirt', n)
            for y, n in ((y0, 1), (y1, -1)): m.rect('y', y, *sorted((s * X, s * (X - .05))), a + .062, b - .062, 'tramskirt', n)
        for z, n in ((a, -1), (b, 1)): m.rect('z', z, *sorted((s * X, s * (X - .05))), .35, 2.46, 'tramblack', n)      # 열렸을 때 보이는 문짝의 옆면
        m.leaf = getattr(m, 'leaf', []) + [(start, len(m.f), s, (a + b) / 2)]; start = len(m.f)
    for z, n in ((d0, 1), (d1, -1)): m.rect('z', z, *sorted((s * 1.326, s * 1.24)), .3, 2.45, 'tramskirt', n)
    m.rect('y', 2.45, *sorted((s * 1.326, s * 1.24)), d0, d1, 'tramskirt', -1)
    m.box(*sorted((s * 1.22, s * 1.335)), .3, .352, d0, d1, 'tramsteel'); m.rect('y', .354, *sorted((s * 1.3, s * 1.333)), d0 + .02, d1 - .02, 'tramorange'); m.box(*sorted((s * 1.24, s * 1.31)), .2, .3, d0, d1, 'tramskirt')
    soft(m, *sorted((s * 1.325, s * 1.338)), 1.2, 1.3, d1 + .05, d1 + .13, 'trambutton', .02, 2)       # 문 여는 단추(바깥)
    for y in (2.475, 2.505): m.box(*sorted((s * 1.225, s * 1.215)), y, y + .012, d0 + .05, d1 - .05, 'tramcyan')
    for z in (d0 - .09, d1 + .09):
        for y in (.62, 2.1): cyl(m, (s * 1.25, y, z), (s * 1.155, y, z), .016, 'tramrail', 10)
        cyl(m, (s * 1.155, .6, z), (s * 1.155, 2.12, z), .017, 'tramrail', 12); cyl(m, (s * 1.155, .78, z), (s * 1.155, 1.95, z), .021, 'tramorange', 12)
    for y, mt in ((1.4, 'tramyellow'), (1.27, 'trambutton')): soft(m, *sorted((s * 1.225, s * 1.25)), y - .05, y + .05, d1 + .16, d1 + .236, mt, .012, 2)

def nose(m):
    """앞머리. 운전실이 없고, 앞 유리까지 손님 자리다."""
    A = [0, .14, .27, .39, SIDEWIN, .57, BAND, .7, .77, FACE, .93, 1.03, 1.14, 1.27, 1.42, math.pi / 2]; E = arc(BAND)
    for s in (-1, 1):
        for a0, a1 in zip(A, A[1:]):
            u0, u1 = ('a', a0), ('a', a1)
            for y0, y1 in zip(YS, YS[1:]):
                side = a1 <= FACE + 1e-6; glass = a1 <= SIDEWIN + 1e-6 and W0 <= y0 < W1 - .01 or not side and 1.27 <= y0 < 2.65
                if glass: cell(m, s, u0, u1, y0, y1, 'tramglass')
                elif y1 < .31: cell(m, s, u0, u1, y0, y1, 'tramskirt')
                elif side: body(m, s, u0, u1, y0, y1, E - arc(a0), E - arc(a1), 'trambodyf')
                else: cell(m, s, u0, u1, y0, y1, 'tramblack' if .48 <= y0 < 3.03 else 'tramwhite')
                if not glass and .3 <= y0 < 2.8: cell(m, s, u0, u1, y0, y1, 'cabin' if side or y0 < 1.2 else 'tramskirt', -.07, True)
        for z in (SIDEWIN, FACE):      # 창틀의 두께
            y0, y1 = (W0, W1) if z == SIDEWIN else (1.27, 2.66)
            for i in range(5):
                a, b = y0 + (y1 - y0) * i / 5, y0 + (y1 - y0) * (i + 1) / 5; P = [skin(s, ('a', z), y) - normal(s, ('a', z), y) * o for y, o in ((a, .002), (b, .002), (b, .07), (a, .07))]
                n = skin(s, ('a', z + (.05 if z == FACE else -.05)), a) - skin(s, ('a', z), a); face(m, P, [n.normalized()] * 4, 'cabin')
        patch(m, s, FACE + .004, FACE + .021, .66, 2.88, 'tramsig', .008, 1, 10)                      # 얼굴 양쪽에 선 빛 줄
        for y, r, mt in ((1.13, .062, 'headlamp'), (.97, .048, 'taillamp'), (.8, .048, 'tramturn')):   # 둥근 등
            for k, o, t in ((1.22, .004, 'tramrail'), (1.0, .007, mt)): c = [on(s * .96 + r * k * math.cos(i * math.tau / 20), y + r * k * math.sin(i * math.tau / 20), o) for i in range(20)]; face(m, c, [normal(s, ('a', ang(.96, y)), y)] * 20, t)
        patch(m, s, ang(.98, 2.75), ang(.7, 2.75), 2.735, 2.765, 'tramauto', .006, 3)                  # 스스로 달리고 있음을 알리는 청록 등
        # 거울 대신 다는 카메라, 모퉁이의 라이다
        soft(m, *sorted((s * 1.31, s * 1.44)), 2.67, 2.75, -2.52, -2.38, 'tramblack', .03, 3); cyl(m, (s * 1.4, 2.71, -2.38), (s * 1.4, 2.71, -2.372), .022, 'tramglass', 12)
        p = skin(s, ('a', .72), .56); cyl(m, (p.x, .5, p.z), (p.x, .515, p.z), .075, 'tramskirt', 20); cyl(m, (p.x, .515, p.z), (p.x, .6, p.z), .07, 'tramblack', 20); cyl(m, (p.x, .6, p.z), (p.x, .615, p.z), .075, 'tramskirt', 20)
        patch(m, s, FACE, math.pi / 2, .476, .484, 'tramskirt', .003, 6)
    # 앞 유리 위: 지붕 끝의 감지기 묶음
    soft(m, -.42, .42, 3.2, 3.33, -2.86, -2.5, 'tramwhite', .05, 3); m.rect('z', -2.864, -.34, .34, 3.24, 3.3, 'tramblack', -1)
    for x in (-.24, 0, .24): cyl(m, (x, 3.27, -2.866), (x, 3.27, -2.872), .02, 'tramglass', 12)
    # 행선지 화면. 글자는 사이트가 쓴다.
    N = 8; row = [(on(-.62 + 1.24 * i / N, 2.77, .006), on(-.62 + 1.24 * i / N, 2.96, .006), i / N) for i in range(N + 1)]
    for (a, b, u), (c, d, v) in zip(row, row[1:]): m.quad([tuple(c), tuple(a), tuple(b), tuple(d)], 'tramsign', [(1 - v, 0), (1 - u, 0), (1 - u, 1), (1 - v, 1)])
    # 앞을 보는 좌석과, 앞 유리 밑의 낮은 선반. 선반 속에 기계가 있다.
    for s in (-1, 1):
        soft(m, *sorted((s * .37, s * 1.23)), FLOOR - .02, .76, -2.3, -1.86, 'cabin', .05, 3); pair(m, s, -2.12, .756)
    TOP = 1.0; inner = -3.0
    edge = [skin(s, u, y) - normal(s, u, y) * .068 for s, us in ((-1, [('a', a) for a in A if a >= .35]), (1, [('a', a) for a in reversed(A) if a >= .35])) for u in us for y in (TOP,)]
    for p, q in zip(edge, edge[1:]):
        if (p - q).length < 1e-4: continue
        a, b = Vector((p.x, TOP + .02, inner)), Vector((q.x, TOP + .02, inner)); face(m, [p, q, b, a], [Vector((0, 1, 0))] * 4, 'cabin')
    X = abs(edge[0].x); soft(m, -X - .02, X + .02, .97, 1.02, inner - .03, inner + .03, 'cabin', .02, 3)
    for i in range(6): a, b = -X + 2 * X * i / 6, -X + 2 * X * (i + 1) / 6; face(m, [Vector((a, FLOOR, inner - .06)), Vector((b, FLOOR, inner - .06)), Vector((b, .98, inner)), Vector((a, .98, inner))], [Vector((0, .1, 1)).normalized()] * 4, 'cabin')
    m.rect('z', inner - .02, -.62, .62, .8, .94, 'tramskirt', 1); m.quad([(-.6, .81, inner - .012), (.6, .81, inner - .012), (.6, .93, inner - .012), (-.6, .93, inner - .012)], 'traminfo', [(0, 0), (1, 0), (1, 1), (0, 1)])
    for x in (-.95, .95): cyl(m, (x, 1.0, inner + .02), (x, 1.1, inner + .1), .014, 'tramrail', 10)
    cyl(m, (-1.0, 1.1, inner + .1), (1.0, 1.1, inner + .1), .018, 'tramrail', 12); cyl(m, (-.6, 1.1, inner + .1), (.6, 1.1, inner + .1), .022, 'tramorange', 12)
    for x in (-.4, .4):
        rail(m, x, -2.5, -.3)
        for z in (-1.5, -1.15, -.8, -.45): strap(m, x, z)
    for s in (-1, 1): line(m, [(s * .32, -2.9), (s * .32, -1.95), (s * 1.19, -1.45)])

def roof(m, name, l0, L1):
    """지붕: 앞뒤와 가운데 칸은 은색 덮개, 문 칸은 옆 가리개 사이에 수소통 여덟"""
    if name != 'mid':
        a, b = (-1.95, 3.35) if name == 'cab' else (-1.85, 1.85); slope = 1.0 if name == 'cab' else .16
        S = [(-1.03, 3.2), (-.975, 3.52), (-.95, 3.61), (-.89, 3.67), (-.8, 3.7), (.8, 3.7), (.89, 3.67), (.95, 3.61), (.975, 3.52), (1.03, 3.2)]
        Z = [(a, 0), (a + slope * .33, .4), (a + slope * .7, .82), (a + slope, .97), (a + slope + .15, 1), ((a + b) / 2 + .3, 1), (b - .2, 1), (b - .07, .85), (b, 0)]
        P = lambda i, j: Vector((S[i][0], 3.2 + (S[i][1] - 3.2) * Z[j][1], Z[j][0]))
        def n(i, j):
            v = (P(min(i + 1, len(S) - 1), j) - P(max(i - 1, 0), j)).cross(P(i, min(j + 1, len(Z) - 1)) - P(i, max(j - 1, 0)))
            if v.length < 1e-6: v = Vector((0, 1, 0))
            v.normalize(); return v if v.y > 0 else -v
        for i in range(len(S) - 1):
            for j in range(len(Z) - 1): face(m, [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [n(i, j), n(i + 1, j), n(i + 1, j + 1), n(i, j + 1)], 'tramwhite')
        c, k = (1.6, 9) if name == 'cab' else (0, 7)
        for i in range(k): r = round_rect(0, c + (i - (k - 1) / 2) * .13, 1.2, .06, .028, 4); face(m, [Vector((x, 3.703, z)) for x, z in r], [Vector((0, 1, 0))] * len(r), 'tramskirt')
        for s in (-1, 1):
            for j in range(4): m.box(*sorted((s * .985, s * 1.012)), 3.33 + j * .045, 3.35 + j * .045, c - .55, c + .55, 'tramskirt')
        if name == 'cab': cyl(m, (0, 3.7, -.35), (0, 3.73, -.35), .09, 'tramblack', 20); cyl(m, (0, 3.73, -.35), (0, 3.79, -.35), .03, 'tramblack', 12)      # 위치를 받는 안테나
        return
    for s in (-1, 1):
        for i in range(6):
            a, b = -3.45 + 6.9 * i / 6, -3.45 + 6.9 * (i + 1) / 6; soft(m, *sorted((s * 1.0, s * 1.035)), 3.15, 3.5, a + .006, b - .006, 'tramwhite', .014, 2, ('Z', s * .1, Vector((s * 1.02, 3.2, 0))))
            if i in (1, 4):
                for j in range(5): m.box(*sorted((s * 1.0, s * 1.035)), 3.27 + j * .04, 3.288 + j * .04, a + .15, b - .15, 'tramskirt')
    for x in (-.57, -.19, .19, .57):
        for a, b in ((-3.25, -.27), (.27, 3.25)):
            cyl(m, (x, 3.44, a + .19), (x, 3.44, b - .19), .182, 'tramtank', 20, False)
            for z, e in ((a, 1), (b, -1)):
                cyl(m, (x, 3.44, z + e * .19), (x, 3.44, z + e * .07), .182, 'tramtank', 20, False, .13); cyl(m, (x, 3.44, z + e * .07), (x, 3.44, z), .13, 'tramtank', 20, True, .05)
            for z in (a + .5, b - .5): cyl(m, (x, 3.44, z - .03), (x, 3.44, z + .03), .188, 'tramskirt', 20, False)
    for z in (-2.75, -.77, .77, 2.75): m.box(-.98, .98, 3.24, 3.3, z - .05, z + .05, 'tramsteel')
    for x in (-.38, .38): cyl(m, (x, 3.32, -.27), (x, 3.32, .27), .012, 'tramrail', 8)

def dots(m, name):
    """파란 마름모. 물방울이 흩어지듯 아래에서 촘촘하고 위로 갈수록 작다."""
    r = random.Random({'cab': 7, 'mid': 11, 'cen': 5}[name]); d = CARS[name]
    zones = {'cab': [(-3.25, -1.5, 46)], 'mid': [(-3.4, -1.4, 26), (1.4, 3.4, 26)], 'cen': [(-1.9, 1.9, 34)]}[name]; done = []
    def u(z): return ('z', z) if name != 'cab' or z >= ZS else ('a', math.atan2((ZS - z) / prof(1.)[1], (1 - min(.999, (ZS - z) / prof(1.)[1]) ** 6) ** (1 / 6)))
    for a, b, n in zones:
        k = t = 0
        while k < n and t < 6000:
            t += 1; h = r.random(); z = a + (b - a) * r.random(); y = .74 + .2 * h ** 1.3; e = (.15 - .08 * h) * (.5 + .6 * r.random())
            if y - e / 2 < .715 or y + e / 2 > .985 or any(abs(z - p) / (e + f) + abs(y - w) / (e + f) < .54 for p, w, f in done): continue
            if name == 'cab' and u(z - e / 2)[1] > BAND - .1 and z < ZS: continue
            done.append((z, y, e)); k += 1
    for z, y, e in done:
        for s in (-1, 1): q = [(z - e * .42, y), (z, y - e / 2), (z + e * .42, y), (z, y + e / 2)]; n = [normal(s, u(a), b) for a, b in q]; face(m, [skin(s, u(a), b) + c * .004 for (a, b), c in zip(q, n)], n, 'tramblue')
    if name == 'cab':
        k = 0; done = []
        while k < 26:
            h = r.random(); x = .8 - 1.45 * h ** 1.4; y = .56 + .42 * r.random() * (1 - .4 * h); e = (.1 - .055 * h) * (.6 + .5 * r.random())
            if any(abs(x - p) / (e + f) + abs(y - w) / (e + f) < .56 for p, w, f in done): continue
            done.append((x, y, e)); k += 1; face(m, [on(x - e * .42, y, .005), on(x, y - e / 2, .005), on(x + e * .42, y, .005), on(x, y + e / 2, .005)], [Vector((0, 0, -1))] * 4, 'tramblue')

CLEAR = {'tramglass', 'tramsign', 'traminfo'}
def shade(m, rays=150, reach=1.8):
    """점마다 사방으로 광선을 쏘아 얼마나 트였는지 잰다."""
    keep = [i for i in range(len(m.f)) if m.m[i] not in CLEAR]
    tree = BVHTree.FromPolygons([Vector(v) for v in m.v], [m.f[i] for i in keep]); rnd = random.Random(3); dirs = []
    while len(dirs) < rays:
        v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if .1 < v.length < 1: dirs.append(v.normalized())
    memo = {}; m.shade = []
    for i, f in enumerate(m.f):
        P = [Vector(m.v[k]) for k in f]; n = (P[1] - P[0]).cross(P[2] - P[0])
        if n.length < 1e-9: n = (P[2] - P[0]).cross(P[-1] - P[0])
        n.normalize(); mid = sum(P, Vector()) / len(P); row = []
        for p in P:
            o = p + (mid - p) * .04 + n * .006; key = tuple(round(c, 3) for c in (*o, *n))
            if key not in memo:
                hit = 0
                for d in dirs:
                    e = (n + d).normalized(); h = tree.ray_cast(o, e, reach)
                    if h[0] is not None: hit += 1 - .5 * h[3] / reach
                memo[key] = 1 - hit / rays
            row.append(max(0, memo[key]))
        m.shade.append(row)

def part(m, name, keep, dz=0):
    """그늘까지 잰 모형에서 고른 면만 떼어 낸다."""
    n = Mesh(name); n.shade = []
    for i, f in enumerate(m.f):
        if keep(i): n.quad([(x, y, z - dz) for x, y, z in (m.v[k] for k in f)], m.m[i], m.uv[i], m.nor.get(i)); n.shade.append(m.shade[i])
    assert len(n.f) == len(n.shade)
    return n

if __name__ == '__main__':      # models/shuttle.py가 위의 도구를 빌려 쓴다
    out = [car('cab'), car('mid'), car('cen')]
    for m in out: shade(m)
    # 문짝은 모두 같은 크기라 하나만 내보내고, 차체에서는 뺀다.
    a, b, _, z = next(l for l in out[1].leaf if l[2] > 0)
    out = [part(m, m.name, lambda i: not any(p <= i < q for p, q, *_ in getattr(m, 'leaf', []))) for m in out] + [part(out[1], 'tram_leaf', lambda i: a <= i < b, z)]
    export(os.path.join(ROOT, 'build/tram.glb'), [m.make() for m in out])
    for m in out: print(m.name, sum(len(f) - 2 for f in m.f))
