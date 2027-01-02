// 섬의 바깥: 땅과 길, 바다, 하늘, 산, 육지의 집, 나무와 등, 일곱 건물의 외형, 트램.
import { tactileMesh } from './tactile.ts';
import {
  InstancedMesh,
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Group, Matrix4, Mesh, MeshBasicNodeMaterial,
  Path, PlaneGeometry, Quaternion, Shape, ShapeGeometry, ShapeUtils, SphereGeometry, SRGBColorSpace, Vector2, Vector3, type Material
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, texture } from 'three/tsl';
import { write } from './cinema';
import {
  along, buildings, CARS, corners, crossing, crossings, dipAt, down, haltCrossings, irons, halts, haltZones, inPolygon, inset, inSight, junctions, kerbs, LANES, loop, loopLength, loopY, medianAt, medians, nearest, offset, outline, parkedWalls, paths, pick, PLAT, plaza, pockets, RAIL, ROAD, road, roadY,
  BRIDGEHEAD, restPads, rests, seesIsle, shuttleStops, slabs, spot, square, toTrack, tracks, up, walkY, type Platform, type Track,
} from './ground';
import { atGate, atPass, green as park, passes, SHORE } from './bridge';
import { inward } from './shape';
import { dotseom } from './dotseom';
import { Green, type Kind, type Plant } from './green';
import { GROUND, grassMaterial, groundMap, hillMaterial, outside, railMaterial, roadMaterial, shadeMaterial, seaMaterial, skyMaterial, townMaterial, U } from './look';
import table from './materials.json';
import { asset } from './asset';
import { put, readParts, scatter, type Part } from './models';
import { plan } from './plan';
import { level } from './quality';
import site from './site.json';
import { FONT } from './type';
import { picto, type Picto } from './picto';
import { CELL, guide, plate, PROPOSAL, PX, SIZES, type Size } from './signs';

type Line = number[][];
/** 안내판에 적는 영어 이름 */
const EN: Record<string, string> = { cinema: 'Cinematheque', convention: 'Convention Center', library: 'Library', museum: 'Art Museum', observatory: 'Observatory', arena: 'Mega Arena', wellness: 'Wellness Center', port: 'Ferry Terminal' };
/** 정류장에서 내려 걷기 가까운 건물. 가까운 차례다. */
const NEAR: Picto[][] = [['cinema', 'library', 'museum', 'convention', 'observatory'], ['wellness', 'arena', 'port']];
interface Sign { name: string; en: string; icon: Picto; sub: string; note: string; m: Matrix4; way?: string; near?: Picto[] }
const PAIR = LANES.up - LANES.down;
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

/** 바닥 돌 한 장의 너비와 길이(m). 무늬 그림 한 장에 가로 셋, 세로 둘이 들어 있다. */
const STONE = [0.8, 1.2];
/** 너비가 2w인 길을 돌로 덮되 free가 0보다 큰 곳만 남긴다. 보도에 비스듬히 닿아도 길의 양쪽 모서리가 보도의 가장자리까지 꽉 찬다.
 *  줄눈은 길을 따라간다. 너비와 마디마다 돌이 온장으로 떨어지게 크기를 조금 맞추어, 꺾이는 곳에서는 양쪽 줄눈이 액자 모서리처럼 만난다. */
function clipped(line: Line, w: number, free: (x: number, z: number) => number, closed = false): BufferGeometry {
  const L = offset(line, w, closed), R = offset(line, -w, closed), pos: number[] = [], uv: number[] = [], n = line.length, wide = (w * 2) / Math.round((w * 2) / STONE[0]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, [x0, z0] = line[i], l = Math.hypot(line[j][0] - x0, line[j][1] - z0), ux = (line[j][0] - x0) / l, uz = (line[j][1] - z0) / l, long = l / Math.max(1, Math.round(l / STONE[1]));
    const put1 = (q: number[][]) => { for (let k = 1; k + 1 < q.length; k++) for (const [x, z] of [q[0], q[k], q[k + 1]]) { pos.push(x, 0, z); uv.push((w - (x - x0) * uz + (z - z0) * ux) / wide / 3, ((x - x0) * ux + (z - z0) * uz) / long / 2); } };
    const at2 = (t: number, o: number) => { const e = (k: number) => [0, 1].map((a) => L[k][a] + (R[k][a] - L[k][a]) * o), a = e(i), b = e(j); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const m = Math.max(1, Math.round(l / 4)), far = w + 6;
    for (let c = 0; c < m; c++) {
      const near = [c / m, (c + 1) / m].map((t) => free(...(at2(t, 0.5) as [number, number])));
      if (Math.min(...near) > far) { put1([at2(c / m, 0), at2(c / m, 1), at2((c + 1) / m, 1), at2((c + 1) / m, 0)]); continue; }
      if (Math.max(...near) < -far) continue;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 6; b++) {
        const q = [[a, b], [a, b + 1], [a + 1, b + 1], [a + 1, b]].map(([t, o]) => at2((c + t / 4) / m, o / 6)), f = q.map(([x, z]) => free(x, z)), out: number[][] = [];
        q.forEach((p, k) => { const e = (k + 1) % 4; if (f[k] > 0) out.push(p); if (f[k] > 0 !== f[e] > 0) { const t = f[k] / (f[k] - f[e]); out.push([0, 1].map((v) => p[v] + (q[e][v] - p[v]) * t)); } });
        put1(out);
      }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); return g;
}
/** 넓은 포장의 줄눈을 (x, z)에서 시작해 (ux, uz) 쪽으로 놓는다. */
function grained(g: BufferGeometry, [x, z, ux, uz]: number[]): BufferGeometry {
  const f = plain(g), p = f.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) - x, b = p.getZ(i) - z; uv[i * 2] = (a * uz - b * ux) / STONE[0] / 3; uv[i * 2 + 1] = (a * ux + b * uz) / STONE[1] / 2; }
  f.setAttribute('uv', new BufferAttribute(uv, 2)); return f;
}

let seed = 20;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const at = (x: number, y: number, z: number, turn = 0, s = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(s, s, s));

export class Island {
  readonly group = new Group();
  readonly sky = new Mesh(new SphereGeometry(5000, 32, 20), skyMaterial());
  private trams: Tram[] = [];
  private shuttle: Shuttle | null = null;
  private iron: { meshes: InstancedMesh[]; parts: Part[]; all: { x: number; z: number; m: Matrix4 }[] }[] = [];
  private ironAt = new Vector3(1e6, 0, 0);
  private green!: Green;

  build(town: Record<string, Part[]>, props: Record<string, Part[]>, tram: Record<string, Part[]>, bridge: Record<string, Part[]>) {
    this.sky.frustumCulled = false; this.sky.renderOrder = 1; // 건물과 나무에 가린 자리는 칠하지 않게 맨 나중에 그린다
    this.group.add(this.sky);
    this.buildGround();
    this.buildFar(props);
    const look = (m: string) => outside(m) as Material;
    for (const b of buildings) {
      if (b.id === 'cinema') continue;
      const g = new Group(); g.position.set(b.at[0], 0, b.at[1]); g.rotation.y = ((b.turn ?? 0) * Math.PI) / 180; g.updateMatrix(); g.updateMatrixWorld(true);
      put(g, town[b.id], look, true); this.group.add(g);
    }
    this.buildProps(props);
    put(this.group, bridge.bridge.filter((p) => plan.tactile.shown || p.mat !== 'tactile'), look, true);
    const sign = this.board([['2dion Island', 240, 46]], '#ffb347', 480, 64), infos = halts.map((h) => this.board([['다음', 120, 60], [h.name, 440, 80], [h.en, 975, 54]], '#8fdcff', 1280, 144)), dark = new Mesh(new PlaneGeometry(3.7, 8.1).rotateX(-Math.PI / 2).translate(0, 0.02, 0), shadeMaterial());
    for (const t of tracks) {
      const set = new Tram(t), info = infos[t === up ? 0 : 1];
      CARS.forEach(({ part, long }, i) => {
        const g = new Group(), body = new Group();
        if (i > 2) body.rotation.y = Math.PI;
        // 앞에는 흰 등, 뒤에는 붉은 등만 켠다. 얼굴 양쪽의 빛 줄도 뒤에서는 붉다.
        put(body, tram[part], (m) => (m === 'tramsign' ? sign : m === 'traminfo' ? info : m === (i ? 'headlamp' : 'taillamp') ? outside('tramblack') : outside(i && m === 'tramsig' ? 'taillamp' : m)) as Material);
        const under = dark.clone(); under.scale.z = long / 7.3; under.renderOrder = 0.04;
        g.add(body, under); set.group.add(g); set.cars.push(g);
      });
      set.idle(0); this.trams.push(set); this.group.add(set.group);
    }
  }

