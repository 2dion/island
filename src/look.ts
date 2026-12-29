// 재질과 하늘. 색과 재질 사진은 materials.json 하나에서 나오고, Blender도 같은 표로 빛을 굽는다.
import {
  Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, MeshLambertNodeMaterial, NoColorSpace,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, Vector3, type Node, type Texture,
} from 'three/webgpu';
import {
  abs, attribute, cameraPosition, clamp, color as colorNode, dot, exp, float, floor, Fn, fract, fwidth, hash, max, mix as mixNodes, normalize, normalLocal, normalView, normalWorld,
  positionViewDirection, positionWorld, pow, reflect, smoothstep, step, texture, time, transformNormalToView, uniform, uv, vec2, vec3,
} from 'three/tsl';
import table from './materials.json';

const mix = mixNodes as (...a: any[]) => any; // 형 선언이 색과 색을 섞는 쓰임을 다 담지 못한다
const color = (hex: string) => colorNode(hex) as any;
type MatName = keyof typeof table;
interface Entry { color: string; tex?: string; size?: number; emit?: boolean }
const entry = (name: string): Entry => (table as Record<string, Entry>)[name] ?? { color: '#888888' };

/** 시간과 조명. 장면 전체가 이 값들을 함께 본다. */
export const U = {
  sun: uniform(new Vector3(0, 1, 0)), sunColor: uniform(new Color()), zenith: uniform(new Color()), horizon: uniform(new Color()),
  glow: uniform(new Color()),       // 해 둘레의 빛
  sky: uniform(new Color()),        // 위에서 내려오는 빛
  night: uniform(0), day: uniform(1),
  house: uniform(1),                // 상영관 조명
  screen: uniform(0),               // 스크린에서 나오는 빛
  calm: uniform(0),
};

const loader = new TextureLoader();
const textures = new Map<string, Texture>();
export const loading: Promise<unknown>[] = [];
export function image(url: string, srgb: boolean, repeat: boolean): Texture {
  const old = textures.get(url);
  if (old) return old;
  let done!: () => void;
  loading.push(new Promise<void>((r) => { done = r; }));
  const t = loader.load(url, () => done(), undefined, () => { console.warn('그림을 읽지 못했다', url); done(); });
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; }
  t.flipY = repeat;
  textures.set(url, t);
  return t;
}

