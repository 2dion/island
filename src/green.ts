// 나무와 풀. 가까운 나무는 진짜 잎을 찍은 판 백마흔네 장과 줄기로, 먼 나무는 열여섯 방향에서 찍은 그림 한 장으로 그린다.
import { BufferAttribute, CircleGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, PlaneGeometry, RepeatWrapping, Sphere, Texture, Vector3, type BufferGeometry } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { image, lawnTint, noise, U } from './look';
import { SHORE } from './bridge';
import { readParts } from './models';
import { level } from './quality';
import { asset } from './asset';
import sizes from './trees.json';

// 셈의 형 선언이 벡터와 수를 섞는 쓰임을 다 담지 못해 느슨하게 쓴다.
const {abs, atan, attribute, cameraPosition, clamp, color, cos, dot, float, floor, fract, hash, max, mix, normalize, positionLocal, positionWorld, pow, select, sin, smoothstep, step, texture, time, transformNormalToView, uv, varying, vec2, vec3, vertexStage} = TSL as any;

export type Kind = keyof typeof sizes;
export interface Plant { kind: Kind; x: number; z: number; turn: number; size: number }
const NEAR = { low: 0, mid: 26, high: 42 }[level];

const root = attribute('root', 'vec4') as any, tint = attribute('tint', 'float') as any; // 자리 x, z, 돌린 각도, 크기
const spin = (p: any, a: any) => vec3(p.x.mul(cos(a)).add(p.z.mul(sin(a))), p.y, p.z.mul(cos(a)).sub(p.x.mul(sin(a))));
/** 접어 담은 방향을 편다. */
const unfold = (e: any) => { const o = e.xy.mul(2).sub(1), y = float(1).sub(abs(o.x)).sub(abs(o.y)), t = clamp(y.negate(), 0, 1); return normalize(vec3(o.x.add(select(o.x.greaterThanEqual(0), t.negate(), t)), y, o.y.add(select(o.y.greaterThanEqual(0), t.negate(), t)))); };
/** 뿌리의 높이. 보도교 건너 육지는 섬보다 낮다. */
const soil = select(root.x.lessThan(-370), SHORE, 0) as any;
const sway = (h: any) => sin(time.mul(1.1).add(root.x.mul(0.13)).add(root.y.mul(0.09))).mul(h).mul(h).mul(0.0011).mul(float(1).sub(U.calm));

/** 먼 나무 한 장의 자리와, 보는 쪽에서 찍은 그림의 칸 */
function farLook(kind: Kind, base: any) {
  const { r, h } = sizes[kind], to = cameraPosition.xz.sub(root.xy), face = atan(to.x, to.y), size = root.w;
  const px = positionLocal.x.mul(r).mul(size), place = vec3(root.x.add(cos(face).mul(px)), positionLocal.y.mul(h).mul(size).add(base), root.y.sub(sin(face).mul(px)));
  const shot = vertexStage(floor(fract(face.sub(root.z).div(Math.PI * 2).add(2)).mul(16).add(0.5)).mod(16) as any) as any, row = floor(shot.add(0.5).div(8));
  const at = vec2(floor(shot.add(0.5)).sub(row.mul(8)).add(clamp(uv().x, 0.01, 0.99)).div(8), row.add(clamp(float(1).sub(uv().y), 0.01, 0.99)).div(2));
  return leafMaterial(`${kind}-far`, at, place);
}
const card = () => new PlaneGeometry(2, 1).translate(0, 0.5, 0);
const tintAt = (x: number, z: number) => Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;

