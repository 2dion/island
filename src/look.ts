// 재질과 하늘. 색과 재질 사진은 materials.json 하나에서 나오고, Blender도 같은 표로 빛을 굽는다.
import {
  Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, MeshStandardNodeMaterial, NoColorSpace,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, Vector2, Vector3, type Node, type NodeMaterial,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import table from './materials.json';
import tops from './light.json';
import { asset } from './asset';
import { hallOf, isHall, plan, type HallId } from './plan';
import { level, small } from './quality';

// 셈의 형 선언이 벡터와 수를 섞는 쓰임을 다 담지 못해 느슨하게 쓴다.
const {abs, atan, attribute, cameraPosition, cameraProjectionMatrix, clamp, color, dot, exp, exp2, float, floor, Fn, If, fract, dFdx, dFdy, fwidth, hash, max, min, mix, modelScale, normalize, positionView, normalLocal, normalMap, normalWorld, normalWorldGeometry, output, pmremTexture, positionLocal, positionWorld, pow, reflect, screenCoordinate, screenSize, select, smoothstep, step, texture, time, transformNormalToView, uniform, uv, vec2, vec3, vec4, modelWorldMatrix} = TSL as any;

type MatName = keyof typeof table;
interface Entry { color: string; tex?: string; size?: number; emit?: boolean; rough?: number; metal?: number }
const entry = (name: string): Entry => (table as Record<string, Entry>)[name] ?? { color: '#888888' };
const fine = level !== 'low';

// ---- 그림 불러오기 ----
export const loading: Promise<unknown>[] = [];
const later: (() => Promise<unknown>)[] = [];
let warm = false;
/** 첫 장면에 꼭 필요하지 않은 것은 섬이 열린 뒤에 받는다. */
export function afterStart(job: () => Promise<unknown>) { if (warm) job(); else later.push(job); }
export async function loadRest(redraw: () => void) {
  warm = true;
  for (let i = 0; i < later.length; i += 4) { await Promise.all(later.slice(i, i + 4).map((j) => j().catch((e) => console.warn(e)))); redraw(); }
  later.length = 0;
}
const plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;
async function fetchImage(url: string, flip: boolean, most = Infinity) {
  const r = await fetch(asset(url)); if (!r.ok) throw new Error(url);
  const i = await createImageBitmap(await r.blob(), { imageOrientation: flip ? 'flipY' : 'none', ...plain });
  const k = most / Math.max(i.width, i.height);
  if (k >= 1) return i;
  const s = await createImageBitmap(i, { resizeWidth: i.width * k, resizeHeight: i.height * k, resizeQuality: 'high', ...plain });
  i.close(); return s;
}
/** 그래픽 장치에 올린 그림의 원본은 바로 비운다. 두면 같은 크기의 메모리를 한 번 더 쓴다. 크기만 남긴다. */
function letGo(t: Texture) {
  t.onUpdate = () => { const i = t.image as unknown; if (i instanceof ImageBitmap) { t.image = { width: i.width, height: i.height } as unknown as HTMLImageElement; i.close(); } };
}
const textures = new Map<string, Texture>();
const blank = (() => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d')!; x.fillStyle = 'rgb(128 128 200)'; x.fillRect(0, 0, 4, 4); return c; })();
interface Load { srgb?: boolean; repeat?: boolean; lite?: string; lazy?: boolean }
/** lite가 있으면 작은 그림으로 먼저 열고, 섬이 열린 뒤에 큰 그림으로 바꾼다. lazy면 빈 그림으로 시작한다. */
export function image(url: string, o: Load = {}): Texture {
  const old = textures.get(url);
  if (old) return old;
  const t = new Texture(blank as unknown as HTMLImageElement);
  t.colorSpace = o.srgb ? SRGBColorSpace : NoColorSpace;
  if (o.repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = fine ? 8 : 4; }
  t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.flipY = false; t.needsUpdate = true; letGo(t);
  const most = !small ? Infinity : url.startsWith('./model/') ? 1024 : 512; // 구운 빛은 벽 전체를 덮으므로 덜 줄인다
  const set = async (u: string) => { const i = await fetchImage(u, !!o.repeat, most); t.dispose(); t.image = i as unknown as HTMLImageElement; t.needsUpdate = true; };
  const first = () => set(o.lite ?? url).catch(() => { console.warn('그림을 읽지 못했다', url); });
  if (o.lazy) afterStart(first); else { loading.push(first()); if (o.lite && fine && !small) afterStart(() => set(url)); }
  textures.set(url, t);
  return t;
}

/** 시간과 조명. 장면 전체가 이 값들을 함께 본다. */
export const U = {
  sun: uniform(new Vector3(0, 1, 0)), sunColor: uniform(new Color()),
  sky: uniform(new Color()),        // 위에서 내려오는 빛
  gain: uniform(1),                 // 찍은 하늘의 밝기
  lift: uniform(new Vector2(48, 48)), // 지금 해의 높이와 찍은 하늘 속 해의 높이(도)
  az: uniform(0),                   // 해의 방위
  night: uniform(0),
  house: uniform(1),                // 상영관 조명
  screen: uniform(0),               // 스크린에서 나오는 빛
  beam: uniform(0),                 // 영사기에서 나오는 빛줄기
  calm: uniform(0),
};

/** 이어 붙는 잡음 무늬 한 장. R 얼룩, G와 B 물결의 기울기, A 잔 얼룩 */
export const noise = (() => {
  const n = 512, rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (first: number, last: number, fall: number, seed: number) => {
    const v = new Float32Array(n * n), rnd = rand(seed);
    for (let cells = first, amp = 0.5; cells <= last; cells *= 2, amp *= fall) {
      const g = Array.from({ length: cells * cells }, rnd), s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = (x / n) * cells, w = (y / n) * cells, i = u | 0, j = w | 0, a = s(u - i), b = s(w - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        v[y * n + x] += amp * ((g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b);
      }
    }
    const lo = v.reduce((a, b) => Math.min(a, b)), hi = v.reduce((a, b) => Math.max(a, b));
    return v.map((q) => (q - lo) / (hi - lo));
  };
  const blot = layer(4, 128, 0.55, 11), speck = layer(32, 256, 0.8, 5);
  // 물결: 여러 쪽으로 가는 사인파를 더한 진짜 파도의 기울기
  const wx = new Float32Array(n * n), wz = new Float32Array(n * n), rnd = rand(77);
  for (let k = 0; k < 90; k++) {
    const m = 3 + Math.floor(Math.pow(rnd(), 1.7) * 60), a = (rnd() - 0.5) * 2.6 + 0.6, kx = Math.round(m * Math.cos(a)), kz = Math.round(m * Math.sin(a)), l = Math.hypot(kx, kz) || 1, amp = Math.pow(l, -0.42), ph = rnd() * 6.283;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = Math.cos(((kx * x + kz * y) / n) * 6.28318 + ph) * amp; wx[y * n + x] += (c * kx) / l; wz[y * n + x] += (c * kz) / l; }
  }
  const d = new Uint8Array(n * n * 4), q = (v: number) => Math.max(0, Math.min(255, 128 + v * 34));
  for (let i = 0; i < n * n; i++) d.set([blot[i] * 255, q(wx[i]), q(wz[i]), speck[i] * 255], i * 4);
  const t = new DataTexture(d, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
})();

// ---- 하늘 ----
/** 지금 걸린 하늘 그림. setSky가 안의 그림을 바꿔 낀다. */
const skyTex = (() => { const t = new Texture(blank as unknown as HTMLImageElement); t.colorSpace = NoColorSpace; t.flipY = false; t.wrapS = RepeatWrapping; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.needsUpdate = true; letGo(t); return t; })();
let hung = '';
export async function setSky(name: string) {
  if (hung === name) return;
  hung = name;
  const url = `./sky/${fine && !small ? '' : 'lite/'}${name}.webp`;
  const i = await fetchImage(url, false);
  if (hung !== name) return i.close();
  skyTex.dispose(); skyTex.image = i as unknown as HTMLImageElement; skyTex.needsUpdate = true;
}
/** 어느 쪽을 보든 찍은 하늘에서 그 방향의 빛을 읽는다. 해의 실제 높이에 맞게 위아래를 고쳐 편다. */
const skySpot = (d: any) => {
  const e = clamp(d.y, 0, 1).asin().mul(180 / Math.PI), [a, b] = [U.lift.x, U.lift.y];
  const up = select(e.lessThan(a), e.mul(b.div(a)), b.add(e.sub(a).mul(float(90).sub(b).div(float(90).sub(a)))));
  const u = atan(d.x, d.z.negate()).sub(U.az).div(Math.PI * 2).add(0.5);
  return vec2(u, float(1).sub(up.div(90)));
};
const skyGlow = (v: any) => exp2(v.mul(8.3264)).sub(1).div(20).mul(U.gain);
const skyRead = (d: any, blur: any) => skyGlow((texture(skyTex, skySpot(d)) as any).level(blur).rgb);
export const skyAt = (d: any, blur: any = 0) => skyRead(d, float(blur));

const TAPS = fine ? 12 : 6;
export function skyMaterial() {
  const m = new MeshBasicNodeMaterial({ side: 1, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)), at = skySpot(d).toVar(), s = dot(d, U.sun);
    // 압축된 그림은 맑은 하늘에 네모난 색 계단이 남는다. 둘레를 고르게 섞은 색을 바탕으로 쓰고, 별과 구름처럼 뚜렷한 것만 원래 그림에서 되살린다.
    // 수평선 가까이는 그림이 위아래로 늘어나 세로줄이 보인다. 높이 뜬 카메라에서 드러나므로 아래로 갈수록 흐리게 읽는다.
    const v = (texture(skyTex, at) as any).level(smoothstep(0.09, 0.0, d.y).mul(4)).rgb.toVar();
    If(U.night.greaterThan(0.5), () => { // 낮에는 구름이 많아 티가 나지 않는다
      const base = vec3(0).toVar();
      for (let i = 0; i < TAPS; i++) { const r = Math.sqrt((i + 0.5) / TAPS) * 0.011, t = i * 2.39996; base.addAssign((texture(skyTex, at.add(vec2(Math.cos(t) * r * 0.5, Math.sin(t) * r * 2))) as any).level(3).rgb.div(TAPS)); }
      const off = v.sub(base).toVar(), clear = smoothstep(0.012, 0.045, max(max(abs(off.r), abs(off.g)), abs(off.b)));
      v.assign(base.add(off.mul(clear)));
    });
    const c = skyGlow(v).toVar();
    c.mulAssign(hash(screenCoordinate.x.add(screenCoordinate.y.mul(1733))).sub(0.5).mul(0.034).add(1)); // 하늘의 띠를 없애는 잔 얼룩
    // 해는 그림에서 잘라 냈으므로 다시 그린다. 구름에 가리면 흐려진다.
    const bare = smoothstep(0.99990, 0.99997, s).mul(float(1).sub(U.night)).mul(9), halo = pow(max(s, 0), 900).mul(0.5);
    return c.add(U.sunColor.mul(bare.add(halo)));
  })();
  return m;
}
/** 재질에 비칠 바깥: 위는 하늘, 아래는 햇빛을 받은 땅 */
export function surroundMaterial() {
  const m = new MeshBasicNodeMaterial({ side: 1, depthWrite: false, fog: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition));
    const ground = color('#6e6c58').mul(U.sky.mul(0.8).add(U.sunColor.mul(max(U.sun.y, 0)).mul(1 / Math.PI)));
    return mix(ground, skyAt(vec3(d.x, max(d.y, 0), d.z), 1), smoothstep(-0.04, 0.01, d.y));
  })();
  return m;
}
/** 멀수록 그쪽 하늘 끝의 색으로 옅어진다. */
export const haze = () => {
  const d = normalize(positionWorld.sub(cameraPosition));
  return skyAt(normalize(vec3(d.x, 0.045, d.z)), 5);
};