/** 이어 붙는 잡음 무늬 한 장. 구름, 물결, 풀의 얼룩에 쓴다. */
const noise = (() => {
  const n = 256, v = new Float32Array(n * n);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let cells = 4, amp = 0.5; cells <= 64; cells *= 2, amp *= 0.55) {
    const g = Array.from({ length: cells * cells }, rnd), s = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * cells, w = (y / n) * cells, i = u | 0, j = w | 0, a = s(u - i), b = s(w - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      v[y * n + x] += amp * ((g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b);
    }
  }
  const lo = v.reduce((a, b) => Math.min(a, b)), hi = v.reduce((a, b) => Math.max(a, b)), d = new Uint8Array(n * n * 4);
  const at = (x: number, y: number) => v[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4;
    d[o] = ((at(x, y) - lo) / (hi - lo)) * 255;
    d[o + 1] = 128 + Math.max(-127, Math.min(127, (at(x + 1, y) - at(x - 1, y)) * 1400)); // 물결의 기울기
    d[o + 2] = 128 + Math.max(-127, Math.min(127, (at(x, y + 1) - at(x, y - 1)) * 1400));
    d[o + 3] = 255;
  }
  const t = new DataTexture(d, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();

/** 어느 쪽을 보든 같은 하늘. 물과 유리에도 비친다. */
export const skyAt = Fn(([d]: [any]) => {
  const h = clamp(d.y, 0, 1);
  const base = mix(U.horizon, U.zenith, pow(h, 0.45));
  const s = max(dot(d, U.sun), 0);
  return base.add(U.glow.mul(pow(s, 6).mul(0.35).add(pow(s, 60).mul(0.5))));
});

export function skyMaterial() {
  const m = new MeshBasicNodeMaterial({ side: 1, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition));
    const c = skyAt(d).toVar();
    const p = d.xz.div(max(d.y, 0.06)).mul(0.055).add(vec2(time.mul(0.0006), 0));
    const n = texture(noise, p).r.mul(0.65).add(texture(noise, p.mul(2.7)).r.mul(0.35));
    const cloud = smoothstep(0.52, 0.86, n).mul(smoothstep(0.03, 0.3, d.y)).mul(0.75);
    const lit = mix(U.horizon.mul(1.1), U.sunColor.mul(0.24).add(U.sky.mul(0.32)), 0.7);
    c.assign(mix(c, lit, cloud.mul(float(1).sub(U.night.mul(0.75)))));
    const sun = smoothstep(0.99985, 0.99996, dot(d, U.sun)).mul(float(1).sub(cloud));
    c.addAssign(U.sunColor.mul(sun).mul(mix(4, 1.5, U.night)));
    // 별
    const g = d.xz.div(d.y.add(1.02)).mul(170), star = step(0.9965, hash(floor(g.x).add(floor(g.y).mul(531)).add(7000)));
    const dot2 = smoothstep(0.42, 0.1, fract(g).sub(0.5).length());
    return c.add(star.mul(dot2).mul(smoothstep(0.6, 1, U.night)).mul(smoothstep(0.05, 0.4, d.y)).mul(0.5));
  })();
  return m;
}

export function seaMaterial() {
  const m = new MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const p = positionWorld.xz, t = time.mul(float(1).sub(U.calm)), far = positionWorld.sub(cameraPosition).length();
    const a = texture(noise, p.mul(0.021).add(vec2(t.mul(0.009), t.mul(0.006)))).gb.sub(0.5);
    const b = texture(noise, p.mul(0.067).add(vec2(t.mul(-0.016), t.mul(0.011)))).gb.sub(0.5);
    const w = a.add(b).mul(mix(0.34, 0.1, smoothstep(40, 1500, far)));
    const n = normalize(vec3(w.x, 1, w.y)), v = normalize(cameraPosition.sub(positionWorld));
    const r = reflect(v.negate(), n).toVar();
    r.y.assign(abs(r.y));
    const f = pow(float(1).sub(max(dot(n, v), 0)), 4).mul(0.86).add(0.04);
    const deep = color('#17414a').mul(U.sky.mul(0.4).add(U.sunColor.mul(0.1)));
    const spark = pow(max(dot(normalize(r), U.sun), 0), 220).mul(U.sunColor).mul(1.6);
    return mix(deep, skyAt(normalize(r)), f).add(spark);
  })();
  return m;
}

function albedo(name: string): Node<'vec3'> {
  const e = entry(name), c = color(e.color);
  return (e.tex ? c.mul(texture(image(`./tex/${e.tex}.webp`, false, true), uv()).rgb.mul(2)) : c);
}

/** 창유리. 하늘이 비치고, 밤에는 방마다 다른 불빛이 샌다. */
function paneMaterial(name: string) {
  const m = new MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const v = normalize(cameraPosition.sub(positionWorld)), n = normalWorld;
    const f = pow(float(1).sub(max(dot(n, v), 0)), 4).mul(0.8).add(0.12);
    const inside = albedo(name).mul(U.sky).mul(0.3);
    const cell = floor(positionWorld.x.mul(0.31).add(positionWorld.z.mul(0.31))).add(floor(positionWorld.y.mul(0.26)).mul(17)).add(900);
    const lit = hash(cell).mul(0.75).add(0.25).mul(U.night).mul(0.62);
    const r = reflect(v.negate(), n).toVar(); r.y.assign(abs(r.y));
    return mix(inside.add(color('#ffcf94').mul(lit)), skyAt(normalize(r)), f);
  })();
  return m;
}

