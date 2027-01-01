"""카페의 기구와 소품. 상표도 글자도 없는 지어낸 물건이다. 앞은 서쪽(-x), 가로는 z다."""
import math, random
from mathutils import Matrix, Vector

def skin(m, pts, want, mat, nor=None):
    """want 쪽을 보게 면의 차례를 맞춘다."""
    v = [Vector(p) for p in pts]; n = Vector()
    for i in range(len(v)): n += v[i].cross(v[(i + 1) % len(v)])
    if n.length < 1e-12: return
    if n.dot(Vector(want)) < 0: pts = pts[::-1]; nor = nor[::-1] if nor else None
    out = []
    for i, p in enumerate(pts):      # 꼭짓점이 모인 곳에서는 겹친 점을 뺀다
        if (Vector(p) - Vector(pts[i - 1])).length > 1e-6: out.append(i)
    if len(out) > 2: m.quad([tuple(pts[i]) for i in out], mat, nor=[tuple(nor[i]) for i in out] if nor else None)

def lathe(m, at, prof, mat, n=20, axis='y', crease=.7):
    """(반지름, 높이)를 이은 선을 축 둘레로 돌린다. 선이 많이 꺾이지 않는 곳은 매끈하게 잇는다."""
    c = Vector(at)
    to = {'y': lambda a, b, h: Vector((a, h, b)), 'x': lambda a, b, h: Vector((h, a, b)), 'z': lambda a, b, h: Vector((a, b, h))}[axis]
    seg = [Vector((q[1] - p[1], p[0] - q[0])).normalized() for p, q in zip(prof, prof[1:])]      # 선분마다 (바깥, 축) 쪽 법선
    if sum((q[1] - p[1]) * (p[0] + q[0]) for p, q in zip(prof, prof[1:])) < 0: pass
    for k, (p, q) in enumerate(zip(prof, prof[1:])):
        a = (seg[k] + seg[k - 1]).normalized() if k and seg[k].dot(seg[k - 1]) > crease else seg[k]
        b = (seg[k] + seg[k + 1]).normalized() if k + 1 < len(seg) and seg[k].dot(seg[k + 1]) > crease else seg[k]
        for i in range(n):
            t = [math.tau * i / n, math.tau * (i + 1) / n]; co = [(math.cos(u), math.sin(u)) for u in t]
            P = lambda r, j, h: c + to(r * co[j][0], r * co[j][1], h); N = lambda w, j: to(w[0] * co[j][0], w[0] * co[j][1], w[1])
            skin(m, [P(p[0], 0, p[1]), P(p[0], 1, p[1]), P(q[0], 1, q[1]), P(q[0], 0, q[1])], N(seg[k], 0) + N(seg[k], 1), mat, [N(a, 0), N(a, 1), N(b, 1), N(b, 0)])

