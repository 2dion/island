"""Poly Haven의 나무 모형(CC0, 수백만 면)을 웹에서 쓸 수 있게 줄인다. 필요: numpy, pillow, 나중에 models/trees.py(bpy)
잎과 잔가지를 덩어리로 나누고, 덩어리마다 엇갈린 판 두 장에 진짜 잎을 찍어 넣는다. 멀리서는 열여섯 방향에서 찍은 그림 한 장을 쓴다.
  public/tree/이름.webp      판의 색과 투명도          public/tree/이름-n.webp      모형 좌표의 방향(R, G, B)과 하늘이 보이는 정도(A 대신 밝기에 곱해 둔다)
  public/tree/이름-far.webp  열여섯 방향의 그림        build/tree-이름.json          판의 네 귀퉁이와 무늬 좌표
쓰는 법: python3 -I tools/trees.py 모형폴더 [이름 ...]
"""
import json, os, sys
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = sys.argv[1]
rng = np.random.default_rng(4)
# 이름: (파일, 노드의 앞글자, 잎과 잔가지 재질, 줄기 재질, 배율, 덩어리 수, 잎 색 보정)
T = {
    'zelkova': ('jacaranda_tree', 'jacaranda_tree', ('leaves', 'branches'), ('trunk',), .47, 72, (.86, .92, .8)),
    'ash': ('tree_small_02', 'tree_small_02', ('leaves', 'branches'), ('trunk',), 1.9, 72, (1, 1, 1)),
    'pine': ('pine_tree_01', 'pine_tree_01_a', ('twig', 'bark', 'dead_branches'), ('trunk_a',), .56, 72, (1, 1, 1)),
    'pine2': ('pine_tree_01', 'pine_tree_01_b', ('twig', 'bark', 'dead_branches'), ('trunk_b',), .68, 72, (1, 1, 1)),
    'shrub': ('searsia_lucida', 'searsia_lucida_b', ('lucida', 'leaves', 'twigs'), (), .75, 18, (1, 1, 1)),
}
ALPHA = {'jacaranda_tree_leaves': 'leaves_alpha', 'tree_small_02_leaves': 'leaves_alpha', 'pine_tree_01_twig': 'twig_alpha', 'pine_tree_01_dead_branches': 'twig_alpha', 'searsia_lucida_leaves': 'Alpha', 'searsia_lucida_twigs': 'Alpha', 'grass_medium_01': 'Alpha'}
# 잎 하나의 크기(m)와 남길 비율
LEAF = {'zelkova': .03, 'ash': .09, 'pine': .05, 'pine2': .05, 'shrub': .03}
THIN = {'zelkova': .55, 'ash': .5, 'pine': .75, 'pine2': .75, 'shrub': .85}
KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def lin(a): return np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a < .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)

class Gltf:
    def __init__(self, name):
        self.d = os.path.join(SRC, name); self.g = json.load(open(f'{self.d}/{name}.gltf')); self.bin = np.memmap(f'{self.d}/{name}.bin', np.uint8, 'r')
    def acc(self, i):
        a = self.g['accessors'][i]; v = self.g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; t = KIND[a['componentType']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); return np.frombuffer(self.bin[o:o + a['count'] * n * t().nbytes].tobytes(), t).reshape(-1, n)
    def parts(self, prefix):
        for nd in self.g['nodes']:
            if 'mesh' in nd and nd['name'].startswith(prefix + '_LOD') or nd.get('name') == prefix:
                for p in self.g['meshes'][nd['mesh']]['primitives']:
                    m = self.g['materials'][p['material']]
                    yield m['name'], self.acc(p['attributes']['POSITION']), self.acc(p['attributes']['NORMAL']), self.acc(p['attributes']['TEXCOORD_0']), self.acc(p['indices']).reshape(-1, 3), self.image(m)
    def image(self, m):
        i, al = m['pbrMetallicRoughness'].get('baseColorTexture'), ALPHA.get(m['name'])
        if not i: return None
        c = lin(np.asarray(Image.open(f"{self.d}/{self.g['images'][self.g['textures'][i['index']]['source']]['uri']}").convert('RGB'), np.float32) / 255)
        return np.dstack([c, np.asarray(Image.open(f'{self.d}/{al}.png').convert('L').resize(c.shape[1::-1]), np.float32) / 255 if al else np.ones(c.shape[:2], np.float32)])

