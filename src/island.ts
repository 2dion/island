// 섬의 바깥: 땅과 길, 바다, 하늘, 산, 육지의 집, 나무와 등, 일곱 건물의 외형, 트램.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial,
  Path, PlaneGeometry, Quaternion, Shape, ShapeGeometry, ShapeUtils, SphereGeometry, SRGBColorSpace, Vector2, Vector3, type Material, type Object3D,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, texture } from 'three/tsl';
import { write } from './cinema';
import { buildings, inPolygon, inset, nearest, offset, onTrack, outline, paths, platform, plaza, road, stopAt, track, trackLength } from './ground';
import { Green, lawn, type Kind, type Plant } from './green';
import { grassMaterial, hillMaterial, outside, poolMaterial, seaMaterial, skyMaterial, townMaterial, U } from './look';
import table from './materials.json';
import { put, scatter, type Part } from './models';
import { plan } from './plan';
import { level } from './quality';
import site from './site.json';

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

  build(town: Record<string, Part[]>, props: Record<string, Part[]>) {
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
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
    ['tram_cab', 'tram_mid', 'tram_mid', 'tram_mid', 'tram_cab'].forEach((n, i) => {
      const g = new Group(), body = new Group();
      if (i === 4) body.rotation.y = Math.PI;
      put(body, town[n], look); g.add(body); this.tram.add(g); this.cars.push(g);
    });
    this.group.add(this.tram);
  }

  private lay(geos: BufferGeometry[], mat: string, layer: number) {
    const m = new Mesh(world(mergeGeometries(geos.map(plain)), mat), outside(mat, layer));
    m.receiveShadow = true; m.renderOrder = layer * 0.01;
    this.group.add(m);
  }

  private buildGround() {
    const t = plan.wall / 2, foot: Line = [[-19 - t, 14 + t], [38.4 + t, 14 + t], [38.4 + t, -18 - t], [24 + t, -18 - t], [24 + t, -36 - t], [19 + t, -36 - t], [19 + t, -42 - t], [-19 - t, -42 - t]];
    const grass = new Mesh(flat(outline, [foot]), grassMaterial());
    grass.receiveShadow = true;
    this.group.add(grass);

    const line = cut(road, 8);
    this.lay([ribbon(line, 12.5, 8), ribbon(line, -8, -12.5)], 'paving', 1);
    this.lay([ribbon(line, 8, -8)], 'asphalt', 1);
    const marks: BufferGeometry[] = [ribbon(line, 7.7, 7.55), ribbon(line, -7.55, -7.7), ribbon(line, 0.22, 0.08), ribbon(line, -0.08, -0.22)];
    const dash = cut(road, 4);
    for (let i = 0; i + 1 < dash.length; i += 3) for (const o of [3.8, -3.7]) marks.push(ribbon([dash[i], dash[i + 1]], o, o - 0.12));
    this.lay(marks, 'white', 2);
    // 섬 밖으로 나가는 다리의 옆면과 난간
    const deck = line.filter(([x, z]) => !inPolygon(x, z, inset(6)));
    for (const part of [deck.filter((p) => p[1] < 0), deck.filter((p) => p[1] > 0)]) if (part.length > 1)
      this.lay([ribbon(part, 12.5, 12.5, 1, -1.6), ribbon(part, -12.5, -12.5, -1.6, 1), ribbon(part, 12.2, 12.2, -1.6, 1), ribbon(part, -12.2, -12.2, 1, -1.6)], 'concrete', 0);

    this.lay([ribbon(cut(track, 6), 1.7, -1.7)], 'concrete', 1);
    this.lay([ribbon(cut(track, 6), 0.75, 0.68), ribbon(cut(track, 6), -0.68, -0.75)], 'bronze', 2);

    const aprons = buildings.filter((b) => b.id !== 'cinema').map((b) => {
      const [x, z] = b.at, [w, d] = [b.half[0] + 9, b.half[1] + 9];
      return flat([[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]]);
    });
    const walk = inset(9);
    this.lay([flat(plaza, []), flat([[38.6, 14.3], [44, 14.3], [44, -36.3], [38.6, -36.3]]), flat([[19.3, -36.2], [56, -36.2], [56, -44], [19.3, -44]]), flat([[-19.2, 14.1], [-19.2, -38], [-22.5, -38], [-22.5, 14.1]]), ...paths.map(([p, w]) => ribbon(cut(p, 10), w / 2, -w / 2)), ...aprons, ribbon(walk, 3, -3, 0, 0, true)], 'paving', 3);

    // 풀이 돋는 자리를 그려 둔 그림
    if (level !== 'low') {
      const box = [-335, -565, 790, 1330], k = 1.55, el = document.createElement('canvas'); el.width = box[2] * k; el.height = box[3] * k;
      const c = el.getContext('2d')!; c.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k);
      const trace = (l: Line, closed = false) => { c.beginPath(); l.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); if (closed) c.closePath(); };
      const strip = (l: Line, w: number, closed = false) => { trace(l, closed); c.lineWidth = w + 0.5; c.stroke(); };
      c.fillStyle = '#000'; c.fillRect(box[0], box[1], box[2], box[3]); c.fillStyle = '#fff'; trace(outline, true); c.fill();
      c.fillStyle = c.strokeStyle = '#000'; c.lineJoin = 'round';
      strip(outline, 3, true); strip(road, 25); strip(track, 3.4); strip(inset(9), 6, true); for (const [p, w] of paths) strip(p, w);
      const rect = (a: number, b: number, d: number, e: number) => c.fillRect(a - 0.3, b - 0.3, d - a + 0.6, e - b + 0.6);
      trace(plaza, true); c.fill(); strip(plaza, 0.3, true); rect(-22.6, -44, 24.4, 15); rect(23, -18.4, 44.1, 15); rect(19, -44.2, 56, -36); rect(platform.x - 2, platform.z - 21, platform.x + 2, platform.z + 21);
      for (const b of buildings) if (b.id !== 'cinema') rect(b.at[0] - b.half[0] - 9, b.at[1] - b.half[1] - 9, b.at[0] + b.half[0] + 9, b.at[1] + b.half[1] + 9);
      this.grass = lawn(el, box); this.group.add(this.grass);
    }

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
    const busy = (x: number, z: number, pad: number) => !inPolygon(x, z, outline) || nearest(x, z, outline, true).d < 13 || nearest(x, z, road).d < 13.8 || nearest(x, z, track).d < 5.5
      || inPolygon(x, z, plaza) || paths.some(([p, w]) => nearest(x, z, p).d < w / 2 + pad) || buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 8 + pad && Math.abs(z - b.at[1]) < b.half[1] + 8 + pad);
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
    for (const l of all) for (const s of [6.4, -6.4]) for (const [x, z] of cut(offset(l, s), 11)) plant(x, z, ['zelkova'], 1.2);
    for (const s of [14.6, -15]) for (const [x, z] of cut(offset(road, s), 12)) plant(x, z, ['ash']);
    for (const [x, z] of cut(inset(17), 11, true)) plant(x + rnd() * 5, z + rnd() * 5, PINE, 1.6, 4);
    for (let k = 0; k < 120; k++) { // 풀밭의 숲 덩어리
      const cx = -300 + rnd() * 720, cz = -520 + rnd() * 1240, pine = rnd() < 0.5;
      for (let i = 0; i < 12; i++) plant(cx + (rnd() - 0.5) * 34, cz + (rnd() - 0.5) * 34, pine ? PINE : BROAD, 3, pine ? 3.4 : 5.5);
    }
    for (const x of [30, 40, 50]) for (const z of [24, 34, 44]) add(x, z, 'ash', 0.85); // 광장 안의 나무
    this.green = new Green(plants); this.group.add(this.green.group);

    const lamps: Matrix4[] = [];
    for (const l of all) for (const [x, z] of cut(offset(l, 3.1), 22)) if (nearest(x, z, plaza, true).d > 4 && !buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 1 && Math.abs(z - b.at[1]) < b.half[1] + 1)) lamps.push(at(x, 0, z));
    for (const x of [-26, -13, 13, 26, 45, 58]) for (const z of [30, 48]) lamps.push(at(x, 0, z));
    for (const [x, z] of cut(inset(12.6), 34, true)) lamps.push(at(x, 0, z));
    scatter(this.group, props.lamp, lamps, look);
    const pool = new InstancedMesh(new CircleGeometry(7, 20).rotateX(-Math.PI / 2).translate(0, 0.05, 0), poolMaterial(), lamps.length);
    lamps.forEach((m, i) => pool.setMatrixAt(i, m)); pool.frustumCulled = false; pool.renderOrder = 3;
    this.group.add(pool); this.pools = pool;

    const seats = [[-20, 40, 0], [-8, 40, 0], [8, 40, 0], [35, 29, 0], [45, 39, 0], [27.4, -8, -Math.PI / 2]].map(([x, z, r]) => at(x, 0, z, r));
    for (const [x, z] of cut(inset(13.4), 60, true)) { const e = nearest(x, z, outline, true); seats.push(at(x, 0, z, Math.atan2(x - e.x, z - e.z))); }
    scatter(this.group, props.bench, seats, look, true);
    put(this.group, props.stop.map((p) => ({ ...p, at: at(platform.x, 0, platform.z, platform.yaw).multiply(p.at) })), look, true);
    this.buildSigns(props.sign);
  }
  private pools!: Object3D;

  private buildSigns(sign: Part[]) {
    const all = [...buildings.map((b) => ({ name: b.name, sub: b.topic, note: b.id === 'cinema' ? '들어와서 글을 읽을 수 있어요' : b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요', m: this.signSpot(b) })),
      { name: '2dion Island', sub: '시네마테크 앞 정류장', note: '동쪽으로 건너면 광장이에요', m: at(platform.x + 1.2, 0, platform.z - 9.6, Math.PI / 2 * 0 + 0.2) }];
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
    const y = (b.yaw * Math.PI) / 180, fx = -Math.sin(y), fz = -Math.cos(y), rx = -fz, rz = fx, [d, r] = b.id === 'cinema' ? [4.5, 8.6] : [5, 4.6];
    return at(b.front[0] + fx * d + rx * r, 0, b.front[1] + fz * d + rz * r, y - 0.35);
  }

  /** 앞 칸의 가운데가 선로의 s에 오도록 놓는다. 트램은 s가 커지는 쪽(남쪽)으로 간다. */
  placeTram(s: number) {
    this.cars.forEach((g, i) => { const p = onTrack(s - i * 7.52); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(-p.ux, -p.uz); });
  }
  /** 트램 안의 자리를 세계 좌표로 */
  seatInTram(out: Vector3, x: number, y: number, z: number) { const g = this.cars[0]; g.updateMatrixWorld(); return out.set(x, y, z).applyMatrix4(g.matrixWorld); }
  get tramYaw() { return this.cars[0].rotation.y; }

  private s = stopAt;
  private wait = 14;
  /** 손님이 타지 않은 트램은 정류장에 섰다가 남쪽으로 떠나고, 다시 북쪽에서 들어온다. */
  idle(dt: number) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0 && this.s > trackLength - 40) { this.s = 40; } this.placeTram(this.s); this.tram.visible = this.wait <= 0 || this.s < trackLength - 41; return; }
    const from = Math.abs(this.s - stopAt), v = Math.min(12, 0.6 + Math.sqrt(2 * 0.9 * Math.min(from, this.s < stopAt ? from : 1e9)));
    const next = this.s + v * dt;
    if (this.s < stopAt && next >= stopAt - 0.05) { this.s = stopAt + 0.01; this.wait = 16; } else if (next > trackLength - 40) { this.s = trackLength - 39; this.wait = 12; } else this.s = next;
    this.placeTram(this.s);
  }
  rideFrom(s: number) { this.s = s; this.wait = 0; this.tram.visible = true; this.placeTram(s); }
  parked() { this.s = stopAt + 0.01; this.wait = 14; this.tram.visible = true; this.placeTram(this.s); }

  /** 느린 기기에서는 나무를 줄이고 그림자를 끈다. */
  lighten() { this.green.lighten(); if (this.grass) this.grass.visible = false; }
  grow() { return this.green.grow(); }
  around(p: Vector3) { this.green.around(p); }
  atNight(on: boolean) { this.pools.visible = on; }
}