export function seaMaterial() {
  const m = new MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const p = positionWorld.xz, t = time.mul(float(1).sub(U.calm)), far = positionWorld.sub(cameraPosition).length();
    const g = (s: number, x: number, z: number) => texture(noise, p.mul(s).add(vec2(t.mul(x), t.mul(z)))).gb.sub(0.5);
    const near = smoothstep(420, 20, far), wide = texture(noise, p.mul(0.0017).add(t.mul(0.0006))).r;
    const w = g(0.0023, 0.002, 0.001).mul(0.9).add(g(0.011, 0.006, 0.004).mul(0.85)).add(g(0.043, -0.013, 0.009).mul(0.7)).add(g(0.17, 0.03, 0.022).mul(near.mul(0.6)));
    const calmer = mix(0.6, 0.035, smoothstep(30, 700, far)).mul(wide.mul(0.7).add(0.65));
    const n = normalize(vec3(w.x.mul(calmer), 1, w.y.mul(calmer))), v = normalize(cameraPosition.sub(positionWorld));
    const r = reflect(v.negate(), n).toVar();
    r.y.assign(abs(r.y).add(0.015));
    const f = pow(float(1).sub(max(dot(n, v), 0)), 5).mul(0.96).add(0.02);
    const light = U.sky.mul(0.9).add(U.sunColor.mul(max(U.sun.y, 0)).mul(0.32));
    const deep = mix(color('#0b2b30'), color('#1c4a48'), w.x.add(w.y).mul(0.6).add(0.4)).mul(light).mul(0.55);
    const spark = pow(max(dot(normalize(r), U.sun), 0), mix(900, 160, smoothstep(30, 1500, far))).mul(U.sunColor).mul(2.2);
    return mix(deep, skyAt(normalize(r), mix(1, 4, smoothstep(30, 900, far))), f).add(spark.mul(f.mul(3).add(0.1)));
  })();
  return m;
}

// ---- 땅의 지도 ----
/** R 풀이 돋는 자리, G 풀밭이 있는 자리. island.ts가 그린다. */
export const groundMap = new Texture(blank as unknown as HTMLImageElement);
groundMap.generateMipmaps = false; groundMap.minFilter = LinearFilter; groundMap.flipY = false; groundMap.needsUpdate = true;
export const GROUND = [-375, -565, 790, 1330];
const ground = () => texture(groundMap, positionWorld.xz.sub(vec2(GROUND[0], GROUND[1])).div(vec2(GROUND[2], GROUND[3])));

// ---- 재질의 바탕 ----
/** 사진의 결은 평균이 1이 되게 만들어 두었다(tools/textures.py). */
const grain = (tex: string, at: any = uv()) => { const s = texture(image(`./tex/${tex}.webp`, { repeat: true, lite: `./tex/lite/${tex}.webp` }), at).rgb; return s.mul(s).mul(4); };
function albedo(name: string, at?: any): any {
  const e = entry(name), c = color(e.color);
  return e.tex ? c.mul(grain(e.tex, at)) : c;
}
const relief = (tex: string, at: any = uv()) => texture(image(`./tex/${tex}-n.webp`, { repeat: true, lazy: true }), at);
/** 사진 속 거칠기의 평균. 표의 값이 평균이 되도록 옮긴다. */
const MEAN: Record<string, number> = { plaster: 0.92, oak: 0.53, concrete: 0.74, grass: 0.26, paving: 0.9, slab: 0.54, brick: 0.92, asphalt: 0.53, tile: 0.24, cloth: 0.81, terrazzo: 0.29, bark: 0.9 };
function dress(m: MeshStandardNodeMaterial, name: string, bump = 1) {
  const e = entry(name);
  m.metalnessNode = float(e.metal ?? 0);
  const rough = e.rough ?? (e.tex ? MEAN[e.tex] : 0.7);
  if (e.tex && fine) {
    const n = relief(e.tex), xy = n.xy.mul(2).sub(1);
    m.normalNode = normalMap(vec3(n.xy, max(float(1).sub(dot(xy, xy)), 0.04).sqrt().mul(0.5).add(0.5)), vec2(bump, bump) as any);
    m.roughnessNode = clamp(n.z.sub(MEAN[e.tex]).add(rough), 0.05, 1);
  } else m.roughnessNode = float(rough);
}