def pipe(m, pts, r, mat, n=10):
    """점들을 잇는 둥근 관"""
    P = [Vector(p) for p in pts]; d = [(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized() for i in range(len(P))]
    side = d[0].orthogonal().normalized(); rings = []
    for p, t in zip(P, d):
        side = (side - t * side.dot(t)).normalized(); up = t.cross(side)
        rings.append([(p + o * r, o) for o in (side * math.cos(k * math.tau / n) + up * math.sin(k * math.tau / n) for k in range(n))])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            j = (k + 1) % n; skin(m, [a[k][0], a[j][0], b[j][0], b[k][0]], a[k][1] + a[j][1], mat, [a[k][1], a[j][1], b[j][1], b[k][1]])
    skin(m, [q for q, _ in rings[0]], -d[0], mat); skin(m, [q for q, _ in rings[-1]], d[-1], mat)

def bend(a, b, c, n=5): return [tuple(Vector(a) * (1 - t) ** 2 + Vector(b) * 2 * t * (1 - t) + Vector(c) * t * t) for t in (i / n for i in range(n + 1))]
def ball(m, at, r, mat, n=8, k=4, sy=1): lathe(m, at, [(r * math.sin(math.pi * i / k), -r * sy * math.cos(math.pi * i / k)) for i in range(k + 1)], mat, n, crease=-1)
def dot(m, x, y, z, r, mat, h=.008, axis='x', s=-1, n=18):
    """앞에서 볼록한 단추"""
    lathe(m, (x, y, z), [(r, 0), (r, s * h * .7), (r * .8, s * h), (0, s * h)], mat, n, axis) if s > 0 else lathe(m, (x, y, z), [(0, -h), (r * .8, -h), (r, -h * .7), (r, 0)], mat, n, axis)
def pane(m, axis, at, a, b, c, d): m.rect(axis, at, a, b, c, d, 'clear')
def cup(m, x, y, z, mat='white', s=1, lid=None):
    lathe(m, (x, y, z), [(0, 0), (.027 * s, 0), (.04 * s, .1 * s), (.0425 * s, .102 * s), (.0425 * s, .106 * s), (.039 * s, .106 * s), (.027 * s, .012)], mat, 18)
    if lid: lathe(m, (x, y, z), [(.044 * s, .1 * s), (.0445 * s, .109 * s), (.039 * s, .112 * s), (.037 * s, .12 * s), (0, .118 * s)], lid, 18)
def mug(m, x, y, z, turn=0):
    lathe(m, (x, y, z), [(0, 0), (.022, 0), (.03, .012), (.038, .05), (.037, .058), (.034, .058), (.034, .05), (.024, .012), (0, .01)], 'white', 16, crease=.5)
    c, s = math.cos(turn), math.sin(turn); pipe(m, bend((x + .034 * c, y + .047, z + .034 * s), (x + .066 * c, y + .04, z + .066 * s), (x + .03 * c, y + .016, z + .03 * s), 4), .004, 'white', 6)

def espresso(m, x, y, z):
    """두 구짜리 에스프레소 기계. 가운데가 (x, z)이고 바닥이 y다."""
    W = .355      # 현장에서 많이 쓰는 두 구짜리의 크기(너비 71, 깊이 59, 높이 53 cm)
    for s in (-1, 1):
        for u in (-.17, .2): lathe(m, (x + u, y, z + s * (W - .07)), [(.026, 0), (.026, .01), (.016, .016), (.016, .07)], 'black', 14)
        m.rbox(x - .25, x + .27, y + .065, y + .5, z + s * W - .016, z + s * W + .016, 'white', .014, 3)      # 옆판
        m.rbox(x - .2, x + .22, y + .46, y + .475, z + s * W - .02, z + s * W + .02, 'walnut', .005, 2)
    m.rbox(x - .25, x + .27, y + .07, y + .15, z - W + .02, z + W - .02, 'steel', .012, 2)      # 물받이
    m.box(x - .235, x + .0, y + .149, y + .152, z - W + .05, z + W - .05, 'black')
    for i in range(22): zz = z - W + .07 + i * (2 * W - .14) / 21; m.box(x - .232, x - .004, y + .152, y + .158, zz - .006, zz + .006, 'chrome', 'b')
    m.rbox(x + .0, x + .27, y + .15, y + .36, z - W + .02, z + W - .02, 'steel', .006)      # 뒤판
    m.rbox(x - .2, x + .27, y + .335, y + .475, z - W + .02, z + W - .02, 'steel', .03, 4)     # 물이 끓는 윗몸
    m.rbox(x - .206, x - .195, y + .385, y + .445, z - .13, z + .13, 'black', .004, 2)
    for i in range(4): dot(m, x - .206, y + .415, z - .09 + i * .06, .011, 'led' if i == 1 else 'chrome', .004)
    for s in (-1, 1):
        dot(m, x - .2, y + .415, z + s * .22, .036, 'chrome', .012, n=24); dot(m, x - .212, y + .415, z + s * .22, .03, 'white', .001, n=24)      # 압력계
        m.box(x - .216, x - .2132, y + .413, y + .437, z + s * .22 - .0015, z + s * .22 + .0015, 'stopred')
        g = z + s * .15      # 추출구와 손잡이
        lathe(m, (x - .1, y + .235, g), [(0, 0), (.034, 0), (.037, .004), (.037, .05), (.045, .056), (.045, .085), (.036, .1)], 'chrome', 26)
        pipe(m, [(x - .135, y + .262, g), (x - .165, y + .262, g)], .009, 'chrome'); pipe(m, [(x - .16, y + .262, g), (x - .2, y + .258, g), (x - .285, y + .25, g)], .0145, 'walnut', 12); ball(m, (x - .286, y + .25, g), .0155, 'walnut')
        for t in (-1, 1): pipe(m, [(x - .1, y + .236, g), (x - .1, y + .222, g + t * .008), (x - .1, y + .205, g + t * .02)], .0055, 'chrome', 8)
        mug(m, x - .1, y + .158, g, 1.2 * s)
        k = z + s * .295      # 스팀 봉과 손잡이
        pipe(m, [(x - .17, y + .35, k), (x - .215, y + .335, k), (x - .225, y + .3, k), (x - .2, y + .185, k - s * .02)], .0055, 'chrome', 8); ball(m, (x - .2, y + .183, k - s * .02), .008, 'chrome', 8)
        lathe(m, (x - .2, y + .405, k), [(0, -.045), (.02, -.045), (.024, -.035), (.024, -.012), (.01, -.008), (.01, 0)], 'walnut', 16, 'x')
    for a, b in (((x - .19, z - W + .05), (x - .19, z + W - .05)), ((x - .19, z - W + .05), (x + .25, z - W + .05)), ((x - .19, z + W - .05), (x + .25, z + W - .05))): pipe(m, [(a[0], y + .535, a[1]), (b[0], y + .535, b[1])], .005, 'chrome', 8)
    for a in ((x - .19, z - W + .05), (x - .19, z), (x - .19, z + W - .05), (x + .25, z - W + .05), (x + .25, z + W - .05)): pipe(m, [(a[0], y + .47, a[1]), (a[0], y + .535, a[1])], .004, 'chrome', 6)
    r = random.Random(2)
    for i in range(3):
        for j in range(7):
            for k in range(1 + (r.random() > .45)): mug(m, x - .13 + i * .115, y + .476 + k * .047, z - W + .1 + j * .096, r.random() * 6)

def grinder(m, x, y, z):
    m.rbox(x - .12, x + .12, y, y + .035, z - .085, z + .085, 'black', .012, 3); m.rbox(x - .005, x + .12, y + .03, y + .36, z - .08, z + .08, 'steel', .03, 4)
    m.rbox(x - .11, x + .1, y + .25, y + .37, z - .07, z + .07, 'black', .028, 4); lathe(m, (x - .065, y + .195, z), [(0, 0), (.018, 0), (.03, .06)], 'black', 16)
    for s in (-1, 1): pipe(m, [(x - .01, y + .165, z + s * .034), (x - .105, y + .165, z + s * .034)], .005, 'chrome', 8)
    dot(m, x - .11, y + .31, z, .02, 'chrome', .008); dot(m, x - .118, y + .31, z, .013, 'led', .002)
    lathe(m, (x - .005, y + .37, z), [(.05, 0), (.05, .025), (.045, .03)], 'black', 22)
    lathe(m, (x - .005, y + .4, z), [(0, .012), (.043, .012), (.07, .09), (.065, .1), (0, .112)], 'bean', 18)
    lathe(m, (x - .005, y + .4, z), [(.046, 0), (.046, .012), (.08, .1), (.08, .165)], 'clear', 22); lathe(m, (x - .005, y + .565, z), [(.083, 0), (.083, .014), (.07, .022), (.02, .024), (.018, .036), (0, .038)], 'black', 22)
    r = random.Random(z)
    for _ in range(26): a, q = r.random() * 6.3, .058 * math.sqrt(r.random()); ball(m, (x - .005 + q * math.cos(a), y + .506, z + q * math.sin(a)), .0085, 'bean', 6, 3, .7)

def kernel(m, x, y, z, r, g):
    """터진 팝콘 하나: 크기가 다른 덩이 넷"""
    for _ in range(4): a, b = g.random() * 6.3, g.uniform(-.5, 1); ball(m, (x + r * .6 * math.cos(a), y + r * .5 * b, z + r * .6 * math.sin(a)), r * g.uniform(.5, .75), 'popcorn', 6, 3)

def popcorn(m, x, y, z):
    """유리 상자 안에서 튀기는 8온스 팝콘 기계(너비 53, 깊이 37, 높이 70 cm)"""
    at, x, y, z = (x, y, z), 0, 0, 0; s0 = len(m.v)
    D, W = .25, .32
    for u in (-1, 1):
        for s in (-1, 1): lathe(m, (x + u * (D - .05), y, z + s * (W - .05)), [(.022, 0), (.022, .02)], 'black', 12)
    m.rbox(x - D, x + D, y + .02, y + .2, z - W, z + W, 'case1', .016, 3); m.rbox(x - D - .004, x - D + .004, y + .055, y + .165, z - W + .06, z + W - .06, 'case4', .003)
    m.rbox(x - D - .01, x - D, y + .075, y + .145, z - .1, z + .1, 'case1', .004, 2); pipe(m, [(x - D - .008, y + .11, z - .05), (x - D - .03, y + .11, z - .05), (x - D - .03, y + .11, z + .05), (x - D - .008, y + .11, z + .05)], .005, 'chrome', 8)
    for s in (-.2, .2): dot(m, x - D - .004, y + .11, z + s, .02, 'black', .018); m.box(x - D - .024, x - D - .022, y + .108, y + .128, z + s - .002, z + s + .002, 'white')
    m.box(x - D + .01, x + D - .01, y + .2, y + .206, z - W + .01, z + W - .01, 'chrome', 'b')
    for u in (-1, 1):
        for s in (-1, 1): m.rbox(x + u * (D - .013) - .011, x + u * (D - .013) + .011, y + .2, y + .84, z + s * (W - .013) - .011, z + s * (W - .013) + .011, 'chrome', .003)
    pane(m, 'x', x - D + .012, z - W + .02, z + W - .02, y + .36, y + .84)
    for s in (-1, 1): pane(m, 'z', z + s * (W - .012), x - D + .02, x + D - .02, y + .2, y + .84)
    m.box(x + D - .02, x + D - .01, y + .2, y + .84, z - W + .02, z + W - .02, 'chrome', 'bt')
    m.rbox(x - D + .006, x - D + .016, y + .345, y + .362, z - W + .02, z + W - .02, 'chrome', .003)
    m.rbox(x - D - .012, x + D + .004, y + .83, y + .9, z - W - .012, z + W + .012, 'case1', .014, 3); m.rbox(x - D + .01, x + D - .02, y + .9, y + .965, z - W + .02, z + W - .02, 'case1', .03, 4); m.rbox(x - D - .016, x - D - .01, y + .85, y + .88, z - W + .03, z + W - .03, 'case4', .002)
    m.box(x - D + .05, x + D - .05, y + .822, y + .83, z - .2, z + .2, 'lamp', 't')
    lathe(m, (x + .03, y + .56, z), [(0, 0), (.085, 0), (.11, .02), (.115, .11), (.12, .115), (.12, .123), (0, .124)], 'chrome', 28); pipe(m, [(x + .03, y + .68, z), (x + .03, y + .83, z)], .012, 'chrome'); pipe(m, [(x + .03, y + .63, z - .115), (x + .03, y + .66, z - .2), (x + .03, y + .83, z - .2)], .007, 'chrome'); ball(m, (x + .03, y + .69, z), .018, 'black')
    g = random.Random(5); H = lambda u, v: .25 * max(0, 1 - (v / .36) ** 2) * (.55 + .45 * (u + .2) / .4)
    N = 9      # 더미의 속은 한 장의 언덕으로 메운다
    for i in range(N):
        for j in range(N):
            q = [(x - .21 + .42 * a / N, y + .205 + H(-.21 + .42 * a / N, -.28 + .56 * b / N), z - .28 + .56 * b / N) for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))]; skin(m, q, (0, 1, 0), 'popcorn')
    for _ in range(330): u, v = g.uniform(-.215, .215), g.uniform(-.285, .285); kernel(m, x + u, y + .212 + H(u, v), z + v, g.uniform(.011, .016), g)
    lathe(m, (x + .03, y + .684, z), [(.1, 0), (.07, .02), (0, .03)], 'popcorn', 14)
    for i in range(s0, len(m.v)): p = m.v[i]; m.v[i] = (at[0] + p[0] * .72, at[1] + p[1] * .73, at[2] + p[2] * .81)

