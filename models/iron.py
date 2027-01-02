"""차도의 쇠붙이. 맨홀 뚜껑(manhole)과 빗물받이(inlet). 놓는 자리는 src/ground.ts의 irons, 그 자리의 노면은 look.ts의 roadMaterial이 뚫는다.
쓰는 법: python3.11 models/iron.py && node tools/pack.mjs iron
윗면이 y=0(노면)이다. inlet은 x가 차도를 가로지르는 쪽, z가 길을 따르는 쪽이다.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

def ring(m, prof, mat, n=72):
    """(반지름, 높이)를 세로축으로 돌린다. 위나 바깥에서 보이게 반지름이 커지는 차례로 적는다."""
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
        for i in range(n):
            a, b = math.tau * i / n, math.tau * (i + 1) / n; p = lambda r, y, t: (r * math.cos(t), y, r * math.sin(t))
            q = [p(r0, y0, b), p(r1, y1, b), p(r1, y1, a), p(r0, y0, a)]
            if r0 < 1e-6: q = q[:3]
            m.quad(q, mat)

def stud(m, r, a, w, d, h, mat, y=0, c=.0025):
    """뚜껑에 돋은 네모 돌기. 위가 좁다."""
    t = (-math.sin(a), math.cos(a)); n = (math.cos(a), math.sin(a)); P = lambda u, v, y: (n[0] * (r + v) + t[0] * u, y, n[1] * (r + v) + t[1] * u)
    B = [(-w, -d), (w, -d), (w, d), (-w, d)]; lo = [P(u, v, y) for u, v in B]; hi = [P(u - math.copysign(c, u), v - math.copysign(c, v), y + h) for u, v in B]
    m.quad(hi, mat) if (Vector(hi[1]) - Vector(hi[0])).cross(Vector(hi[2]) - Vector(hi[0])).y > 0 else m.quad(hi[::-1], mat)
    for i in range(4):
        j = (i + 1) % 4; q = [lo[i], lo[j], hi[j], hi[i]]; nn = (Vector(q[1]) - Vector(q[0])).cross(Vector(q[2]) - Vector(q[0])); mid = sum((Vector(k) for k in q), Vector()) / 4 - Vector(P(0, 0, y + h / 2))
        m.quad(q if nn.dot(mid) > 0 else q[::-1], mat)

# 지름 65 cm의 주철 뚜껑과 너비 5 cm의 테. 미끄럼을 막는 돌기가 동심원으로 돋았다.
M = Mesh('manhole')
ring(M, [(.318, -.03), (.322, -.002), (.326, .001), (.366, .001), (.372, -.004), (.374, -.05)], 'castiron')
ring(M, [(0, -.03), (.318, -.03)], 'pit', 36)                                            # 테와 뚜껑 사이의 틈
ring(M, [(0, -.003), (.052, -.003), (.055, 0), (.066, 0), (.069, -.004), (.288, -.004), (.291, 0), (.309, 0), (.313, -.003), (.314, -.028)], 'castiron')
for k, r in enumerate((.092, .124, .156, .188, .220, .252)):
    n = max(8, round(math.tau * r / .036 / 4) * 4)
    for i in range(n):
        a = math.tau * (i + (k % 2) * .5) / n
        if k == 4 and min(abs((a - math.pi / 2 + math.pi) % math.tau - math.pi), abs((a + math.pi / 2 + math.pi) % math.tau - math.pi)) < .2: continue   # 여는 홈 자리
        stud(M, r, a, .0115, .0095, .004, 'castiron', -.004)
for i in range(4): stud(M, .272, math.tau * i / 4 + .4, .006, .006, .003, 'steel', -.004)
for s in (1, -1):
    M.box(-.026, .026, -.0038, -.0032, s * .22 - .009, s * .22 + .009, 'pit', 'bnsew'); stud(M, .22 if s > 0 else .22, math.pi / 2 * s, .034, .003, .003, 'castiron', -.004) if False else None
    for a, b, c, d in ((-.034, .034, s * .22 - .017, s * .22 - .010), (-.034, .034, s * .22 + .010, s * .22 + .017), (-.034, -.027, s * .22 - .01, s * .22 + .01), (.027, .034, s * .22 - .01, s * .22 + .01)): M.box(a, b, -.004, 0, c, d, 'castiron', 'b')

# 빗물받이: 아연을 입힌 강철 격자 둘(41 x 49 cm)을 앵글 테에 걸었다. 살은 차가 가는 쪽을 가로질러 바퀴가 빠지지 않는다.
I = Mesh('inlet'); X, Z, D = .22, .52, .46
for s in (1, -1):
    I.box(min(s * X, s * (X - .008)), max(s * X, s * (X - .008)), -.06, 0, -Z, Z, 'galv', 'b'); I.box(-X + .008, X - .008, -.06, 0, min(s * Z, s * (Z - .008)), max(s * Z, s * (Z - .008)), 'galv', 'bew')
I.rect('x', -X + .008, -Z, Z, -D, -.06, 'wetcon'); I.rect('x', X - .008, -Z, Z, -D, -.06, 'wetcon', -1); I.rect('z', -Z + .008, -X, X, -D, -.06, 'wetcon'); I.rect('z', Z - .008, -X, X, -D, -.06, 'wetcon', -1); I.rect('y', -D, -X, X, -Z, Z, 'pit')
I.box(-X, X, -.055, -.05, -.02, .02, 'galv', 'ew')
for c in (-.2555, .2555):
    x0, x1, z0, z1 = -X + .011, X - .011, c - .251, c + .251
    for a, b in ((z0, z0 + .006), (z1 - .006, z1)): I.box(x0, x1, -.045, -.001, a, b, 'galv', 'b')
    for a, b in ((x0, x0 + .006), (x1 - .006, x1)): I.box(a, b, -.045, -.001, z0 + .006, z1 - .006, 'galv', 'bns')
    n = 16
    for i in range(1, n): z = z0 + (z1 - z0) * i / n; I.box(x0 + .006, x1 - .006, -.045, -.001, z - .003, z + .003, 'galv', 'bew')
    for x in (-.13, -.045, .045, .13): I.box(x - .004, x + .004, -.012, -.003, z0 + .006, z1 - .006, 'galv', 'bns')

export(os.path.join(ROOT, 'build/iron.glb'), [M.make(), I.make()])
print(len(M.f), len(I.f))