/** 창유리. 하늘이 비치고, 안에는 방이 있는 것처럼 보인다. 밤에는 방마다 다른 불빛이 샌다. */
function paneMaterial(name: string) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.04 });
  const n = normalWorldGeometry, q = positionWorld, side = step(abs(n.x), abs(n.z));
  // 판유리는 조금씩 휘어 있어 비친 풍경이 일그러진다.
  const pane = floor(mix(q.z, q.x, side).div(1.5)), tilt = vec2(hash(pane.add(51)), hash(pane.add(87))).sub(0.5).mul(0.02), w = texture(noise, vec2(mix(q.z, q.x, side), q.y).mul(0.045)).a.sub(0.5).mul(0.03);
  m.normalNode = transformNormalToView(normalize(n.add(vec3(tilt.x.add(w), tilt.y, tilt.x.add(w)))));
  m.colorNode = color('#0c1012');
  m.emissiveNode = Fn(() => {
    if (name === 'pool') return color('#000000');
    // 유리 뒤에 폭 5 m, 높이 3.4 m, 깊이 6 m의 방이 이어진다고 보고 시선이 닿는 면을 고른다.
    const v = normalize(q.sub(cameraPosition)), along = mix(v.z, v.x, side), deep = max(abs(mix(v.x, v.z, side)), 0.02), up = v.y, u = mix(q.z, q.x, side).div(5), h = q.y.div(3.4);
    const cell = floor(u).add(floor(h).mul(37)).add(400), fu = fract(u).mul(5), fh = fract(h).mul(3.4);
    const tx = select(along.greaterThan(0), float(5).sub(fu), fu).div(max(abs(along), 0.001)), ty = select(up.greaterThan(0), float(3.4).sub(fh), fh).div(max(abs(up), 0.001)), tz = float(6).div(deep);
    const t = min(tx, min(ty, tz)), back = step(tz, min(tx, ty)), lid = step(ty, min(tx, tz)), far = t.mul(deep).div(6);
    const wall = mix(color('#8f887c'), color('#b9ab97'), hash(cell.add(9))).mul(mix(1, 0.8, back)).mul(mix(1, select(up.greaterThan(0), 1.15, 0.55), lid));
    const day = U.sky.mul(exp(far.mul(-2.1))).mul(0.34);
    const on = step(0.45, hash(cell)).mul(U.night), lamp = color('#ffcf94').mul(on).mul(mix(1.05, 0.6, far));
    const tube = lid.mul(step(0, up)).mul(smoothstep(0.18, 0.1, abs(fract(far.mul(3)).sub(0.5)))).mul(on).mul(2);
    return wall.mul(day.add(lamp)).add(color('#fff0d8').mul(tube)).mul(0.8);
  })();
  return m;
}

export type Tact = 'dot' | 'x' | 'z' | 'edge';
/** 점자블록: 30 cm 도자기 판. 점형은 윗면이 평평한 돌기 서른여섯, 선형은 끝이 둥근 막대 넷(x나 z로 뻗는다). uv는 m로 잰 자리다.
 *  돌기의 옆면은 기울기로, 밑동은 틈의 그늘로, 윗면은 밟혀 닳은 색으로 그리고, 판 사이의 줄눈에는 때가 낀다. */
function tactile(kind: Tact) {
  if (kind === 'edge') return { a: color(entry('tactedge').color).mul(texture(noise, positionWorld.xz.mul(1.7)).a.mul(0.4).add(0.75)) as any, normal: vec3(0, 1, 0) as any, rough: float(0.95) as any }; // 블록을 바닥에 묻고 채운 둘레의 줄눈
  const p = uv(), t = p.div(0.3), cell = floor(t).add(500), g = fract(t).mul(0.3), px = max(fwidth(p.x), fwidth(p.y)), near = smoothstep(0.022, 0.006, px);
  let d: any, dir: any, r1: number, r0: number;   // 돌기 가운데에서 잰 거리와 방향, 윗면과 밑동의 반지름
  if (kind === 'dot') { const c = fract(g.div(0.05)).sub(0.5).mul(0.05); d = c.length(); dir = c.div(max(d, 0.0001)); r1 = 0.0105; r0 = 0.0165; }
  else {
    const across = kind === 'z' ? g.x : g.y, long = kind === 'z' ? g.y : g.x, u = fract(across.div(0.075)).sub(0.5).mul(0.075), v = long.sub(0.15), e = max(abs(v).sub(0.122), 0).mul(v.sign());
    d = vec2(u, e).length(); dir = (kind === 'z' ? vec2(u, e) : vec2(e, u)).div(max(d, 0.0001)); r1 = 0.0115; r0 = 0.0175;
  }
  const soft = max(px, 0.0012), top = smoothstep(float(r1).add(soft), float(r1).sub(soft.mul(0.4)), d), wall = smoothstep(float(r1).sub(soft), float(r1).add(0.0015), d).mul(smoothstep(float(r0).add(soft), float(r0).sub(0.0015), d)).mul(near);
  const rim = min(min(g.x, float(0.3).sub(g.x)), min(g.y, float(0.3).sub(g.y))), joint = smoothstep(max(px, 0.0025), 0.001, rim).mul(smoothstep(0.05, 0.012, px)), round = smoothstep(0.007, 0.0025, rim).mul(near);
  const w = positionWorld.xz, dirt = texture(noise, w.mul(0.23)).a, blot = texture(noise, w.mul(0.05).add(0.3)).r, fleck = texture(noise, p.mul(2.3)).a, own = hash(cell.x.add(cell.y.mul(131)));
  const under = smoothstep(r0 + 0.012, r0, d).mul(float(1).sub(top)).mul(near);   // 돌기 밑동의 그늘과 때
  const share = kind === 'dot' ? 0.16 : 0.34, high = mix(share, top, near);
  let a = mix(color('#ae8634'), color('#c39a44'), own.mul(0.45).add(blot.mul(0.55))).mul(fleck.mul(0.22).add(0.88)).mul(dirt.mul(0.3).add(0.83)) as any;
  a = mix(a, color('#cfae68').mul(fleck.mul(0.2).add(0.88)), high.mul(0.5)).mul(float(1).sub(under.mul(0.34)));
  a = mix(a, color('#6f675a'), joint.mul(0.85));
  const gx = min(g.x, float(0.3).sub(g.x)).lessThan(min(g.y, float(0.3).sub(g.y))), edge = select(gx, vec2(g.x.sub(0.15).sign(), 0), vec2(0, g.y.sub(0.15).sign()));
  const tilt = dir.mul(wall).mul(0.75).add(edge.mul(round).mul(0.35));
  return { a, normal: normalize(vec3(tilt.x, 1, tilt.y)), rough: clamp(float(0.52).sub(high.mul(0.12)).add(dirt.mul(0.18)).add(joint.mul(0.3)), 0.3, 0.95) };
}

/** 무늬 좌표에서 구한 기울기를 바닥에 놓인 방향으로 돌린다. 비스듬히 깔린 블록도 해가 드는 쪽이 맞게 빛난다. */
function turned(n: any) {
  const px = dFdx(positionWorld), py = dFdy(positionWorld), a = dFdx(uv()), b = dFdy(uv()), s = a.x.mul(b.y).sub(a.y.mul(b.x)).sign();
  const u = px.mul(b.y).sub(py.mul(a.y)).mul(s), v = py.mul(a.x).sub(px.mul(b.x)).mul(s), one = (t: any) => t.xz.div(max(t.xz.length(), 1e-7));
  const flat = one(u).mul(n.x).add(one(v).mul(n.z));
  return normalize(vec3(flat.x, n.y, flat.y));
}

/** 거의 같은 높이에 겹쳐 까는 것을 층만큼 눈 쪽으로 당긴다. 기울기에 비례하는 polygonOffsetFactor는 비스듬한 바닥을 몇 미터씩 당겨 실내 벽을 뚫고 나오므로 쓰지 않는다. */
export function pull(m: any, layer: number) {
  m.polygonOffset = true; m.polygonOffsetUnits = -layer * 4;
  m.vertexNode = cameraProjectionMatrix.mul(vec4(positionView.mul(1 - layer * 0.0008), 1));
}

/** 폭이 2h인 띠가 화소를 덮는 만큼. w는 화소의 폭이라 멀리 있는 가는 선도 끊기지 않고 옅어진다. */
const cover = (x: any, h: any, w: any) => clamp(min(x.add(w.mul(0.5)), h).sub(max(x.sub(w.mul(0.5)), float(h).negate())).div(max(w, 0.0001)), 0, 1);
/** 되풀이되는 띠: 주기 p 가운데 2h만큼 */
const every = (x: any, p: number, h: number, w: any) => mix(cover(fract(x.div(p)).sub(0.5).mul(p), float(h), w), (2 * h) / p, smoothstep(p * 0.5, p * 1.5, w));