function leafMaterial(map: string, at: any, position: any) {
  const close = !map.endsWith('-far');
  const m = new MeshPhysicalNodeMaterial({ metalness: 0, side: 2 }); m.specularIntensityNode = float(0.12);
  const c = texture(image(`./tree/${map}.webp`, { srgb: true, lazy: close }), at), e = texture(image(`./tree/${map}-n.webp`, { lazy: close }), at);
  const k = varying(tint), own = unfold(e);
  // 먼 그림에는 나무 전체의 방향이, 가까운 판에는 잎이 판에서 기운 정도만 담겨 있다. 판은 나무 바깥쪽을 보는 것으로 친다.
  const n = close ? normalize(spin(attribute('normal', 'vec3'), root.z).toVarying().add(vec3(own.x, own.y.mul(0.35), own.z).mul(0.55))) : spin(own, varying(root.z));
  const seen = close ? varying(attribute('_seen', 'float')).mul(e.b.mul(0.7).add(0.42)) : e.b;
  // 나무마다 색이 조금씩 다르고, 안쪽 잎은 바깥 잎에 가려 어둡다.
  const a = c.rgb.mul(map === 'zelkova-far' ? vec3(0.76, 0.97, 0.85) : vec3(1)).mul(mix(vec3(0.82, 0.98, 0.78), vec3(1.12, 1.1, 0.82), k)).mul(1.1);
  const back = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), U.sun), 0), 3);
  m.positionNode = position; // 가장자리를 칼로 자르지 않고 여러 표본에 나눠 덮어, 작은 잎이 뭉치지 않고 성기게 비친다.
  const cover = c.a.mul(positionWorld.sub(cameraPosition).length().div(close ? 60 : 400).mul(0.5).add(1).min(1.8)).sub(0.12).div(0.36).clamp(0, 1).toVar();
  m.opacityNode = cover; m.maskNode = cover.greaterThan(0.04); m.maskShadowNode = c.a.greaterThan(0.3); m.alphaToCoverage = true;
  m.colorNode = a.mul(mix(0.5, 1, seen)); m.roughnessNode = float(0.72); m.aoNode = seen.mul(1.25).min(1);
  m.normalNode = transformNormalToView(n);
  // 잎을 뚫고 나오는 햇빛
  m.emissiveNode = a.mul(vec3(1.1, 1.25, 0.3)).mul(U.sunColor).mul(back.mul(0.04).add(0.018)).mul(seen);
  return m;
}
const bark = (k: Kind) => { const t = image(`./tree/${k}-bark.webp`, { srgb: true, lazy: true }); t.wrapS = t.wrapT = RepeatWrapping; return t; };
function instanced(geo: BufferGeometry, n: number) {
  const g = new InstancedBufferGeometry();
  if (geo.index) g.setIndex(geo.index);
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k] as BufferAttribute);
  const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new InstancedBufferAttribute(new Float32Array(n), 1);
  g.setAttribute('root', a); g.setAttribute('tint', b); g.instanceCount = 0;
  return { g, a, b };
}
type Batch = ReturnType<typeof instanced>;

export class Green {
  readonly group = new Group();
  private sets: { kind: Kind; all: (Plant & { tint: number })[]; far: Batch; near: Batch[] }[] = [];
  private at = new Vector3(1e6, 0, 0);
  private near = NEAR;

  constructor(plants: Plant[]) {
    for (const kind of Object.keys(sizes) as Kind[]) {
      const all = plants.filter((p) => p.kind === kind).map((p) => ({ ...p, tint: tintAt(p.x, p.z) }));
      if (!all.length) continue;
      const { r, h } = sizes[kind], far = instanced(card(), all.length);
      const mesh = new Mesh(far.g, farLook(kind, soil)); mesh.frustumCulled = false; mesh.receiveShadow = false;
      this.group.add(mesh);
      this.group.add(this.shade(far, r, h));
      this.sets.push({ kind, all, far, near: [] });
    }
  }

