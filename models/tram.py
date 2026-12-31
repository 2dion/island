"""수소트램. 다섯 칸이 한 편성이고 앞 칸(cab), 수소통을 얹은 칸(tank), 연료전지를 얹은 칸(mid) 세 가지를 만든다. 앞은 -z, 바닥은 레일 윗면이다.
크기는 국산 수소전기트램 실증차(너비 2.65 m, 높이 4.0 m, 다섯 칸 35 m)를 따랐다. 모양과 색은 이 섬의 것이다.
쓰는 법: python3.11 models/tram.py && node tools/pack.mjs tram
"""
import sys, os, random
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from mathutils.bvhtree import BVHTree
reset()

FLOOR, L1, ZS = .33, 3.4, -2.6      # 바닥 높이, 칸 끝, 앞머리가 굽기 시작하는 자리
# 높이마다의 (반너비, 앞머리 길이)
PROF = [(.2, 1.285, 2.02), (.32, 1.305, 2.16), (.5, 1.318, 2.28), (.72, 1.325, 2.36), (.9, 1.325, 2.38), (1.02, 1.325, 2.36), (1.3, 1.323, 2.25), (1.6, 1.32, 2.1), (1.9, 1.315, 1.93), (2.2, 1.306, 1.74),
        (2.5, 1.295, 1.54), (2.68, 1.284, 1.41), (2.85, 1.262, 1.27), (3.0, 1.225, 1.12), (3.12, 1.17, .97), (3.22, 1.08, .8), (3.3, .93, .6), (3.35, .7, .38), (3.38, 0, 0)]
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
    a, k = u[1], 2 / 2.7
    return Vector((s * w * max(0, math.cos(a)) ** k, y, ZS - l * max(0, math.sin(a)) ** k))
def normal(s, u, y):
    e = .004
    y0, y1 = max(YS[0], y - e), min(YS[-1] - .001, y + e); dy = skin(s, u, y1) - skin(s, u, y0)
    if u[0] == 'z': du = Vector((0, 0, -1))
    else: a0, a1 = max(.02, u[1] - .02), min(math.pi / 2 - .0005, u[1] + .02); du = skin(s, ('a', a1), y) - skin(s, ('a', a0), y)
    if y > 3.36: return Vector((0, 1, 0))
    n = du.cross(dy)
    if n.length < 1e-9: return Vector((0, 1, 0))
    n.normalize()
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

SKIRT, LOW, WIN, HEAD = (0, 1), (1, 5), (5, 11), (11, 18)
def kind(i, col):
    if i < 1: return 'tramskirt'
    if i < 5: return 'tramgreen'
    if i < 11: return 'tramglass' if col == 'win' else 'tramblack'
    return 'tramwhite'

def seat(m, x, z, f):
    """벽에서 뻗은 의자. f가 -1이면 앞을 본다."""
    s = 1 if x > 0 else -1; k = lambda a, b: sorted((z + f * a, z + f * b))
    soft(m, x - .235, x + .235, .73, .8, *k(-.22, .23), 'tramseat', .03, 2)
    soft(m, x - .245, x + .245, .69, .735, *k(-.25, .23), 'cabin', .02, 1)
    r = ('X', -f * .2, Vector((x, .78, z - f * .22)))
    soft(m, x - .225, x + .225, .8, 1.33, *k(-.25, -.19), 'tramseat', .028, 2, r)
    soft(m, x - .235, x + .235, .74, 1.4, *k(-.285, -.245), 'cabin', .018, 1, r)
    soft(m, min(s * .74, s * 1.26), max(s * .74, s * 1.26), .6, .68, z - .05, z + .05, 'tramskirt', .015, 1)
    p = (x - s * .24, 1.46, z - f * .37); q = (x - s * .24, 1.2, z - f * .33)
    cyl(m, q, p, .014, 'tramrail', 8)

def wheels(m, z, d):
    for a in (-d, d):
        for s in (-1, 1): soft(m, *sorted((s * .6, s * 1.27)), FLOOR - .05, .685, z + a - .34, z + a + .34, 'cabin', .05, 3)   # 의자 밑의 바퀴 덮개
        for s in (-1, 1): cyl(m, (s * .68, .3, z + a), (s * .8, .3, z + a), .3, 'tramsteel', 20); cyl(m, (s * .66, .3, z + a), (s * .7, .3, z + a), .325, 'tramsteel', 20)
    for s in (-1, 1): m.box(s * .95 - .06, s * .95 + .06, .1, .24, z - 1.2, z + 1.2, 'tramskirt'); m.box(s * .74 - .05, s * .74 + .05, .055, .14, z - .5, z + .5, 'tramskirt')