export interface Street {
  half: number; main: boolean;
  crossings: number[][];   // [s, 반너비]
  gaps: number[][];        // 차선을 긋지 않는 구간 [s0, s1]
  stops: number[][];       // 정지선 [s, 쪽(동쪽이 +)]
  arms: number[][];        // 다른 길이 붙어 연석이 끊긴 구간 [s0, s1]
  pockets: number[][];     // 왼쪽으로 도는 차로 [s0, s1]
  dry: number[][]; solid: number[][]; // 빗물받이와 맨홀을 두지 않는 구간 [s0, s1]. 둔 자리에는 모형(ground.ts의 irons)이 들어간다
}
/** 차도. 차선, 건널목, 빗물받이, 맨홀, 닳은 자국을 모두 그린다. lane은 (가운데에서 왼쪽으로 벗어난 거리, 길을 따라 잰 거리)다.
 *  규격은 우리나라 노면표시를 따랐다: 노란 중앙선, 흰 차선(칠 3 m, 빈 곳 5 m), 폭 45 cm의 건널목 줄, 정지선. o가 없으면 아스팔트만 깐다. */
export function roadMaterial(o: Street | null) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), lane = attribute('lane', 'vec2') as any, q = positionWorld.xz, at = q.div(2.2), main = !!o?.main;
  pull(m, 1);
  const x = lane.x, s = lane.y, ax = abs(x), wx = fwidth(x), ws = fwidth(s), zero = float(0) as any;
  const within = (l: number[][]) => l.reduce((v, [a, b]) => max(v, step(a, s).mul(step(s, b))), zero);
  const blot = texture(noise, q.mul(0.021)).r, mid = texture(noise, q.mul(0.11)).r, fleck = texture(noise, q.mul(0.9)).a;
  // 바퀴가 지나는 자리는 닳아 매끈하고 밝으며, 그 사이에는 기름때가 앉는다.
  const from = main ? abs(ax.sub(5.25)).sub(1.625) : ax.sub(1.55), wheel = o ? exp(abs(abs(from).sub(0.78)).div(0.3).pow(2).negate()) : zero, oil = o ? exp(from.div(0.32).pow(2).negate()) : zero;
  let col = mix(color('#6a6966'), color('#514f4d'), blot).mul(mid.mul(0.3).add(0.82)).mul(wheel.mul(0.13).add(1)).mul(float(1).sub(oil.mul(0.17))) as any;
  col = col.mul(grain('asphalt', at)); // 새 섬의 도로라 덧씌운 자리, 이음매, 갈라진 금은 그리지 않는다
  let paint: any = zero, gut: any = zero;
  if (o) {
    // 녹여 붙인 도료: 두툼하고 고르게 덮이며, 바퀴가 지나는 자리만 잔금처럼 조금 닳는다
    const worn = float(1).sub(smoothstep(0.62, 0.8, fleck).mul(wheel.mul(0.3).add(0.06))), E = main ? 8.55 : 3.05, open = float(1).sub(within(o.gaps));
    const arm = within(o.arms).mul(step(0, x)), turn = within(o.pockets).mul(step(x, 0));
    const zebra = o.crossings.reduce((v, [c, h]) => max(v, cover(s.sub(c), float(h), ws)), zero).mul(every(x.add(0.45), 0.9, 0.225, wx)).mul(step(ax, main ? 8.6 : 4.6));
    const near = o.stops.reduce((v, [c]) => max(v, step(abs(s.sub(c)), 26)), zero);   // 정지선 앞에서는 차로를 바꾸지 못하게 실선이다
    const lanes = main ? cover(ax.sub(5.25), float(0.075), wx).mul(mix(every(s, 8, 1.5, ws), 1, near)) : zero, edge = cover(ax.sub(E), float(0.075), wx).mul(float(1).sub(arm));
    const stop = o.stops.reduce((v, [c, e]) => max(v, cover(s.sub(c), float(0.2), ws).mul(step(main ? 1.9 : 0.15, x.mul(e))).mul(step(x.mul(e), E))), zero);
    const left = main ? cover(ax.sub(1.9), float(0.075), wx) : cover(ax, float(0.075), wx);
    const white = max(max(zebra, stop), max(max(lanes, edge), left.mul(turn)).mul(open)).mul(worn).mul(0.94), yellow = left.mul(float(1).sub(turn)).mul(open).mul(worn).mul(0.95);
    const coat = texture(noise, q.mul(3.1)).g.mul(0.07).add(mid.mul(0.06)).add(0.9).sub(wheel.mul(0.05));
    col = mix(mix(col, color('#e6e4dc').mul(coat), white), color('#e6a714').mul(coat), yellow);
    // 길어깨의 콘크리트 물길과 빗물받이(20 m마다)
    const H = o.half; gut = smoothstep(H - 0.51, H - 0.49, ax).mul(float(1).sub(arm)).mul(main ? 1 : within([[H + 12, 1e6]]));
    const bed = mix(color('#96928a'), color('#78746c'), mid).mul(grain('concrete', q.div(2.7))).mul(float(1).sub(cover(fract(s).sub(0.5), float(0.008), ws).mul(0.5))).mul(smoothstep(H, H - 0.14, ax).mul(0.25).add(0.75));
    col = mix(col, bed, gut);
    // 빗물받이(20 m마다)와 맨홀(46 m마다, 차로의 가운데)이 들어갈 자리를 뚫는다. 둘레에는 줄눈만 남는다.
    const gz = abs(fract(s.div(20)).sub(0.5).mul(20)), gx = abs(ax.sub(H - 0.25)), pitAt = gut.mul(float(1).sub(within(o.dry)));
    const mc = floor(s.div(46).add(0.31)), mz = fract(s.div(46).add(0.31)).sub(0.5).mul(46), mr = vec2(x.sub(main ? select(fract(mc.mul(0.5)).greaterThan(0.25), 6.875, -3.625) : float(1.5)), mz).length(), lidAt = float(1).sub(within(o.solid));
    const hole = max(step(gz, 0.518).mul(step(gx, 0.218)).mul(pitAt), step(mr, 0.37).mul(lidAt));
    const joint = max(step(gz, 0.528).mul(step(gx, 0.228)).mul(pitAt), smoothstep(0.392, 0.38, mr).mul(lidAt));
    // 모형은 가까이에만 둔다(island.ts의 nearIron). 멀리서는 쇠의 색만, '가벼움' 화질에서는 늘 살과 테두리를 그림으로 칠한다(구멍을 뚫으면 느려진다).
    const far = fine ? step(40, positionWorld.sub(cameraPosition).length()) : float(1);
    if (fine) m.maskNode = hole.mul(float(1).sub(far)).lessThan(0.5);
    const bars = fine ? float(1) : mix(step(0.3, fract(gz.div(0.034))), smoothstep(0.012, 0.004, abs(mr.sub(0.325))).mul(-0.5).add(1), step(mr, 0.37).mul(lidAt));
    col = mix(col.mul(joint.mul(-0.6).add(1)), color('#45423f').mul(bars.mul(0.7).add(0.3)), hole.mul(far));
    paint = max(white, yellow);
  }
  m.colorNode = col;
  const n = fine ? relief('asphalt', at) : null, rough = float(0.9).sub(wheel.mul(0.12)).sub(paint.mul(0.28));
  if (n) {
    const xy = n.xy.mul(2).sub(1), k = float(1).sub(max(paint.mul(0.72), gut));
    m.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(xy.x, 0, xy.y).mul(k).mul(0.8))));
    m.roughnessNode = clamp(n.z.sub(MEAN.asphalt).mul(0.6).add(rough), 0.2, 1);
  } else m.roughnessNode = rough;
  return m;
}

