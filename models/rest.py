"""바깥의 쉴 자리. 두 안의 시험 모형(확인 전)이라 섬에서는 아직 불러오지 않는다.
쓰는 법: python3.11 models/rest.py && node tools/pack.mjs rest
치수: 앉는 높이 42, 48, 58 cm(380~580 사이에서 고르게), 팔걸이는 자리 위 20 cm, 등받이는 자리 위 30 cm 이상,
휠체어 자리 너비 1.2 m, 그 옆 자리는 팔걸이 없이 옮겨 앉는다.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

class Rest(Mesh):
    """u는 의자를 따라, d는 앞으로, y는 위로. R을 주면 앞쪽의 가운데를 둘러 휜다."""
    def __init__(self, name, R=None): super().__init__(name); self.R = R
    def at(self, u, y, d):
        if not self.R: return (u, y, d)
        a = u / self.R; return ((self.R - d) * math.sin(a), y, self.R - (self.R - d) * math.cos(a))
    def bar(self, u0, u1, sec, mat):
        """단면 [(d, y)]을 u를 따라 밀어 낸다."""
        n = max(1, math.ceil((u1 - u0) / .16)) if self.R else 1; s = MATS[mat].get('size', 1)
        U = [u0 + (u1 - u0) * i / n for i in range(n + 1)]
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(sec, sec[1:] + sec[:1]))
        if area > 0: sec = sec[::-1]
        run = 0
        for (d0, y0), (d1, y1) in zip(sec, sec[1:] + sec[:1]):
            w = math.hypot(d1 - d0, y1 - y0)
            for a, b in zip(U, U[1:]):
                self.quad([self.at(a, y0, d0), self.at(a, y1, d1), self.at(b, y1, d1), self.at(b, y0, d0)], mat, [(p, q) if mat != 'timber' else (q, p) for p, q in ((a / s, run / s), (a / s, (run + w) / s), (b / s, (run + w) / s), (b / s, run / s))])   # 나뭇결은 길이를 따라간다
            run += w
        for u, l in ((u0, sec[::-1]), (u1, sec)): self.quad([self.at(u, y, d) for d, y in l], mat, [(d / s, y / s) for d, y in l])
    def box2(self, u0, u1, y0, y1, d0, d1, mat, r=.006, tilt=0, c=None):
        q = [(d0 + r, y0), (d1 - r, y0), (d1, y0 + r), (d1, y1 - r), (d1 - r, y1), (d0 + r, y1), (d0, y1 - r), (d0, y0 + r)]
        if tilt:
            k, s = math.cos(tilt), math.sin(tilt); q = [(c[0] + (d - c[0]) * k - (y - c[1]) * s, c[1] + (d - c[0]) * s + (y - c[1]) * k) for d, y in q]
        self.bar(u0, u1, q, mat)

LEAN = math.radians(9); TOP = .94
def back(m, u0, u1, low):
    """등받이 살. 윗선은 자리 높이가 달라도 한 줄로 이어진다."""
    for y1 in (TOP, TOP - .115, TOP - .23):
        if y1 - .1 >= low + .08: m.box2(u0, u1, y1 - .1, y1, -.01, .025, 'timber', .008, LEAN, (0, .45))
def post(m, u, y0):
    m.box2(u - .025, u + .025, y0, TOP - .015, -.032, -.012, 'bronze', .003, LEAN, (0, .45))
def seat(m, u0, u1, h, arms):
    g = .004
    m.box2(u0 + .02, u1 - .02, 0, .035, .06, .32, 'darkstone', .004)                # 바닥과 떨어져 보이는 그늘 줄
    m.box2(u0 + g, u1 - g, .035, h - .05, .02, .36, 'paleconcrete', .012)                # 발을 뒤로 당길 수 있게 앞을 11 cm 물렸다
    for i in range(5): m.box2(u0 + g, u1 - g, h - .042, h, .035 + i * .088, .035 + i * .088 + .08, 'timber', .008)
    for u in [u0 + .2 + (u1 - u0 - .4) * i / max(1, round((u1 - u0) / .9)) for i in range(max(1, round((u1 - u0) / .9)) + 1)]:
        post(m, u, h - .05); m.box2(u - .02, u + .02, h - .05, h - .042, .03, .46, 'bronze', .002)
    for u in arms:
        m.box2(u - .024, u + .024, h + .172, h + .205, .0, .44, 'timber', .012)
        m.box2(u - .006, u + .006, h + .15, h + .172, -.02, .42, 'bronze', .002); m.box2(u - .02, u + .02, h - .03, h + .16, .38, .392, 'bronze', .002)

def line(name, R, left, right):
    """가운데가 휠체어 자리다. left, right는 가운데에서 바깥으로 [길이, 앉는 높이, 팔걸이]."""
    m = Rest(name, R); ends = []
    for side, runs in ((-1, left), (1, right)):
        u = .6
        for long, h, arms in runs:
            a, b = sorted((side * u, side * (u + long))); seat(m, a, b, h, [side * (u + k) for k in arms]); back(m, a, b, h); u += long
        ends.append(side * u)
    for y1 in (TOP, TOP - .115): m.box2(-.6, .6, y1 - .1, y1, -.01, .025, 'timber', .008, LEAN, (0, .45))  # 휠체어 자리 뒤로도 등받이 줄이 이어진다
    return m

out = [line('restA', None, [[3.0, .48, [.95, 1.97, 2.97]]], [[1.5, .42, [1.47]], [1.3, .58, [1.27]]]),
       line('restB', 3.5, [[3.1, .48, [.98, 2.03, 3.07]]], [[1.7, .42, [1.67]], [1.4, .58, [1.37]]])]

# 그림에만 놓는 휠체어. 섬에는 놓지 않는다.
m = Mesh('chair')
def ring(x, y, z, r, t, mat, n=40, k=6):
    P = lambda i, j: (x + t * math.sin(j * math.tau / k), y + (r + t * math.cos(j * math.tau / k)) * math.sin(i * math.tau / n), z + (r + t * math.cos(j * math.tau / k)) * math.cos(i * math.tau / n))
    for i in range(n):
        for j in range(k): m.quad([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)], mat); m.quad([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), P(i, j)], mat)
for e in (-1, 1):
    ring(e * .27, .3, .3, .29, .012, 'black'); ring(e * .31, .3, .3, .25, .007, 'steel'); m.beam((e * .25, .3, .3), (e * .32, .3, .3), .05, .05, 'steel')
    for i in range(14): a = i * math.tau / 14; m.beam((e * .27, .3, .3), (e * .27, .3 + .285 * math.sin(a), .3 + .285 * math.cos(a)), .003, .003, 'steel')
    ring(e * .2, .07, .78, .055, .015, 'black', 20)
    m.beam((e * .2, .07, .78), (e * .2, .3, .72), .02, .02, 'steel'); m.beam((e * .21, .46, .22), (e * .21, .46, .68), .025, .025, 'tramskirt'); m.beam((e * .21, .46, .68), (e * .17, .1, .92), .025, .025, 'tramskirt')
    m.beam((e * .21, .3, .3), (e * .21, .88, .2), .025, .025, 'tramskirt'); m.beam((e * .21, .88, .2), (e * .21, .9, .1), .03, .03, 'black'); m.beam((e * .21, .3, .3), (e * .21, .3, .74), .022, .022, 'tramskirt')
m.rbox(-.2, .2, .46, .51, .24, .68, 'case2', .015); m.rbox(-.2, .2, .54, .86, .2, .23, 'case2', .01); m.rbox(-.17, .17, .09, .105, .88, 1.02, 'tramskirt', .004)
out.append(m)
export(os.path.join(ROOT, 'build/rest.glb'), [o.make() for o in out])
