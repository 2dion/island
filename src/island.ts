// 섬의 바깥: 땅과 길, 바다, 하늘, 산, 육지의 집, 나무와 등, 일곱 건물의 외형, 트램.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial,
  Path, PlaneGeometry, Quaternion, Shape, ShapeGeometry, ShapeUtils, SphereGeometry, SRGBColorSpace, Vector2, Vector3, type Material, type Object3D,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, texture } from 'three/tsl';
import { write } from './cinema';
import {
  berth, buildings, CARS, corners, crossing, crossings, dipAt, inPolygon, inset, junctions, kerbs, loop, loopLength, loopY, medianAt, medians, nearest, offset, onTrack, outline, paths, pick, PLAT, platform, plaza, pockets, RAIL, ROAD, road, roadY,
  slabs, spot, square, stopAt, track, trackLength, walkY,
} from './ground';
import { Green, lawn, type Kind, type Plant } from './green';
import { GROUND, grassMaterial, groundMap, hillMaterial, outside, poolMaterial, railMaterial, roadMaterial, shadeMaterial, seaMaterial, skyMaterial, townMaterial, U } from './look';
import table from './materials.json';
import { put, scatter, type Part } from './models';
import { plan } from './plan';
import { level } from './quality';
import site from './site.json';
import { FONT } from './type';