/** 콘크리트 띠에 묻은 홈 레일. lane.x는 선로 가운데에서 벗어난 거리 */
export function railMaterial(layer: number) {
  const m = new MeshStandardNodeMaterial(), lane = attribute('lane', 'vec2') as any, q = positionWorld.xz, x = abs(lane.x).sub(0.7525), w = fwidth(lane.x), ws = fwidth(lane.y);
  pull(m, layer);
  const head = cover(x, float(0.034), w), groove = cover(x.add(0.056), float(0.022), w), lip = cover(x.add(0.086), float(0.009), w), rubber = max(cover(x.sub(0.045), float(0.011), w), cover(x.add(0.104), float(0.01), w));
  const mid = texture(noise, q.mul(0.13)).r, rust = exp(abs(x.add(0.02)).mul(-9)).mul(0.5).mul(texture(noise, vec2(lane.y.mul(0.05), 0.3)).r.mul(0.7).add(0.5));
  const joint = cover(fract(lane.y.div(4)).sub(0.5).mul(4), float(0.012), ws).mul(0.55), edge = smoothstep(0.34, 0.27, abs(x)).mul(0.3).add(0.7);
  const bed = mix(mix(color('#a19c92'), color('#85807a'), mid), color('#6e5240'), rust).mul(grain('concrete', q.div(2.7))).mul(float(1).sub(joint)).mul(edge);
  const shine = smoothstep(0.034, 0.02, abs(x));   // 바퀴가 닿는 윗면만 반들거린다
  const steel = mix(color('#5c4a3e'), color('#c9c7c2'), shine);
  m.colorNode = mix(mix(mix(bed, color('#1c1b1a'), rubber), steel, max(head, lip.mul(0.8))), color('#060606'), groove);
  m.metalnessNode = head.mul(shine).mul(0.95); m.roughnessNode = mix(0.88, 0.24, head.mul(shine));
  return m;
}

/** 트램. 점마다 담아 온 구석의 그늘(shade)로 틈과 의자 밑을 어둡게 한다. 안은 창으로 드는 하늘빛과 천장 등으로 밝힌다. */
function tramMaterial(name: string): NodeMaterial {
  const e = entry(name), c = color(e.color);
  if (e.emit) {
    const m = new MeshBasicNodeMaterial(), k = name === 'headlamp' ? mix(1.5, 7, U.night) : name === 'taillamp' ? mix(0.7, 3, U.night) : name === 'tramcyan' ? mix(1.1, 1.4, U.night) : name === 'tramsig' ? mix(1.5, 4, U.night) : name === 'tramauto' ? mix(1.3, 2.6, U.night) : mix(1.05, 1.5, U.night);
    m.colorNode = c.mul(k); return m;
  }
  const v = attribute('color', 'vec4') as any, open = v.r.pow(1.25);
  if (name === 'tramglass') {
    const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.06, transparent: true, depthWrite: false });
    const slant = float(1).sub(abs(dot(normalize(positionWorld.sub(cameraPosition)), normalWorldGeometry)));
    m.colorNode = c; m.opacityNode = mix(0.5, 0.96, slant.pow(3));
    m.outputNode = vec4(min(output.rgb, vec3(1.1)), output.a) as any; return m;   // 해가 비친 점이 눈부시게 번지지 않게 한다
  }
  const lamp = color('#fff0d6').mul(mix(0.16, 0.85, U.night)), up = normalWorldGeometry.y;
  if (['cabin', 'tramseat', 'tramfloor', 'tramyellow', 'tramorange', 'trambutton'].includes(name)) {
    const m = new MeshBasicNodeMaterial(), side = float(1).sub(abs(up)).mul(0.16), a = e.tex ? c.mul(grain(e.tex)) : c;
    const sky = U.sky as any, day = mix(sky, vec3(dot(sky, vec3(0.3, 0.55, 0.15))), 0.65).mul(up.mul(0.16).add(0.62).add(side));
    m.colorNode = a.mul(day.add(lamp.mul(up.mul(0.2).add(0.8)))).mul(open.mul(0.9).add(0.1)); return m;
  }
  const m = new MeshStandardNodeMaterial();
  m.metalnessNode = float(e.metal ?? 0); m.colorNode = c.mul(open.mul(0.7).add(0.3)); m.aoNode = open;
  // 도장은 아주 살짝 우글거려 비친 하늘이 흔들린다.
  if (name.startsWith('trambody')) { // 은색 차체를 두르는 검은 유리 띠와 그 안쪽의 가는 파란 선. 무늬 좌표는 [띠 끝에서 잰 거리, 높이]다.
    const r = name === 'trambodyf' ? 0.27 : 0.07, at = uv(), p = vec2(float(r + 1).sub(at.x.mul(8)), abs(float(1).sub(at.y).mul(4).sub(1.815)).sub(1.175 - r));
    const d = max(p, vec2(0)).length().add(min(max(p.x, p.y), 0)).sub(r), w = fwidth(d).max(0.0005), band = smoothstep(w, w.negate(), d), line = smoothstep(w, w.negate(), abs(d.add(0.052)).sub(0.012));
    const blue = (color as any)(entry('tramblue').color), paint = mix(mix(c, color(entry('tramblack').color), band), blue, line), dim = open.mul(0.7).add(0.3);
    m.colorNode = paint.mul(dim); m.roughnessNode = mix(e.rough ?? 0.4, 0.12, band); m.metalnessNode = float(1).sub(band).mul(0.35); m.aoNode = open;
    m.emissiveNode = paint.mul(color('#ffd9a8')).mul(U.night).mul(0.05).add(blue.mul(line).mul(U.night).mul(0.5));
    m.outputNode = vec4(min(output.rgb, vec3(1.6)), output.a) as any; return m;
  }
  const inside = name === 'tramskirt' || name === 'tramrail'; m.roughnessNode = float(e.rough ?? 0.5);
  m.emissiveNode = inside ? c.mul(lamp).mul(open).mul(0.3) : c.mul(color('#ffd9a8')).mul(U.night).mul(0.05);
  m.outputNode = vec4(min(output.rgb, vec3(1.6)), output.a) as any;
  return m;
}
/** 트램 밑의 그늘 */
export function shadeMaterial() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), d = abs(uv().sub(0.5)).mul(2);
  pull(m, 5); m.colorNode = color('#000000');
  m.opacityNode = smoothstep(1, 0.5, d.x).mul(smoothstep(1, 0.8, d.y)).mul(0.72);
  return m;
}