  /** 그림자 지도가 닿지 않는 먼 나무 아래의 그늘 */
  private shade(b: Batch, r: number, h: number) {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -30 });
    const long = U.sun.xz.div(max(U.sun.y, 0.25)).negate(), l = long.length(), dir = long.div(max(l, 0.01)), p = positionLocal.xz.mul(r).mul(root.w).mul(0.85), along = p.x.mul(l.mul(h * 0.3 / r).add(1)), mid = long.mul(h * 0.55).mul(root.w);
    m.positionNode = vec3(root.x.add(mid.x).add(dir.x.mul(along)).sub(dir.y.mul(p.y)), soil.add(0.03), root.y.add(mid.y).add(dir.y.mul(along)).add(dir.x.mul(p.y)));
    const d = uv().sub(0.5).length().mul(2), away = positionWorld.sub(cameraPosition).length();
    m.colorNode = color('#0c1009');
    m.opacityNode = smoothstep(1, 0.35, d.add(texture(noise, positionWorld.xz.mul(0.16)).a.sub(0.5).mul(0.7))).mul(0.6).mul(float(1).sub(U.night.mul(0.8))).mul(NEAR ? smoothstep(NEAR - 4, NEAR + 14, away) : 1);
    const mesh = new Mesh(b.g.clone(), m), g = mesh.geometry as InstancedBufferGeometry, c = new CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, c.attributes[k]); g.setIndex(c.index); g.setAttribute('root', b.a); g.setAttribute('tint', b.b);
    mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.onBeforeRender = () => { g.instanceCount = b.g.instanceCount; }; g.instanceCount = b.g.instanceCount;
    return mesh;
  }

  /** 가까운 나무의 모형은 섬이 열린 뒤에 받는다. */
  async grow() {
    if (!this.near) return;
    const parts = await readParts(await (await fetch(asset('./model/trees.glb'))).arrayBuffer());
    for (const s of this.sets) for (const p of parts[s.kind]) {
      const o = p.geo.attributes.position, v = new Vector3(), flat = new Float32Array(o.count * 3); // 줄여 담은 좌표를 미터로 편다
      for (let i = 0; i < o.count; i++) v.fromBufferAttribute(o as BufferAttribute, i).applyMatrix4(p.at).toArray(flat, i * 3);
      p.geo.setAttribute('position', new BufferAttribute(flat, 3));
      const seen = p.geo.attributes._seen as BufferAttribute | undefined;   // WebGPU는 16비트 하나짜리 값을 받지 않는다
      if (seen) p.geo.setAttribute('_seen', new BufferAttribute(Float32Array.from({ length: seen.count }, (_, i) => seen.getX(i)), 1));
      const b = instanced(p.geo, Math.min(s.all.length, 160)), q = positionLocal.mul(root.w), place = spin(q, root.z).add(vec3(root.x.add(sway(q.y)), soil, root.y));
      let m;
      if (p.mat === 'leaf') m = leafMaterial(s.kind === 'zelkova' ? 'ash' : s.kind, uv(), place);
      else {
        m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 });
        m.positionNode = place; m.colorNode = texture(bark(s.kind), uv()).rgb.mul(1.1);
        m.normalNode = transformNormalToView(varying(spin(attribute('normal', 'vec3'), root.z)));
      }
      m.shadowSide = 2;
      const mesh = new Mesh(b.g, m); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh); s.near.push(b);
    }
    this.at.x = 1e6;
  }

  count(x: number, z: number, r: number) { return this.sets.reduce((n, s) => n + (s.kind === 'shrub' ? 0 : s.all.reduce((m, t) => m + +(Math.hypot(t.x - x, t.z - z) < r), 0)), 0); }

  /** 걷는 사람이 자리를 옮기면 가까운 나무와 먼 나무를 다시 나눈다. */
  around(p: Vector3) {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) < 5) return;
    this.at.copy(p);
    for (const s of this.sets) {
      let f = 0, n = 0; const cap = s.near[0]?.b.array.length ?? 0;
      for (const t of s.all) {
        const close = n < cap && Math.hypot(t.x - p.x, t.z - p.z) < this.near;
        const set = (b: Batch, i: number) => { b.a.setXYZW(i, t.x, t.z, t.turn, t.size); b.b.setX(i, t.tint); };
        if (close) { for (const b of s.near) set(b, n); n++; } else set(s.far, f++);
      }
      for (const [b, c] of [[s.far, f], ...s.near.map((b) => [b, n])] as [Batch, number][]) { b.g.instanceCount = c; b.a.needsUpdate = b.b.needsUpdate = true; }
    }
  }
  lighten() { this.near = 0; this.at.x = 1e6; }
}

