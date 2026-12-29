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

# 정류장: 낮은 승강장, 뒤쪽 벽, 지붕. 선로는 서쪽(-x)이다. 원점은 승강장 가운데 바닥.
m = Mesh('stop')
m.box(-1.75, 1.75, 0, .06, -20, 20, 'concrete', 'b')
m.rect('y', .065, -1.75, -1.6, -20, 20, 'white'); m.rect('y', .066, -1.5, -1.1, -20, 20, 'lampost')
for z in (-6.1, -1.5, 1.5, 6.1): m.tube(1.2, z, .06, 3.05, .07, .07, 'bronze', 12, False)
m.rbox(-1.5, 1.7, 3.05, 3.2, -8, 8, 'bronze', .03); m.rect('y', 3.045, -1.4, 1.6, -7.8, 7.8, 'timber', -1)
m.rect('y', 3.04, .1, .2, -7.6, 7.6, 'lamp', -1)
for a, b in ((-5.9, -1.4), (1.4, 5.9)):
    m.box(1.17, 1.23, .4, 2.5, a, b, 'timber', '')
    m.rbox(.62, 1.1, .46, .52, a + .3, b - .3, 'timber', .01)
    for z in (a + .8, b - .8): m.box(.7, 1.05, .06, .46, z - .03, z + .03, 'bronze', 'tb')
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