/** 등이 비추지 않는 것: 연석과 분리대, 다리와 물가의 구조물, 기둥과 난간. 건물의 벽만 아래에서 비춘다. */
const outdoor = new Map<string, NodeMaterial>();
/** 바깥에 쓰는 재질. 햇빛과 하늘빛은 실시간이고, 밤에는 벽 아래쪽을 비추는 등을 흉내 낸다. */
/** 포치 천장의 등이 바닥과 벽에 떨구는 빛. 등은 아래로만 비추고, 면이 기울고 멀수록 어두워진다. 등마다 [가운데 x, 높이, z, 길이의 반(x), 길이의 반(z), 세기, 서쪽 끝] */
const PORCH = plan.canopies.map((c, i) => { const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, wide = c.x1 - c.x0 > c.z1 - c.z0; return i ? [cx, c.y0, cz, wide ? 0.6 : 0, wide ? 0 : 0.6, 1.5, c.y0 > 4 ? -24 : -99] : [0, c.y0, 16.24, 3.6, 0, 5.2, -99]; });
function porchLight(): any {
  const p = positionWorld, n = normalWorldGeometry; let sum: any = float(0);
  for (const [x, y, z, hx, hz, k, west] of PORCH) {
    const q = vec3(clamp(p.x, x - hx, x + hx), y, clamp(p.z, z - hz, z + hz)), d = q.sub(p), far = max(d.length(), 0.55), r2 = far.mul(far), l = d.div(far);
    sum = sum.add(max(l.y, 0).mul(max(dot(n, l), 0)).div(r2).mul(k).mul(smoothstep(9, 5, far)).mul(step(west, p.x)));
    sum = sum.add(step(0.5, n.y.negate()).mul(step(abs(p.y.sub(y)), 0.12)).mul(smoothstep(3.2, 0.4, d.xz.length())).mul(k * 0.018)); // 바닥에서 되비쳐 천장에 닿는 빛
  }
  return color('#ffdcae').mul(sum).mul(U.night);
}
export function outside(name: string, layer = 0) {
  const key = name + layer, old = outdoor.get(key);
  if (old) return old;
  let m: NodeMaterial;
  if (/^(tram|cabin|headlamp|taillamp)/.test(name)) m = tramMaterial(name);
  else if (name === 'glass' || name === 'pane') m = paneMaterial(name);
  else if (entry(name).emit) {
    m = new MeshBasicNodeMaterial();
    (m as MeshBasicNodeMaterial).colorNode = color(entry(name).color).mul(mix(0.9, 2.6, U.night));
  } else {
    const s = m = new MeshStandardNodeMaterial(), q = positionWorld;
    dress(s, name);
    const flat = abs(normalWorldGeometry.y), wall = smoothstep(0.7, 0.3, flat), along = q.x.add(q.z);
    // 오래 쓴 티: 넓은 얼룩, 벽을 타고 내린 빗물 자국, 땅에 닿는 곳의 때
    const blot = texture(noise, q.xz.mul(0.021)).r.mul(0.6).add(texture(noise, q.xz.mul(0.13)).r.mul(0.4)).sub(0.5);
    const rain = smoothstep(0.52, 0.8, texture(noise, vec2(along.mul(0.21), q.y.mul(0.012))).r), foot = exp(max(q.y, 0).mul(-2.6));
    const shiny = (entry(name).metal ?? 0) > 0.3 || (entry(name).rough ?? 1) < 0.4;
    const aged = mix(blot.mul(shiny ? 0.12 : 0.42).add(1), float(1).sub(rain.mul(shiny ? 0.07 : 0.16)).sub(foot.mul(shiny ? 0 : 0.2)), wall);
    const a = albedo(name).mul(aged).toVar();
    s.colorNode = a; s.emissiveNode = a.mul(porchLight());
    if (name === 'pylon' || name === 'cable') { // 마창대교: 4 m마다 이어 친 자국, 바닷물이 닿는 자리의 때, 밤에 상판과 기초의 등이 비추는 빛
      const h = q.y.add(4.6), lift = name === 'pylon' ? smoothstep(0.1, 0.03, abs(h.div(4).fract().sub(0.5)).mul(4)).mul(smoothstep(0.5, 0.15, fwidth(h))).mul(wall) : float(0);
      const tone = name === 'pylon' ? hash(floor(h.div(4).add(0.5)).add(500)).mul(0.07).add(0.95).mul(lift.mul(-0.16).add(1)).mul(mix(0.62, 1, smoothstep(0.4, 3.2, h))) : float(1);
      s.colorNode = a.mul(tone);
      const up = h.sub(68.4), glow = name === 'pylon' ? smoothstep(-0.5, 2, up).mul(exp(max(up, 0).mul(-0.013))).add(smoothstep(0, -3, up).mul(exp(h.mul(-0.03))).mul(0.5)) : exp(max(up, 0).mul(-0.03)).mul(0.25);
      s.emissiveNode = color('#fff0da').mul((s.colorNode as any).mul(glow).mul(U.night).mul(0.62));
    }
    if (name === 'cable') { // 한 점보다 가늘어지면 한 점 굵기로 넓히고 그만큼 옅게 해서, 끊긴 점선처럼 보이지 않게 한다
      const far = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.sub(cameraPosition).length(), r = float(0.1), wide = max(r, far.div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y)).mul(1.15)).toVar();
      m.positionNode = positionLocal.add(normalLocal.mul(wide.sub(0.13)).div(modelScale.x)); m.transparent = true;
      const see = cameraPosition.sub(q).length(); m.opacityNode = clamp(r.div(max(r, see.div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y)).mul(1.15))).mul(1.25), 0, 1);
    }
    if (name === 'machroad') s.emissiveNode = a.mul(color('#ffdfb4')).mul(U.night).mul(0.35);
    if (name === 'zinc' && fine) { const seam = floor(along.div(0.93)); s.roughnessNode = float(0.42).add(hash(seam.add(3000)).mul(0.14)).add(blot.mul(0.2)); s.colorNode = a.mul(hash(seam.add(1000)).mul(0.14).add(0.93)); }
    if (name.startsWith('tact')) { const d = tactile(name === 'tactedge' ? 'edge' : name === 'tactx' ? 'x' : name === 'tactz' ? 'z' : 'dot'); s.colorNode = d.a; s.roughnessNode = d.rough; s.normalNode = transformNormalToView(name === 'tactedge' ? d.normal : turned(d.normal)); }
    if (layer) pull(m, layer);
  }
  m.shadowSide = 2;
  outdoor.set(key, m);
  return m;
}

/** 풀밭의 색. 짧게 깎은 잔디라 따로 선 풀포기는 두지 않는다. */
export const lawnTint = (p: any) => {
  const spots = texture(noise, p.mul(0.006)).r, mid = texture(noise, p.mul(0.037)).r, dry = smoothstep(0.42, 0.75, spots.mul(0.6).add(mid.mul(0.4)));
  return mix(color('#6a7f3c'), color('#8d8b50'), dry).mul(mid.mul(0.35).add(0.82));
};
/** hole이 있으면 G가 비어 있는 자리(차도와 낮춘 보도)를 뚫는다. */
export function grassMaterial(hole = false) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 });
  const p = positionWorld.xz, turn = vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)));
  if (hole) m.maskNode = (ground() as any).g.greaterThan(0.5);
  // 같은 무늬가 되풀이되어 보이지 않게 크기와 방향이 다른 두 겹을 얼룩으로 섞는다.
  const pick = smoothstep(0.4, 0.6, texture(noise, p.mul(0.05)).a);
  m.colorNode = mix(grain('grass', p.mul(0.5)), grain('grass', turn.mul(0.21)), pick).mul(lawnTint(p));
  if (fine) m.normalNode = transformNormalToView(normalize(vec3(relief('grass', p.mul(0.5)).x.sub(0.5).mul(1.1), 1, relief('grass', p.mul(0.5)).y.sub(0.5).mul(1.1))));
  return m;
}

/** 육지의 집과 아파트. 창은 무늬로 그리고, 멀어서 뭉개질 크기가 되면 평균색으로 바뀐다. */
export function townMaterial() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  const n = normalWorldGeometry, q = positionWorld, side = step(abs(n.y), 0.5), along = mix(q.x, q.z, step(abs(n.z), abs(n.x)));
  const tint = attribute('tint', 'vec3'), own = hash(floor(tint.x.mul(991)).add(floor(tint.y.mul(613)))), wide = mix(3.1, 4.3, own);
  const g = vec2(along.div(wide), q.y.div(2.85)), f = fract(g), cell = floor(g.x).add(floor(g.y).mul(61));
  const sharp = smoothstep(0.8, 0.2, max(fwidth(g.x), fwidth(g.y)));
  // 아파트의 새시: 층마다 난간과 유리, 세대 사이의 벽. 커튼이 걸린 집과 어두운 집이 섞여 있다.
  const win = smoothstep(0.14, 0.17, f.x).mul(smoothstep(0.86, 0.83, f.x)).mul(smoothstep(0.24, 0.28, f.y)).mul(smoothstep(0.84, 0.8, f.y)).mul(side);
  const bar = smoothstep(0.03, 0.015, abs(f.x.sub(0.5))).mul(win), slab = smoothstep(0.94, 0.97, f.y).mul(side);
  const drape = hash(cell.add(700)), glass = mix(color('#2a3337'), color('#8d8c86'), smoothstep(0.55, 1, drape).mul(0.7));
  const dirt = texture(noise, vec2(along.mul(0.043), q.y.mul(0.009))).r.mul(0.3).add(0.78), roof = texture(noise, q.xz.mul(0.05)).a.mul(0.4).add(0.7);
  const wall = tint.mul(0.74).mul(dirt).mul(float(1).sub(slab.mul(0.16).mul(sharp)));
  const k = mix(side.mul(0.36), win.mul(float(1).sub(bar)), sharp);
  m.colorNode = mix(mix(tint.mul(0.6).mul(roof), wall, side), mix(color('#6a7070'), glass, sharp), k.mul(0.78));
  m.roughnessNode = mix(0.9, 0.12, win.mul(sharp).mul(step(drape, 0.7)));
  const lit = step(0.52, hash(cell.add(5000))), warm = mix(color('#ffb86a'), color('#ffe9c8'), hash(cell.add(90)));
  m.emissiveNode = warm.mul(U.night).mul(mix(side.mul(0.11), win.mul(lit).mul(hash(cell.add(31)).mul(0.7).add(0.3)), sharp)).mul(0.9);
  return m;
}