def croissant(m, x, y, z, a, s=1):
    n, k, rings = 14, 9, []
    for i in range(n + 1):
        t = i / n * 2 - 1; b = t * 1.15; r = .024 * (1 - abs(t) ** 2.2) ** .6 * (1 + .1 * math.cos(i * math.pi)) + .003; o = Vector((.052 * math.cos(b) - .035, 0, .06 * math.sin(b))); d = Vector((math.cos(b), 0, math.sin(b)))
        rings.append([(o + (d * math.cos(q) + Vector((0, math.sin(q) * .85, 0))) * r, d * math.cos(q) + Vector((0, math.sin(q), 0))) for q in (j * math.tau / k for j in range(k))])
    M = Matrix.Rotation(a, 3, 'Y'); at = Vector((x, y + .02 * s, z))
    for i, (p, q) in enumerate(zip(rings, rings[1:])):
        for j in range(k):
            e = (j + 1) % k; f = [p[j], p[e], q[e], q[j]]; skin(m, [at + M @ (v * s) for v, _ in f], M @ (p[j][1] + p[e][1]), 'crust' if i % 2 else 'pastry', [M @ w for _, w in f])
def muffin(m, x, y, z, mat='pastry'):
    lathe(m, (x, y, z), [(0, 0), (.026, 0), (.035, .036)], 'kraft', 16); lathe(m, (x, y, z), [(.035, .034), (.043, .042), (.04, .058), (.024, .07), (0, .074)], mat, 16, crease=.3)
    for i in range(6): a = i * 2.4; q = .006 + i * .0045; ball(m, (x + q * math.cos(a), y + .073 - i * .0018, z + q * math.sin(a)), .0055, 'choco' if mat == 'pastry' else 'white', 6, 3)