def car(name, top):
    m = Mesh(name); cab = top == 'cab'; l0 = ZS if cab else -L1
    door = (.2, 1.5) if cab else (-.65, .65)
    # 창을 나누는 기둥: (시작, 끝, 종류)
    cols = [(l0, l0 + .09, 'post')]
    for a, b, n in ((l0 + .09, door[0] - .1, 2), (door[1] + .1, L1 - .09, 1 if cab else 2)):
        if a > door[1]: cols.append((door[1], a, 'post'))
        w = (b - a - .07 * (n - 1)) / n
        for i in range(n):
            c = a + i * (w + .07); cols.append((c, c + w, 'win'))
            if i < n - 1: cols.append((c + w, c + w + .07, 'post'))
        if b < door[0]: cols += [(b, door[0], 'post'), (*door, 'door')]
    cols.append((L1 - .09, L1, 'post'))
    for s in (-1, 1):
        for a, b, k in cols:
            u0, u1 = ('z', a), ('z', b)
            for i in range(len(YS) - 1):
                if k == 'door' and i < 11: continue
                mt = kind(i, k); cell(m, s, u0, u1, YS[i], YS[i + 1], mt)
                if i < 11 and mt != 'tramglass': cell(m, s, u0, u1, YS[i], YS[i + 1], 'cabin' if i < 5 else 'tramskirt', -.06, True)
            if k == 'win':   # 창틀 안쪽 턱과 고무띠
                x = lambda y, o: s * (prof(y)[0] - o)
                for y, n in ((1.02, 1), (2.68, -1)): face(m, [Vector((x(y, .06), y, a)), Vector((x(y, .06), y, b)), Vector((x(y, .003), y, b)), Vector((x(y, .003), y, a))], [Vector((0, n, 0))] * 4, 'tramskirt')
                for z, n in ((a, 1), (b, -1)): face(m, [Vector((x(1.02, .06), 1.02, z)), Vector((x(1.02, .003), 1.02, z)), Vector((x(2.68, .003), 2.68, z)), Vector((x(2.68, .06), 2.68, z))], [Vector((0, 0, n))] * 4, 'tramskirt')
                if b - a > 1.1 and not cab: strip(m, s, a + .02, b - .02, 2.28, 2.295, 'tramblack', .003)   # 위쪽 여닫이 창
        # 창 위의 흰 띠와 허리의 밝은 줄
        for a, b, k in cols:
            strip(m, s, a, b, 2.66, 2.70, 'tramblack', .003)
            if k != 'door': strip(m, s, a, b, .985, 1.02, 'tramblack', .003); strip(m, s, a, b, .3, .325, 'tramblack', .003)
        # 판 사이의 이음 줄
        for z in ([-1.3, 2.5] if cab else [-2.1, 2.1]):
            for i in range(1, 5): strip(m, s, z - .005, z + .005, YS[i], YS[i + 1], 'tramskirt', .003)
        # 문: 두 짝, 안쪽으로 살짝 들어가 있고 손잡이 단추와 발판이 있다
        d0, d1 = door; mid = (d0 + d1) / 2; X = 1.29
        def pane(a, b, y0, y1, x, mat, both=True):
            m.rect('x', s * x, a, b, y0, y1, mat, s)
            if both: m.rect('x', s * (x - .035), a, b, y0, y1, 'cabin' if mat == 'tramwhite' else mat, -s)
        for a, b in ((d0 + .03, mid - .012), (mid + .012, d1 - .03)):
            pane(a, b, .34, .62, X, 'tramwhite'); pane(a, a + .07, .62, 2.5, X, 'tramwhite'); pane(b - .07, b, .62, 2.5, X, 'tramwhite'); pane(a, b, 2.5, 2.66, X, 'tramwhite')
            m.rect('x', s * (X - .015), a + .07, b - .07, .62, 2.5, 'tramglass', s)
            for z, n in ((a + .07, 1), (b - .07, -1)): m.rect('z', z, *sorted((s * X, s * (X - .035))), .62, 2.5, 'tramskirt', n)
            for y, n in ((.62, 1), (2.5, -1)): m.rect('y', y, *sorted((s * X, s * (X - .035))), a + .07, b - .07, 'tramskirt', n)
        for z0, z1 in ((d0, d0 + .03), (mid - .012, mid + .012), (d1 - .03, d1)): m.box(*sorted((s * (X - .04), s * (X + .003))), .3, 2.68, z0, z1, 'tramskirt')
        for z in (d0, d1): m.rect('z', z, *sorted((s * 1.33, s * (X - .04))), .3, 2.68, 'tramskirt', 1 if z == d0 else -1)
        m.box(*sorted((s * (X - .06), s * 1.335)), .285, .335, d0, d1, 'tramsteel'); m.rect('y', .337, *sorted((s * (X - .05), s * 1.33)), d0 + .02, d1 - .02, 'tramyellow')
        m.box(*sorted((s * (X - .04), s * 1.3)), .2, .285, d0, d1, 'tramskirt')
        for z in (mid - .06, mid + .06): soft(m, *sorted((s * X, s * (X + .02))), 1.18, 1.26, z - .022, z + .022, 'tramlamp' if z > mid else 'tramskirt', .008, 1)
        soft(m, *sorted((s * 1.0, s * 1.2)), 2.7, 2.86, d0, d1, 'cabin', .03, 2)       # 문을 여는 기계의 덮개
        m.rect('x', s * .998, mid - .28, mid + .28, 2.75, 2.82, 'tramscreen', -s)
        # 문 옆의 기둥과 칸막이
        for z in (d0 - .16, d1 + .16):
            if cab and z < d0 and False: continue
            cyl(m, (s * .74, FLOOR, z), (s * .74, 2.94, z), .017, 'tramrail', 10, False); cyl(m, (s * .74, 1.0, z), (s * 1.24, 1.0, z), .014, 'tramrail', 8, False)
            soft(m, *sorted((s * .78, s * 1.24)), .42, .96, z - .012, z + .012, 'cabin', .01, 1)
        cyl(m, (s * .62, 2.12, l0 + .25 if not cab else -2.1), (s * .62, 2.12, L1 - .15), .016, 'tramrail', 10)
        for z in ([-1.6, -.2, 1.0, 2.3] if cab else [-2.6, -.5, .5, 2.6]): cyl(m, (s * .62, 2.12, z), (s * .62, 2.97, z), .012, 'tramrail', 8, False)
        for z in ([-1.3, -.9, .5, .95, 1.4, 2.0] if cab else [-2.2, -1.8, -1.4, -.2, .2, 1.4, 1.8, 2.2]):   # 손잡이
            m.beam((s * .62, 2.11, z), (s * .62, 1.93, z), .02, .006, 'tramskirt')
            ring = [Vector((s * .62, 1.865 + .06 * math.cos(i * math.tau / 10), z + .06 * math.sin(i * math.tau / 10))) for i in range(10)]
            for i in range(10): cyl(m, ring[i], ring[(i + 1) % 10], .009, 'tramyellow', 5, False)
    # 앞머리
    if cab:
        A = [0, .1, .2, .3, .42, .56, .72, .9, 1.08, 1.26, 1.42, math.pi / 2]
        for s in (-1, 1):
            for k, (a0, a1) in enumerate(zip(A, A[1:])):
                for i in range(len(YS) - 1):
                    mt = 'tramblack' if 5 <= i < 11 and k in (0, 3) else kind(i, 'win')
                    if i in (10, 11) and mt != 'tramglass' or i == 11: mt = 'tramblack' if a1 > .3 or i == 10 else 'tramwhite'
                    cell(m, s, ('a', a0), ('a', a1), YS[i], YS[i + 1], mt)
                    if mt != 'tramglass': cell(m, s, ('a', a0), ('a', a1), YS[i], YS[i + 1], 'tramskirt', -.05, True)
            patch(m, s, .3, 1.12, .7, .9, 'tramblack', .004, 8); patch(m, s, .34, 1.06, .862, .882, 'headlamp', .008, 8)
            for a in (.5, .66): patch(m, s, a, a + .1, .745, .835, 'headlamp', .009, 2)
            patch(m, s, .8, 1.04, .76, .81, 'taillamp', .009, 3)
            for y in (.5, .33): patch(m, s, 0, math.pi / 2, y - .005, y + .005, 'tramskirt', .003, 10)
            patch(m, s, .62, math.pi / 2, .985, 1.02, 'tramblack', .004, 8); patch(m, s, 0, .62, .985, 1.02, 'tramblack', .004, 5)
            patch(m, s, 1.12, math.pi / 2, 2.38, 2.62, 'tramblack', .006, 4)
            p = skin(s, ('a', .12), 2.42); soft(m, *sorted((p.x - s * .02, p.x + s * .16)), 2.36, 2.44, p.z - .05, p.z + .07, 'tramskirt', .02, 2)      # 거울 대신 다는 카메라
            a, b = skin(s, ('a', 1.45), 1.12), skin(s, ('a', 1.02), 2.0); m.beam(a + Vector((0, 0, -.03)), b + Vector((0, 0, -.03)), .022, .015, 'tramskirt')
        # 행선지 화면. 글자는 사이트가 쓴다.
        N = 8; row = []
        for i in range(N + 1):
            t = -1 + 2 * i / N; x = .6 * t
            def on(y):
                w, l = prof(y); a = math.acos(min(1, (abs(x) / w) ** (2.7 / 2))); return skin(1 if x >= 0 else -1, ('a', a), y) + Vector((0, 0, -.012))
            row.append((on(2.42), on(2.58), i / N))
        for (a, b, u), (c, d, v) in zip(row, row[1:]): m.quad([tuple(c), tuple(a), tuple(b), tuple(d)], 'tramsign', [(1 - v, 0), (1 - u, 0), (1 - u, 1), (1 - v, 1)])
        # 기관사 자리
        sheet(m, -1.2, 1.2, -4.0, l0, FLOOR, 'tramskirt'); sheet(m, -.8, .8, -4.55, -4.0, FLOOR, 'tramskirt')
        soft(m, -1.0, 1.0, .5, .98, -4.35, -3.75, 'tramskirt', .08, 3, ('X', -.12, Vector((0, .9, -3.75))))
        for x in (-.42, .02, .46): soft(m, x - .19, x + .19, .98, 1.22, -4.0, -3.965, 'tramblack', .015, 2, ('X', -.45, Vector((x, .98, -3.98)))); m.quad([tuple(Matrix.Rotation(-.45, 3, 'X') @ (Vector(p) - Vector((x, .98, -3.98))) + Vector((x, .98, -3.98))) for p in ((x - .17, 1.0, -3.962), (x + .17, 1.0, -3.962), (x + .17, 1.2, -3.962), (x - .17, 1.2, -3.962))], 'tramscreen')
        soft(m, -.27, .27, .76, .86, -3.45, -2.95, 'tramskirt', .04, 3); soft(m, -.26, .26, .86, 1.5, -2.98, -2.88, 'tramskirt', .04, 3, ('X', .12, Vector((0, .86, -2.93)))); cyl(m, (0, FLOOR, -3.2), (0, .76, -3.2), .05, 'tramrail', 12)
        for s in (-1, 1):   # 낮은 칸막이와 유리 틀
            m.box(*sorted((s * .42, s * 1.26)), FLOOR, 1.12, -2.45, -2.4, 'cabin'); soft(m, *sorted((s * .4, s * 1.25)), 1.12, 1.15, -2.46, -2.39, 'tramrail', .01, 1)
            cyl(m, (s * .41, FLOOR, -2.425), (s * .41, 2.98, -2.425), .02, 'tramrail', 10, False)
    # 바닥, 천장, 등
    z0 = l0 if not cab else l0 + .001; ceil = lambda x: 3.1 - .14 * (x / 1.2) ** 2
    sheet(m, -1.262, 1.262, z0, L1, FLOOR, 'tramfloor'); sheet(m, -1.2, 1.2, z0, L1, ceil, 'cabin', -1)
    for s in (-1, 1):
        for z in [z0 + (L1 - z0) * i / 12 for i in range(12)]:
            a, b = z, z + (L1 - z0) / 12; q = [Vector((s * 1.2, 2.96, a)), Vector((s * 1.2, 2.96, b)), Vector((s * 1.222, 2.66, b)), Vector((s * 1.222, 2.66, a))]; face(m, q, [Vector((-s, -.1, 0)).normalized()] * 4, 'cabin')
        m.box(s * .8 - .045, s * .8 + .045, 3.0, ceil(.84) + .02, z0 + .15, L1 - .15, 'tramlamp', 't')
        m.box(s * .8 - .06, s * .8 + .06, 3.012, ceil(.86) + .02, z0 + .12, L1 - .12, 'tramrail', 't')
    m.box(-1.24, 1.24, .16, .3, l0, L1, 'tramskirt')
    for x, z, f in ([(-1, -1.62, -1), (1, -1.62, -1), (-1, -.62, -1), (1, -.62, -1), (-1, 2.55, -1), (1, 2.55, -1)] if cab else [(q, z, f) for q in (-1, 1) for z, f in ((-2.75, 1), (-1.35, -1), (1.35, 1), (2.75, -1))]): seat(m, x * .99, z, f)
    wheels(m, *((-1.12, .5) if cab else (0, 1.38)))
    # 칸 사이의 주름막
    for z, s in (((L1, 1),) if cab else ((L1, 1), (l0, -1))):
        for x0, x1, y0, y1 in ((-1.24, -.68, .3, 3.1), (.68, 1.24, .3, 3.1), (-.68, .68, 2.45, 3.1)): m.box(x0, x1, y0, y1, *sorted((z - s * .02, z + s * .01)), 'cabin')
        n = 7
        for i in range(n):
            a, b = sorted((z + s * .36 * i / n, z + s * .36 * (i + .62) / n)); o = .0 if i % 2 else .02
            for x0, x1, y0, y1 in ((-1.2 - o, -.7 + o, .28, 3.12 + o), (.7 - o, 1.2 + o, .28, 3.12 + o), (-.7, .7, 2.5 - o, 3.12 + o)): m.box(x0, x1, y0, y1, a, b, 'tramskirt')
        a, b = sorted((z, z + s * .36)); m.box(-1.16, 1.16, .3, 3.08, a, b, 'tramskirt', 'tbns'); m.box(-.72, .72, 2.52, 3.08, a, b, 'tramskirt', 'ewns'); m.box(-.72, .72, .24, FLOOR + .004, a, b, 'tramsteel', 'ns')
        for q in (-1, 1): m.rect('x', q * .72, a, b, FLOOR, 2.52, 'tramskirt', -q)
    # 지붕 위
    zr = (-1.9 if cab else -3.1, 3.1)
    for s in (-1, 1):   # 지붕 옆의 낮은 가리개
        X = 1.12
        for a in range(6):
            p, q = (zr[0] + (zr[1] - zr[0]) * k / 6 for k in (a, a + 1))
            soft(m, *sorted((s * (X - .03), s * X)), 3.1, 3.52, p + .008, q - .008, 'tramwhite', .012, 1)
            if a in (1, 4):
                for j in range(5): m.box(*sorted((s * X, s * (X + .012))), 3.24 + j * .045, 3.262 + j * .045, p + .15, q - .15, 'tramskirt')
    if cab:
        soft(m, -.95, .95, 3.3, 3.78, -1.7, 1.1, 'tramwhite', .12, 4); soft(m, -.8, .8, 3.3, 3.62, 1.35, 2.9, 'tramskirt', .05, 2)
        for x in (-.45, .45): cyl(m, (x, 3.775, -.3), (x, 3.8, -.3), .32, 'tramskirt', 24)
    elif top == 'tank':   # 수소를 담는 통 여섯
        for x in (-.72, -.24, .24, .72):
            for a, b in ((-2.75, -.2), (.2, 2.75)):
                cyl(m, (x, 3.7, a + .16), (x, 3.7, b - .16), .215, 'tramtank', 20, False)
                for z, e in ((a, 1), (b, -1)):
                    cyl(m, (x, 3.7, z + e * .16), (x, 3.7, z + e * .05), .215, 'tramtank', 20, False, .15); cyl(m, (x, 3.7, z + e * .05), (x, 3.7, z), .15, 'tramtank', 20, True, .07)
                for z in (a + .5, (a + b) / 2, b - .5): cyl(m, (x, 3.7, z - .03), (x, 3.7, z + .03), .222, 'tramskirt', 20, False)
        for z in (-2.25, -.75, .75, 2.25): m.box(-1.05, 1.05, 3.38, 3.5, z - .05, z + .05, 'tramsteel')
    else:                 # 연료전지와 식히는 팬
        soft(m, -.98, .98, 3.3, 3.86, -2.9, .1, 'tramwhite', .08, 3); soft(m, -.98, .98, 3.3, 3.74, .4, 2.9, 'tramwhite', .08, 3)
        for z in (.95, 1.65, 2.35):
            cyl(m, (0, 3.735, z), (0, 3.765, z), .29, 'tramskirt', 24)
            for i in range(3): cyl(m, (0, 3.766, z), (0, 3.768, z), .24 - i * .08, 'tramsteel' if i % 2 == 0 else 'tramskirt', 20)
        for s in (-1, 1):
            for i in range(9): m.box(*sorted((s * .975, s * .99)), 3.56, 3.8, -2.6 + i * .28, -2.42 + i * .28, 'tramskirt')
    return m

CLEAR = {'tramglass', 'tramsign'}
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

out = [car('tram_cab', 'cab'), car('tram_tank', 'tank'), car('tram_mid', 'mid')]
for m in out: shade(m)
export(os.path.join(ROOT, 'build/tram.glb'), [m.make() for m in out])
for m in out: print(m.name, sum(len(f) - 2 for f in m.f))