export function hillMaterial() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  const p = positionWorld.xz, wide = texture(noise, p.mul(0.0011)).r, crown = texture(noise, p.mul(0.011)), leafy = texture(noise, p.mul(0.034));
  // 멀리서 본 숲: 나무 하나하나의 둥근 머리가 만드는 얼룩과 요철
  const woods = mix(mix(color('#2b3a22'), color('#4b4f2c'), wide), color('#5d5133'), smoothstep(0.62, 0.8, texture(noise, p.mul(0.004)).r)).mul(crown.a.mul(0.7).add(leafy.a.mul(0.6)).add(0.36));
  const flat = mix(color('#7f7c6c'), color('#9b9685'), wide), wild = smoothstep(700, 1000, positionWorld.z), tall = smoothstep(mix(14, -12, wild), mix(46, 2, wild), positionWorld.y.add(crown.r.mul(12))); // 마창대교 쪽 뭍은 물가까지 숲이다
  m.colorNode = mix(flat, woods, tall);
  const slope = (s: number, k: number) => { const f = (x: number, z: number) => texture(noise, p.add(vec2(x, z)).mul(s)).a; return vec2(f(k, 0).sub(f(-k, 0)), f(0, k).sub(f(0, -k))); };
  const soft = (s: number) => smoothstep(0.02, 0.004, max(fwidth(p.x), fwidth(p.y)).mul(s));
  const b = slope(0.011, 3).mul(soft(0.011)).add(slope(0.034, 1).mul(0.6).mul(soft(0.034))).mul(tall).mul(-1.5);
  m.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(b.x, 0, b.y))));
  return m;
}

/** 돝섬의 땅과 시설: 자리마다 정한 색에 잔 얼룩을 얹고, 물가는 젖은 바위로 어둡게 한다. */
export function isleMaterial() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 }), p = positionWorld;
  const grain = texture(noise, p.xz.mul(0.02)).a.mul(0.5).add(texture(noise, p.xz.mul(0.11)).a.mul(0.5)).add(0.5);
  m.colorNode = attribute('tint', 'vec3').mul(grain).mul(smoothstep(-5.2, -3.2, p.y).mul(0.6).add(0.4));
  return m;
}

// ---- 실내 ----
export type Room = 'lobby' | 'hall' | 'hall2' | 'after' | 'refuge';
export const ROOMS: Room[] = ['lobby', 'hall', 'after', 'hall2', 'refuge'];
/** 방마다 한 점에서 둘러본 그림. 반짝이는 재질에 방이 비친다. scene.ts가 채운다. */
export const mirrorOf: Record<Room, any> = { lobby: null, hall: null, hall2: null, after: null, refuge: null };
export const probeAt = (r: Room) => { const b = plan.rooms.find((q) => q.id === r)!; return new Vector3((b.x0 + b.x1) / 2, ({ hall: 9, hall2: 4, refuge: 5 } as Record<string, number>)[r] ?? 2.2, (b.z0 + b.z1) / 2); };
const roomBox = (r: Room) => { const b = plan.rooms.find((q) => q.id === r)!; return [vec3(b.x0, 0, b.z0), vec3(b.x1, b.h, b.z1)] as const; };
const empty = new Texture(); empty.image = { width: 0, height: 0 } as any;
/** 방을 상자로 보고, 보는 자리에서 실제로 비칠 곳을 찾아 읽는다. */
function reflection(room: Room, n: any, rough: any, f0: any) {
  const v = normalize(cameraPosition.sub(positionWorld)), r = reflect(v.negate(), n), [lo, hi] = roomBox(room), c = probeAt(room);
  const far = max(hi.sub(positionWorld).div(r), lo.sub(positionWorld).div(r)), t = max(min(far.x, min(far.y, far.z)), 0);
  const d = positionWorld.add(r.mul(t)).sub(vec3(c.x, c.y, c.z));
  const node = pmremTexture(empty, normalize(d), rough); mirrorOf[room] ??= []; mirrorOf[room].push(node);
  const nv = clamp(dot(n, v), 0, 1), fres = pow(float(1).sub(nv), 5);
  return node.mul(mix(f0, max(vec3(float(1).sub(rough)), f0), fres.mul(float(1).sub(rough.mul(0.5))))).mul(isHall(room) ? U.house.mul(0.96).add(0.04) : float(1));
}
/** 요철이 있는 재질의 세계 방향 */
function bumped(name: string, k: number): any {
  const e = entry(name);
  if (!e.tex || !fine) return normalWorldGeometry;
  const n = relief(e.tex).xy.sub(0.5).mul(2 * k), g = normalWorldGeometry;
  // 도면의 면은 모두 축에 나란하므로 무늬 좌표의 방향을 바로 안다(models/lib.py의 quad).
  const ax = step(0.7, abs(g.x)), ay = step(0.7, abs(g.y)), az = float(1).sub(ax).sub(ay);
  return normalize(g.add(vec3(n.x.mul(ay.add(az)), n.y.mul(ax.add(az)), n.x.mul(ax).add(n.y.mul(ay)))));
}
const roughOf = (name: string): any => { const e = entry(name), r = e.rough ?? (e.tex ? MEAN[e.tex] : 0.7); return e.tex && fine ? clamp(relief(e.tex).z.sub(MEAN[e.tex]).add(r), 0.05, 1) : float(r); };
const f0Of = (name: string, a: any) => mix(vec3(0.04), a, entry(name).metal ?? 0);
const lampAt: Record<Room, number> = { lobby: 6, hall: 24, hall2: 8.6, after: 4.4, refuge: 5.9 };
/** 구운 빛에는 방향이 없으므로, 천장 쪽에서 온다고 보고 요철만큼 밝기를 고친다. */
const lean = (room: Room, n: any) => {
  const c = probeAt(room), l = normalize(vec3(room === 'after' ? c.x : mix(positionWorld.x, c.x, 0.35), lampAt[room], room === 'after' ? positionWorld.z : mix(positionWorld.z, c.z, 0.5)).sub(positionWorld));
  const s = (q: any) => dot(q, l).mul(0.5).add(0.62);
  return clamp(s(n).div(s(normalWorldGeometry)), 0.3, 1.8);
};

/** 실내의 껍데기. 미리 구운 빛 두 겹을 지금의 조명과 바깥 밝기로 섞고, 창으로 든 햇빛은 실시간으로 더한다. 퇴장 통로는 창을 가려 햇빛을 받지 않는다(로비 창의 해가 사이의 벽을 지나 비치던 것도 막는다). */
export function baked(room: Room, name: string, mirrored = false) {
  const t = tops as Record<Room, Record<string, number>>, e = entry(name);
  if (e.emit) { const m = new MeshBasicNodeMaterial({ fog: false }); m.colorNode = color(e.color).mul(isHall(room) ? U.house.mul(3).add(0.08) : float(room === 'after' ? 0.6 : 3.2)); return m; }
  const second = isHall(room) ? 'screen' : 'day';
  const layer = (k: string) => { const s = texture(image(`./model/${room}-${k}.webp`), uv(1)).rgb; return s.mul(s).mul(t[room][k]); };
  const light = layer('lamp').mul(isHall(room) ? U.house : float(1)).add(layer(second).mul(isHall(room) ? U.screen : U.sky)).toVar();
  const lit = !mirrored && !isHall(room) && room !== 'after', m: any = lit ? new MeshStandardNodeMaterial({ fog: false }) : new MeshBasicNodeMaterial({ fog: false });
  const a = albedo(name).toVar(), metal = fine ? e.metal ?? 0 : 0, body = a.mul(1 - metal);
  if (mirrored) { m.colorNode = body.mul(light).add(a.mul(metal * 0.4).mul(light)); return m; }
  const strength = ({ plaster: 0.9, oak: 0.8, terrazzo: 0, carpet: 1, hallpanel: 1 } as Record<string, number>)[name] ?? 0.7;
  const n = bumped(name, strength).toVar(), rough = roughOf(name).toVar();
  const glow = min(light.r.add(light.g).add(light.b).mul(1.1), 1); // 어두운 구석에는 밝은 방이 비치지 않는다
  const out = body.mul(light).mul(lean(room, n)).add(name === 'terrazzo' ? vec3(0) : reflection(room, n, rough, f0Of(name, a)).mul(glow));
  if (lit) {
    m.setupEnvironment = () => null; // 바깥 하늘은 이 방에 비치지 않는다
    m.colorNode = body; m.emissiveNode = out; m.roughnessNode = max(rough, 0.25); m.metalnessNode = float(0); m.normalNode = transformNormalToView(n);
  } else m.colorNode = out;
  if (name === 'terrazzo') {
    // 갈아 낸 돌바닥: 바닥 아래에 뒤집어 놓은 방이 비쳐 보인다.
    const v = normalize(cameraPosition.sub(positionWorld)), f = pow(float(1).sub(abs(v.y)), 4);
    m.transparent = true; m.opacityNode = float(0.955).sub(f.mul(0.5)).add(texture(noise, positionWorld.xz.mul(0.4)).a.sub(0.5).mul(0.05));
  }
  return m;
}