def cookie(m, x, y, z):
    lathe(m, (x, y, z), [(0, 0), (.036, 0), (.041, .005), (.036, .011), (0, .013)], 'pastry', 18, crease=.4)
    for i in range(7): a = i * 2.4 + x; q = .005 + i * .004; ball(m, (x + q * math.cos(a), y + .012, z + q * math.sin(a)), .0055, 'choco', 6, 3, .7)
def cakeslice(m, x, y, z):
    p = [(-.055, -.028), (-.055, .028), (.055, 0)]
    for a, b, mat in ((0, .018, 'choco'), (.018, .024, 'white'), (.024, .042, 'choco'), (.042, .05, 'white')):
        skin(m, [(x + u, y + b, z + v) for u, v in p], (0, 1, 0), mat)
        for (u, v), (s, t) in zip(p, p[1:] + p[:1]): skin(m, [(x + u, y + a, z + v), (x + s, y + a, z + t), (x + s, y + b, z + t), (x + u, y + b, z + v)], (u + s, 0, v + t) if u + s < 0 else (.3, 0, v + t), mat)
    ball(m, (x - .03, y + .056, z), .009, 'stopred', 10, 5)

def case(m, x0, x1, y, z, W=.62):
    """앞이 뒤로 기운 유리 진열장. 선반 두 단에 쟁반을 놓는다."""
    m.rbox(x0, x1, y, y + .05, z - W, z + W, 'steel', .008, 2); m.rbox(x0 + .16, x1, y + .43, y + .455, z - W, z + W, 'steel', .008, 2)
    for s in (-1, 1):
        k = z + s * (W - .01); skin(m, [(x0 + .02, y + .05, k), (x1 - .01, y + .05, k), (x1 - .01, y + .43, k), (x0 + .17, y + .43, k), (x0 + .02, y + .2, k)], (0, 0, s), 'clear')
        pipe(m, [(x0 + .015, y + .05, k), (x0 + .015, y + .2, k), (x0 + .165, y + .435, k)], .006, 'chrome', 8); pipe(m, [(x1 - .012, y + .05, k), (x1 - .012, y + .43, k)], .006, 'chrome', 8)
    skin(m, [(x0 + .015, y + .05, z - W), (x0 + .015, y + .05, z + W), (x0 + .015, y + .2, z + W), (x0 + .015, y + .2, z - W)], (-1, 0, 0), 'clear'); skin(m, [(x0 + .015, y + .2, z - W), (x0 + .015, y + .2, z + W), (x0 + .165, y + .43, z + W), (x0 + .165, y + .43, z - W)], (-1, .6, 0), 'clear')
    m.box(x0 + .19, x1 - .02, y + .245, y + .251, z - W + .02, z + W - .02, 'clear'); m.box(x0 + .188, x0 + .194, y + .24, y + .256, z - W + .02, z + W - .02, 'chrome')
    m.box(x0 + .2, x0 + .225, y + .42, y + .43, z - W + .04, z + W - .04, 'lamp', 't')
    L = W / 2
    for lev, (a, b) in ((y + .05, (x0 + .06, x1 - .06)), (y + .251, (x0 + .22, x1 - .05))):
        for s in (-1, 1):
            c = z + s * L; m.rbox(a, b, lev, lev + .012, c - L + .045, c + L - .03, 'walnut' if lev < y + .1 else 'white', .005, 2)
            kind = (lev > y + .1) * 2 + (s > 0); nx, nz = (4, 5) if lev < y + .1 else (3, 5)
            for i in range(nx):
                for j in range(nz):
                    u, v = a + (b - a) * (i + .5) / nx, c - L + .095 + j * (2 * L - .16) / (nz - 1) - .01
                    if kind == 0: i < 3 and croissant(m, a + (b - a) * (i + .5) / 3, lev + .012, v, .25 * math.sin(i * 3 + j * 5), .95)
                    elif kind == 1: muffin(m, u, lev + .012, v, 'choco' if i % 2 else 'pastry')
                    elif kind == 2: [cookie(m, u, lev + .012 + q * .013, v) for q in range(1 + (i + j) % 3)]
                    elif i < 2: cakeslice(m, a + (b - a) * (i + .5) / 2, lev + .012, v)
            m.rbox(a - .012, a - .004, lev, lev + .045, c - .04, c + .04, 'white', .002)      # 이름을 적는 작은 표

