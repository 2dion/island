"""상자와 면으로 모형을 쌓는 작은 도구. 좌표는 웹과 같다: x 동쪽, y 위, z 남쪽(m)."""
import json, math, os
import bpy, bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MATS = json.load(open(os.path.join(ROOT, 'src/materials.json')))
_cache = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _cache.clear()

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c] + [1]

def material(name):
    if name in _cache: return _cache[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = lin(MATS.get(name, {'color': '#888888'})['color'])
    b.inputs['Roughness'].default_value = .9
    b.inputs['Specular IOR Level'].default_value = 0
    _cache[name] = m
    return m

class Mesh:
    def __init__(self, name):
        self.name, self.v, self.f, self.m, self.uv, self.nor, self.shade = name, [], [], [], [], {}, None

    def quad(self, pts, mat, uv=None, nor=None):
        """pts는 바깥에서 볼 때 반시계 방향. nor는 매끈한 곡면에 쓸 점마다의 법선."""
        a, b, c = Vector(pts[0]), Vector(pts[1]), Vector(pts[2])
        n = (b - a).cross(c - a)
        if n.length < 1e-9: return
        n.normalize()
        s = MATS.get(mat, {}).get('size', 1)
        if uv is None:
            k = max(range(3), key=lambda i: abs(n[i]))
            pick = {0: lambda p: (p[2], p[1]), 1: lambda p: (p[0], p[2]), 2: lambda p: (p[0], p[1])}[k]
            uv = [tuple(q / s for q in pick(p)) for p in pts]
        i = len(self.v)
        self.v += [tuple(p) for p in pts]
        self.f.append(tuple(range(i, i + len(pts))))
        self.m.append(mat); self.uv.append(uv)
        if nor: self.nor[len(self.f) - 1] = nor

    def rect(self, axis, at, a0, a1, b0, b1, mat, sign=1):
        """축에 수직인 네모. axis x면 (z, y), y면 (x, z), z면 (x, y) 범위."""
        if axis == 'x': p = [(at, b0, a0), (at, b1, a0), (at, b1, a1), (at, b0, a1)]
        elif axis == 'y': p = [(a0, at, b0), (a0, at, b1), (a1, at, b1), (a1, at, b0)]
        else: p = [(a0, b0, at), (a1, b0, at), (a1, b1, at), (a0, b1, at)]
        self.quad(p if sign > 0 else p[::-1], mat)

    def box(self, x0, x1, y0, y1, z0, z1, mat, skip=''):
        if 'e' not in skip: self.rect('x', x1, z0, z1, y0, y1, mat)
        if 'w' not in skip: self.rect('x', x0, z0, z1, y0, y1, mat, -1)
        if 't' not in skip: self.rect('y', y1, x0, x1, z0, z1, mat)
        if 'b' not in skip: self.rect('y', y0, x0, x1, z0, z1, mat, -1)
        if 's' not in skip: self.rect('z', z1, x0, x1, y0, y1, mat)
        if 'n' not in skip: self.rect('z', z0, x0, x1, y0, y1, mat, -1)

    def poly(self, bm, mat):
        for f in bm.faces: self.quad([tuple(v.co) for v in f.verts], mat)
        bm.free()

    def rbox(self, x0, x1, y0, y1, z0, z1, mat, r=.02, seg=1, rot=None):
        """모서리를 다듬은 상자. rot은 (축, 각도, 중심)."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, affect='EDGES', profile=.5)
        if rot: bmesh.ops.rotate(bm, verts=bm.verts, cent=rot[2], matrix=Matrix.Rotation(rot[1], 3, rot[0]))
        self.poly(bm, mat)

    def tube(self, x, z, y0, y1, r0, r1, mat, n=16, caps=True, phase=0):
        ring = lambda r, y: [(x + r * math.cos(phase + i * math.tau / n), y, z + r * math.sin(phase + i * math.tau / n)) for i in range(n)]
        a, b = ring(r0, y0), ring(r1, y1)
        s = MATS.get(mat, {}).get('size', 1)
        for i in range(n):
            j = (i + 1) % n
            u = [i / n * math.tau * max(r0, r1) / s, (i + 1) / n * math.tau * max(r0, r1) / s]
            self.quad([a[j], a[i], b[i], b[j]], mat, [(u[1], y0 / s), (u[0], y0 / s), (u[0], y1 / s), (u[1], y1 / s)])
        if caps:
            self.quad(b[::-1], mat); self.quad(a, mat)

    def beam(self, p, q, w, h, mat):
        """두 점을 잇는 네모 막대."""
        p, q = Vector(p), Vector(q); d = (q - p).normalized()
        side = d.cross(Vector((0, 1, 0)));
        side = Vector((1, 0, 0)) if side.length < 1e-4 else side.normalized()
        up = side.cross(d).normalized()
        c = lambda o, a, b: tuple(o + side * a * w / 2 + up * b * h / 2)
        P = [c(p, *s) for s in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; Q = [c(q, *s) for s in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            j = (i + 1) % 4
            self.quad([P[j], P[i], Q[i], Q[j]], mat)
        self.quad(P, mat); self.quad(Q[::-1], mat)

    def facade(self, side, at, a0, a1, y0, y1, cols, rows, mat, depth=.35, glass='glass', frame='bronze'):
        """창이 깊이 들어간 벽. side는 n/s/e/w, cols와 rows는 창의 (시작, 끝) 목록."""
        ax = 'z' if side in 'ns' else 'x'
        out = 1 if side in 'se' else -1
        A = sorted({a0, a1, *[v for c in cols for v in c]}); B = sorted({y0, y1, *[v for r in rows for v in r]})
        hole = lambda a, b: any(c[0] < a < c[1] for c in cols) and any(r[0] < b < r[1] for r in rows)
        # 창이 없는 칸은 세로로 이어 붙여 면을 아낀다.
        for i in range(len(A) - 1):
            am = (A[i] + A[i + 1]) / 2
            run = None
            for j in range(len(B) - 1):
                if not hole(am, (B[j] + B[j + 1]) / 2):
                    run = [B[j], B[j + 1]] if run is None else [run[0], B[j + 1]]
                    continue
                if run: self.rect(ax, at, A[i], A[i + 1], *run, mat, out); run = None
                self.window(ax, out, at, A[i], A[i + 1], B[j], B[j + 1], mat, depth, glass, frame)
            if run: self.rect(ax, at, A[i], A[i + 1], *run, mat, out)

    def window(self, ax, out, at, a, b, c, d, mat, depth, glass, frame):
        g = at - out * depth
        P = (lambda u, y, w: (u, y, w)) if ax == 'z' else (lambda u, y, w: (w, y, u))
        mid = Vector(P((a + b) / 2, (c + d) / 2, (at + g) / 2))
        def q(pts, m):
            v = [Vector(p) for p in pts]
            n, o = (v[1] - v[0]).cross(v[2] - v[0]), sum(v, Vector()) / 4
            self.quad(pts if n.dot(mid - o) > 0 else pts[::-1], m)
        q([P(a, c, g), P(a, c, at), P(a, d, at), P(a, d, g)], mat)
        q([P(b, c, g), P(b, c, at), P(b, d, at), P(b, d, g)], mat)
        q([P(a, c, g), P(b, c, g), P(b, c, at), P(a, c, at)], mat)
        q([P(a, d, g), P(b, d, g), P(b, d, at), P(a, d, at)], mat)
        self.rect(ax, g, a, b, c, d, glass, out)
        if frame:
            w, e = .07, g + out * .05
            for r in ((a, a + w, c, d), (b - w, b, c, d), (a + w, b - w, c, c + w), (a + w, b - w, d - w, d)): self.rect(ax, e, *r, frame, out)
            if b - a > 1.8:
                n = round((b - a) / 1.5)
                for i in range(1, n):
                    u = a + (b - a) * i / n
                    self.rect(ax, e, u - w / 2, u + w / 2, c + w, d - w, frame, out)

    def make(self, scene=True):
        to = lambda p: (p[0], -p[2], p[1])
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([to(p) for p in self.v], [], self.f)
        names = sorted(set(self.m))
        for n in names: me.materials.append(material(n))
        idx = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [idx[m] for m in self.m])
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', [c for face in self.uv for p in face for c in p])
        if self.shade:   # 점마다 구석진 정도(0 어두움, 1 트임)
            col = me.color_attributes.new(name='shade', type='BYTE_COLOR', domain='CORNER')
            col.data.foreach_set('color', [c for face in self.shade for v in face for c in (v, v, v, 1)])
        if self.nor:
            flat = []
            for i, p in enumerate(me.polygons):
                n = self.nor.get(i)
                flat += [to(q) for q in n] if n else [tuple(p.normal)] * len(p.vertices)
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.normals_split_custom_set(flat)
        else: me.validate(clean_customdata=False)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob

def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT',
                              export_image_format='NONE', export_animations=False, export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE' if any(o.data.color_attributes for o in objs) else 'NONE')
    tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
    print(f'{os.path.basename(path)}: 삼각형 {tris}, {os.path.getsize(path) // 1024} KB')
