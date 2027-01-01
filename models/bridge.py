"""보도교. 자리와 높이와 난간의 선은 src/bridge.ts가 정하고, 여기서는 살을 붙인다: 돌 상판, 푸른 강철 보, 흰 난간, 기운 기둥과 케이블.
쓰는 법: node tools/plan-out.ts && python3.11 models/bridge.py && node tools/pack.mjs bridge
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
reset()
B = json.load(open(os.path.join(ROOT, 'build/bridge.json')))
SEA = json.load(open(os.path.join(ROOT, 'src/site.json')))['sea']
m = Mesh('bridge'); UP = Vector((0, 1, 0))

def pipe(P, r, mat, n=8, ends=False, ref=UP):
    """점들을 잇는 매끈한 관. r은 하나이거나 점마다의 반지름."""
    P = [Vector(p) for p in P]; R = r if isinstance(r, list) else [r] * len(P); rows = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); s = d.cross(ref)
        s = Vector((1, 0, 0)) if s.length < 1e-4 else s.normalized(); u = s.cross(d)
        rows.append([(s * math.cos(k * math.tau / n) + u * math.sin(k * math.tau / n)) for k in range(n)])
    for i in range(len(P) - 1):
        for k in range(n):
            j = (k + 1) % n; a, b, c, d = rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]
            q = [P[i] + a * R[i], P[i] + b * R[i], P[i + 1] + c * R[i + 1], P[i + 1] + d * R[i + 1]]; N = [a, b, c, d]
            if (q[1] - q[0]).cross(q[2] - q[0]).dot(a + b) < 0: q, N = q[::-1], N[::-1]
            m.quad([tuple(v) for v in q], mat, nor=N)
    if ends:
        for i, e in ((0, -1), (len(P) - 1, 1)):
            q = [tuple(P[i] + v * R[i]) for v in rows[i]]; f = (Vector(q[1]) - Vector(q[0])).cross(Vector(q[2]) - Vector(q[0])); d = P[-1] - P[0]
            m.quad(q if f.dot(d) * e > 0 else q[::-1], mat)

def quad(p, mat, want, uv=None):
    """want 쪽을 보게 뒤집어 붙인다."""
    a, b, c = (Vector(p[i]) for i in range(3)); f = (b - a).cross(c - a)
    if f.dot(Vector(want)) < 0: p = p[::-1]; uv = uv[::-1] if uv else None
    m.quad([tuple(q) for q in p], mat, uv)

def frames(s):
    """가운데 선의 점과 옆(왼쪽이 +) 방향"""
    P = [Vector(p) for p in s['pts']]; n = len(P); ring = (P[0] - P[-1]).length < .01; out = []
    for i in range(n):
        a, b = (P[-2], P[1]) if ring and i in (0, n - 1) else (P[max(0, i - 1)], P[min(n - 1, i + 1)])
        d = b - a; d.y = 0; d.normalize(); out.append((P[i], Vector((d.z, 0, -d.x)), d))
    return out, ring

LIP, DEEP = .3, .82        # 가장자리 보의 높이, 상판 윗면에서 밑면까지
size = MATS['bridgedeck']['size']
LINES = {s['id']: ([Vector(p) for p in s['pts']], s['w']) for s in B['strips']}
def shared(own, p):
    """p가 같은 높이로 이어지는 다른 갈래의 바닥 위인지. 그 자리에는 턱을 두지 않는다."""
    for k, (P, W) in LINES.items():
        if k == own: continue
        for a, b, w in zip(P, P[1:], W):
            if abs(a.y - p.y) > .4 or abs(a.x - p.x) + abs(a.z - p.z) > 12: continue
            v = b - a; v.y = 0; q = p - a; q.y = 0; t = q.dot(v) / v.length_squared
            if 0 <= t <= 1 and (q - v * t).length < w / 2 - .06: return True
    return False
PASS, SOLID, OUT = B['PASS'], B['SOLID'], -B['inward']      # OUT: 둘레길에서 물가 쪽. 달리는 길을 그쪽에 깐다.
order = {'pass1': 0, 'pass2': 0, 'near': 0, 'far': 0, 'over': 1, 'under': 1, 'gateA': 2, 'gateB': 2, 'stairs': 2, 'ramp': 2}
for s in B['strips']:
    F, ring = frames(s); W = s['w']; drop = Vector((0, -.004 * order.get(s['id'], 1), 0)); steps = s.get('steps')
    # 옆으로 [거리, 높이]의 단면. 가장자리에 화강석 띠와 강철 보를 두르고 밑은 배 모양 상자 보다.
    def section(w):
        h = w / 2; return [(h, .035), (h - .1, .035), (h - .1, 0), (h - .42, 0)]
    at = lambda i, o, y: F[i][0] + F[i][1] * o + UP * y + drop
    run = 0
    for i in range(len(F) - 1):
        a, b = i, i + 1; h0, h1 = W[a] / 2, W[b] / 2; d = F[a][2]; l = (F[b][0] - F[a][0]).length
        track = s['id'].startswith('pass'); wall = track and min(F[a][0].y, F[b][0].y) < SOLID
        if track:     # 반은 달리는 길, 반은 걷는 길
            # 흰 줄은 겹쳐 그리지 않고 한 면을 나누어 칠한다. 휘어 오르는 자리에서 겹친 면이 서로 파고들기 때문이다.
            K = [-h0 + .42, 0, .04, .11, h0 / 2 - .235, h0 / 2 - .185, h0 - .53, h0 - .46, h0 - .42]; y = 0
            for o0, o1, mat in zip(K, K[1:], ['bridgedeck'] + ['runtrack', 'white'] * 3 + ['runtrack']):
                p0, p1 = o0 * OUT, o1 * OUT; quad([at(a, p0, y), at(b, p0, y), at(b, p1, y), at(a, p1, y)], mat, UP, [(p0 / size, run / size), (p0 / size, (run + l) / size), (p1 / size, (run + l) / size), (p1 / size, run / size)])
            for e in (1, -1):
                q = [at(a, e * (h0 - .1), 0), at(b, e * (h1 - .1), 0), at(b, e * (h1 - .42), 0), at(a, e * (h0 - .42), 0)]; quad(q, 'granite', UP)
                if wall:     # 낮은 비탈은 옹벽으로 채운다
                    n = F[a][1] * e; low = lambda i: F[i][0] + F[i][1] * (e * (h0 - .14)) - UP * (F[i][0].y + .15); quad([at(a, e * (h0 - .14), -LIP + .05), at(b, e * (h0 - .14), -LIP + .05), low(b), low(a)], 'concrete', n)
        elif not steps:
            q = [at(a, h0 - .42, 0), at(b, h1 - .42, 0), at(b, -h1 + .42, 0), at(a, -h0 + .42, 0)]; o = (h0 - .42, h1 - .42); quad(q, 'bridgedeck', UP, [(o[0] / size, run / size), (o[1] / size, (run + l) / size), (-o[1] / size, (run + l) / size), (-o[0] / size, run / size)])
            for e in (1, -1):
                q = [at(a, e * (h0 - .1), 0), at(b, e * (h1 - .1), 0), at(b, e * (h1 - .42), 0), at(a, e * (h0 - .42), 0)]; quad(q, 'granite', UP)
        if s['id'].startswith('bay'):      # 낮은 쉼터는 밑을 옹벽으로 채워 머리를 부딪히지 않게 한다
            wall = F[a][0].y < SOLID
            if wall:
                for e in (1, -1):
                    low = lambda i: F[i][0] + F[i][1] * (e * (h0 - .14)) - UP * (F[i][0].y + .15); quad([at(a, e * (h0 - .14), -LIP + .05), at(b, e * (h0 - .14), -LIP + .05), low(b), low(a)], 'concrete', F[a][1] * e)
                for j, z in ((0, -1), (len(F) - 1, 1)):
                    p = F[j][0]; n = F[j][1] * (h0 - .14); quad([p + n - UP * LIP, p - n - UP * LIP, p - n - UP * (p.y + .15), p + n - UP * (p.y + .15)], 'concrete', F[j][2] * z)
        for e in (1, -1):
            n = F[a][1] * e; open_ = not steps and shared(s['id'], (at(a, e * h0, 0) + at(b, e * h1, 0)) / 2); calm = open_ and s['id'][:3] in ('pas', 'bay'); Y = -.006 if calm else -.02 if steps or open_ else .035
            quad([at(a, e * h0, Y), at(b, e * h1, Y), at(b, e * (h1 - .1), Y), at(a, e * (h0 - .1), Y)], 'granite' if calm else 'bridgeblue', UP)
            quad([at(a, e * (h0 - .1), Y), at(b, e * (h1 - .1), Y), at(b, e * (h1 - .1), -.02), at(a, e * (h0 - .1), -.02)], 'bridgeblue', -n)
            quad([at(a, e * h0, Y), at(b, e * h1, Y), at(b, e * h1, -LIP), at(a, e * h0, -LIP)], 'bridgeblue', n)
            if wall: continue
            quad([at(a, e * h0, -LIP), at(b, e * h1, -LIP), at(b, e * h1 * .52, -DEEP + .12), at(a, e * h0 * .52, -DEEP + .12)], 'bridgeblue', n - UP * 2)
            quad([at(a, e * h0 * .52, -DEEP + .12), at(b, e * h1 * .52, -DEEP + .12), at(b, e * h1 * .44, -DEEP), at(a, e * h0 * .44, -DEEP)], 'bridgeblue', n - UP)
            if i % 2 == 0:     # 상판을 받치는 갈비
                g = lambda o, y, k: F[a][0] + F[a][1] * (e * o) + UP * y + drop + d * k
                for k, z in ((.03, 1), (-.03, -1)): quad([g(h0 - .01, -LIP, k), g(h0 * .5, -LIP, k), g(h0 * .5, -DEEP + .1, k), g(h0 - .01, -LIP - .1, k)], 'bridgeblue', d * z)
                quad([g(h0 - .01, -LIP - .1, -.03), g(h0 - .01, -LIP - .1, .03), g(h0 * .5, -DEEP + .1, .03), g(h0 * .5, -DEEP + .1, -.03)], 'bridgeblue', -UP)
        if not wall: quad([at(a, h0 * .44, -DEEP), at(b, h1 * .44, -DEEP), at(b, -h1 * .44, -DEEP), at(a, -h0 * .44, -DEEP)], 'bridgeblue', -UP)
        run += l
    if not ring:     # 양 끝을 막는다
        for i, z in ((0, -1), (len(F) - 1, 1)):
            h = W[i] / 2; quad([at(i, h, 0), at(i, -h, 0), at(i, -h, -LIP), at(i, h, -LIP)], 'bridgeblue', F[i][2] * z); quad([at(i, h, -LIP), at(i, -h, -LIP), at(i, -h * .44, -DEEP), at(i, h * .44, -DEEP)], 'bridgeblue', F[i][2] * z)
    if steps:        # 넓은 계단: 단마다 돌 디딤판과 앞턱, 노란 미끄럼막이
        p, q = F[0][0], F[-1][0]; d = F[0][2]; L = math.hypot(q.x - p.x, q.z - p.z); n = B['RISERS']; T = (L - B['LANDING']) / n; rise = (p.y - q.y) / n
        width = lambda s0: 5.6 + 5 * (s0 / L) ** 2
        side = F[0][1]; base = Vector((p.x, 0, p.z))
        for k in range(n + 1):
            a, b = (0, B['LANDING']) if k == 0 else (B['LANDING'] + (k - 1) * T, B['LANDING'] + k * T); y = p.y - rise * k; wa, wb = width(a) / 2 - .1, width(b) / 2 - .1
            P = lambda s0, o, yy: base + d * s0 + side * o + UP * yy
            t = [P(a, wa, y), P(b, wb, y), P(b, -wb, y), P(a, -wa, y)]; quad(t, 'bridgedeck', UP, [(wa / size, a / size), (wb / size, b / size), (-wb / size, b / size), (-wa / size, a / size)])
            if k < n:
                quad([P(b, wb, y), P(b, -wb, y), P(b, -wb, y - rise), P(b, wb, y - rise)], 'granite', d); quad([P(b - .3, wb, y + .002), P(b, wb, y + .002), P(b, -wb, y + .002), P(b - .3, -wb, y + .002)], 'granite', UP)
                quad([P(b - .07, wb - .2, y + .005), P(b - .02, wb - .2, y + .005), P(b - .02, -wb + .2, y + .005), P(b - .07, -wb + .2, y + .005)], 'tramyellow', UP)
            for e in (1, -1): quad([P(a, e * wa, y), P(b, e * wb, y), P(b, e * wb, y - .5), P(a, e * wa, y - .5)], 'granite', side * e)
        for a, y in ((B['LANDING'] - .9, p.y), (L + .3, q.y)):   # 계단 위와 아래의 점자블록
            w = width(min(a, L)) / 2 - .4; q4 = [(a, w), (a + .6, w), (a + .6, -w), (a, -w)]
            quad([P(s0, o, y + .006) for s0, o in q4], 'tactile', UP, [(s0 - a, o) for s0, o in q4])

# 난간: 1.8 m마다 선 기둥, 위 손잡이(1.2 m)와 아래 손잡이(0.85 m), 가로 줄 다섯.
for r in B['rails']:
    P = [Vector(p) for p in r]; run = [0.]
    for a, b in zip(P, P[1:]): run.append(run[-1] + (b - a).length)
    n = max(1, round(run[-1] / 1.8)); K = []; i = 0
    for k in range(n + 1):
        s0 = run[-1] * k / n
        while i < len(P) - 2 and run[i + 1] < s0: i += 1
        K.append(P[i].lerp(P[i + 1], (s0 - run[i]) / max(run[i + 1] - run[i], 1e-6)))
    for k, p in enumerate(K):
        d = K[min(k + 1, n)] - K[max(k - 1, 0)]; d.y = 0; d.normalize(); s = Vector((d.z, 0, -d.x)); w, t = .035, .009
        c = [p + d * (t * x) + s * (w * z) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for a in range(4):
            u, v = c[a], c[(a + 1) % 4]; quad([u - UP * .03, v - UP * .03, v + UP * 1.17, u + UP * 1.17], 'bridgewhite', (u + v) / 2 - p)
    up = lambda h: [p + UP * h for p in K]
    pipe(up(1.2), .034, 'bridgewhite', 8, True); pipe(up(.85), .02, 'steel', 6, True)
    for a, b in zip(K, K[1:]):
        for h in (.12, .3, .48, .66, 1.02): m.beam(a + UP * h, b + UP * h, .012, .012, 'steel')

# 옹벽의 끝을 막는다
for s in B['strips']:
    if not s['id'].startswith('pass'): continue
    F, _ = frames(s); low = [i for i in range(len(F) - 1) if min(F[i][0].y, F[i + 1][0].y) < SOLID]; k = next(i for i in low if i + 1 not in low); j = next(i for i in low if i > k)
    for i, z in ((k + 1, 1), (j, -1)): p, n, d = F[i]; h = PASS['w'] / 2 - .14; quad([p + n * h - UP * LIP, p - n * h - UP * LIP, p - n * h - UP * (p.y + .15), p + n * h - UP * (p.y + .15)], 'concrete', d * z)
for x, y, z, r in B['piers']:
    m.tube(x, z, -.4, .12, r * 1.7, r * 1.6, 'concrete', 20); pipe([(x, .1, z), (x, y - 1.7, z), (x, y - 1.15, z), (x, y - DEEP + .04, z)], [r, r, r * 1.5, r * 2.6], 'bridgeblue', 20)

def block(x, z, a, w, d, y0, y1, mat='concrete', r=.25):
    """물에 잠기는 받침. a만큼 돌린 모서리를 다듬은 상자."""
    m.rbox(x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, mat, r, 2, ('Y', a, Vector((x, 0, z))))

ends = {s['id']: s for s in B['strips']}
near, far = B['rings']; ax = Vector((near['c'][0] - far['c'][0], 0, near['c'][1] - far['c'][1])).normalized()
for R, M, way, spans in ((near, B['masts'][0], 1, ('over', 'under')), (far, B['masts'][1], -1, ('over', 'under'))):
    base, top = Vector(M['base']), Vector(M['top']); on = lambda t: base.lerp(top, t); c = Vector((R['c'][0], 0, R['c'][1])); r, y = R['r'], R['y']; ang = math.atan2(ax.z * way, ax.x * way)
    ground = B['SHORE'] if way < 0 else SEA
    block(base.x, base.z, -ang, 7.6, 6.2, SEA - 3, -3.55 if way > 0 else ground + .5); m.tube(base.x, base.z, base.y, base.y + .5 + (1.3 if way < 0 else 0), 1.75, 1.7, 'bridgewhite', 28)
    N = 26; pipe([on(k / N) for k in range(N + 1)], [1.18 * (1 - .78 * (k / N) ** 1.6) for k in range(N + 1)], 'bridgewhite', 28, True, ax)
    for t in (.3, .56, .72, .86): pipe([on(t - .0012), on(t + .0012)], 1.18 * (1 - .78 * t ** 1.6) + .02, 'steel', 28, False, ax)      # 이음 띠
    pipe([on(1), on(1) + (top - base).normalized() * 2.2], [.05, .02], 'steel', 8, True); m.tube(top.x, top.z, top.y, top.y + .3, .09, .09, 'bridgelamp', 10)
    hub = on((y - 1.4 - base.y) / (top.y - base.y))
    for k in range(3):     # 기둥이 고리를 붙드는 버팀대
        a = ang + .5 + k * math.tau / 3; pipe([hub, c + Vector((math.cos(a) * (r - 1.6), y - .6, math.sin(a) * (r - 1.6)))], .3, 'bridgeblue', 14, True)
    for k in range(6):     # 고리를 받치는 다리
        a = .35 + k * math.tau / 6; p = c + Vector((math.cos(a) * r, 0, math.sin(a) * r)); land = way < 0 and p.x < -381
        foot = B['SHORE'] if land else SEA + .7
        block(p.x, p.z, -a, 2.6, 3.4, SEA - 3, foot); pipe([(p.x, foot - .05, p.z), (p.x, y - DEEP - .5, p.z), (p.x, y - DEEP + .06, p.z)], [.42, .42, .95], 'bridgeblue', 18)
    # 케이블: 고리 안쪽 가장자리와 두 갈래의 안쪽 가장자리에 매인다.
    for k in range(14):
        a = ang + math.pi + (k - 6.5) * .44; p = c + Vector((math.cos(a) * (r - 2.46), y - .1, math.sin(a) * (r - 2.46))); q = on(.6 + .02 * (k % 7)); pipe([q, p], .036, 'steel', 6)
        m.box(p.x - .05, p.x + .05, p.y - .12, p.y + .16, p.z - .05, p.z + .05, 'bridgeblue')
    for name in spans:
        F, _ = frames(ends[name]); W = ends[name]['w']; n = len(F) - 1
        for k in range(7):
            i = round((.13 + k * .046) * n); i = i if way > 0 else n - i; p, s, d = F[i]; e = 1 if s.dot(c - p) > 0 else -1
            if name == 'under' and k > 4: continue      # 위 갈래에 닿기 전에 멈춘다
            p = p + s * (e * (W[i] / 2 + .02)) - UP * .06; pipe([on(.7 + .035 * k), p], .042, 'steel', 6); m.box(p.x - .06, p.x + .06, p.y - .16, p.y + .2, p.z - .06, p.z + .06, 'bridgeblue')

# 엇갈리는 자리: 아래 갈래를 받치는 기둥 하나와, 위 갈래를 걸머진 문 모양 기둥
x, z = B['cross']; under = min(ends['under']['pts'], key=lambda p: math.hypot(p[0] - x, p[2] - z))[1]; over = min(ends['over']['pts'], key=lambda p: math.hypot(p[0] - x, p[2] - z))[1]
n = Vector((-ax.z, 0, ax.x)); c = Vector((x, 0, z)); a = math.atan2(n.z, n.x)
block(x, z, -a, 10.6, 3.2, SEA - 3, SEA + .8)
pipe([c + UP * (SEA + .7), c + UP * (under - DEEP - .35), c + UP * (under - DEEP + .06)], [.55, .55, 1.0], 'bridgeblue', 18)
for e in (1, -1): pipe([c + n * (e * 4.0) + UP * (SEA + .7), c + n * (e * 3.5) + UP * (over - DEEP - .2)], .36, 'bridgeblue', 18, True)
pipe([c - n * 3.9 + UP * (over - DEEP - .22), c + n * 3.9 + UP * (over - DEEP - .22)], .32, 'bridgeblue', 18, True)
# 두 갈래 가운데의 중간 받침, 비탈길과 계단의 받침
def prop(name, i, r=.4):
    F, _ = frames(ends[name]); p = F[i][0]; land = p.x < -390; foot = B['SHORE'] - .05 if land else SEA + .6
    if p.y - DEEP - foot < .4: return
    if not land: block(p.x, p.z, -math.atan2(F[i][2].z, F[i][2].x), 2.8, 2.4, SEA - 3, foot)
    pipe([(p.x, foot - .05, p.z), (p.x, max(foot, p.y - DEEP - .4), p.z), (p.x, p.y - DEEP + .05, p.z)], [r, r, r * 2.1], 'bridgeblue', 16)
for name in ('over', 'under'):
    n1 = len(ends[name]['pts'])
    for t in (.27, .73): prop(name, round(t * (n1 - 1)))
for i in range(8, len(ends['ramp']['pts']) - 8, 9): prop('ramp', i, .3)
prop('stairs', 7, .35)
# 섬 쪽 교대: 물가의 비탈에서 상판을 받는다.
for name, i in (('gateA', 4), ('gateB', 4)):
    F, _ = frames(ends[name]); p, s, d = F[i]; w = ends[name]['w'][i]; block(p.x, p.z, -math.atan2(d.z, d.x), 2.2, w * .9, -4.5, p.y - LIP - .02, 'concrete', .05)
for name in ('gateA', 'gateB'):     # 입구의 점자블록
    F, _ = frames(ends[name]); p, s, d = F[0]; w = ends[name]['w'][0] / 2 - .5; q4 = [(.5, w), (1.1, w), (1.1, -w), (.5, -w)]
    quad([p + d * a0 + s * o + UP * (.012 + a0 * .044) for a0, o in q4], 'tactile', UP, [(a0 - .5, o) for a0, o in q4])
export(os.path.join(ROOT, 'build/bridge.glb'), [m.make()])