def till(m, x, y, z):
    """직원 쪽(동쪽)으로 기운 계산 화면과 손님 쪽 작은 화면"""
    lathe(m, (x, y, z), [(0, 0), (.09, 0), (.09, .008), (.085, .012), (.02, .014), (.016, .02), (.016, .13)], 'white', 28)
    m.rbox(x - .01, x + .012, y + .09, y + .3, z - .155, z + .155, 'white', .009, 3, ('Z', .3, (x, y + .12, z))); m.rbox(x + .012, x + .014, y + .102, y + .288, z - .142, z + .142, 'black', .0005, 1, ('Z', .3, (x, y + .12, z)))
    m.rbox(x - .05, x - .035, y + .05, y + .13, z - .07, z + .07, 'black', .006, 3, ('Z', .3, (x - .04, y + .08, z)))
def reader(m, x, y, z):
    """카드 단말기. 화면과 숫자판이 손님 쪽(서쪽)으로 기운다."""
    R = ('Z', .32, (x, y + .03, z)); m.rbox(x - .085, x + .085, y + .012, y + .045, z - .042, z + .042, 'black', .012, 3, R); m.rbox(x + .01, x + .072, y + .0445, y + .0462, z - .034, z + .034, 'case2', .0005, 1, R)
    for i in range(4):
        for j in range(3): m.rbox(x - .07 + i * .018, x - .058 + i * .018, y + .044, y + .049, z - .026 + j * .02, z - .014 + j * .02, 'stopred' if i == 0 and j == 0 else 'white', .002, 1, R)
    lathe(m, (x + .01, y, z), [(0, 0), (.05, 0), (.05, .006), (.018, .01), (.018, .04)], 'black', 20)