/** 실내 바닥에 깐 점자블록. 그 자리 바닥의 구운 빛을 그대로 받는다. on은 바닥의 자리(x, z)를 구운 그림의 자리로 옮기는 [u, v]의 계수 */
export function tactileFloor(room: Room, kind: Tact, on: number[][]) {
  const t = tops as Record<Room, Record<string, number>>, dark = isHall(room), d = tactile(kind), w = positionWorld, m = new MeshStandardNodeMaterial({ fog: false });
  const at = vec2(...(on.map(([a, b, c]) => w.x.mul(a).add(w.z.mul(b)).add(c)) as [any, any])), layer = (k: string) => { const s = texture(image(`./model/${room}-${k}.webp`), at).rgb; return s.mul(s).mul(t[room][k]); };
  const light = layer('lamp').mul(dark ? U.house : float(1)).add(layer(dark ? 'screen' : 'day').mul(dark ? U.screen : U.sky)).toVar(), n = d.normal.toVar(), rough = d.rough.toVar();
  m.setupEnvironment = () => null;
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -8;
  m.colorNode = d.a; m.roughnessNode = rough; m.metalnessNode = float(0); m.normalNode = transformNormalToView(n);
  m.emissiveNode = d.a.mul(light).mul(lean(room, n)).add(reflection(room, n, rough, vec3(0.04)).mul(min(light.r.add(light.g).add(light.b).mul(1.1), 1)));
  return m;
}

/** 실내에서 움직이거나 되풀이되는 것(문, 키오스크, 좌석). 방의 평균 빛으로 비춘다. face가 있으면 문의 안쪽 면은 그 방의 빛을 받아 상영관 불이 꺼지면 함께 어두워지고, out이면 바깥 면은 하늘과 벽등의 빛을 받는다. */
export function probe(room: Room, name: string, face?: { room: Room; out: boolean; axis: string; at: number; dir: number }, flat = false): MeshBasicNodeMaterial {
  if (name === 'clear') return paneGlass(isHall(room));
  if (entry(name).emit) { const m = new MeshBasicNodeMaterial({ fog: false }); m.colorNode = color(entry(name).color).mul(isHall(room) ? 0.9 : 1.7); return m; }
  const m = new MeshBasicNodeMaterial({ fog: false }), a = albedo(name).toVar(), n = normalWorld, metal = fine ? entry(name).metal ?? 0 : 0;
  let light: any;
  if (isHall(room)) {
    const front = max(n.z.negate(), 0).mul(0.75).add(max(n.y, 0).mul(0.35)), foot = flat ? float(1.3) : smoothstep(-0.1, 0.9, fract(positionWorld.y.div(0.45)).mul(0.4).add(n.y.mul(0.5)).add(0.4));
    light = color('#ffe3c4').mul(U.house).mul(n.y.mul(0.55).add(0.45)).mul(foot).mul(0.5).add(color('#fff4e6').mul(U.screen).mul(front).mul(0.5));
  } else if (room === 'after') light = color('#ffe6cc').mul(exp(clamp(positionWorld.z.div(36).add(1), 0, 1).mul(1.77)).mul(0.07)).mul(n.y.mul(0.24).add(0.8)); // 구운 빛처럼 로비로 갈수록 밝아진다
  else light = color('#fff1e0').mul(0.8).add(U.sky.mul(0.18)).mul(n.y.mul(0.24).add(n.z.mul(0.1)).add(0.66));
  m.colorNode = a.mul(1 - metal * 0.9).mul(light).add(reflection(room, n, float(entry(name).rough ?? 0.6), f0Of(name, a)).mul(isHall(room) ? 0.35 : 1));
  if (face?.out) m.colorNode = a.mul(color('#f1efe9').mul(dot(U.sky, vec3(0.3, 0.5, 0.2)).mul(0.42)).add(U.sunColor.mul(max(dot(n, U.sun), 0)).mul(0.12)).add(color('#ffc890').mul(U.night).mul(0.06)));
  if (face) { const o = (face.axis === 'x' ? positionWorld.x : positionWorld.z).sub(face.at).mul(face.dir); m.colorNode = mix(m.colorNode as any, probe(face.room, name, undefined, isHall(face.room)).colorNode as any, step(-0.14, o).mul(step(o, 0.3))); }
  return m;
}

/** 진열장과 승강기의 얇은 유리. 비스듬히 볼수록 조금 더 보인다. */
function paneGlass(dark = false) { // 어두운 방에서는 유리에 비칠 것이 없어 거의 보이지 않는다
  const m = new MeshBasicNodeMaterial({ fog: false, transparent: true, side: 2, depthWrite: false }), v = normalize(cameraPosition.sub(positionWorld));
  m.colorNode = dark ? color('#e9e2d6').mul(U.house.mul(0.3).add(0.03)) : color('#e6efed').mul(0.9); m.opacityNode = pow(float(1).sub(abs(dot(normalWorld, v))), 3).mul(dark ? 0.3 : 0.4).add(dark ? 0.035 : 0.07);
  return m;
}
/** 제 등을 가진 것(승강기). 방의 불이 어두워도 단추와 바닥이 보일 만큼 밝다. */
export function litProbe(room: Room, name: string) {
  const m = probe(room, name);
  if (name === 'clear' || entry(name).emit) return m;
  const n = normalWorld, metal = entry(name).metal ?? 0;
  m.colorNode = (m.colorNode as any).add(albedo(name).mul(1 - metal * 0.55).mul(color('#ffe9d2')).mul(n.y.mul(0.35).add(abs(n.z).mul(0.12)).add(0.5)).mul(U.house.mul(0.5).add(0.1)));
  return m;
}

/** 스크린 앞의 막. 주름이 진 천이라 면의 방향으로만 밝기를 나눈다. */
export function curtainMaterial() {
  const m = new MeshBasicNodeMaterial({ fog: false, side: 2 }), n = normalWorld;
  const fold = abs(n.z).mul(0.75).add(n.x.mul(0.22)).add(0.12), high = clamp(positionWorld.y.div(24), 0, 1);
  m.colorNode = color(entry('curtain').color).mul(fold).mul(U.house.mul(high.mul(0.5).add(0.55)).add(U.screen.mul(0.06)).add(0.012));
  return m;
}
/** 영사기의 빛줄기. 겹친 껍질 몇 장이 먼지에 비친 빛처럼 보인다. */
export function beamMaterial(h: HallId) {
  const m = new MeshBasicNodeMaterial({ fog: false, side: 2, transparent: true, depthWrite: false, blending: 2 }), S = hallOf(h);
  const far = clamp(float(S.port.z).sub(positionWorld.z).div(S.port.z - S.screen.z), 0, 1);
  const dust = texture(noise, positionWorld.xy.mul(0.05).add(vec2(time.mul(0.006), time.mul(0.004)).mul(float(1).sub(U.calm)))).r.mul(0.7).add(0.5);
  const near = smoothstep(2, 11, positionWorld.sub(cameraPosition).length());
  m.colorNode = color('#fff1dc').mul(exp(far.mul(-3.2))).mul(dust).mul(near).mul(U.beam).mul(0.016);
  return m;
}

/** 안이 들여다보이는 유리(시네마테크의 창과 문) */
export function clearGlass() {
  const m = new MeshBasicNodeMaterial({ transparent: true, side: 2, depthWrite: false });
  const v = normalize(cameraPosition.sub(positionWorld));
  const f = pow(float(1).sub(abs(dot(normalWorld, v))), 5).mul(0.85).add(0.075);
  const r = reflect(v.negate(), normalWorld);
  m.colorNode = skyAt(normalize(vec3(r.x, abs(r.y), r.z)), 1).mul(0.9);
  m.opacityNode = f;
  return m;
}

/** 바닥의 안내 화살표. 가는 쪽으로 빛이 흐른다. */
export function arrowMaterial() {
  const m = new MeshBasicNodeMaterial({ fog: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const along = attribute('along', 'float') as Node<'float'>;
  const wave = pow(fract(along.div(9).sub(time.mul(0.45)).negate()), 3);
  m.colorNode = color('#ff5a10').mul(mix(wave.mul(1.4).add(0.9), 1.4, U.calm));
  m.opacityNode = float(0.95);
  return m;
}
export type { MatName };