const outdoor = new Map<string, MeshLambertNodeMaterial | MeshBasicNodeMaterial>();
/** 바깥에 쓰는 재질. 햇빛은 실시간이고, 밤에는 벽 아래쪽을 비추는 등을 흉내 낸다. */
export function outside(name: string, layer = 0) {
  const key = name + layer, old = outdoor.get(key);
  if (old) return old;
  let m: MeshLambertNodeMaterial | MeshBasicNodeMaterial;
  if (name === 'glass' || name === 'pane') m = paneMaterial(name);
  else if (entry(name).emit) {
    m = new MeshBasicNodeMaterial();
    m.colorNode = color(entry(name).color).mul(mix(0.75, 2.2, U.night));
  } else {
    m = new MeshLambertNodeMaterial();
    const a = albedo(name);
    if (name === 'leaf' || name === 'pine') {
      const seed = attribute('tint', 'float') as Node<'float'>;
      const q = positionWorld, leafy = texture(noise, q.xz.add(q.y.mul(0.73)).mul(0.31)).r.mul(0.55).add(texture(noise, vec2(q.x.add(q.z), q.y.sub(q.z)).mul(0.47)).r.mul(0.45));
      m.colorNode = a.mul(seed.mul(0.5).add(0.75)).mul(positionWorld.y.mul(0.07).add(0.5)).mul(leafy.mul(1.1).add(0.45));
      // 각진 덩어리 대신 둥근 잎 뭉치처럼 빛을 받고, 잎 사이가 성기게 비친다.
      const root = attribute('root', 'vec2') as any, round = normalize(q.sub(vec3(root.x, 4.6, root.y)).mul(vec3(1, 1.3, 1)));
      m.normalNode = transformNormalToView(normalize(mix(normalLocal, round, 0.75)));
      const rim = float(1).sub(abs(dot(round, normalize(cameraPosition.sub(q)))));
      m.opacityNode = step(rim.mul(rim).mul(0.36).add(0.27), leafy); m.alphaTest = 0.5; m.side = 2;
      m.emissiveNode = a.mul(U.sunColor).mul(0.03);
    } else {
      const blot = texture(noise, positionWorld.xz.mul(0.037)).r.mul(0.22).add(0.89); // 넓은 면이 한 색으로 보이지 않게
      m.colorNode = name === 'paving' || name === 'asphalt' || name === 'concrete' ? a.mul(blot) : a;
      const wall = float(1).sub(abs(normalWorld.y));
      m.emissiveNode = a.mul(color('#ffc890')).mul(U.night).mul(wall).mul(name === 'concrete' ? 0.12 : 1).mul(exp(max(positionWorld.y, 0).mul(-0.16))).mul(0.5);
    }
    if (layer) { m.polygonOffset = true; m.polygonOffsetFactor = -layer; m.polygonOffsetUnits = -layer * 4; }
  }
  outdoor.set(key, m);
  return m;
}

/** 풀밭. 가까이는 재질 사진, 멀리는 얼룩으로 보인다. */
export function grassMaterial() {
  const m = new MeshLambertNodeMaterial();
  const p = positionWorld.xz;
  const spots = texture(noise, p.mul(0.011)).r, fine = texture(noise, p.mul(0.09)).r;
  m.colorNode = texture(image('./tex/grass.webp', false, true), p.mul(0.4)).rgb.mul(2).mul(mix(color('#6d7550'), color('#8b8766'), spots)).mul(fine.mul(0.5).add(0.72));
  return m;
}

/** 육지의 집과 아파트. 창은 무늬로 그리고, 멀어서 뭉개질 크기가 되면 평균색으로 바뀐다. */
export function townMaterial() {
  const m = new MeshLambertNodeMaterial();
  const side = step(abs(normalWorld.y), 0.5), along = mix(positionWorld.x, positionWorld.z, step(abs(normalWorld.z), abs(normalWorld.x)));
  const g = vec2(along.div(3.4), positionWorld.y.div(2.9)), f = fract(g);
  const sharp = smoothstep(0.9, 0.25, max(fwidth(g.x), fwidth(g.y)));
  const win = step(0.2, f.x).mul(step(f.x, 0.8)).mul(step(0.3, f.y)).mul(step(f.y, 0.78)).mul(side);
  const k = mix(side.mul(0.29), win, sharp);
  const tint = attribute('tint', 'vec3') as Node<'vec3'>;
  const roof = tint.mul(0.72);
  m.colorNode = mix(mix(roof, tint, side), color('#4b565c'), k.mul(0.72));
  const lit = step(0.52, hash(floor(g.x).add(floor(g.y).mul(61)).add(5000)));
  m.emissiveNode = color('#ffc27d').mul(U.night).mul(mix(side.mul(0.11), win.mul(lit), sharp)).mul(0.75);
  return m;
}

export function hillMaterial() {
  const m = new MeshLambertNodeMaterial();
  const p = positionWorld.xz, n = texture(noise, p.mul(0.0011)).r.mul(0.5).add(texture(noise, p.mul(0.008)).r.mul(0.5));
  const woods = mix(color('#39492f'), color('#6d6a45'), n), flat = mix(color('#8c8a7c'), color('#a19d8e'), n);
  m.colorNode = mix(flat, woods, smoothstep(14, 46, positionWorld.y));
  return m;
}