def bottle(m, x, y, z, mat):
    """펌프가 달린 시럽 병"""
    lathe(m, (x, y, z), [(0, 0), (.034, 0), (.036, .004), (.036, .17), (.03, .2), (.013, .225), (.013, .25)], mat, 20, crease=.5); lathe(m, (x, y + .05, z), [(.0365, 0), (.0365, .09)], 'white', 20)
    lathe(m, (x, y + .245, z), [(.016, 0), (.016, .022), (.006, .026), (.006, .05), (.016, .052), (.016, .06), (0, .062)], 'black', 14); pipe(m, [(x, y + .3, z), (x - .05, y + .302, z), (x - .062, y + .29, z)], .0045, 'black', 8)
def pitcher(m, x, y, z, s=1):
    lathe(m, (x, y, z), [(0, 0), (.042 * s, 0), (.046 * s, .01 * s), (.04 * s, .07 * s), (.036 * s, .1 * s), (.04 * s, .118 * s), (.037 * s, .118 * s), (.033 * s, .1 * s), (.04 * s, .02 * s), (0, .016 * s)], 'chrome', 24, crease=.3)
    pipe(m, bend((x, y + .1 * s, z + .036 * s), (x, y + .105 * s, z + .085 * s), (x, y + .03 * s, z + .044 * s), 6), .005, 'chrome', 8)
def jar(m, x, y, z, fill):
    lathe(m, (x, y, z), [(0, .004), (.046, .004), (.046, .12), (0, .124)], fill, 20); lathe(m, (x, y, z), [(.052, 0), (.053, .004), (.053, .15), (.045, .165)], 'clear', 22); lathe(m, (x, y + .163, z), [(.05, 0), (.05, .016), (.046, .02), (0, .02)], 'walnut', 22)
def tap(m, x, y, z):
    """우묵한 개수대와 거위목 수전"""
    m.box(x - .2, x + .12, y + .001, y + .004, z - .22, z + .22, 'chrome', 'b'); m.box(x - .18, x + .1, y + .004, y + .0045, z - .2, z + .2, 'black', 'b')
    lathe(m, (x + .18, y, z), [(.026, 0), (.026, .01), (.016, .016), (.016, .05)], 'chrome', 18); pipe(m, [(x + .18, y + .04, z), (x + .18, y + .28, z)] + bend((x + .18, y + .28, z), (x + .18, y + .38, z), (x + .07, y + .37, z), 6) + bend((x + .07, y + .37, z), (x, y + .365, z), (x, y + .27, z), 5), .01, 'chrome', 12)
    pipe(m, [(x + .18, y + .05, z + .01), (x + .17, y + .065, z + .075)], .006, 'chrome', 8)
def napkins(m, x, y, z): m.rbox(x - .06, x + .06, y, y + .13, z - .08, z + .08, 'steel', .008, 3); m.rbox(x - .063, x - .058, y + .025, y + .1, z - .055, z + .055, 'black', .001); m.rbox(x - .068, x - .058, y + .03, y + .095, z - .045, z + .045, 'white', .004)
def stack(m, x, y, z, n, mat, s=1):
    """엎어 쌓은 종이컵"""
    for i in range(n): h = i * .014; lathe(m, (x, y + h, z), [(.0425 * s, 0), (.0425 * s, .006), (.0395 * s, .007), (.0395 * s, .016)] if i < n - 1 else [(.0425 * s, 0), (.0425 * s, .006), (.0395 * s, .007), (.028 * s, .1 * s), (0, .1 * s)], mat, 18)