/** 걸어갈 수 없는 먼 숲. 언덕의 높이마다 그림 나무를 세워 두고 다시 나누지 않는다. */
export function grove(plants: (Plant & { y: number })[], around: Sphere) {
  const group = new Group();
  for (const kind of Object.keys(sizes) as Kind[]) {
    const all = plants.filter((p) => p.kind === kind); if (!all.length) continue;
    const { g, a, b } = instanced(card(), all.length), base = new InstancedBufferAttribute(new Float32Array(all.map((p) => p.y)), 1);
    all.forEach((p, i) => { a.setXYZW(i, p.x, p.z, p.turn, p.size); b.setX(i, tintAt(p.x, p.z)); });
    g.setAttribute('base', base); g.instanceCount = all.length; g.boundingSphere = around;
    group.add(new Mesh(g, farLook(kind, attribute('base', 'float'))));
  }
  return group;
}

/** 걷는 사람 둘레의 풀포기. 자리는 그래픽 카드가 계산하고, 사람이 움직이면 뒤로 간 풀이 앞에서 다시 돋는다. */
export function lawn(t: Texture, [x0, z0, w, d]: number[]) {
  const R = level === 'high' ? 20 : 13, count = Math.round(4 * R * R * (level === 'high' ? 24 : 14)), g = new InstancedBufferGeometry(), a = new PlaneGeometry(1, 1).translate(0, 0.5, 0), b = a.clone().applyMatrix4(new Matrix4().makeRotationY(1.5));
  const join = (k: string, n: number) => new BufferAttribute(new Float32Array([...a.attributes[k].array, ...b.attributes[k].array]), n);
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(k, join(k, n));
  g.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]); g.instanceCount = count;
  const spots = new Float32Array(count * 4); let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < spots.length; i++) spots[i] = rnd();
  g.setAttribute('spot', new InstancedBufferAttribute(spots, 4));
  const spot = attribute('spot', 'vec4') as any, cam = cameraPosition.xz, q = fract(spot.xy.sub(cam.div(2 * R))).sub(0.5).mul(2 * R), here = cam.add(q);
  const grow = step(0.75, (texture(t, here.sub(vec2(x0, z0)).div(vec2(w, d))) as any).level(0).r).mul(smoothstep(R, R * 0.6, q.length())), turn = spot.z.mul(6.283), size = spot.w.mul(0.5).add(0.62).mul(grow);
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.9, side: 2 }), p = positionLocal, bend = p.y.mul(p.y).mul(0.05).mul(sin(time.mul(1.7).add(here.x.mul(0.5)).add(here.y.mul(0.35)))).mul(float(1).sub(U.calm));
  m.positionNode = vec3(here.x.add(cos(turn).mul(p.x).add(sin(turn).mul(p.z)).mul(0.42).add(bend).mul(size)), p.y.mul(0.15).mul(size).sub(0.012), here.y.add(cos(turn).mul(p.z).sub(sin(turn).mul(p.x)).mul(0.42).mul(size)));
  const at = vec2(floor(varying(hash(spot.w.mul(9973))).mul(7.999)).add(clamp(uv().x, 0.01, 0.99)).div(8), clamp(float(1).sub(uv().y), 0.01, 0.99)), c = texture(image('./tree/grass.webp', { srgb: true, lazy: true }), at), e = texture(image('./tree/grass-n.webp', { lazy: true }), at);
  m.opacityNode = c.a; m.alphaTest = 0.36; m.alphaToCoverage = true;
  m.colorNode = c.rgb.div(0.115).mul(0.45).add(0.75).mul(lawnTint(positionWorld.xz)).mul(e.b.mul(0.5).add(0.72)); m.emissiveNode = (m.colorNode as any).mul(vec3(1, 0.75, 0.48)).mul((texture(t, positionWorld.xz.sub(vec2(x0, z0)).div(vec2(w, d))) as any).b).mul(U.night).mul(0.95); m.normalNode = transformNormalToView(vec3(0, 1, 0));
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true;
  return mesh;
}