const shade = (warm = 0.55) => normalWorld.y.mul(1 - warm).add(warm); // 위를 보는 면이 밝다

export type Room = 'lobby' | 'hall' | 'after';
import tops from './light.json';
const flat = (h: string) => color(h);

/** 실내의 껍데기. 미리 구운 빛 두 겹을 지금의 조명과 바깥 밝기로 섞는다. */
export function baked(room: Room, name: string, reflection = false) {
  const m = new MeshBasicNodeMaterial({ fog: false });
  const t = tops as Record<Room, Record<string, number>>;
  const second = room === 'hall' ? 'screen' : 'day';
  const layer = (k: string) => { const s = texture(image(`./model/${room}-${k}.webp`, false, false), uv(1)).rgb; return s.mul(s).mul(t[room][k]); };
  const lampK = room === 'hall' ? U.house.mul(GAIN.hall) : float(GAIN[room]), secondK = room === 'hall' ? U.screen : U.sky.mul(GAIN[`${room}Day`]);
  if (entry(name).emit) { m.colorNode = flat(entry(name).color).mul(room === 'hall' ? U.house.mul(1.5).add(0.05) : float(1.6)); return m; }
  const light = layer('lamp').mul(lampK).add(layer(second).mul(secondK));
  m.colorNode = albedo(name).mul(light);
  if (name === 'terrazzo' && !reflection) {
    // 갈아 낸 돌바닥: 바닥 아래에 뒤집어 놓은 방이 비쳐 보인다.
    const f = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), 3);
    m.transparent = true; m.opacityNode = float(0.94).sub(f.mul(0.5));
  }
  return m;
}
export const GAIN: Record<string, number> = { lobby: 1, hall: 1, after: 1, lobbyDay: 1, afterDay: 1 };

/** 실내에서 움직이거나 되풀이되는 것(문, 키오스크, 좌석). 방의 평균 빛으로 비춘다. */
export function probe(room: Room, name: string) {
  const m = new MeshBasicNodeMaterial({ fog: false }), a = albedo(name);
  if (room === 'hall') {
    const front = max(normalWorld.z.negate(), 0).mul(0.75).add(max(normalWorld.y, 0).mul(0.35));
    m.colorNode = a.mul(color('#ffe9d0').mul(U.house).mul(shade(0.45)).mul(0.5).add(color('#fff4e6').mul(U.screen).mul(front).mul(0.5)));
  } else {
    const v = normalWorld.y.mul(0.22).add(normalWorld.z.mul(0.1)).add(0.68);
    m.colorNode = a.mul(color('#fff1e0').mul(0.8).add(U.sky.mul(0.18))).mul(v);
  }
  return m;
}

/** 안이 들여다보이는 유리(시네마테크의 창과 문) */
export function clearGlass() {
  const m = new MeshBasicNodeMaterial({ transparent: true, side: 2, depthWrite: false });
  const v = normalize(cameraPosition.sub(positionWorld));
  const f = pow(float(1).sub(abs(dot(normalWorld, v))), 4).mul(0.75).add(0.07);
  const r = reflect(v.negate(), normalWorld);
  m.colorNode = skyAt(normalize(vec3(r.x, abs(r.y), r.z))).mul(0.9);
  m.opacityNode = f;
  return m;
}

/** 바닥의 안내 화살표. 가는 쪽으로 빛이 흐른다. */
export function arrowMaterial() {
  const m = new MeshBasicNodeMaterial({ fog: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
  const along = attribute('along', 'float') as Node<'float'>;
  const wave = pow(fract(along.div(9).sub(time.mul(0.45)).negate()), 3);
  m.colorNode = color('#ff6a1f').mul(mix(wave.mul(1.1).add(0.75), 1.2, U.calm));
  m.opacityNode = float(0.95);
  return m;
}

/** 가로등 아래 바닥에 번지는 빛 */
export function poolMaterial() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: 2, fog: false });
  const d = uv().sub(0.5).length().mul(2);
  m.polygonOffset = true; m.polygonOffsetFactor = -5; m.polygonOffsetUnits = -20;
  m.colorNode = color('#ffb871').mul(pow(clamp(float(1).sub(d), 0, 1), 2)).mul(U.night).mul(0.42);
  return m;
}
export type { MatName };