  private lay(geos: BufferGeometry[], mat: string, layer: number) {
    const m = new Mesh(world(mergeGeometries(geos.map(plain)), mat), outside(mat, layer));
    m.receiveShadow = true; m.renderOrder = layer * 0.01;
    this.group.add(m);
  }

  /** 줄눈의 방향을 정해 둔 돌 포장. 겹치는 곳에서는 layer가 높은 쪽만 보인다. */
  private pave(geos: BufferGeometry[], layer: number) {
    const m = new Mesh(mergeGeometries(geos), outside('paving', layer)); m.receiveShadow = true; m.renderOrder = layer * 0.01; this.group.add(m);
  }

  /** 트램의 글자 화면: 앞머리의 행선지와 안의 안내 화면. words는 [글, 가운데 자리, 크기, 높이] */
  private board(words: [string, number, number, number?][], ink: string, w: number, h: number) {
    const el = document.createElement('canvas'); el.width = w; el.height = h;
    const c = el.getContext('2d')!; c.fillStyle = '#07080a'; c.fillRect(0, 0, w, h);
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [t, x, size, y = 0.54] of words) { c.font = `700 ${size}px ${FONT}`; c.fillText(t, x, h * y); }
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
    if (!pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('lane', new BufferAttribute(new Float32Array(lane), 2));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(wrap), 2)); g.computeVertexNormals();
    const m = new Mesh(g, mat); m.receiveShadow = true; m.renderOrder = layer * 0.01; this.group.add(m); return m;
  }

  /** 두 선로 사이를 돌로 덮는 구간: 정류장 둘과 보도교 건널목 */
  private stopZones = [...haltZones, [crossing.track - 3.6, crossing.track + 3.6]].map(([a, b]) => pick(down.line, a, b, 6));
  /** 땅의 지도. R은 풀이 돋는 자리, G는 풀밭이 있는 자리(차도와 낮춘 보도는 뚫는다). */
  private mask(box: number[], foot: Line) {
    const k = 1.55, el = document.createElement('canvas'); el.width = box[2] * k; el.height = box[3] * k;
    const c = el.getContext('2d')!; c.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k); c.lineJoin = 'round';
    const trace = (l: Line, closed = false) => { c.beginPath(); l.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); if (closed) c.closePath(); };
    const strip = (l: Line, w: number, closed = false) => { trace(l, closed); c.lineWidth = w; c.stroke(); };
    const ink = (v: string) => { c.fillStyle = c.strokeStyle = v; };
    ink('#0f0'); c.fillRect(box[0], box[1], box[2], box[3]); ink('#ff0'); trace(outline, true); c.fill();
    ink('#0f0');
    strip(outline, 3.5, true); for (const t of tracks) for (const e of [1, -1]) strip(offset(t.line, e * RAIL.at), RAIL.band * 2); for (const z of this.stopZones) strip(offset(z, PAIR / 2), PAIR + RAIL.wide * 2 + 0.4); strip(inset(9), 6.5, true); for (const [p, w] of paths) strip(p, w + 0.5);
    for (const s of [...slabs, foot]) { trace(s, true); c.fill(); strip(s, 0.5, true); }
    const rect = (a: number, b: number, d: number, e: number) => c.fillRect(a - 0.3, b - 0.3, d - a + 0.6, e - b + 0.6);
    for (const b of buildings) if (b.id !== 'cinema') rect(b.at[0] - b.half[0] - 9, b.at[1] - b.half[1] - 9, b.at[0] + b.half[0] + 9, b.at[1] + b.half[1] + 9);
    // 보도, 차도, 가로수 띠
    for (const { line, closed } of kerbs) strip(offset(line, -2.75, closed), 2.7, closed);
    ink('#000'); strip(road, 2 * (ROAD.half + 0.8)); strip(loop, 2 * (ROAD.inner + 0.8));
    for (const [tip, arc] of corners) { trace([tip, ...arc], true); c.fill(); strip([tip, ...arc], 0.8, true); }
    ink('#f00'); for (const { line, closed } of kerbs) strip(offset(line, -0.85, closed), 0.8, closed);
    ink('#000'); for (const q of crossings) for (const [x, z] of q.ends) { c.beginPath(); c.arc(x, z, q.half + 2.2, 0, 7); c.fill(); }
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
    // 간선도로와 섬 안쪽 도로. 차선은 재질이 그리고, 빗물받이와 맨홀은 재질이 뚫은 자리에 모형을 끼운다.
    const H = ROAD.half, I = ROAD.inner, line = cut(road, 8), on = (k: string) => crossings.filter((c) => c.on === k).map((c) => [c.s, c.half]), main = on('road'), local = on('loop'), J = junctions;
    const iron = [irons('road'), irons('loop')];
    const byCross = main.flatMap(([c, h]) => [[c - h - 3, -1], [c + h + 3, 1]]).filter(([c]) => !J.some((j) => Math.abs(c - j) < 10));
    this.sweep(line, () => [H, 0, -H].map((o) => [o, roadY(o)]), roadMaterial({
      half: H, main: true, crossings: main, gaps: [...main.map(([c, h]) => [c - h - 3, c + h + 3]), ...J.map((j) => [j - 12, j + 12])],
      stops: [...byCross, [J[0] - 12, -1], [J[1] + 12, 1]], arms: J.map((j) => [j - I - ROAD.turn, j + I + ROAD.turn]), pockets: pockets.map((p) => [p.from, p.to]), ...iron[0],
    }) as Material);
    this.sweep(pick(loop, H, loopLength - H, 3), (q) => [I, 0, -I].map((o) => [o, loopY(o, q)]), roadMaterial({
      half: I, main: false, crossings: local, gaps: [[0, 26.5], [loopLength - 26.5, 1e6], ...local.slice(2).map(([c, h]) => [c - h - 2.5, c + h + 2.5])],
      stops: [[26.5, 1], [loopLength - 26.5, -1], ...local.slice(2).flatMap(([c, h]) => [[c - h - 2.5, -1], [c + h + 2.5, 1]])], arms: [], pockets: [], ...iron[1],
    }) as Material, { from: H });
    { // 교차로 모퉁이의 아스팔트
      const p: number[] = [];
      for (const [tip, arc] of corners) for (let i = 0; i + 1 < arc.length; i++) { const a = arc[i], b = arc[i + 1], up = (a[1] - tip[1]) * (b[0] - tip[0]) - (a[0] - tip[0]) * (b[1] - tip[1]) > 0; for (const q of up ? [tip, a, b] : [tip, b, a]) p.push(q[0], -ROAD.kerb, q[1]); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('lane', new BufferAttribute(new Float32Array((p.length / 3) * 2), 2)); g.computeVertexNormals();
      const m = new Mesh(g, roadMaterial(null)); m.receiveShadow = true; this.group.add(m);
    }
    // 연석, 가로수 띠, 보도. 건널목 앞에서는 띠를 돌로 덮고 연석을 낮춘다.
    const V = ROAD.verge, W = ROAD.walk, low = (x: number, z: number) => crossings.some((c) => c.ends.some(([a, b]) => Math.hypot(x - a, z - b) < c.half + 2.6));
    const stone = outside('granite', 1) as Material, slab = outside('paving', 1) as Material;
    for (const { line: k, closed } of kerbs) {
      const l = cut(k, 1, closed).filter(([x, z], i, all) => i === all.length - 1 || i % 6 === 0 || low(x, z) || nearest(x, z, k, closed).d > 0.01 || k.some(([a, b]) => Math.hypot(a - x, b - z) < 0.02));
      const dip = (x: number, z: number) => dipAt(x, z), side = (d: number[], x: number, z: number, up = 0) => { const t = dip(x, z); return d.map((v) => [-v, walkY(v, t) + up]); };
      this.sweep(l, (_s, x, z) => { const y = walkY(0, dip(x, z)); return [[0, -0.17], [-0.012, y - 0.022], [-0.035, y], [-0.2, y]]; }, stone, { size: 0.8, closed });
      this.sweep(l, (_s, x, z) => side([0.2, V], x, z), turf, { closed, keep: (x, z) => !low(x, z) });
      this.sweep(l, (_s, x, z) => side([0.2, V], x, z), slab, { closed, keep: low, size: 1.6 });
      this.sweep(l, (_s, x, z) => side([V, 2.4, W], x, z), slab, { closed, size: 1.6 });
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
    // 트램 선로도 같은 다리로 건너간다. 동쪽 가장자리를 선로 너머까지 넓혔다.
    const off = (x: number, z: number) => !inPolygon(x, z, inset(6)), B = ROAD.half + W, E = LANES.up + RAIL.wide + 1.2;
    const curb = (o: number) => runs(offset(road, o), off).flatMap((l) => [ribbon(l, 0, 0, 1, -1.6), ribbon(l, -0.3, -0.3, -1.6, 1), ribbon(l, 0, -0.3, 1, 1)]);
    this.lay([...curb(E), ...curb(-B + 0.3)], 'concrete', 0);
    this.lay(runs(offset(road, (E + B) / 2), off).map((l) => ribbon(l, (E - B) / 2, (B - E) / 2)), 'concrete', 1);

    // 잔디 선로: 홈이 있는 레일을 콘크리트 띠에 묻고 그 사이는 풀밭이다. 정류장과 건널목에서는 돌로 덮는다.
    for (const z of this.stopZones) this.sweep(z, () => [[PAIR + RAIL.wide, 0], [-RAIL.wide, 0]], slab, { size: 2.4 });
    // 레일은 길을 건너는 자리에서도 돌(3) 위에 보이고, 돌바닥에서는 콘크리트 띠 없이 레일과 고무만 남아 돌이 그 옆까지 닿는다.
    const RAILS = 3.5, rail = railMaterial(RAILS) as Material;
    for (const t of tracks) {
      const end = along(t.line, t.line.at(-1)![0], t.line.at(-1)![1]).s, paved = this.stopZones.map((z) => [z[0], z.at(-1)!].map(([x, y]) => along(t.line, x, y).s)).sort((a, b) => a[0] - b[0]);
      const spans = [...paved.map(([a, b]) => [a, b, 0.13]), ...[0, ...paved.map(([, b]) => b)].map((a, i) => [a, paved[i]?.[0] ?? end, RAIL.band])];
      for (const [a, b, w] of spans) for (const e of [1, -1]) this.sweep(pick(t.line, a, b, 1e9), () => [[e * RAIL.at + w, 0], [e * RAIL.at - w, 0]], rail, { from: a, layer: RAILS });
    }
    // 선로를 건너는 자리는 걷는 길보다 짙은 돌로 깔아 어디부터 트램이 지나는지 보이게 하고, 양 끝은 선로에 직각인 밝은 화강석 띠로 맺는다. 높이는 모두 같다.
    for (const [c, h] of [[crossing.track, 3.6], ...haltCrossings.map((q) => [q.track, 2.4])]) for (const [a, b, name, layer] of [[c - h, c + h, 'trackstone', 3.2], [c - h, c - h + 0.32, 'granite', 3.3], [c + h - 0.32, c + h, 'granite', 3.3]] as const)
      this.sweep(pick(down.line, a, b, 6), () => [[PAIR + RAIL.wide, 0], [-RAIL.wide, 0]], outside(name, layer) as Material, { from: a, layer, size: name === 'granite' ? 0.8 : 1.2 });
    if (plan.tactile.shown) for (const [mat, layer] of [['tactedge', 5.5], ['tactx', 6], ['tactile', 7]] as const) {
      const { pos, uv } = tactileMesh(mat), g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.computeVertexNormals();
      const m = new Mesh(g, outside(mat, layer) as Material); m.receiveShadow = true; m.renderOrder = layer * 0.01; this.group.add(m);
    }

    const aprons = buildings.filter((b) => b.id !== 'cinema').map((b) => {
      const [x, z] = b.at, [w, d] = [b.half[0] + 9, b.half[1] + 9];
      return flat([[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]]);
    });
    const walk = inset(9), free = (x: number, z: number) => Math.min(nearest(x, z, road).d - H, nearest(x, z, loop).d - I) - W + 0.4;
    // 바닥 돌의 줄눈은 걷는 쪽을 따라간다. 정류장과 선로 건널목은 선로를, 쉴 자리는 의자를, 건물 앞과 광장은 남북을 따른다.
    const grain = (s: Line): number[] => {
      const [x, z] = [0, 1].map((k) => s.reduce((a, p) => a + p[k], 0) / s.length);
      if (s === BRIDGEHEAD) { const l = paths.find(([p]) => inPolygon(p.at(-1)![0], p.at(-1)![1], s))![0], [a, b] = l.slice(-2), d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [...b, (b[0] - a[0]) / d, (b[1] - a[1]) / d]; }
      const h = halts.findIndex((q) => Math.hypot(x - q.east.x, z - q.east.z) < 45), from = h >= 0 ? haltZones[h][0] : toTrack(x, z) < 8 ? crossing.track - 3.6 : null;
      if (from === null) return [0, 0, 0, 1];
      const p = spot(down.line, from, PAIR + RAIL.wide); return [p.x, p.z, p.ux, p.uz];
    };
    this.pave([...slabs.filter((s) => !restPads.includes(s)).map((s) => grained(flat(s), grain(s))), ...aprons.map((g) => grained(g, [0, 0, 0, 1]))], 3);
    this.pave(restPads.map((s, i) => grained(flat(s), [rests[i].x, rests[i].z, Math.sin(rests[i].yaw), Math.cos(rests[i].yaw)])), 1.85);
    // 만나는 두 길은 앞에 적힌 큰길의 돌이 끊기지 않고, 다른 길이 그 가장자리에 닿는다.
    const levels: number[] = [];
    paths.forEach(([p, w], i) => { const on = cut(p, 2), busy = paths.slice(0, i).flatMap(([q, v], j) => (on.some(([x, z]) => nearest(x, z, q).d < (w + v) / 2) ? [levels[j]] : [])); let k = 0; while (busy.includes(k)) k++; levels.push(k); });
    for (const k of new Set(levels)) this.pave(paths.filter((_, i) => levels[i] === k).map(([p, w]) => clipped(p, w / 2, free)), 2.7 - k * 0.25);
    this.pave([clipped(walk, 3, free, true)], 1.6);

    { // 둘레길의 물가 쪽 반은 달리는 길이다. 간선도로 앞에서는 육교가 이어받는다.
      const laps = cut(walk, 1, true), step = laps.length, dash = (l: Line, a: number, b: number, y = 0) => ribbon(l, -inward * (inward > 0 ? a : b), -inward * (inward > 0 ? b : a), y, y), parts: Line[] = [];
      let run = 0, now: Line = []; const total = laps.reduce((s, p, i) => s + Math.hypot(laps[(i + 1) % step][0] - p[0], laps[(i + 1) % step][1] - p[1]), 0);
      const first = passes[0][2]; let start = 0; for (let q = 0; start < step && q < first; start++) q += Math.hypot(laps[(start + 1) % step][0] - laps[start][0], laps[(start + 1) % step][1] - laps[start][1]);
      run = first;
      for (let i = 0; i <= step; i++) { const p = laps[(start + i) % step], q = laps[(start + i + 1) % step], s = run % total; if (passes.some(([a, , b]) => s > a + 0.2 && s < b - 0.2)) { if (now.length > 1) parts.push(now); now = []; } else now.push(p); run += Math.hypot(q[0] - p[0], q[1] - p[1]); }
      if (now.length > 1) parts.push(now);
      const thin = parts.map((l) => l.filter((p, i) => i % 6 === 0 || i === l.length - 1 || walk.some(([x, z]) => Math.hypot(p[0] - x, p[1] - z) < 0.01)));
      this.lay(thin.map((l) => dash(l, 0, 2.08)), 'runtrack', 4); this.lay(thin.flatMap((l) => [dash(l, 0.04, 0.11), dash(l, 1.97, 2.04), dash(l, 1.015, 1.065)]), 'white', 5);
    }
    const hoop = (r: number) => Array.from({ length: 72 }, (_, i) => [square.x + r * Math.cos((i / 36) * Math.PI), square.z + r * Math.sin((i / 36) * Math.PI)]);
    this.lay([[4.2, 0.5], [13, 0.35], [21.9, 0.35], [29.7, 0.6]].map(([r, w]) => ribbon(hoop(r), w / 2, -w / 2, 0, 0, true)).concat(Array.from({ length: 16 }, (_, i) => { const a = (i / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a); return ribbon([[square.x + c * 4.4, square.z + s * 4.4], [square.x + c * 29.4, square.z + s * 29.4]], 0.12, -0.12); })), 'darkstone', 4); // 광장 바닥의 둥근 돌 띠와 살

    // 물가: 낮은 방수벽과 비탈
    const side = nearest(inset(3)[0][0], inset(3)[0][1], offset(outline, 3, true), true).d < 0.1 ? 1 : -1; // 안쪽이 왼쪽이면 1
    const edge = cut(outline, 1, true).filter(([x, z], i) => i % 6 === 0 || atGate(x, z, 8) || outline.some(([a, b]) => Math.hypot(a - x, b - z) < 0.01)), pieces: Line[] = [];
    let cur: Line = [];
    for (const p of [...edge, edge[0]]) {
      if (nearest(p[0], p[1], road).d < 13.4 || toTrack(p[0], p[1]) < 3.1 || atGate(p[0], p[1], 0.3)) { if (cur.length > 1) pieces.push(cur); cur = []; } else cur.push(p);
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
    const { step, half, x: x0, y } = site.hills, n = (2 * half) / step + 1, pos = new Float32Array(n * n * 3), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos.set([x0 - half + i * step, y[k], -half + j * step], k * 3);
      if (i + 1 < n && j + 1 < n && Math.max(y[k], y[k + 1], y[k + n], y[k + n + 1]) > -12) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const hill = hillMaterial();
    this.group.add(new Mesh(g, hill));
    for (const l of site.land) this.group.add(new Mesh(flat(l as Line, [], -2.4), hill));
    this.group.add(dotseom());
    this.buildQuay();

    // 육지의 건물: 실제 윤곽을 세운 것과 길가의 이름 없는 집
    const p: number[] = [], nor: number[] = [], tint: number[] = [];
    const walls = [[0.86, 0.84, 0.79], [0.8, 0.78, 0.74], [0.9, 0.89, 0.87], [0.72, 0.62, 0.52], [0.78, 0.8, 0.8], [0.62, 0.42, 0.34]];
    const roofs = [[0.36, 0.55, 0.46], [0.45, 0.45, 0.44], [0.6, 0.36, 0.28], [0.36, 0.44, 0.55]]; // 옥상의 초록 방수칠이 흔하다
    /** 그려진 산의 높이 */
    const hillY = (x: number, z: number) => {
      const u = (x - x0 + half) / step, v = (z + half) / step, i = Math.floor(u), j = Math.floor(v), k = j * n + i, a = u - i, b = v - j;
      if (i < 0 || j < 0 || i + 1 >= n || j + 1 >= n) return 0;
      return a + b <= 1 ? y[k] + (y[k + 1] - y[k]) * a + (y[k + n] - y[k]) * b : y[k + n + 1] + (y[k + n] - y[k + n + 1]) * (1 - a) + (y[k + 1] - y[k + n + 1]) * (1 - b);
    };
    /** 산비탈의 아파트 둘레를 밝은 마당으로 닦는다. 숲 위에 벽만 서 있으면 멀리서 공중에 뜬 것처럼 보인다. */
    const yard = (pts: Line) => {
      const S = 10, R = 20, xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]), c = [0.62, 0.6, 0.53], up = (x: number, z: number) => [x, hillY(x, z) + 2.5, z];
      for (let x = Math.floor((Math.min(...xs) - R) / S) * S; x < Math.max(...xs) + R; x += S) for (let z = Math.floor((Math.min(...zs) - R) / S) * S; z < Math.max(...zs) + R; z += S) {
        const key = `${x},${z}`; if (yards.has(key) || (!inPolygon(x + S / 2, z + S / 2, pts) && nearest(x + S / 2, z + S / 2, pts, true).d > R * (0.6 + 0.4 * Math.sin(x * 0.9 + z * 0.7)))) continue;
        yards.add(key);
        for (const q of [up(x, z), up(x, z + S), up(x + S, z), up(x + S, z), up(x, z + S), up(x + S, z + S)]) { p.push(...q); nor.push(0, 1, 0); tint.push(...c); }
      }
    };
    const yards = new Set<string>();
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
    for (const [base, h, ...q] of site.town) { const l: Line = []; for (let i = 0; i < q.length; i += 2) l.push([q[i], q[i + 1]]); block(l, base, h, h < 20); if (base > 18 && h > 20) yard(l); }
    for (const [x, z, deg, w, d, h, base] of site.homes) {
      if (Math.min(toTrack(x, z), nearest(x, z, road).d - ROAD.half) < Math.hypot(w, d) / 2 + 2.5) continue; // 섬으로 들어오는 길과 선로 위에는 집이 없다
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

  /** 보도교가 닿는 육지: 물가의 비탈과 갓돌, 돌로 포장한 광장과 둥근 잔디밭 */
  private buildQuay() {
    const shore = cut((site.land[0] as Line).filter(([x, z]) => Math.hypot(x + 425, z - 104) < 520), 8), Y = SHORE, out = nearest(-420, 104, offset(shore, 3)).d < nearest(-420, 104, shore).d ? 1 : -1;
    const band = (a: number, b: number, ya: number, yb: number) => (out > 0 ? ribbon(shore, b, a, yb, ya) : ribbon(shore, -a, -b, ya, yb));
    this.lay([band(0, 5, Y, -5.4)], 'concrete', 0);
    this.lay([band(-0.7, 0.05, Y + 0.02, Y + 0.02)], 'limestone', 2);
    const ring = (r: number) => Array.from({ length: 48 }, (_, i) => { const a = (i / 24) * Math.PI; return [park.x + r * Math.cos(a), park.z + r * Math.sin(a)]; });
    // 광장은 걷는 곳보다 조금 넓게 깔고, 물가의 갓돌까지 잇는다.
    const wide = [[-425.6, 104], [-493, 158.6], [-518, 142], [-524, 92], [-518, 26], [-496.5, 9.8]];
    this.lay([flat(wide, [ring(park.r)], Y)], 'paving', 1);
    this.lay([ribbon(ring(park.r + 0.2), 0.25, -0.25, Y + 0.012, Y + 0.012, true)], 'granite', 2);
    const lawn = new Mesh(flat(ring(park.r), [], Y + 0.01), grassMaterial() as Material); lawn.receiveShadow = true; this.group.add(lawn);
  }

  private buildProps(props: Record<string, Part[]>) {
    const look = (m: string) => outside(m) as Material;
    const busy = (x: number, z: number, pad: number) => !inPolygon(x, z, outline) || nearest(x, z, outline, true).d < 13 || nearest(x, z, road).d < 14.6 || nearest(x, z, loop).d < 9.2 || toTrack(x, z) < 5.5 || atGate(x, z, 2 + pad) || atPass(x, z, 2.4 + pad) || inPolygon(x, z, BRIDGEHEAD)
      || inPolygon(x, z, plaza) || Math.hypot(x - square.x, z - square.z) < square.r + 2 + pad || halts.some((h) => Math.hypot(x - h.east.x, z - h.east.z) < 32 && toTrack(x, z) < 11 + pad) || paths.some(([p, w]) => nearest(x, z, p).d < w / 2 + pad) || buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 8 + pad && Math.abs(z - b.at[1]) < b.half[1] + 8 + pad);
    const plants: Plant[] = [], spots: number[][] = [];
    const paved = [...slabs, ...buildings.map((b) => { const [w, d] = [b.half[0] + 9, b.half[1] + 9]; return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [b.at[0] + x, b.at[1] + z]); })];
    // 나무는 흙에만 심는다. 돌바닥 위의 자리는 버린다.
    // 광장에서 마창대교까지의 시야에는 나무를 심지 않는다.
    const add = (x: number, z: number, kind: Kind, size: number) => !inSight(x, z, 5) && !paved.some((p) => inPolygon(x, z, p)) && plants.push({ kind, x, z, turn: rnd() * 6.28, size });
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
      const cx = -340 + rnd() * 720, cz = -520 + rnd() * 1240, pine = rnd() < 0.5;
      for (let i = 0; i < 12; i++) plant(cx + (rnd() - 0.5) * 34, cz + (rnd() - 0.5) * 34, pine ? PINE : BROAD, 3, pine ? 3.4 : 5.5);
    }
    { // 보도교 건너 물가 광장: 잔디밭의 느티나무와, 걷는 곳의 끝을 두르는 나무
      for (const [a, r, k, q] of [[0.6, 9, 'zelkova', 1.0], [2.6, 10, 'zelkova', 1.15], [4.4, 9, 'ash', 0.95], [5.4, 13, 'shrub', 1]] as [number, number, Kind, number][]) add(park.x + r * Math.cos(a), park.z + r * Math.sin(a), k, q);
      for (const [x, z] of cut([[-498, 164], [-523, 146], [-529, 92], [-523, 24]], 6)) { add(x - 1 + rnd(), z + rnd(), rnd() < 0.5 ? 'zelkova' : 'pine', 0.8 + rnd() * 0.35); add(x + 1.5, z + 3, 'shrub', 0.8 + rnd() * 0.4); }
      for (let i = 0; i < 70; i++) { const x = -535 - rnd() * 90, z = -10 + rnd() * 190; if (inPolygon(x, z, site.land[0] as Line)) add(x, z, rnd() < 0.5 ? 'pine2' : 'zelkova', 0.8 + rnd() * 0.5); }
    }
    this.kerbside(9, (x, z, _u, _v, i) => { if (i % 3) add(x, z, 'ash', 0.72 + rnd() * 0.14); });
    for (const [a, b] of medians) for (let s = a + 3; s < b - 3; s += 3.2) { const e = medianAt(s); if (e && e[1] - e[0] > 2.6) { const p = spot(road, s, (rnd() - 0.5) * 0.5); if (inPolygon(p.x, p.z, inset(6))) add(p.x, p.z, 'shrub', 0.42 + rnd() * 0.12); } }
    this.green = new Green(plants.filter((p) => p.kind === 'shrub' || !seesIsle(p.x, p.z))); this.group.add(this.green.group);

    this.signals(props, look);

    for (const h of halts) for (const [parts, q] of [[props.stop, h.east], [props.side, h.west]] as const) put(this.group, parts.map((p) => ({ ...p, at: at(q.x, 0, q.z, q.yaw).multiply(p.at) })), look, true);
    for (const k of ['A', 'B'] as const) scatter(this.group, props[`rest${k}`], rests.filter((r) => r.kind === k).map((r) => at(r.x, 0, r.z, r.yaw)), look, true);
    const set = (p: { x: number; y: number; z: number; side: number[]; on: number[] }) => { const X = new Vector3(...p.side).normalize(), Z = new Vector3(...p.on), Y = Z.clone().cross(X); if (Y.y < 0) { Y.negate(); Z.negate(); } return new Matrix4().makeBasis(X, Y, Z).setPosition(p.x, p.y, p.z); };
    const iron = [irons('road'), irons('loop')];
    if (level !== 'low') for (const [parts, all] of [[props.inlet, iron.flatMap((i) => i.inlets)], [props.manhole, iron.flatMap((i) => i.lids)]] as const) this.iron.push({ meshes: scatter(this.group, parts, all.map(set), look), parts, all: all.map((p) => ({ x: p.x, z: p.z, m: set(p) })) });
    if (PROPOSAL && PROPOSAL !== 'old') this.raiseSigns(); else this.buildSigns(props.sign);
  }
  /** 가로수 띠를 따라 step마다 한 자리씩 */
  private kerbside(step: number, each: (x: number, z: number, ux: number, uz: number, i: number) => void) {
    const land = inset(8);
    for (const { line, closed } of kerbs) {
      const l = offset(line, -0.85, closed), n = Math.floor(l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0) / step);
      for (let i = 1; i < n; i++) {
        const p = spot(l, i * step);
        if (inPolygon(p.x, p.z, land) && toTrack(p.x, p.z) > 4 && !atPass(p.x, p.z, 3.5) && !crossings.some((c) => c.ends.some(([a, b]) => Math.hypot(p.x - a, p.z - b) < c.half + 5)) && !corners.some(([t]) => Math.hypot(p.x - t[0], p.z - t[1]) < 13)) each(p.x, p.z, p.ux, p.uz, i);
      }
    }
  }
  /** 신호등. 멈춘 차가 올려다보도록 교차로와 건널목을 지난 자리에 선다. */
  private signals(props: Record<string, Part[]>, look: (m: string) => Material) {
    const E = ROAD.half + 0.85, main: Matrix4[] = [], small: Matrix4[] = [], [n, s] = junctions;
    // [자리, 쪽]: 서쪽은 남으로, 동쪽은 북으로 간다.
    for (const [q, e] of [...[crossing, ...haltCrossings].flatMap((c) => [[c.road + 4.5, -1], [c.road - 4.5, 1]]), [n + 11, -1], [n - 12, 1], [s + 12, -1], [s - 11, 1]]) { const p = spot(road, q, e * E); main.push(at(p.x, 0, p.z, Math.atan2(-p.ux, -p.uz) + (e > 0 ? Math.PI : 0))); }
    for (const q of crossings.filter((k) => k.on === 'road')) for (const e of [1, -1]) { const p = spot(road, q.s + (q.half + 0.7) * e, e * (E + 0.2)); small.push(at(p.x, 0, p.z, Math.atan2(p.uz * e, -p.ux * e))); }
    scatter(this.group, props.signal, main, look, true); scatter(this.group, props.pedestrian, small, look, true);
  }

  /** 기준에 맞춘 표지. 크기는 셋뿐이고, 자리는 아래의 규칙 셋으로만 정한다. */
  private raiseSigns() {
    const AWAY = 0.5, T = 0.1, side = CELL / 2; // 걷는 폭에서 비켜 서는 거리, 두께, 한 칸의 반
    type Raised = { size: Size; name: string; en: string; icon: Picto; sub: string; note: string; m: Matrix4; to?: Picto[] };
    const all: Raised[] = [
      // 1. 건물: 벽에서 7 m 앞, 문의 가운데에서 오른쪽으로 5.6 m(여덟 칸). 벽과 나란하다.
      ...buildings.filter((b) => b.id !== 'cinema').map((b) => ({ size: 'door' as Size, name: b.name, en: EN[b.id], icon: b.id as Picto, sub: b.topic, note: b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요', m: this.doorSpot(b) })),
      // 2. 갈림길: 승강장 끝과 광장 바닥의 고리 위
      ...halts.flatMap((h, i) => [
        { size: 'way' as Size, name: h.name, en: h.en, icon: 'tram' as Picto, sub: '북쪽으로 가는 트램', note: '', to: NEAR[i], m: this.haltSign(h.east, 1.0, -9.6 * h.end) },
        { size: 'way' as Size, name: h.name, en: h.en, icon: 'tram' as Picto, sub: '남쪽으로 가는 트램', note: '', to: NEAR[i], m: this.haltSign(h.west, 1.0, 9.6 * h.end) }]),
      { size: 'way', name: '중앙광장', en: 'Central Plaza', icon: 'square', sub: '가고 싶은 곳을 고르세요', note: '', to: buildings.map((b) => b.id as Picto), m: at(square.x - 21.9 * Math.SQRT1_2, 0, square.z - 21.9 * Math.SQRT1_2, Math.PI / 4) },
      // 3. 길가: 걷는 폭의 끝에서 50 cm 밖
      ...shuttleStops.map((s, i) => { const e = i ? -1 : 1, p = spot(loop, s + (i === 2 ? -5 : 5), e * (ROAD.inner + ROAD.walk + AWAY + T / 2)); return { size: 'small' as Size, name: '무인 셔틀', en: 'Driverless Shuttle', icon: 'shuttle' as Picto, sub: '두 정류장과 여객 터미널', note: '', m: at(p.x, 0, p.z, Math.atan2(-e * p.uz, e * p.ux)) }; }),
      ...passes.map(([a, , b], i) => { const l = inset(9), s = i ? b : a, p = spot([...l, l[0]], s, 0), q = spot([...l, l[0]], s, inward * (3 + AWAY + side)); return { size: 'small' as Size, name: '둘레길', en: 'Island Loop', icon: 'walk' as Picto, sub: '한 바퀴 3.3 km, 붉은 길은 달리는 길', note: '', m: at(q.x, 0, q.z, Math.atan2(p.ux, p.uz)) }; }),
      { size: 'small', name: '보도교', en: 'Footbridge', icon: 'bridge', sub: '건너편 물가 광장까지', note: '', m: at(-249.5, 0, 136.2 - AWAY - side, Math.PI / 2) }];
    const k = level === 'low' ? 0.7 : 1.2;
    for (const a of all) {
      const [w, h] = SIZES[a.size].map((n) => n * CELL), e = a.m.elements;
      for (const [x, y, t, up] of [[w, h, T, 0.03 + h / 2], [w - 0.06, 0.03, T - 0.04, 0.015]]) { const b = new Mesh(new BoxGeometry(x, y, t).translate(0, up, 0), outside('bronze') as Material); b.applyMatrix4(a.m); b.castShadow = b.receiveShadow = true; this.group.add(b); }
      for (const back of [0, 1]) {
        const el = document.createElement('canvas'); el.width = w * PX * k; el.height = h * PX * k; const c = el.getContext('2d')!; c.textBaseline = 'top'; c.scale(k, k);
        const [nx, nz] = back ? [-e[8], -e[10]] : [e[8], e[10]];
        if (a.to) guide(c, a, a.to.map((id) => { const b = buildings.find((q) => q.id === id)!, dx = b.at[0] - e[12], dz = b.at[1] - e[14]; return { icon: id, name: b.name, en: EN[id], turn: Math.atan2(dx * nz - dz * nx, -(dx * nx + dz * nz)) }; }));
        else plate(c, a.size, a);
        if (!back) ((window as any).faces ??= []).push(el);
        const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
        const face = new Mesh(new PlaneGeometry(w, h).translate(0, 0.03 + h / 2, T / 2 + 0.003), this.lit(t)); if (back) face.rotation.y = Math.PI;
        face.updateMatrix(); face.matrix.premultiply(a.m).decompose(face.position, face.quaternion, face.scale); this.group.add(face);
      }
    }
    (window as any).signSpots = all.map((a) => [a.name, a.size, a.m.elements[12], a.m.elements[14], Math.atan2(a.m.elements[8], a.m.elements[10])]);
  }
  private doorSpot(b: (typeof buildings)[number]) {
    const y = (b.yaw * Math.PI) / 180, fx = -Math.sin(y), fz = -Math.cos(y), rx = -fz, rz = fx, r = (b.id === 'museum' ? -5.6 : 5.6) + (b.id === 'wellness' ? -17 : 0); // 미술관은 오른쪽이 물이라 왼쪽, 웰니스 센터의 문은 건물 가운데에서 동쪽으로 17 m
    const dx = b.front[0] - b.at[0], dz = b.front[1] - b.at[1], turned = Math.abs(fx) > 0.5, face = turned ? b.half[0] : b.half[1], d = Math.abs(dx * fx + dz * fz) - face - 7;
    return at(b.front[0] + fx * d + rx * r, 0, b.front[1] + fz * d + rz * r, y);
  }
  private buildSigns(sign: Part[]) {
    const all = [...buildings.filter((b) => b.id !== 'cinema').map((b) => ({ name: b.name, en: EN[b.id], icon: b.id as Picto, sub: b.topic, note: b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요', m: this.signSpot(b) })),
      ...halts.flatMap((h, i) => [
        { name: h.name, en: h.en, icon: 'tram' as Picto, sub: '북쪽으로 가는 트램', way: 'Northbound', near: NEAR[i], note: '', m: this.haltSign(h.east, 1.2, -9.6 * h.end) },
        { name: h.name, en: h.en, icon: 'tram' as Picto, sub: '남쪽으로 가는 트램', way: 'Southbound', near: NEAR[i], note: `건물은 ${h.end > 0 ? '남쪽' : '북쪽'} 끝 건널목을 건너서`, m: this.haltSign(h.west, 1.2, 9.6 * h.end) }]),
      ...shuttleStops.map((s, i) => { const e = i ? -1 : 1, p = spot(loop, s + (i === 2 ? -5 : 5), e * (ROAD.inner + ROAD.walk + 0.4)); return { name: '무인 셔틀', en: 'Driverless Shuttle', icon: 'shuttle' as Picto, sub: '두 정류장과 여객 터미널을 오가요', note: '짐이 있거나 걷기 힘든 분을 위한 셔틀이에요. 지금은 볼 수만 있어요', m: at(p.x, 0, p.z, Math.atan2(-e * p.uz, e * p.ux)) }; }),
      ...passes.map(([a, , b], i) => ({ name: '둘레길', en: 'Island Loop', icon: 'walk' as Picto, sub: '한 바퀴 3.3 km', note: '찻길은 육교로 건너요. 붉은 길은 달리는 길이에요', m: this.passSign(i ? b : a) })),
      { name: '보도교', en: 'Footbridge', icon: 'bridge' as Picto, sub: '건너편 육지의 물가 광장까지 걸어서', note: '계단 없이 휠체어로도 건널 수 있어요', m: at(-241.2, 0, 136.4, 0.9) },
      { name: '중앙광장', en: 'Central Plaza', icon: 'square' as Picto, sub: '북쪽 시네마테크, 도서관, 미술관, 전망대', note: '동쪽 컨벤션 센터, 여객 터미널. 남쪽 웰니스 센터, 메가 아레나', m: at(square.x - 9.5, 0, square.z - 11, -1.15) }];
    scatter(this.group, sign, all.map((a) => a.m), (m) => outside(m) as Material, true);
    const fine = level === 'low' ? 1 : 1.5; // 휴대폰에서는 그림 메모리를 늘리지 않는다
    for (const a of all as Sign[]) for (const back of a.near ? [0, 1] : [0]) {
      const el = document.createElement('canvas'); el.width = 512 * fine; el.height = 560 * fine;
      const c = el.getContext('2d')!; c.textBaseline = 'top'; c.scale(fine, fine);
      c.fillStyle = '#2f2b27'; c.fillRect(0, 0, 512, 560);
      c.fillStyle = '#f3ede0'; c.fillRect(40, 40, 136, 136); c.fillStyle = '#2f2b27'; picto(c, a.icon, 54, 54, 108);
      c.fillStyle = '#f3ede0'; c.font = `700 72px ${FONT}`; const big = Math.max(44, Math.min(72, (72 * 430) / c.measureText(a.name).width)); // 이름은 판의 너비에 맞춰 크게
      if (a.near) this.haltBoard(c, a, back);
      else {
      let y = write(c, a.name, 40, 196, 432, big, 1) + 2; y = write(c, a.en, 40, y, 432, 38, 1, 500) + 12;
      c.fillStyle = '#ffb27a'; write(c, a.sub, 40, y, 432, 32, 2, 500);
      c.fillStyle = '#e0d8ca'; write(c, a.note, 40, 458, 432, 28, 2, 400);
      }
      const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      const m = this.lit(t);
      const face = new Mesh(new PlaneGeometry(1.42, 1.553).translate(0, 0.92, 0.056), m);
      if (back) face.rotation.y = Math.PI;
      face.updateMatrix(); face.matrix.premultiply(a.m).decompose(face.position, face.quaternion, face.scale); this.group.add(face);
      if (!a.near) { const twin = face.clone(); twin.rotateY(Math.PI); this.group.add(twin); } // 뒤에서 와도 읽을 수 있게 양면에 쓴다
    }
    // 승강장 지붕에 매단 이름판의 양면
    for (const h of halts) {
      const el = document.createElement('canvas'); el.width = 1056; el.height = 152;
      const c = el.getContext('2d')!; c.fillStyle = '#2f2b27'; c.fillRect(0, 0, 1056, 152); c.fillStyle = '#f3ede0'; picto(c, 'tram', 24, 28, 96); c.textBaseline = 'top';
      write(c, h.name, 144, 20, 890, 72, 1); write(c, h.en, 144, 104, 890, 36, 1, 500);
      const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      const m = this.lit(t);
      for (const p of [h.east, h.west]) for (const e of [-1, 1]) { const face = new Mesh(new PlaneGeometry(2.14, 0.308), m); face.applyMatrix4(at(p.x, 0, p.z, p.yaw).multiply(at(-1.59 + e * 0.034, 2.89, 0, (e * Math.PI) / 2))); this.group.add(face); }
    }
  }
  /** 안내판의 글자. 낮에는 하늘빛을 받고 밤에는 안에서 밝힌다. */
  private lit(t: CanvasTexture) { const m = new MeshBasicNodeMaterial(); m.colorNode = texture(t).rgb.mul(mix(U.sky.mul(0.5).add(U.sunColor.mul(0.1)), color('#ffe2bd').mul(0.6), U.night.mul(0.8))); return m; }
  /** 정류장 안내판: 이름, 트램이 가는 쪽, 가까운 건물과 그 방향. 화살표는 판을 보고 선 사람에게 맞춘다. */
  private haltBoard(c: CanvasRenderingContext2D, a: Sign, back: number) {
    const PALE = '#f3ede0', e = a.m.elements, [nx, nz] = back ? [-e[8], -e[10]] : [e[8], e[10]];
    let y = 42; c.fillStyle = PALE;
    y = write(c, a.name, 196, y, 290, 54, 2, 700, 1.2);
    y = write(c, a.en, 196, y + 4, 290, 26, 1, 500);
    c.fillStyle = '#ffb27a'; write(c, a.sub, 40, 206, 300, 32, 1); c.textAlign = 'right'; write(c, a.way!, 472, 213, 160, 22, 1, 500); c.textAlign = 'left';
    c.fillStyle = '#8b8378'; c.fillRect(40, 254, 432, 2);
    y = 268;
    for (const id of a.near!) {
      const b = buildings.find((q) => q.id === id)!, dx = b.at[0] - e[12], dz = b.at[1] - e[14], ahead = -(dx * nx + dz * nz), right = dx * nz - dz * nx; // 보는 쪽은 판의 앞쪽(n)의 반대
      c.fillStyle = PALE; picto(c, id, 40, y, 38); write(c, b.name, 92, y + 3, 190, 30, 1); c.textAlign = 'right'; write(c, EN[id], 424, y + 10, 190, 20, 1, 500); c.textAlign = 'left';
      c.save(); c.translate(454, y + 19); c.rotate(Math.atan2(right, ahead)); c.beginPath(); for (const [u, v] of [[0, -17], [13, -2], [4, -2], [4, 16], [-4, 16], [-4, -2], [-13, -2]]) c.lineTo(u, v); c.fill(); c.restore();
      y += 47;
    }
    c.fillStyle = '#ffb27a'; if (a.note) write(c, a.note, 40, 514, 432, 26, 1, 500);
  }
  /** 육교가 시작하는 자리의 안쪽 가장자리. 달려오는 사람을 본다. */
  private passSign(s: number) { const l = inset(9), p = spot([...l, l[0]], s, 0), q = spot([...l, l[0]], s, inward * 4.3); return at(q.x, 0, q.z, Math.atan2(p.x - q.x, p.z - q.z)); }
  /** 승강장 위의 안내판. a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽 */
  private haltSign(p: Platform, a: number, l: number) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return at(p.x + a * c + l * s, PLAT.top, p.z - a * s + l * c, p.yaw - Math.PI / 2); }
  /** 안내판은 건물 앞에 선 사람의 오른쪽 앞에서 그 사람을 본다. */
  private signSpot(b: (typeof buildings)[number]) {
    const y = (b.yaw * Math.PI) / 180, fx = -Math.sin(y), fz = -Math.cos(y), rx = -fz, rz = fx, d = 5, r = b.id === 'museum' ? -4.6 : 4.6; // 미술관은 오른쪽이 물 정원이다
    return at(b.front[0] + fx * d + rx * r, 0, b.front[1] + fz * d + rz * r, y - 0.35 * Math.sign(r));
  }

  /** 손님이 타고 오는 트램은 광장 쪽 승강장에 서는 북행이다. */
  private get mine() { return this.trams[tracks.indexOf(up)]; }
  /** 트램 안의 자리를 세계 좌표로 */
  seatInTram(out: Vector3, x: number, y: number, z: number) { const g = this.mine.cars[0]; g.updateMatrixWorld(); return out.set(x, y, z).applyMatrix4(g.matrixWorld); }
  get tramYaw() { return this.mine.cars[0].rotation.y; }
  /** 손님이 탄 트램 */
  get tramAt() { const p = this.mine.cars[0].position; return [p.x, p.z]; }
  /** 지금 보이는 트램들의 앞 칸과 셔틀(지도에 찍는다) */
  get tramsAt() { return [...this.trams.filter((t) => t.group.visible).map((t) => [t.cars[0].position.x, t.cars[0].position.z]), ...(this.shuttle ? [this.shuttle.at] : [])]; }
  idle(dt: number, who?: { x: number; z: number }) { for (const t of this.trams) t.idle(dt); this.shuttle?.idle(dt, who); }
  /** 정류장에 서 있는 트램이 막는 자리 */
  get parkedWalls() { return [...this.trams.flatMap((t) => t.walls), ...(this.shuttle?.walls ?? [])]; }
  /** 손님을 태우고 정류장까지 left만큼 남은 자리로. 맞은편 트램은 제 갈 길을 간다. */
  /** 둘레 28 m 안의 나무 수. 새소리와 풀벌레 소리의 크기가 된다. */
  treesNear(x: number, z: number) { return this.green.count(x, z, 28); }
  /** 가장 가까운 트램까지의 거리와 그 빠르기 */
  nearTram(x: number, z: number) {
    let best: { d: number; v: number } | null = null;
    for (const t of this.trams) if (t.group.visible) for (const { position: p } of t.cars) { const d = Math.hypot(p.x - x, p.z - z); if (!best || d < best.d) best = { d, v: t.v }; }
    return best;
  }
  onTram(run: (x: number, z: number) => void) { for (const t of this.trams) t.onNear = run; }
  ride(left: number, dt: number) { this.mine.set(up.berths[0] - up.way * left); for (const t of this.trams) if (t !== this.mine) t.idle(dt); this.shuttle?.idle(dt); }
  parked() { this.mine.park(); }

  /** 느린 기기에서는 나무를 줄이고 그림자를 끈다. */
  lighten() { this.green.lighten(); }
  async grow() {
    await this.green.grow();
    // 셔틀은 멀리 있어 첫 장면이 열린 뒤에 받는다.
    this.shuttle = new Shuttle(await readParts(await (await fetch(asset('./model/shuttle.glb'))).arrayBuffer()), this.board([['여객 터미널 셔틀', 240, 46]], '#ffb347', 480, 64)); this.group.add(this.shuttle.group);
  }
  around(p: Vector3) { this.green.around(p); this.nearIron(p); }
  /** 맨홀과 빗물받이는 눈에서 60 m 안에 있는 것만 그린다. */
  private nearIron(p: Vector3) {
    if (Math.hypot(p.x - this.ironAt.x, p.z - this.ironAt.z) < 6) return;
    this.ironAt.copy(p); const m4 = new Matrix4();
    for (const { meshes, parts, all } of this.iron) {
      const near = all.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 60);
      meshes.forEach((m, k) => { near.forEach((q, i) => m.setMatrixAt(i, m4.multiplyMatrices(q.m, parts[k].at))); m.count = near.length; m.visible = near.length > 0; m.instanceMatrix.needsUpdate = true; });
    }
  }
}

/** 한 선로를 달리는 다섯 칸 트램. 정류장에 섰다가 끝까지 가서 사라지고, 다시 처음에서 들어온다. */
class Tram {
  readonly group = new Group();
  readonly cars: Group[] = [];
  private s: number;
  /** 지금 빠르기(m/s). 소리의 크기를 정한다 */
  v = 0;
  /** 정류장에 들어오기 45 m 앞에서 그 정류장의 자리를 알린다 */
  onNear: ((x: number, z: number) => void) | null = null;
  private wait: number;
  private line: Track;
  private blocks;
  constructor(line: Track) { this.line = line; this.blocks = line.berths.map((b) => parkedWalls(line, b)); this.s = line.way > 0 ? 40 : line.berths[0]; this.wait = line.way > 0 ? 6 : 14; this.group.visible = line.way < 0; }
  /** 앞 칸의 가운데가 선로의 s에 오도록 놓는다. */
  private place() {
    const { way, at: on } = this.line;
    this.cars.forEach((g, i) => { const { back, reach } = CARS[i], a = on(this.s - way * (back - reach)), b = on(this.s - way * (back + reach)); g.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); });
  }
  set(s: number) { this.s = s; this.v = 0; this.wait = 0; this.group.visible = true; this.place(); }
  park() { this.set(this.line.berths[0]); this.wait = 14; }
  /** 서 있는 정류장. 달리는 중이면 -1 */
  private get stand() { return this.wait > 0 ? this.line.berths.findIndex((b) => Math.abs(this.s - b) < 0.2) : -1; }
  /** 정류장에 서 있으면 막는 자리 */
  get walls() { return this.blocks[this.stand] ?? []; }
  idle(dt: number) {
    const { way, length, berths } = this.line, from = way > 0 ? 40 : length - 40, to = length - from;
    if (this.wait > 0) {
      this.v = 0;
      const gone = this.stand < 0; this.wait -= dt;
      if (this.wait <= 0 && gone) { this.s = from; this.group.visible = true; }
      this.place(); return;
    }
    const berth = berths.filter((b) => (b - this.s) * way > 0).sort((a, b) => (a - b) * way)[0] ?? to, left = (berth - this.s) * way; // 다음 정류장까지 남은 거리
    const past = Math.min(...berths.map((b) => ((this.s - b) * way > 0 ? (this.s - b) * way : Infinity))), v = Math.min(12, 0.6 + Math.sqrt(2 * 0.9 * Math.min(left, past))), next = left - v * dt;
    this.v = dt ? v : 0;
    if (berth !== to && left > 45 && next <= 45) { const p = this.line.at(berth); this.onNear?.(p.x, p.z); }
    if (berth !== to && next <= 0.05) { this.s = berth + way * 0.01; this.wait = 16; }
    else if ((to - this.s) * way < v * dt) { this.wait = 12; this.group.visible = false; }
    else this.s += way * v * dt;
    this.place();
  }
}

/** 안쪽 도로를 오가는 무인 셔틀. 앞뒤가 같은 모양이라 끝에서 돌지 않고, 떠나면서 맞은편 차로로 건너간다. 사람이 앞에 있으면 기다린다. */
class Shuttle {
  readonly group = new Group();
  private s = shuttleStops[0];
  private way: 1 | -1 = 1;
  private from = shuttleStops[0];
  private side = -1.85;  // 지금 달리는 자리(도로 가운데에서 왼쪽이 +)
  private wait = 8;
  private shut = new Group();
  private open = new Group();
  constructor(parts: Record<string, Part[]>, sign: Material) {
    for (const [g, n] of [[this.shut, 'shuttle'], [this.open, 'shuttle_open']] as const) put(g, parts[n], (m) => (m === 'tramsign' ? sign : outside(m)) as Material, true);
    const under = new Mesh(new PlaneGeometry(2.5, 5.5).rotateX(-Math.PI / 2).translate(0, 0.02, 0), shadeMaterial()); under.renderOrder = 0.04;
    this.group.add(this.shut, this.open, under); this.place(0);
  }
  get at() { return [this.group.position.x, this.group.position.z]; }
  /** 서 있는 동안 막는 자리 */
  get walls() {
    const p = this.group.position, r = this.group.rotation.y;
    return this.wait > 0 ? [-1.9, -1, 0, 1, 1.9].map((d) => { const x = p.x + d * Math.sin(r), z = p.z + d * Math.cos(r); return { x0: x - 0.85, x1: x + 0.85, y0: -1, y1: 2.7, z0: z - 0.85, z1: z + 0.85 }; }) : [];
  }
  private place(slip: number) {
    const mean = (e: number) => { let x = 0, z = 0; for (let k = 0; k < 8; k++) { const q = spot(loop, this.s + e * (0.35 + k * 0.35), this.side); x += q.x / 8; z += q.z / 8; } return { x, z }; }, a = mean(-1), b = mean(1), l = Math.hypot(b.x - a.x, b.z - a.z), fx = ((b.x - a.x) / l) * this.way, fz = ((b.z - a.z) / l) * this.way; // 꺾인 선에서도 매끄럽게 돈다
    this.group.position.set((a.x + b.x) / 2, loopY(this.side, this.s), (a.z + b.z) / 2); this.group.rotation.y = Math.atan2(-fx, -fz) + slip;
    this.open.visible = this.wait > 1.2 && this.wait < 10.8; this.shut.visible = !this.open.visible;
  }
  idle(dt: number, who?: { x: number; z: number }) {
    if (this.wait > 0) {
      this.wait -= dt;
      const end = (this.way > 0 && this.s >= shuttleStops[2]) || (this.way < 0 && this.s <= shuttleStops[0]);
      if (this.wait <= 0) { this.from = this.s; if (end) this.way = this.way > 0 ? -1 : 1; }
      this.place(0); return;
    }
    const p = this.group.position, r = this.group.rotation.y, f = [-Math.sin(r), -Math.cos(r)];
    if (who) { const dx = who.x - p.x, dz = who.z - p.z, a = dx * f[0] + dz * f[1]; if (a > 0 && a < 7 && Math.abs(dx * f[1] - dz * f[0]) < 1.7) return; }
    const next = shuttleStops.filter((s) => (s - this.s) * this.way > 0.01).sort((a, b) => (a - b) * this.way)[0], left = Math.abs(next - this.s), gone = Math.abs(this.s - this.from);
    const step = Math.min(left, Math.min(2.8, 0.3 + Math.sqrt(1.2 * Math.min(left, gone))) * dt), was = this.side, lane = -1.85 * this.way;
    this.s += step * this.way; this.side += Math.sign(lane - was) * Math.min(Math.abs(lane - was), step * 0.2);
    if (left - step < 0.02) { this.s = next; this.wait = 12; }
    this.place(step > 0 ? Math.atan2((this.side - was) * this.way, step) : 0);
  }
}