def tub(m, x, y, z, full=True, seed=1):
    """줄무늬 팝콘 통"""
    n = 20; g = random.Random(seed)
    for i in range(n):
        a, b = i * math.tau / n, (i + 1) * math.tau / n; P = lambda r, h, t: (x + r * math.cos(t), y + h, z + r * math.sin(t)); w = Vector((math.cos((a + b) / 2), 0, math.sin((a + b) / 2)))
        skin(m, [P(.055, 0, a), P(.055, 0, b), P(.075, .17, b), P(.075, .17, a)], w, 'case1' if i % 2 else 'white', [Vector((math.cos(t), 0, math.sin(t))) for t in (a, b, b, a)])
    if full:
        lathe(m, (x, y + .155, z), [(.072, 0), (.05, .018), (0, .026)], 'popcorn', 12)
        for k in range(34): t = k * 2.4; r = .066 * math.sqrt(k / 34); kernel(m, x + r * math.cos(t), y + .176 + .02 * (1 - k / 34), z + r * math.sin(t), g.uniform(.011, .015), g)
def straws(m, x, y, z):
    lathe(m, (x, y, z), [(0, .004), (.04, .004), (.042, 0), (.042, .14), (.039, .14), (.039, .006)], 'clear', 22); lathe(m, (x, y, z), [(.043, .0), (.043, .012)], 'chrome', 22)
    for i in range(16): a = i * 2.4; r = .032 * math.sqrt(i / 16); pipe(m, [(x + r * .6 * math.cos(a), y + .006, z + r * .6 * math.sin(a)), (x + r * 1.15 * math.cos(a), y + .2 + .012 * (i % 3), z + r * 1.15 * math.sin(a))], .0032, ('white', 'case1', 'kraft')[i % 3], 6)