type Line = number[][];
const shape = (pts: Line, holes: Line[] = []) => {
  const s = new Shape(pts.map(([x, z]) => new Vector2(x, -z)));
  s.holes.push(...holes.map((h) => new Path(h.map(([x, z]) => new Vector2(x, -z)))));
  return s;
};
const flat = (pts: Line, holes: Line[] = [], y = 0) => new ShapeGeometry(shape(pts, holes)).rotateX(-Math.PI / 2).translate(0, y, 0);
/** 바닥 재질의 크기에 맞춰 무늬 좌표를 세계 좌표로 다시 쓴다. */
function world(geo: BufferGeometry, mat: string) {
  const size = (table as Record<string, { size?: number }>)[mat]?.size ?? 1, p = geo.attributes.position, n = geo.attributes.normal, u = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const wall = Math.abs(n.getY(i)) < 0.3;
    u[i * 2] = (wall ? p.getX(i) + p.getZ(i) : p.getX(i)) / size; u[i * 2 + 1] = (wall ? p.getY(i) : p.getZ(i)) / size;
  }
  geo.setAttribute('uv', new BufferAttribute(u, 2));
  return geo;
}
/** 선을 따라 a에서 b까지(왼쪽이 +)를 덮는 띠. 높이는 두 가장자리마다 다를 수 있다. */
function ribbon(line: Line, a: number, b: number, ya = 0, yb = ya, closed = false): BufferGeometry {
  const L = offset(line, a, closed), R = offset(line, b, closed), n = line.length, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) pos.push(L[i][0], ya, L[i][1], R[i][0], yb, R[i][1]);
  for (let i = 0; i < (closed ? n : n - 1); i++) { const p = i * 2, q = ((i + 1) % n) * 2; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
  const f = g.toNonIndexed(); f.computeVertexNormals();
  return f;
}
const cut = (line: Line, step: number, closed = false): Line => {
  const out: Line = [];
  for (let i = 0; i < line.length - (closed ? 0 : 1); i++) {
    const a = line[i], b = line[(i + 1) % line.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  if (!closed) out.push(line.at(-1)!);
  return out;
};
/** keep이 참인 구간만 남겨 잘게 나눈 선들. 길을 가로지르는 산책로를 끊는다. */
const runs = (line: Line, keep: (x: number, z: number) => boolean, closed = false, step = 1): Line[] => {
  const out: Line[] = []; let cur: Line = [];
  for (const p of cut(closed ? [...line, line[0]] : line, step)) if (keep(p[0], p[1])) cur.push(p); else { if (cur.length > 1) out.push(cur); cur = []; }
  if (cur.length > 1) out.push(cur);
  return out.map((l) => l.filter((_, i) => i % Math.round(8 / step) === 0 || i === l.length - 1));
};
const plain = (g: BufferGeometry) => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (!['position', 'normal'].includes(k)) f.deleteAttribute(k); return f; };

let seed = 20;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const at = (x: number, y: number, z: number, turn = 0, s = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(s, s, s));

export class Island {
  readonly group = new Group();
  readonly sky = new Mesh(new SphereGeometry(5000, 32, 20), skyMaterial());
  readonly tram = new Group();
  private cars: Group[] = [];
  private green!: Green;
  private grass: Object3D | null = null;

  build(town: Record<string, Part[]>, props: Record<string, Part[]>, tram: Record<string, Part[]>) {
    this.sky.frustumCulled = false; this.sky.renderOrder = 1; // 건물과 나무에 가린 자리는 칠하지 않게 맨 나중에 그린다
    this.group.add(this.sky);
    this.buildGround();
    this.buildFar(props);
    const look = (m: string) => outside(m) as Material;
    for (const b of buildings) {
      if (b.id === 'cinema') continue;
      const g = new Group(); g.position.set(b.at[0], 0, b.at[1]); g.updateMatrix(); g.updateMatrixWorld(true);
      put(g, town[b.id], look, true); this.group.add(g);
    }
    this.buildProps(props);
    const sign = this.board([['2dion Island', 240, 46]], '#ffb347', 480, 64), info = this.board([['다음', 60, 30], ['중앙광장', 210, 46], ['Central Plaza', 480, 36]], '#8fdcff', 640, 72), dark = new Mesh(new PlaneGeometry(3.7, 8.1).rotateX(-Math.PI / 2).translate(0, 0.02, 0), shadeMaterial());
    CARS.forEach(({ part, long }, i) => {
      const g = new Group(), body = new Group();
      if (i > 2) body.rotation.y = Math.PI;
      // 앞에는 흰 등, 뒤에는 붉은 등만 켠다. 얼굴 양쪽의 빛 줄도 뒤에서는 붉다.
      put(body, tram[part], (m) => (m === 'tramsign' ? sign : m === 'traminfo' ? info : m === (i ? 'headlamp' : 'taillamp') ? outside('tramblack') : outside(i && m === 'tramsig' ? 'taillamp' : m)) as Material);
      const under = dark.clone(); under.scale.z = long / 7.3; under.renderOrder = 0.04;
      g.add(body, under); this.tram.add(g); this.cars.push(g);
    });
    this.group.add(this.tram);
  }

  private lay(geos: BufferGeometry[], mat: string, layer: number) {
    const m = new Mesh(world(mergeGeometries(geos.map(plain)), mat), outside(mat, layer));
    m.receiveShadow = true; m.renderOrder = layer * 0.01;
    this.group.add(m);
  }

  /** 트램의 글자 화면: 앞머리의 행선지와 안의 안내 화면. words는 [글, 가운데 자리, 크기] */
  private board(words: [string, number, number][], ink: string, w: number, h: number) {
    const el = document.createElement('canvas'); el.width = w; el.height = h;
    const c = el.getContext('2d')!; c.fillStyle = '#07080a'; c.fillRect(0, 0, w, h);
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [t, x, size] of words) { c.font = `700 ${size}px ${FONT}`; c.fillText(t, x, h * 0.54); }
    c.fillStyle = '#07080a'; for (let x = 0; x < w; x += 4) c.fillRect(x, 0, 1, h); for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1); // 발광 다이오드의 격자
    const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    t.flipY = false; const m = new MeshBasicNodeMaterial(); m.colorNode = texture(t).rgb.mul(mix(1.6, 1.3, U.night));
    return m;
  }

  /** 선을 따라 단면을 밀어 낸 면. 단면의 점은 [옆 거리, 높이]이고, 재질이 쓰는 자리(옆 거리, 길을 따라 잰 거리)를 함께 담는다. */
  private sweep(line: Line, profile: (s: number, x: number, z: number) => number[][], mat: Material, { from = 0, layer = 1, size = 1, closed = false, keep = (_x: number, _z: number): boolean => true } = {}) {
    const pos: number[] = [], lane: number[] = [], wrap: number[] = [], pts = closed ? [...line, line[0]] : line, rows = new Map<number, Line>(); let s = from, last: number[][] = [], lastAt = 0;
    const place = (o: number, i: number) => { const k = Math.round(o * 1e4); if (!rows.has(k)) { const r = offset(line, o, closed); rows.set(k, closed ? [...r, r[0]] : r); } return rows.get(k)![i]; };
    pts.forEach((p, i) => {
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const now = profile(s, p[0], p[1]);
      if (i && keep((p[0] + pts[i - 1][0]) / 2, (p[1] + pts[i - 1][1]) / 2)) for (let j = 0; j + 1 < now.length; j++)
        for (const [r, k, q] of [[last, j, i - 1], [last, j + 1, i - 1], [now, j, i], [last, j + 1, i - 1], [now, j + 1, i], [now, j, i]] as [number[][], number, number][]) { const w = place(r[k][0], q); pos.push(w[0], r[k][1], w[1]); lane.push(r[k][0], q === i ? s : lastAt); let u = r[0][0]; for (let h = 1; h <= k; h++) u -= Math.hypot(r[h][0] - r[h - 1][0], r[h][1] - r[h - 1][1]); wrap.push(u / size, (q === i ? s : lastAt) / size); }
      last = now; lastAt = s;
    });
    if (!pos.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('lane', new BufferAttribute(new Float32Array(lane), 2));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(wrap), 2)); g.computeVertexNormals();
    const m = new Mesh(g, mat); m.receiveShadow = true; m.renderOrder = layer * 0.01; this.group.add(m);
  }

  private stopZone = pick(track, stopAt - 24, crossing.track + 2.4, 6);
  /** 땅의 지도. R은 풀이 돋는 자리, G는 풀밭이 있는 자리(차도와 낮춘 보도는 뚫는다). */
  private mask(box: number[], foot: Line) {
    const k = 1.55, el = document.createElement('canvas'); el.width = box[2] * k; el.height = box[3] * k;
    const c = el.getContext('2d')!; c.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k); c.lineJoin = 'round';
    const trace = (l: Line, closed = false) => { c.beginPath(); l.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); if (closed) c.closePath(); };
    const strip = (l: Line, w: number, closed = false) => { trace(l, closed); c.lineWidth = w; c.stroke(); };
    const ink = (v: string) => { c.fillStyle = c.strokeStyle = v; };
    ink('#0f0'); c.fillRect(box[0], box[1], box[2], box[3]); ink('#ff0'); trace(outline, true); c.fill();
    ink('#0f0');
    strip(outline, 3.5, true); for (const e of [1, -1]) strip(offset(track, e * RAIL.at), RAIL.band * 2); strip(this.stopZone, RAIL.wide * 2 + 0.4); strip(inset(9), 6.5, true); for (const [p, w] of paths) strip(p, w + 0.5);
    for (const s of [...slabs, foot]) { trace(s, true); c.fill(); strip(s, 0.5, true); }
    const rect = (a: number, b: number, d: number, e: number) => c.fillRect(a - 0.3, b - 0.3, d - a + 0.6, e - b + 0.6);
    for (const b of buildings) if (b.id !== 'cinema') rect(b.at[0] - b.half[0] - 9, b.at[1] - b.half[1] - 9, b.at[0] + b.half[0] + 9, b.at[1] + b.half[1] + 9);
    // 보도, 차도, 가로수 띠
    for (const { line, closed } of kerbs) strip(offset(line, -2.75, closed), 2.7, closed);
    ink('#000'); strip(road, 2 * (ROAD.half + 0.8)); strip(loop, 2 * (ROAD.inner + 0.8));
    for (const [tip, arc] of corners) { trace([tip, ...arc], true); c.fill(); strip([tip, ...arc], 0.8, true); }
    ink('#f00'); for (const { line, closed } of kerbs) strip(offset(line, -0.85, closed), 0.8, closed);
    ink('#000'); for (const q of crossings) for (const [x, z] of q.ends) { c.beginPath(); c.arc(x, z, q.half + 2.2, 0, 7); c.fill(); }
    // 가로등 빛. 등에서 차도 쪽으로 조금 나온 곳을 가운데로 둥글게 퍼진다.
    c.globalCompositeOperation = 'lighter';
    this.streetlights((x, z) => {
      const g = c.createRadialGradient(x, z, 0, x, z, 19);
      for (const [at, v] of [[0, 0.8], [0.15, 0.7], [0.35, 0.4], [0.6, 0.14], [1, 0]]) g.addColorStop(at, `rgb(0 0 ${Math.round(v * 255)})`);
      c.fillStyle = g; c.fillRect(x - 19, z - 19, 38, 38);
    });
    groundMap.image = el as unknown as HTMLImageElement; groundMap.needsUpdate = true;
  }

  /** 노면의 화살표: 교차로 앞에서 왼쪽으로 도는 차로와 곧게 가는 차로 */
  private arrows() {
    const straight = (): number[][] => [[-0.075, 0], [0.075, 0], [0.075, -3], [0.28, -3], [0, -5], [-0.28, -3], [-0.075, -3]];
    const left = (): number[][] => [[-0.075, 0], [0.075, 0], [0.075, -3.1], [-0.35, -3.6], [-0.35, -4.4], [-1.0, -3.2], [-0.35, -2.3], [-0.35, -2.9], [-0.075, -2.75]];
    const geos: BufferGeometry[] = [], put1 = (l: number[][], s: number, d: number) => { const p = spot(road, s, d), back = d > 0.5 ? Math.PI : 0; geos.push(flat(l).applyMatrix4(at(p.x, roadY(d) + 0.012, p.z, Math.atan2(-p.ux, -p.uz) + back))); };
    for (const j of junctions) for (const k of [22, 42]) { put1(left(), j - k, -0.25); for (const d of [3.625, 6.875]) { put1(straight(), j - k, -d); put1(straight(), j + k + 4, d); } }
    this.lay(geos, 'white', 3);
  }

  private buildGround() {
    const t = plan.wall / 2, foot: Line = [[-19 - t, 14 + t], [24 + t, 14 + t], [24 + t, 4.6 + t], [38.4 + t, 4.6 + t], [38.4 + t, -18 - t], [24 + t, -18 - t], [24 + t, -36 - t], [19 + t, -36 - t], [19 + t, -42 - t], [-19 - t, -42 - t]];
    this.mask(GROUND, foot);
    const turf = grassMaterial() as Material;
    const grass = new Mesh(flat(outline, [foot]), grassMaterial(true));
    grass.receiveShadow = true; this.group.add(grass);
    if (level !== 'low') { this.grass = lawn(groundMap, GROUND); this.group.add(this.grass); }
    // 간선도로와 섬 안쪽 도로. 차선과 빗물받이는 재질이 그린다.
    const H = ROAD.half, I = ROAD.inner, line = cut(road, 8), on = (k: string) => crossings.filter((c) => c.on === k).map((c) => [c.s, c.half]), main = on('road'), local = on('loop'), J = junctions;
    const byCross = main.flatMap(([c, h]) => [[c - h - 3, -1], [c + h + 3, 1]]).filter(([c]) => !J.some((j) => Math.abs(c - j) < 10));
    this.sweep(line, () => [H, 0, -H].map((o) => [o, roadY(o)]), roadMaterial({
      half: H, main: true, crossings: main, gaps: [...main.map(([c, h]) => [c - h - 3, c + h + 3]), ...J.map((j) => [j - 12, j + 12])],
      stops: [...byCross, [J[0] - 12, -1], [J[1] + 12, 1]], arms: J.map((j) => [j - I - ROAD.turn, j + I + ROAD.turn]), pockets: pockets.map((p) => [p.from, p.to]),
    }) as Material);
    this.sweep(pick(loop, H, loopLength - H, 3), (q) => [I, 0, -I].map((o) => [o, loopY(o, q)]), roadMaterial({
      half: I, main: false, crossings: local, gaps: [[0, 23], [loopLength - 23, 1e6], ...local.slice(2).map(([c, h]) => [c - h - 2.5, c + h + 2.5])],
      stops: [[23, 1], [loopLength - 23, -1], ...local.slice(2).flatMap(([c, h]) => [[c - h - 2.5, -1], [c + h + 2.5, 1]])], arms: [], pockets: [],
    }) as Material, { from: H });
    { // 교차로 모퉁이의 아스팔트
      const p: number[] = [];
      for (const [tip, arc] of corners) for (let i = 0; i + 1 < arc.length; i++) { const a = arc[i], b = arc[i + 1], up = (a[1] - tip[1]) * (b[0] - tip[0]) - (a[0] - tip[0]) * (b[1] - tip[1]) > 0; for (const q of up ? [tip, a, b] : [tip, b, a]) p.push(q[0], -ROAD.kerb, q[1]); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('lane', new BufferAttribute(new Float32Array((p.length / 3) * 2), 2)); g.computeVertexNormals();
      const m = new Mesh(g, roadMaterial(null)); m.receiveShadow = true; this.group.add(m);
    }
    // 연석, 가로수 띠, 보도. 건널목 앞에서는 띠를 돌로 덮고 연석을 낮춘다.
    const V = ROAD.verge, W = ROAD.walk, low = (x: number, z: number) => crossings.some((c) => c.ends.some(([a, b]) => Math.hypot(x - a, z - b) < c.half + 2.6));
    const stone = outside('granite', 1) as Material, slab = outside('paving', 1) as Material, dots = outside('tactile', 2) as Material;
    for (const { line: k, closed } of kerbs) {
      const l = cut(k, 1, closed).filter(([x, z], i, all) => i === all.length - 1 || i % 6 === 0 || low(x, z) || nearest(x, z, k, closed).d > 0.01 || k.some(([a, b]) => Math.hypot(a - x, b - z) < 0.02));
      const dip = (x: number, z: number) => dipAt(x, z), side = (d: number[], x: number, z: number, up = 0) => { const t = dip(x, z); return d.map((v) => [-v, walkY(v, t) + up]); };
      this.sweep(l, (_s, x, z) => { const y = walkY(0, dip(x, z)); return [[0, -0.17], [-0.012, y - 0.022], [-0.035, y], [-0.2, y]]; }, stone, { size: 0.8, closed });
      this.sweep(l, (_s, x, z) => side([0.2, V], x, z), turf, { closed, keep: (x, z) => !low(x, z) });
      this.sweep(l, (_s, x, z) => side([0.2, V], x, z), slab, { closed, keep: low, size: 1.6 });
      this.sweep(l, (_s, x, z) => side([V, 2.4, W], x, z), slab, { closed, size: 1.6 });
      this.sweep(l, (_s, x, z) => side([0.3, 0.9], x, z, 0.004), dots, { closed, layer: 2, keep: (x, z) => crossings.some((c) => c.ends.some(([a, b]) => Math.hypot(x - a, z - b) < c.half)) });
      this.sweep(l, (_s, x, z) => side([V - 0.06, V + 0.06], x, z, 0.003), stone, { closed, layer: 2, size: 0.8, keep: (x, z) => !low(x, z) });
    }
    // 중앙분리대: 화강석 연석 안에 풀과 낮은 나무를 심었다. 교차로 앞에서는 왼쪽으로 도는 차로만큼 좁아진다.
    const T = ROAD.kerb;
    for (const [a, b] of medians) {
      const l = pick(road, a, b, 3), e = (s: number) => medianAt(Math.max(a + 0.01, Math.min(b - 0.01, s))) ?? [-1.5, 1.5];
      this.sweep(l, (s) => { const v = e(s)[1]; return [[v, roadY(v) - 0.02], [v - 0.012, T - 0.02], [v - 0.035, T], [v - 0.14, T]]; }, outside('granite', 2) as Material, { from: a, layer: 2, size: 0.8 });
      this.sweep(l, (s) => { const [w] = e(s); return [[w + 0.14, T], [w + 0.035, T], [w + 0.012, T - 0.02], [w, roadY(w) - 0.02]]; }, outside('granite', 2) as Material, { from: a, layer: 2, size: 0.8 });
      this.sweep(l, (s) => { const [w, v] = e(s), m = (w + v) / 2, h = Math.max(0, (v - w) / 2 - 0.13); return [[m + h, T + 0.012], [m, T + 0.05 * Math.min(1, h)], [m - h, T + 0.012]]; }, turf, { from: a, layer: 3 });
      for (const [s, d] of [[a, 1], [b, -1]]) if (s > 1 && s < 1100) { const [w, v] = e(s), p = spot(road, s, v), q = spot(road, s, w), g = new BufferGeometry(), u = d > 0 ? [p, q] : [q, p]; // 끊긴 끝의 막음돌
        g.setAttribute('position', new BufferAttribute(new Float32Array([[u[0], T], [u[0], -0.05], [u[1], -0.05], [u[0], T], [u[1], -0.05], [u[1], T]].flatMap(([k, y]) => [(k as typeof p).x, y as number, (k as typeof p).z])), 3)); g.computeVertexNormals();
        this.lay([g], 'granite', 0); }
    }
    this.arrows();
    // 섬 밖으로 나가는 다리의 옆면과 난간
    const deck = line.filter(([x, z]) => !inPolygon(x, z, inset(6)));
    for (const part of [deck.filter((p) => p[1] < 0), deck.filter((p) => p[1] > 0)]) if (part.length > 1)
      this.lay([ribbon(part, 13.25, 13.25, 1, -1.6), ribbon(part, -13.25, -13.25, -1.6, 1), ribbon(part, 12.95, 12.95, -1.6, 1), ribbon(part, -12.95, -12.95, 1, -1.6), ribbon(part, 13.25, 12.95, 1, 1), ribbon(part, -12.95, -13.25, 1, 1)], 'concrete', 0);

    // 잔디 선로: 홈이 있는 레일을 콘크리트 띠에 묻고 그 사이는 풀밭이다. 정류장과 건널목에서는 돌로 덮는다.
    this.sweep(this.stopZone, () => [[RAIL.wide, 0], [-RAIL.wide, 0]], slab, { size: 1.6 });
    const rail = railMaterial() as Material;
    for (const e of [1, -1]) this.sweep(cut(track, 6), () => [[e * RAIL.at + RAIL.band, 0], [e * RAIL.at - RAIL.band, 0]], rail, { layer: 2 });
    for (const e of [2.7, -2.1]) this.sweep(pick(track, crossing.track - 2.4, crossing.track + 2.4, 5), () => [[e, 0.004], [e - 0.6, 0.004]], outside('tactile', 4) as Material, { layer: 4 });

    const aprons = buildings.filter((b) => b.id !== 'cinema').map((b) => {
      const [x, z] = b.at, [w, d] = [b.half[0] + 9, b.half[1] + 9];
      return flat([[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]]);
    });
    const walk = inset(9), dry = (x: number, z: number) => nearest(x, z, road).d > H + W - 0.4 && nearest(x, z, loop).d > I + W - 0.4;
    this.lay([...slabs.map((s) => flat(s)), ...paths.flatMap(([p, w]) => runs(p, dry).map((l) => ribbon(l, w / 2, -w / 2))), ...aprons, ...runs(walk, dry, true).map((l) => ribbon(l, 3, -3))], 'paving', 3);

    const hoop = (r: number) => Array.from({ length: 72 }, (_, i) => [square.x + r * Math.cos((i / 36) * Math.PI), square.z + r * Math.sin((i / 36) * Math.PI)]);
    this.lay([[4.2, 0.5], [13, 0.35], [21.9, 0.35], [29.7, 0.6]].map(([r, w]) => ribbon(hoop(r), w / 2, -w / 2, 0, 0, true)).concat(Array.from({ length: 16 }, (_, i) => { const a = (i / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a); return ribbon([[square.x + c * 4.4, square.z + s * 4.4], [square.x + c * 29.4, square.z + s * 29.4]], 0.12, -0.12); })), 'darkstone', 4); // 광장 바닥의 둥근 돌 띠와 살

    // 물가: 낮은 방수벽과 비탈
    const side = nearest(inset(3)[0][0], inset(3)[0][1], offset(outline, 3, true), true).d < 0.1 ? 1 : -1; // 안쪽이 왼쪽이면 1
    const edge = cut(outline, 6, true), pieces: Line[] = [];
    let cur: Line = [];
    for (const p of [...edge, edge[0]]) {
      if (nearest(p[0], p[1], road).d < 16) { if (cur.length > 1) pieces.push(cur); cur = []; } else cur.push(p);
    }
    if (cur.length > 1) pieces.push(cur);
    const band = (l: Line, a: number, b: number, ya: number, yb: number) => (side > 0 ? ribbon(l, a, b, ya, yb) : ribbon(l, -b, -a, yb, ya));
    this.lay(pieces.flatMap((l) => [band(l, 1, 1, 0.62, 0), band(l, 0.6, 0.6, -0.2, 0.62)]), 'concrete', 0);
    this.lay(pieces.map((l) => band(l, 1.06, 0.54, 0.62, 0.62)), 'limestone', 0);
    this.lay([side > 0 ? ribbon(edge, 0.62, -9, 0, -5.4, true) : ribbon(edge, 9, -0.62, -5.4, 0, true)], 'concrete', 0);
  }

  private buildFar(props: Record<string, Part[]>) {
    const far = 7000, sea = new Mesh(flat([[-far, -far], [far, -far], [far, far], [-far, far]], [outline], site.sea), seaMaterial());
    this.group.add(sea);
    const { step, half, y } = site.hills, n = (2 * half) / step + 1, pos = new Float32Array(n * n * 3), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos.set([-half + i * step, y[k], -half + j * step], k * 3);
      if (i + 1 < n && j + 1 < n && Math.max(y[k], y[k + 1], y[k + n], y[k + n + 1]) > -12) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const hill = hillMaterial();
    this.group.add(new Mesh(g, hill));
    for (const l of site.land) this.group.add(new Mesh(flat(l as Line, [], -2.4), hill));

    // 육지의 건물: 실제 윤곽을 세운 것과 길가의 이름 없는 집
    const p: number[] = [], nor: number[] = [], tint: number[] = [];
    const walls = [[0.86, 0.84, 0.79], [0.8, 0.78, 0.74], [0.9, 0.89, 0.87], [0.72, 0.62, 0.52], [0.78, 0.8, 0.8], [0.62, 0.42, 0.34]];
    const roofs = [[0.36, 0.55, 0.46], [0.45, 0.45, 0.44], [0.6, 0.36, 0.28], [0.36, 0.44, 0.55]]; // 옥상의 초록 방수칠이 흔하다
    const block = (pts: Line, base: number, h: number, low: boolean) => {
      const v = pts.map(([x, z]) => new Vector2(x, z)); if (ShapeUtils.area(v) < 0) v.reverse();
      const c = walls[(rnd() * (h > 30 ? 3 : 6)) | 0], r = low ? roofs[(rnd() * 4) | 0].map((q) => q * 1.2) : c, y0 = base - 6, y1 = base + h;
      v.forEach((a, i) => {
        const b = v[(i + 1) % v.length], l = a.distanceTo(b) || 1, nx = (b.y - a.y) / l, nz = -(b.x - a.x) / l;
        p.push(a.x, y0, a.y, a.x, y1, a.y, b.x, y1, b.y, a.x, y0, a.y, b.x, y1, b.y, b.x, y0, b.y);
        for (let k = 0; k < 6; k++) { nor.push(nx, 0, nz); tint.push(...c); }
      });
      for (const f of ShapeUtils.triangulateShape(v, [])) for (const k of [f[0], f[2], f[1]]) { p.push(v[k].x, y1, v[k].y); nor.push(0, 1, 0); tint.push(...r); }
    };
    for (const [base, h, ...q] of site.town) { const l: Line = []; for (let i = 0; i < q.length; i += 2) l.push([q[i], q[i + 1]]); block(l, base, h, h < 20); }
    for (const [x, z, deg, w, d, h, base] of site.homes) {
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
      block([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (c * u * w - s * v * d) / 2, z + (s * u * w + c * v * d) / 2]), base, h, true);
    }
    const town = new BufferGeometry();
    town.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    town.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    town.setAttribute('tint', new BufferAttribute(new Float32Array(tint), 3));
    this.group.add(new Mesh(town, townMaterial()));
    put(this.group, props.machang, (m) => outside(m) as Material);
  }

  private buildProps(props: Record<string, Part[]>) {
    const look = (m: string) => outside(m) as Material, all = paths.map(([p]) => p);
    const busy = (x: number, z: number, pad: number) => !inPolygon(x, z, outline) || nearest(x, z, outline, true).d < 13 || nearest(x, z, road).d < 14.6 || nearest(x, z, loop).d < 9.2 || nearest(x, z, track).d < 5.5
      || inPolygon(x, z, plaza) || Math.hypot(x - square.x, z - square.z) < square.r + 2 + pad || (x < square.x && x > platform.x && Math.abs(z - square.z) < 17 + pad) || paths.some(([p, w]) => nearest(x, z, p).d < w / 2 + pad) || buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 8 + pad && Math.abs(z - b.at[1]) < b.half[1] + 8 + pad);
    const plants: Plant[] = [], spots: number[][] = [];
    const add = (x: number, z: number, kind: Kind, size: number) => plants.push({ kind, x, z, turn: rnd() * 6.28, size });
    const plant = (x: number, z: number, kinds: Kind[], pad = 1.6, gap = 5) => {
      if (busy(x, z, pad) || spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < gap)) return;
      spots.push([x, z]); const kind = kinds[(rnd() * kinds.length) | 0];
      add(x, z, kind, 0.8 + rnd() * 0.4);
      // 나무 밑의 떨기나무
      if (rnd() < 0.3) for (let i = 0; i < 2; i++) { const sx = x + (rnd() - 0.5) * 5, sz = z + (rnd() - 0.5) * 5; if (!busy(sx, sz, 1)) add(sx, sz, 'shrub', 0.7 + rnd() * 0.6); }
    };
    const BROAD: Kind[] = ['zelkova', 'zelkova', 'ash'], PINE: Kind[] = ['pine', 'pine2'];
    for (const [l, w] of paths) for (const s of [w / 2 + 2.9, -w / 2 - 2.9]) for (const [x, z] of cut(offset(l, s), 11)) plant(x, z, ['zelkova'], 1.2);
    for (const [x, z] of cut(inset(17), 11, true)) plant(x + rnd() * 5, z + rnd() * 5, PINE, 1.6, 4);
    for (let k = 0; k < 120; k++) { // 풀밭의 숲 덩어리
      const cx = -300 + rnd() * 720, cz = -520 + rnd() * 1240, pine = rnd() < 0.5;
      for (let i = 0; i < 12; i++) plant(cx + (rnd() - 0.5) * 34, cz + (rnd() - 0.5) * 34, pine ? PINE : BROAD, 3, pine ? 3.4 : 5.5);
    }
    for (const x of [30, 40, 50]) for (const z of [24, 34, 44]) add(x, z, 'ash', 0.85); // 광장 안의 나무
    add(square.x, square.z, 'zelkova', 1.45); // 중앙광장의 정자나무. 둘레의 나무는 네 길목을 비운다.
    const around = (r: number, n: number, each: (x: number, z: number, a: number, i: number) => void) => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; each(square.x + r * Math.cos(a), square.z + r * Math.sin(a), a, i); } };
    for (const s of [-19, 19]) for (const x of [-49, -41, -33]) add(x, square.z + s, 'zelkova', 0.62);
    around(24, 16, (x, z, _a, i) => { if (![0, 3, 4, 7, 8, 11, 12, 15].includes(i)) add(x, z, 'ash', 0.8); });
    this.kerbside(9, (x, z, _u, _v, i) => { if (i % 3) add(x, z, 'ash', 0.72 + rnd() * 0.14); });
    for (const [a, b] of medians) for (let s = a + 3; s < b - 3; s += 3.2) { const e = medianAt(s); if (e && e[1] - e[0] > 2.6) { const p = spot(road, s, (rnd() - 0.5) * 0.5); if (inPolygon(p.x, p.z, inset(6))) add(p.x, p.z, 'shrub', 0.42 + rnd() * 0.12); } }
    this.green = new Green(plants); this.group.add(this.green.group);

    const lamps: Matrix4[] = [];
    for (const l of all) for (const [x, z] of cut(offset(l, 3.1), 22)) if (nearest(x, z, road).d > 13.4 && nearest(x, z, loop).d > 8 && nearest(x, z, plaza, true).d > 4 && Math.hypot(x - square.x, z - square.z) > square.r + 1 && !buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 1 && Math.abs(z - b.at[1]) < b.half[1] + 1)) lamps.push(at(x, 0, z));
    for (const x of [-26, -13, 13, 26, 45, 58]) for (const z of [30, 48]) lamps.push(at(x, 0, z));
    around(17, 8, (x, z) => lamps.push(at(x, 0, z))); for (const s of [-9, 9]) for (const x of [-49, -36]) lamps.push(at(x, 0, square.z + s));
    for (const [x, z] of cut(inset(12.6), 34, true)) if (nearest(x, z, road).d > 13.6) lamps.push(at(x, 0, z));
    scatter(this.group, props.lamp, lamps, look);
    const pool = new InstancedMesh(new CircleGeometry(7, 20).rotateX(-Math.PI / 2).translate(0, 0.05, 0), poolMaterial(), lamps.length);
    lamps.forEach((m, i) => pool.setMatrixAt(i, m)); pool.frustumCulled = false; pool.renderOrder = 3;
    // 가로등은 27 m마다, 가로수는 그 사이에 선다. 교차로와 건널목 앞은 시야를 비운다.
    const tall: Matrix4[] = [];
    this.streetlights((_x, _z, x, z, ix, iz) => tall.push(at(x, 0, z, Math.atan2(iz, -ix))));
    scatter(this.group, props.street, tall, look, true);
    this.signals(props, look);
    this.group.add(pool); this.pools = pool;

    const seats = [[-20, 40, 0], [-8, 40, 0], [8, 40, 0], [35, 29, 0], [45, 39, 0], [27.4, -8, -Math.PI / 2]].map(([x, z, r]) => at(x, 0, z, r));
    for (const [x, z] of cut(inset(13.4), 60, true)) if (nearest(x, z, road).d > 14.5) { const e = nearest(x, z, outline, true); seats.push(at(x, 0, z, Math.atan2(x - e.x, z - e.z))); }
    around(20.5, 8, (x, z, a) => seats.push(at(x, 0, z, -a - Math.PI / 2)));
    scatter(this.group, props.bench, seats, look, true);
    put(this.group, props.ring.map((p) => ({ ...p, at: at(square.x, 0, square.z).multiply(p.at) })), look, true);
    put(this.group, props.stop.map((p) => ({ ...p, at: at(platform.x, 0, platform.z, platform.yaw).multiply(p.at) })), look, true);
    this.buildSigns(props.sign);
  }
  /** 가로수 띠를 따라 step마다 한 자리씩 */
  private kerbside(step: number, each: (x: number, z: number, ux: number, uz: number, i: number) => void) {
    const land = inset(8);
    for (const { line, closed } of kerbs) {
      const l = offset(line, -0.85, closed), n = Math.floor(l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0) / step);
      for (let i = 1; i < n; i++) {
        const p = spot(l, i * step);
        if (inPolygon(p.x, p.z, land) && nearest(p.x, p.z, track).d > 4 && !crossings.some((c) => c.ends.some(([a, b]) => Math.hypot(p.x - a, p.z - b) < c.half + 5)) && !corners.some(([t]) => Math.hypot(p.x - t[0], p.z - t[1]) < 13)) each(p.x, p.z, p.ux, p.uz, i);
      }
    }
  }
  /** 간선도로와 안쪽 도로의 가로등. (빛의 가운데, 기둥 자리, 차도 쪽) */
  private streetlights(each: (lx: number, lz: number, x: number, z: number, ix: number, iz: number) => void) {
    this.kerbside(9, (x, z, ux, uz, i) => { if (i % 3 === 0) each(x + uz * 3, z - ux * 3, x, z, uz, -ux); });
  }
  /** 신호등. 멈춘 차가 올려다보도록 교차로와 건널목을 지난 자리에 선다. */
  private signals(props: Record<string, Part[]>, look: (m: string) => Material) {
    const E = ROAD.half + 0.85, main: Matrix4[] = [], small: Matrix4[] = [], [n, s] = junctions, c = crossing.road;
    // [자리, 쪽]: 서쪽은 남으로, 동쪽은 북으로 간다.
    for (const [q, e] of [[c + 4.5, -1], [c - 4.5, 1], [n + 11, -1], [n - 12, 1], [s + 12, -1], [s - 11, 1]]) { const p = spot(road, q, e * E); main.push(at(p.x, 0, p.z, Math.atan2(-p.ux, -p.uz) + (e > 0 ? Math.PI : 0))); }
    for (const q of crossings.filter((k) => k.on === 'road')) for (const e of [1, -1]) { const p = spot(road, q.s + (q.half + 0.7) * e, e * (E + 0.2)); small.push(at(p.x, 0, p.z, Math.atan2(p.uz * e, -p.ux * e))); }
    scatter(this.group, props.signal, main, look, true); scatter(this.group, props.pedestrian, small, look, true);
  }
  private pools!: Object3D;

  private buildSigns(sign: Part[]) {
    const all = [...buildings.filter((b) => b.id !== 'cinema').map((b) => ({ name: b.name, sub: b.topic, note: b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요', m: this.signSpot(b) })),
      { name: '2dion Island', sub: '중앙광장 정류장', note: '동쪽 느티나무까지가 중앙광장이에요', m: at(platform.x + 1.2, PLAT.top, platform.z - 9.6, 0.2) },
      { name: '중앙광장', sub: '북쪽 시네마테크, 도서관, 미술관, 전망대', note: '동쪽 컨벤션 센터, 여객 터미널. 남쪽 메가 아레나, 웰니스 센터', m: at(square.x - 9.5, 0, square.z - 11, -1.15) }];
    scatter(this.group, sign, all.map((a) => a.m), (m) => outside(m) as Material, true);
    for (const a of all) {
      const el = document.createElement('canvas'); el.width = 512; el.height = 560;
      const c = el.getContext('2d')!; c.textBaseline = 'top';
      c.fillStyle = '#2f2b27'; c.fillRect(0, 0, 512, 560);
      c.fillStyle = '#f3ede0'; write(c, a.name, 40, 52, 432, 64, 2);
      c.fillStyle = '#ffb27a'; write(c, a.sub, 40, 226, 432, 36, 2, 500);
      c.fillStyle = '#c9c0b0'; write(c, a.note, 40, 430, 432, 30, 2, 400);
      const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      const m = new MeshBasicNodeMaterial(); m.colorNode = texture(t).rgb.mul(mix(U.sky.mul(0.5).add(U.sunColor.mul(0.1)), color('#ffe2bd').mul(0.6), U.night.mul(0.8)));
      const face = new Mesh(new PlaneGeometry(1.42, 1.553).translate(0, 0.92, 0.056), m);
      face.applyMatrix4(a.m); this.group.add(face);
    }
  }
  /** 안내판은 건물 앞에 선 사람의 오른쪽 앞에서 그 사람을 본다. */
  private signSpot(b: (typeof buildings)[number]) {
    const y = (b.yaw * Math.PI) / 180, fx = -Math.sin(y), fz = -Math.cos(y), rx = -fz, rz = fx, d = 5, r = 4.6;
    return at(b.front[0] + fx * d + rx * r, 0, b.front[1] + fz * d + rz * r, y - 0.35);
  }

  /** 앞 칸의 가운데가 선로의 s에 오도록 놓는다. 트램은 s가 커지는 쪽(남쪽)으로 간다. */
  placeTram(s: number) {
    this.cars.forEach((g, i) => { const { back, reach } = CARS[i], a = onTrack(s - back + reach), b = onTrack(s - back - reach); g.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); });
  }
  /** 트램 안의 자리를 세계 좌표로 */
  seatInTram(out: Vector3, x: number, y: number, z: number) { const g = this.cars[0]; g.updateMatrixWorld(); return out.set(x, y, z).applyMatrix4(g.matrixWorld); }
  get tramAt() { const p = this.cars[2].position; return [p.x, p.z]; }
  get tramYaw() { return this.cars[0].rotation.y; }

  private s = berth;
  private wait = 14;
  /** 손님이 타지 않은 트램은 정류장에 섰다가 남쪽으로 떠나고, 다시 북쪽에서 들어온다. */
  idle(dt: number) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0 && this.s > trackLength - 40) { this.s = 40; } this.placeTram(this.s); this.tram.visible = this.wait <= 0 || this.s < trackLength - 41; return; }
    const from = Math.abs(this.s - berth), v = Math.min(12, 0.6 + Math.sqrt(2 * 0.9 * Math.min(from, this.s < berth ? from : 1e9)));
    const next = this.s + v * dt;
    if (this.s < berth && next >= berth - 0.05) { this.s = berth + 0.01; this.wait = 16; } else if (next > trackLength - 40) { this.s = trackLength - 39; this.wait = 12; } else this.s = next;
    this.placeTram(this.s);
  }
  /** 정류장에 서 있는지 */
  get waiting() { return this.wait > 0 && Math.abs(this.s - berth) < 0.2; }
  rideFrom(s: number) { this.s = s; this.wait = 0; this.tram.visible = true; this.placeTram(s); }
  parked() { this.s = berth + 0.01; this.wait = 14; this.tram.visible = true; this.placeTram(this.s); }

  /** 느린 기기에서는 나무를 줄이고 그림자를 끈다. */
  lighten() { this.green.lighten(); if (this.grass) this.grass.visible = false; }
  grow() { return this.green.grow(); }
  around(p: Vector3) { this.green.around(p); }
  atNight(on: boolean) { this.pools.visible = on; }
}
