"""마창대교: 두 주탑 사이가 400 m인 사장교. 크기는 설계사 자료를 따른다(AFGC, Pont de Masan: https://www.afgc.asso.fr/app/uploads/2009/12/22-Pont-de-Masan.pdf).
높이는 바닷물 위 m, s는 다리를 따라 잰 거리(가운데가 0), w는 가로 거리. 접속교의 길이와 기울기는 줄인 것이고 실제처럼 휘지 않는다.
실제의 길가 가로등은 넣지 않고, 난간 아래 등과 주탑을 비추는 등만 둔다."""
from lib import *

ROAD, HALF, END = 68.4, 10.5, 870      # 차도 높이, 상판 폭의 절반, 접속교 끝
PYLON, PIER = 200, 370
IN = 10.7                               # 주탑 다리의 안쪽 면

def machang(S):
    a, b = (Vector((p[0], 0, p[1])) for p in S['machang'])
    d = (b - a).normalized(); side = Vector((-d.z, 0, d.x)); mid = (a + b) / 2; sea = S['sea']
    at = lambda s, y, w=0: tuple(mid + d * s + side * w + Vector((0, sea + y, 0)))
    road = lambda s: ROAD - max(0, abs(s) - PIER) * .045
    m = Mesh('machang')

    def face(pts, mat, out):
        """out은 (s, y, w) 방향. 바깥을 보게 뒤집는다."""
        P = [Vector(at(*p)) for p in pts]; n = (P[1] - P[0]).cross(P[2] - P[0]); o = d * out[0] + Vector((0, out[1], 0)) + side * out[2]
        m.quad([tuple(p) for p in (P if n.dot(o) > 0 else P[::-1])], mat)

    def bar(s0, s1, y0, y1, w0, w1, mat, skip=''):
        """다리 방향으로 놓인 상자. skip: t 위, b 아래, e 양 끝"""
        h = road if abs(s0) > PIER or abs(s1) > PIER else None
        r = (lambda s: road(s) - ROAD) if h else (lambda s: 0)
        A = lambda s, y, w: (s, y + r(s), w)
        if 't' not in skip: face([A(s0, y1, w0), A(s0, y1, w1), A(s1, y1, w1), A(s1, y1, w0)], mat, (0, 1, 0))
        if 'b' not in skip: face([A(s0, y0, w0), A(s0, y0, w1), A(s1, y0, w1), A(s1, y0, w0)], mat, (0, -1, 0))
        face([A(s0, y0, w0), A(s0, y1, w0), A(s1, y1, w0), A(s1, y0, w0)], mat, (0, 0, -1))
        face([A(s0, y0, w1), A(s0, y1, w1), A(s1, y1, w1), A(s1, y0, w1)], mat, (0, 0, 1))
        if 'e' not in skip:
            face([A(s0, y0, w0), A(s0, y1, w0), A(s0, y1, w1), A(s0, y0, w1)], mat, (-1, 0, 0))
            face([A(s1, y0, w0), A(s1, y1, w0), A(s1, y1, w1), A(s1, y0, w1)], mat, (1, 0, 0))

    def rod(p, q, r, mat, n=6):
        """둥근 막대. 법선을 매끈하게 준다."""
        p, q = Vector(p), Vector(q); t = (q - p).normalized(); u = t.cross(Vector((0, 1, 0))).normalized(); v = u.cross(t)
        N = [u * math.cos(i * math.tau / n) + v * math.sin(i * math.tau / n) for i in range(n)]
        for i in range(n):
            e, f = N[i], N[(i + 1) % n]; P = [p + e * r, p + f * r, q + f * r, q + e * r]; K = [e, f, f, e]
            if (P[1] - P[0]).cross(P[2] - P[0]).dot(e + f) < 0: P.reverse(); K.reverse()
            m.quad([tuple(x) for x in P], mat, nor=[tuple(x) for x in K])

    def loft(rings, mat, c=.45):
        """모서리를 접은 네모 기둥을 층층이 잇는다. ring: (y, s0, s1, w0, w1)"""
        def pts(r):
            y, s0, s1, w0, w1 = r
            return [(s0 + c, y, w0), (s1 - c, y, w0), (s1, y, w0 + c), (s1, y, w1 - c), (s1 - c, y, w1), (s0 + c, y, w1), (s0, y, w1 - c), (s0, y, w0 + c)]
        for r, q in zip(rings, rings[1:]):
            A, B = pts(r), pts(q); cs, cw = (r[1] + r[2]) / 2, (r[3] + r[4]) / 2
            for i in range(8):
                j = (i + 1) % 8; o = ((A[i][0] + A[j][0]) / 2 - cs, 0, (A[i][2] + A[j][2]) / 2 - cw)
                face([A[i], A[j], B[j], B[i]], mat, o)
        face(pts(rings[-1]), mat, (0, 1, 0))

    def cap(s, ls, lw, top):
        """바다에 놓인 기초: 물에 잠기는 아래쪽은 세로 홈이 난 치마"""
        bar(s - ls / 2 + .35, s + ls / 2 - .35, -2, 1.9, -lw / 2 + .35, lw / 2 - .35, 'black', 'tb')
        bar(s - ls / 2, s + ls / 2, 1.8, top - 1, -lw / 2, lw / 2, 'pylon')
        bar(s - ls / 2 + 2, s + ls / 2 - 2, top - 1, top, -lw / 2 + 2.5, lw / 2 - 2.5, 'pylon', 'b')
        for u in range(int(lw / 1.7)):
            w = -lw / 2 + .45 + u * (lw - .9) / (int(lw / 1.7) - 1)
            for e in (-1, 1): bar(s + e * (ls / 2 - .18) - .18, s + e * (ls / 2 - .18) + .18, -2, 1.8, w - .42, w + .42, 'pylon', 'tb')
        for u in range(int(ls / 1.7)):
            x = s - ls / 2 + .45 + u * (ls - .9) / (int(ls / 1.7) - 1)
            for e in (-1, 1): bar(x - .42, x + .42, -2, 1.8, e * (lw / 2 - .18) - .18, e * (lw / 2 - .18) + .18, 'pylon', 'tb')

    # 주탑: 곧게 선 두 다리. 바깥 면만 아래로 갈수록 넓어지고, 꼭대기는 바깥쪽이 비스듬하다.
    for s in (-PYLON, PYLON):
        cap(s, 29.1, 51.6, 4.6)
        for e in (-1, 1):
            leg = lambda y, out, t: (y, s - t, s + t, *sorted((e * IN, e * out)))
            loft([leg(4.6, 17.7, 4.2), leg(ROAD, 15.8, 3.7), leg(114, 14.2, 3.3), leg(158, 14.2, 3.3), leg(164, 12.3, 3.3)], 'pylon')
            bar(s - 2.2, s + 2.2, 158.5, 159.1, *sorted((e * 13.5, e * 15.2)), 'pole')       # 꼭대기 점검대
            bar(s - .35, s + .35, 164, 165.1, *sorted((e * 11.1, e * 11.8)), 'taillamp')      # 항공장애등
            for k in range(15):                                                               # 케이블이 들어가는 자리
                for f in (-1, 1): y = 126 + k * 2; bar(s + f * 3.35 - .2, s + f * 3.35 + .2, y - .45, y + .45, *sorted((e * 11.9, e * 13)), 'pole')
            for f in (-1, 1):                                                                 # 주탑을 비추는 등
                bar(s + f * 5.4 - .45, s + f * 5.4 + .45, ROAD - .3, ROAD + .5, *sorted((e * 11.5, e * 12.7)), 'pole', 't')
                face([(s + f * 5.4 - .4, ROAD + .52, e * 11.6), (s + f * 5.4 + .4, ROAD + .52, e * 11.6), (s + f * 5.4 + .4, ROAD + .52, e * 12.6), (s + f * 5.4 - .4, ROAD + .52, e * 12.6)], 'bridgelamp', (0, 1, 0))
                bar(s + f * 4.4 - .9, s + f * 4.4 + .9, ROAD - .9, ROAD - .3, *sorted((e * 11.5, e * 12.7)), 'pole')
        for y in (120, 138, 156): rod(at(s, y, -IN), at(s, y, IN), 1.1, 'pylon', 14)
        bar(s - 2.2, s + 2.2, 4.6, 10.5, -IN, IN, 'pylon', 'b')
        arch = [(w, 57 + 1.5 * (1 - (w / IN) ** 2)) for w in [IN * k / 6 for k in range(-6, 7)]]  # 상판을 받치는 가로보. 아래가 살짝 휜다
        face([(s - 2.9, 63.5, -IN), (s - 2.9, 63.5, IN), (s + 2.9, 63.5, IN), (s + 2.9, 63.5, -IN)], 'pylon', (0, 1, 0))
        for (w0, y0), (w1, y1) in zip(arch, arch[1:]):
            face([(s - 2.9, y0, w0), (s - 2.9, y1, w1), (s + 2.9, y1, w1), (s + 2.9, y0, w0)], 'pylon', (0, -1, 0))
            for f in (-1, 1): face([(s + f * 2.9, y0, w0), (s + f * 2.9, y1, w1), (s + f * 2.9, 63.5, w1), (s + f * 2.9, 63.5, w0)], 'pylon', (f, 0, 0))
        for w in (-10, 10): bar(s - .8, s + .8, 63.5, ROAD - 2.9, w - .6, w + .6, 'concrete', 'tb')

    # 케이블: 주탑마다 앞뒤로 15줄씩 두 면, 모두 120줄. 실제 굵기는 10~16 cm인데 멀리서 깜박이지 않게 조금 굵게 한다.
    for s in (-PYLON, PYLON):
        o = 1 if s < 0 else -1                                  # 가운데 경간 쪽
        for k in range(1, 16):
            for f, step in ((o, 12.45), (-o, 11.1)):
                t = s + f * (3 + k * step)
                for e in (-1, 1):
                    p, q = Vector(at(t, ROAD - .5, e * 11.5)), Vector(at(s + f * 3.3, 124 + k * 2, e * 12.45)); n = (q - p).normalized()
                    rod(p, q, .13, 'cable'); rod(p, p + n * 4.5, .24, 'pole')
                    bar(t - .35, t + .35, ROAD - 2.3, ROAD - .5, *sorted((e * 10.1, e * 11.9)), 'machred')
                    bar(t - .8, t + .8, ROAD - 2.9, ROAD - 2.3, *sorted((e * 10.9, e * 12.1)), 'machred')

    # 상판: 붉은 철골 위에 콘크리트 판과 아스팔트 4차로
    cuts = [-END, -PIER, PIER, END]
    for s0, s1 in zip(cuts, cuts[1:]):
        main = s1 - s0 == 2 * PIER
        for w in (-10.1, 10.1):
            bar(s0, s1, ROAD - (2.5 if main else 3.6), ROAD - .5, w - .06, w + .06, 'machred', 'tbe')
            bar(s0, s1, ROAD - (2.6 if main else 3.7), ROAD - (2.5 if main else 3.6), w - .5, w + .5, 'machred', 'e')
        bar(s0, s1, ROAD - .5, ROAD - .08, -HALF, HALF, 'paleconcrete', 't')
        k = lambda s, w, y=0: (s, road(s) + y, w)
        for w0, w1, mat in ((-HALF, -10, 'paleconcrete'), (-10, -.55, 'machroad'), (-.55, .55, 'paleconcrete'), (.55, 10, 'machroad'), (10, HALF, 'paleconcrete')):
            face([k(s0, w0), k(s0, w1), k(s1, w1), k(s1, w0)], mat, (0, 1, 0))
        for e in (-1, 1):
            for w, mat in ((1.1, 'machyellow'), (8.1, 'white')): face([k(s0, e * (w - .1), .05), k(s0, e * (w + .1), .05), k(s1, e * (w + .1), .05), k(s1, e * (w - .1), .05)], mat, (0, 1, 0))
            bar(s0, s1, ROAD, ROAD + .55, *sorted((e * 10.05, e * 10.45)), 'paleconcrete', 'be')       # 난간: 낮은 턱 위의 가로대 셋
            for y, r in ((.8, .05), (1.05, .05), (1.32, .07)): bar(s0, s1, ROAD + y - r, ROAD + y + r, *sorted((e * 10.2, e * 10.34)), 'pole', 'e')
            face([k(s0, e * 10.04, .36), k(s0, e * 10.04, .5), k(s1, e * 10.04, .5), k(s1, e * 10.04, .36)], 'bridgelamp', (0, 0, -e))
        bar(s0, s1, ROAD, ROAD + .6, -.28, .28, 'paleconcrete', 'be'); bar(s0, s1, ROAD + .85, ROAD + .97, -.06, .06, 'pole', 'e')
    for i in range(-END // 20, END // 20):                       # 차로를 나누는 점선: 10 m 긋고 10 m 띄운다
        s = i * 20 + 5
        for w in (-4.6, 4.6): face([(s, road(s) + .05, w - .09), (s, road(s) + .05, w + .09), (s + 10, road(s + 10) + .05, w + .09), (s + 10, road(s + 10) + .05, w - .09)], 'white', (0, 1, 0))
    for i in range(-END // 4, END // 4 + 1):                     # 난간 기둥
        for e in (-1, 1): bar(i * 4 - .07, i * 4 + .07, ROAD + .55, ROAD + 1.32, *sorted((e * 10.34, e * 10.46)), 'pole', 'tb')
    for i in range(-END // 12, END // 12 + 1):                   # 가로보
        bar(i * 12 - .05, i * 12 + .05, ROAD - 2.3, ROAD - .5, -10.1, 10.1, 'machred', 't')

    # 교각: 위가 가로로 벌어진 네모 기둥
    for s in (-PIER, PIER, -500, -650, -790, 435, 505, 575, 645, 715, 785, 855):
        top = road(s) - 3.9; sea_pier = abs(s) == PIER or s == -500; y0 = 4.2 if sea_pier else -4
        if sea_pier: cap(s, 29.1 if abs(s) == PIER else 20, 36.6 if s == -PIER else 29.1, 4.2)
        t0, t1, w = (3, 2.1, 3.5) if abs(s) == PIER else (2.2, 1.7, 3.2)
        loft([(y0, s - t0, s + t0, -w, w), (top - 9, s - t1, s + t1, -w, w), (top - 2, s - t1, s + t1, -6.7, 6.7), (top, s - t1, s + t1, -6.7, 6.7)], 'pylon', .35)
        for w in (-5.6, 5.6): bar(s - .7, s + .7, road(s) - 3.9 + ROAD - road(s), ROAD - 2.6, w - .5, w + .5, 'concrete', 'tb') if abs(s) == PIER else None
    return m