def furnish(m, K, XB, back, top=1.09):
    """뒤 작업대와 앞 카운터를 채운다. K는 plan.json의 카페, XB는 뒷벽, back은 작업대 높이"""
    x = XB - .36; z = K['z0']; f = K['x0']
    tap(m, x, back, z + 1.0)
    for i, c in enumerate(('case4', 'crust', 'case1')): bottle(m, x + .13, back, z + 1.42 + i * .09, c)
    for i in range(3): stack(m, x + .12 - .1 * (i % 2), back, z + 1.78 + i * .1, 9 - 2 * i, ('white', 'kraft', 'white')[i], 1.05)
    espresso(m, x, back, z + 2.62)
    for i in (0, 1): grinder(m, x + .04, back, z + 3.26 + i * .2)
    pitcher(m, x - .06, back, z + 3.66); pitcher(m, x + .1, back, z + 3.68, .8); jar(m, x + .12, back, z + 3.86, 'bean'); jar(m, x + .12, back, z + 3.99, 'pastry'); jar(m, x + .0, back, z + 3.92, 'kraft')
    for i in range(4): tub(m, x + .1 - .16 * (i % 2), back, z + 4.3 + (i // 2) * .17, False, i)
    for i in range(3): tub(m, x + .1, back + .035 * (i + 1), z + 4.3, False, i)
    popcorn(m, x + .06, back, K['z1'] - 1.15)
    case(m, f + .07, f + .66, top, K['low'] + 1.15); till(m, f + .44, top, K['z1'] - 1.5); reader(m, f + .14, top, K['z1'] - 1.2)
    napkins(m, f + .18, top, K['z1'] - .78); straws(m, f + .18, top, K['z1'] - .55); tub(m, f + .2, top, K['z1'] - 2.0, True, 4); cup(m, f + .2, top, K['z1'] - 2.22, 'kraft', 1.15, 'black')
    reader(m, f + .16, .78, (K['z0'] + K['low']) / 2)      # 낮은 카운터에도 카드 단말기를 둔다

def table(m, x, z):
    lathe(m, (x, 0, z), [(.24, 0), (.24, .008), (.225, .014), (.05, .024), (.026, .05), (.026, .7), (.06, .72)], 'black', 32); lathe(m, (x, .72, z), [(0, 0), (.36, 0), (.38, .012), (.38, .024), (.374, .03), (0, .03)], 'oak', 40)

def lift(m, lx, lz):
    """유리 벽 승강기의 칸. 가운데가 원점이고 서쪽(-x)이 문이다. 단추는 오른쪽(남쪽) 기둥에 붙는다."""
    m.rbox(-lx, lx, -.07, 0, -lz, lz, 'steel', .008, 2); m.box(-lx + .03, lx - .03, 0, .006, -lz + .03, lz - .03, 'rubber', 'b')
    for i in range(int((2 * lx - .12) / .05)): u = -lx + .07 + i * .05; m.box(u, u + .018, .006, .0085, -lz + .06, lz - .06, 'rubber', 'b')      # 미끄럼을 막는 골
    m.box(-lx + .004, -lx + .05, .006, .009, -lz + .03, lz - .03, 'chrome', 'b'); m.box(-lx + .055, -lx + .085, .006, .0095, -lz + .03, lz - .03, 'case4', 'b')      # 문턱
    for u, v in ((-lx + .025, -lz + .025), (-lx + .025, lz - .025), (lx - .025, -lz + .025), (lx - .025, lz - .025)): m.rbox(u - .022, u + .022, 0, 1.1, v - .022, v + .022, 'steel', .006, 2)
    for s in (-1, 1):
        v = s * (lz - .025); m.box(-lx + .047, lx - .047, .0, .3, v - .008, v + .008, 'steel', 'bew'); m.box(-lx + .047, lx - .047, .3, 1.06, v - .005, v + .005, 'clear', 'bew')      # 아래는 발판 막이, 위는 유리
        m.rbox(-lx + .003, lx - .003, 1.06, 1.1, v - .022, v + .022, 'steel', .008, 2); m.box(-lx + .047, lx - .047, .29, .305, v - .011, v + .011, 'chrome', 'ew')
    u = lx - .025; m.box(u - .008, u + .008, 0, .3, -lz + .047, lz - .047, 'steel', 'bns'); m.box(u - .005, u + .005, .3, 1.06, -lz + .047, lz - .047, 'clear', 'bns'); m.rbox(u - .022, u + .022, 1.06, 1.1, -lz + .003, lz - .003, 'steel', .008, 2); m.box(u - .011, u + .011, .29, .305, -lz + .047, lz - .047, 'chrome', 'ns')
    h = .88; a, b, c = -lz + .1, lx - .1, lz - .1      # ㄷ자로 도는 손잡이. 단추 기둥 앞에서 끝난다
    pipe(m, [(-lx + .12, h, a + .03), (-lx + .15, h, a)] + [(b - .1, h, a)] + bend((b - .1, h, a), (b, h, a), (b, h, a + .1)) + [(b, h, c - .1)] + bend((b, h, c - .1), (b, h, c), (b - .1, h, c)) + [(.34, h, c), (.31, h, c + .03)], .017, 'chrome', 14)
    for p, q in (((-.3, a), (-.3, -lz + .03)), ((.3, a), (.3, -lz + .03)), ((b, 0), (lx - .03, 0)), ((.45, c), (.45, lz - .03))): pipe(m, [(p[0], h - .016, p[1]), (p[0], h - .05, p[1]), (q[0], h - .05, q[1])], .006, 'chrome', 8)
    m.rbox(-.16, .16, 0, 1.24, lz - .11, lz - .03, 'steel', .012, 3); m.rbox(-.13, .13, .74, 1.2, lz - .114, lz - .106, 'black', .003)      # 단추 기둥: 바닥부터 이어진 금속 몸체
    for y, r in ((1.04, .03), (.94, .03)): lathe(m, (0, y, lz - .114), [(0, -.012), (r * .8, -.012), (r, -.008), (r, 0)], 'chrome', 26, 'z'); lathe(m, (0, y, lz - .114), [(r, -.004), (r + .007, -.004), (r + .007, 0)], 'led', 26, 'z')
    lathe(m, (.0, .82, lz - .114), [(0, -.03), (.024, -.03), (.03, -.024), (.03, -.016), (.012, -.014), (.012, 0)], 'stopred', 26, 'z'); lathe(m, (.0, .82, lz - .114), [(.012, -.002), (.045, -.002), (.045, 0)], 'led', 26, 'z')
    for i in range(5): m.box(-.1 + i * .012, -.094 + i * .012, 1.13, 1.17, lz - .116, lz - .113, 'steel', 's')      # 인터폰 구멍
def gate(m, w):
    """유리를 끼운 금속 문. 원점이 돌쩌귀이고 x쪽으로 닫힌다."""
    for a, b in ((0, .05), (w - .05, w)): m.rbox(a, b, .04, .99, -.022, .022, 'steel', .006, 2)
    m.rbox(.0, w, .95, .99, -.026, .026, 'steel', .008, 2); m.box(.05, w - .05, .04, .3, -.01, .01, 'steel', 'ew'); m.box(.05, w - .05, .3, .95, -.005, .005, 'clear', 'ew'); m.box(.05, w - .05, .29, .305, -.014, .014, 'chrome', 'ew')
def caller(m):
    """벽에 붙는 부르는 단추. 벽이 z=0이고 앞은 -z다."""
    m.rbox(-.075, .075, -.16, .16, -.016, 0, 'steel', .006, 3)
    lathe(m, (0, -.045, -.016), [(0, -.016), (.03, -.016), (.037, -.011), (.037, 0)], 'chrome', 30, 'z'); lathe(m, (0, -.045, -.016), [(.037, -.005), (.046, -.005), (.046, 0)], 'led', 30, 'z')