def scatter(P, N, U, F, img, tint, scale, count):
    """면 위에 점을 고르게 뿌린다. 점마다 자리, 방향, 색."""
    a, b, c = (P[F[:, k]] * scale for k in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    t = rng.choice(len(F), count, p=area / area.sum()); r1, r2 = np.sqrt(rng.random((count, 1))), rng.random((count, 1)); w = (1 - r1, r1 * (1 - r2), r1 * r2)
    f = F[t]; mixv = lambda V: sum(w[k] * V[f[:, k]] for k in range(3))
    n = mixv(N); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    uv = mixv(U); col = np.full((count, 4), .12, np.float32); col[:, 3] = 1
    if img is not None:
        h, wd = img.shape[:2]; col = img[np.floor((uv[:, 1] % 1) * h).astype(int) % h, np.floor((uv[:, 0] % 1) * wd).astype(int) % wd] * np.array([*tint, 1])
    k = col[:, 3] > .5
    return (mixv(P) * scale)[k].astype(np.float32), n[k].astype(np.float32), col[k, :3].astype(np.float32), float(area.sum() * k.mean())

def visibility(p, leafarea):
    """잎이 빽빽한 정도를 칸으로 세고, 점마다 여러 방향으로 나아가며 하늘이 얼마나 보이는지 잰다."""
    s = max(np.ptp(p, 0)) / 30; lo = p.min(0) - s * 2; dim = np.ceil(np.ptp(p, 0) / s).astype(int) + 5
    i = ((p - lo) / s).astype(int); g = np.zeros(dim, np.float32); np.add.at(g, tuple(i.T), leafarea / len(p) / s ** 3 * .5)
    k = np.arange(26) + .5; y = k / 26 * 1.25 - .25; a = k * 2.39996; r = np.sqrt(1 - y ** 2); dirs = np.stack([r * np.cos(a), y, r * np.sin(a)], 1)
    c = np.argwhere(g > 0); at = c + .5; out = np.zeros(len(c)); tot = 0
    for d in dirs:
        t = np.zeros(len(c))
        for q in np.arange(1, 26):
            j = np.floor(at + d * q).astype(int); ok = ((j >= 0) & (j < dim)).all(1); t[ok] += g[tuple(j[ok].T)] * s
        w = max(d[1] + .4, 0); out += w * np.exp(-t); tot += w
    v = np.zeros(dim); v[tuple(c.T)] = out / tot
    return v[tuple(i.T)]

def splat(x, y, z, w, h, vals):
    """가장 가까운 점만 남긴다."""
    ok = (x >= 0) & (x < w) & (y >= 0) & (y < h); x, y, z = x[ok].astype(int), y[ok].astype(int), z[ok]; k = y * w + x
    o = np.lexsort((z, k)); k = k[o]; first = np.r_[True, k[1:] != k[:-1]]; src = np.flatnonzero(ok)[o[first]]
    out = np.zeros((h * w, vals.shape[1]), np.float32); cov = np.zeros((h * w, 1), np.float32); out[k[first]] = vals[src]; cov[k[first]] = 1
    return out.reshape(h, w, -1), cov.reshape(h, w, 1)

def finish(val, cov, ss, path, tile, boost=1.25):
    """겹쳐 찍은 것을 평균 내고, 투명한 곳에 이웃 색을 번지게 해 가장자리가 어두워지지 않게 한다."""
    h, w = cov.shape[0] // ss, cov.shape[1] // ss
    m = lambda a: a.reshape(h, ss, w, ss, -1).mean((1, 3))
    a = m(cov); v = m(val * cov) / np.maximum(a, 1e-6); have = (a > .02).astype(np.float32); v *= have; fill = have.copy()
    for _ in range(12):
        s = sum(np.roll(v * fill, d, x) for d in (1, -1) for x in (0, 1)); n = sum(np.roll(fill, d, x) for d in (1, -1) for x in (0, 1))
        v = np.where(fill > 0, v, s / np.maximum(n, 1)); fill = np.maximum(fill, (n > 0).astype(np.float32))
    v = np.where(fill > 0, v, (v * have).sum((0, 1)) / have.sum())
    al = np.clip(a * boost, 0, 1); rgb = srgb(v[..., :3])
    Image.fromarray((np.dstack([rgb, al]) * 255 + .5).astype(np.uint8), 'RGBA').save(path + '.webp', quality=78, method=6, exact=True)
    n = v[..., 3:6]; n = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-3)
    # 방향은 두 값으로 접어 담고(팔면체), 셋째 칸에 하늘이 보이는 정도를 넣는다.
    q = n / np.abs(n).sum(2, keepdims=True); up = q[..., 1:2] >= 0; xz = q[..., [0, 2]]
    o = np.where(up, xz, (1 - np.abs(xz[..., ::-1])) * np.where(xz >= 0, 1, -1))
    Image.fromarray((np.dstack([o * .5 + .5, np.clip(v[..., 6:7], 0, 1)]) * 255 + .5).astype(np.uint8)).save(path + '-n.webp', quality=82, method=6)
    print(' ', os.path.basename(path), (w, h), [os.path.getsize(path + e) // 1024 for e in ('.webp', '-n.webp')], 'KB', '덮은 정도', round(float(a.mean()), 2))

def tree(name):
    file, prefix, leafy, wood, scale, K, tint = T[name]; g = Gltf(file); P = []; trunk = []
    parts = [p for p in g.parts(prefix)]
    if not parts: parts = [p for p in g.parts(prefix.rsplit('_', 1)[0])]
    for mat, p, n, u, f, img in parts:
        if any(mat.endswith(w) for w in wood): trunk.append((p * scale, n, u, f, img)); continue
        green = 'leaves' in mat or 'twig' in mat
        a, b, c, area = scatter(p, n, u, f, img, tint if green else (1, 1, 1), scale, int(9e6 if green else 2e6) if name != 'shrub' else int(1.2e6))
        P.append((a, b, c, np.full(len(a), green), area))
    p, n, c = (np.concatenate([q[k] for q in P]) for k in range(3)); green = np.concatenate([q[3] for q in P])
    mid = np.array([0, p[:, 1].min() * .6 + p[:, 1].max() * .4, 0]) + p.mean(0) * (1, 0, 1)
    out = p - mid; out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-6
    n = np.where((n * (out + (0, .35, 0))).sum(1, keepdims=True) < 0, -n, n)
    nn = n * .55 + out * .75 + np.array([0, .18, 0]); nn = np.where(green[:, None], nn / np.linalg.norm(nn, axis=1, keepdims=True), n)
    v = visibility(p, sum(q[4] for q in P)); print(name, f'{len(p):,}점', '크기', np.ptp(p, 0).round(1), '하늘', np.percentile(v, [5, 50, 95]).round(2), flush=True)
    vals = np.concatenate([c, nn, v[:, None]], 1).astype(np.float32)
    # 덩어리로 나누기
    s = p[rng.choice(len(p), 30000)]; C = s[rng.choice(len(s), 1)]
    for _ in range(K - 1): d = ((s[:, None] - C[None]) ** 2).sum(2).min(1); C = np.vstack([C, s[rng.choice(len(s), p=d / d.sum())]])
    for _ in range(14): lab = ((s[:, None] - C[None]) ** 2).sum(2).argmin(1); C = np.stack([s[lab == k].mean(0) if (lab == k).any() else C[k] for k in range(K)])
    lab = np.concatenate([((q[:, None] - C[None]) ** 2).sum(2).argmin(1) for q in np.array_split(p + rng.normal(0, .06 * scale, p.shape).astype(np.float32), 200)])
    order = np.argsort(lab, kind='stable'); ends = np.searchsorted(lab[order], np.arange(K + 1))
    # 판마다 다른 그림을 쓰면 잎이 뭉개지므로, 잎이 고르게 찬 덩어리 열여섯 개만 크게 찍어 돌려 쓴다.
    side, tile, ss = 4, 256, 2; S = side * tile * ss; X, Y, Z, V, cards, info = [], [], [], [], [], []
    for k in range(K):
        idx = order[ends[k]:ends[k + 1]]
        if len(idx) < 200: continue
        q = p[idx]; m = q.mean(0); w, e = np.linalg.eigh(np.cov((q[::17] - m).T)); info.append((k, idx, m, e, np.sqrt(w), green[idx].mean()))
    pick = sorted(info, key=lambda t: -t[5] * len(t[1]) ** .5)[:side * side]; leaf = LEAF[name]
    for t, (k, idx, m, e, w, _) in enumerate(pick):
        r = p[idx] - m; x, y, z = r @ e[:, 2], r @ e[:, 1], r @ e[:, 0]
        # 앞쪽 켜만 쓰고, 잎 크기의 칸마다 몇 할을 덜어 내 하늘이 비치는 틈을 남긴다.
        cell = np.floor(p[idx] / leaf).astype(np.int64); h = np.abs(np.sin(cell @ np.array([12.9898, 78.233, 37.719])) * 43758.5453) % 1
        keep = (h < THIN[name]) | ~green[idx]; f = 1 if e[:, 0] @ (m - mid) >= 0 else -1
        x0, x1 = np.percentile(x, [1, 99]); y0, y1 = np.percentile(y, [1, 99]); pad = 4 / 256; fit = tile * ss * (1 - 2 * pad)
        ok = keep & (x > x0) & (x < x1) & (y > y0) & (y < y1) & ((2 * (x - x0) / (x1 - x0) - 1) ** 2 + (2 * (y - y0) / (y1 - y0) - 1) ** 2 < 1.25 + .3 * np.sin(np.arctan2(y, x) * 5))
        ox, oy = (t % side) * tile * ss, (t // side) * tile * ss
        X.append(ox + pad * tile * ss + (x[ok] - x0) / (x1 - x0) * fit); Y.append(oy + pad * tile * ss + (y1 - y[ok]) / (y1 - y0) * fit); Z.append(-z[ok] * f)
        nr = n[idx][ok]; nl = np.stack([nr @ e[:, 2], np.abs(nr @ e[:, 0]) + .15, -(nr @ e[:, 1])], 1); near = np.clip((z[ok] * f - np.percentile(z * f, 5)) / (np.ptp(np.percentile(z, [5, 95])) + 1e-6), 0, 1)
        V.append(np.concatenate([c[idx][ok], nl / np.linalg.norm(nl, axis=1, keepdims=True), near[:, None] * .6 + .4], 1).astype(np.float32))
    val, cov = splat(np.concatenate(X), np.concatenate(Y), np.concatenate(Z), S, S, np.concatenate(V)); finish(val, cov, ss, f'{ROOT}/public/tree/{name}', tile)
    sub = rng.choice(len(p), 40000); ps, vs = p[sub], v[sub]
    for k, idx, m, e, w, g_ in info:
        for j, (a, b) in enumerate(((0, 1), (0, 2), (1, 2))[:3 if name != 'shrub' else 2]):
            A, B = e[:, 2 - a] * w[2 - a] * 2.4, e[:, 2 - b] * max(w[2 - b], w[2] * .45) * 2.4; t = rng.integers(side * side); u0, v0 = t % side / side, t // side / side; q = 1 / side
            uv = [[u0, v0 + q], [u0 + q, v0 + q], [u0 + q, v0], [u0, v0]]; r = rng.integers(4); uv = uv[r:] + uv[:r]
            P4 = [m + A * h + B * g2 for h, g2 in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; out4 = [q_ - mid for q_ in P4]
            cards.append({'p': [np.round(q_, 3).tolist() for q_ in P4], 'uv': uv, 'n': [(o / np.linalg.norm(o)).round(3).tolist() for o in out4], 'v': [round(float(np.mean(vs[np.argsort(((ps - q_) ** 2).sum(1))[:40]])), 3) for q_ in P4]})
    # 먼 그림: 줄기까지 함께 열여섯 방향에서
    q, qv = [p], [vals]
    for tp, tn, tu, tf, img in trunk:
        a, b, col, _ = scatter(tp, tn, tu, tf, img, (1, 1, 1), 1, 1500000); q.append(a); qv.append(np.concatenate([col, b, np.full((len(a), 1), .55)], 1).astype(np.float32))
    q, qv = np.concatenate(q), np.concatenate(qv); R = float(np.percentile(np.hypot(q[:, 0], q[:, 2]), 99.8)); H = float(q[:, 1].max()) * 1.01; tw, th = 256, 256; W = np.zeros((th * 2 * 2, tw * 2 * 8, 7), np.float32); V = np.zeros((th * 2 * 2, tw * 2 * 8, 1), np.float32)
    for k in range(16):
        an = k / 16 * 2 * np.pi; ca, sa = np.cos(an), np.sin(an)   # 보는 사람은 (sin, cos) 쪽에 있다
        x, z = q[:, 0] * ca - q[:, 2] * sa, q[:, 0] * sa + q[:, 2] * ca
        a, b = splat((x / R * .5 + .5) * tw * 2, (1 - q[:, 1] / H) * th * 2, -z, tw * 2, th * 2, qv); r, cc = k // 8, k % 8
        W[r * th * 2:(r + 1) * th * 2, cc * tw * 2:(cc + 1) * tw * 2] = a; V[r * th * 2:(r + 1) * th * 2, cc * tw * 2:(cc + 1) * tw * 2] = b
    finish(W, V, 2, f'{ROOT}/public/tree/{name}-far', tw)
    if trunk:
        tp, tn, tu, tf, img = trunk[0]; np.savez(f'{ROOT}/build/trunk-{name}.npz', p=tp, u=tu, f=tf)
        Image.fromarray((srgb(np.asarray(img)[..., :3]) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f'{ROOT}/public/tree/{name}-bark.webp', quality=75)
    json.dump({'cards': cards, 'r': round(R, 3), 'h': round(H, 3)}, open(f'{ROOT}/build/tree-{name}.json', 'w'))
def grass():
    """풀포기 여덟 가지를 옆에서 찍은 그림 한 장"""
    g = Gltf('grass_medium_01'); W = np.zeros((512, 4096, 7), np.float32); V = np.zeros((512, 4096, 1), np.float32)
    for k, kinds in enumerate((('large_a', 'mid_a'), ('large_c', 'tall_a'), ('mid_a', 'mid_b', 'small_a'), ('large_b', 'tall_b'), ('mid_c', 'tall_c', 'mid_b'), ('large_a', 'large_c'), ('mid_a', 'mid_c', 'tall_a'), ('large_b', 'small_b', 'mid_b'))):
        q, v = [], []
        for t in kinds:
            for _, p, n, u, f, img in g.parts(f'grass_medium_01_{t}'):
                a, b, c, _ = scatter(p, n, u, f, img, (1, 1, 1), 1, 900000); a = a + [rng.uniform(-.05, .05), .005, 0]
                q.append(a); v.append(np.concatenate([c, b * .3 + (0, .9, 0), np.clip(a[:, 1:2] / .14, 0, 1) * .75 + .25], 1).astype(np.float32))
        q, v = np.concatenate(q), np.concatenate(v); a, b = splat((q[:, 0] / .4 + .5) * 512, (1 - q[:, 1] / .32) * 512, -q[:, 2], 512, 512, v); W[:, k * 512:k * 512 + 512] = a; V[:, k * 512:k * 512 + 512] = b
    finish(W, V, 4, f'{ROOT}/public/tree/grass', 128)
if __name__ == '__main__':
    os.makedirs(f'{ROOT}/public/tree', exist_ok=True); os.makedirs(f'{ROOT}/build', exist_ok=True)
    for n in sys.argv[2:] or [*T, 'grass']: grass() if n == 'grass' else tree(n)
