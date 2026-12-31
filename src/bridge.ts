// 보도교: 섬 서쪽 산책로에서 건너편 육지의 물가 광장까지. 양쪽 끝의 둥근 고리, 고리마다 바깥으로 기운 기둥과 케이블, 가운데에서 위아래로 엇갈리는 두 갈래가 모양이다.
// 그리는 쪽(models/bridge.py)과 걷는 쪽(ground.ts)이 같은 자료를 쓴다. 높이는 섬 바닥이 0, 바다가 -4.6, 육지가 -2.4다.
import site from './site.json' with { type: 'json' };

/** 상판 한 줄. pts는 가운데 선 [x, y, z], w는 점마다의 너비 */
export interface Strip { id: string; pts: number[][]; w: number[]; steps?: boolean }
export const SHORE = -2.35;                         // 육지 쪽 광장의 높이
export const SLOPE = 1 / 18;                        // 계단이 아닌 길의 가장 가파른 물매. 휠체어로 쉬지 않고 오른다.
const near = { c: [-244.5, 135.2], r: 15.6, y: 0.8 }, far = { c: [-373.2, 103.1], r: 13.4, y: 0.8 }, cross = [-313.5, 118];
export const rings = [near, far];

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a.at(-1)! - b.at(-1)!);
/** 선 위의 가장 가까운 점. 선의 점은 [x, ..., z]이고 사이값도 함께 낸다. */
function onto(line: number[][], x: number, z: number) {
  let best = { d: Infinity, i: 0, t: 0, p: line[0] };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], vx = b[0] - a[0], vz = b.at(-1)! - a.at(-1)!;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a.at(-1)!) * vz) / (vx * vx + vz * vz || 1))), p = mix(a, b, t), d = gap(p, [x, z]);
    if (d < best.d) best = { d, i, t, p };
  }
  return best;
}
/** [선을 따라 잰 거리, 높이]로 적은 물매를 모서리에서 부드럽게 잇는다. 평균을 내는 것이라 가장 가파른 물매는 그대로다. */
const height = (keys: number[][], s: number, soft = 3) => {
  const f = (q: number) => { const i = Math.max(1, keys.findIndex(([k]) => k >= q) === -1 ? keys.length - 1 : keys.findIndex(([k]) => k >= q)), [a, u] = keys[i - 1], [b, v] = keys[i]; return u + (v - u) * Math.max(0, Math.min(1, (q - a) / (b - a))); };
  let sum = 0; for (let k = -6; k <= 6; k++) sum += f(s + (k / 6) * soft); return sum / 13;
};
/** 가운데 선을 1.5 m쯤마다 나누고 높이를 입힌다. */
function strip(id: string, line: number[][], w: number | ((s: number, l: number) => number), keys: (l: number) => number[][], soft?: number): Strip {
  const run = [0]; for (let i = 1; i < line.length; i++) run.push(run[i - 1] + gap(line[i], line[i - 1]));
  const l = run.at(-1)!, n = Math.round(l / 1.5), k = keys(l), pts: number[][] = [], ws: number[] = [];
  for (let j = 0, i = 1; j <= n; j++) { const s = (l * j) / n; while (i < run.length - 1 && run[i] < s) i++; const p = mix(line[i - 1], line[i], (s - run[i - 1]) / (run[i] - run[i - 1])); pts.push([p[0], height(k, s, soft), p[1]]); ws.push(typeof w === 'number' ? w : w(s, l)); }
  return { id, pts, w: ws };
}
const hoop = (id: string, { c, r, y }: typeof near): Strip => { const n = 96, pts = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [c[0] + r * Math.cos(a), y, c[1] + r * Math.sin(a)]; }); return { id, pts, w: pts.map(() => 5) }; };
/** 점들을 매끈하게(캣멀롬) 잇는다. */
const smooth = (p: number[][]) => p.slice(1).flatMap((b, i) => { const a = p[i], o = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 2)]; return Array.from({ length: 8 }, (_, k) => { const t = k / 8; return [0, 1].map((j) => 0.5 * (2 * a[j] + (b[j] - o[j]) * t + (2 * o[j] - 5 * a[j] + 4 * b[j] - c[j]) * t * t + (3 * a[j] - o[j] - 3 * b[j] + c[j]) * t * t * t)); }); }).concat([p.at(-1)!]);

const HIGH = 3.25, LOW = -0.55, FLAT = 12;          // 엇갈리는 자리의 두 높이, 고리와 겹쳐 평평한 길이
const over = [[-255.5, 146.8], cross, [-367, 91.5]], under = [[-245.9, 119.7], cross, [-375.8, 116.4]];
const pass = (l: number[][], y: number) => (all: number) => { const m = gap(l[0], l[1]); return [[0, near.y], [FLAT, near.y], [m, y], [all - FLAT, far.y], [all, far.y]]; };
/** 섬 쪽의 두 입구: 산책로의 바깥 끝에서 바닥과 같은 높이로 시작한다. 하나는 나팔처럼 넓다. */
const GATE = 0.012, gateA = [[-211.4, 143], [-230.6, 140.5]], gateB = [[-213.9, 153.9], [-241.8, 150.6]];
/** 육지 쪽: 넓은 계단과, 물가를 따라 내려가는 긴 비탈길 */
const stairs = [[-387.4, 101.5], [-414.6, 98.4]], ramp = smooth([[-374.4, 89.8], [-385.5, 86], [-398, 78.5], [-412, 68.5], [-427, 57], [-441.5, 44], [-451, 32]]);
export const RISERS = 18, LANDING = 1.4;            // 계단의 단 수와 맨 위의 평평한 길이
export const strips: Strip[] = [
  hoop('near', near), hoop('far', far),
  strip('over', over, 5, pass(over, HIGH)), strip('under', under, 4, pass(under, LOW)),
  strip('gateA', gateA, (s, l) => 6 + 6 * (1 - s / l) ** 2.4 + 2 * Math.max(0, s / l - 0.6) ** 2 / 0.16, (l) => [[0, GATE], [l - 1.4, near.y], [l, near.y]], 0.6),
  strip('gateB', gateB, 4.4, (l) => [[0, GATE], [l - 7, near.y], [l, near.y]], 0.6),
  { ...strip('stairs', stairs, (s, l) => 5.6 + 5 * (s / l) ** 2, (l) => [[0, far.y], [LANDING, far.y], [l, SHORE]], 0.01), steps: true },
  strip('ramp', ramp, 4, (l) => [[0, far.y], [10, far.y], [l - 1, SHORE], [l, SHORE]], 1),
];
const last = strips.at(-1)!.pts;
/** 육지 쪽 광장: 두 물가 사이의 뾰족한 땅. 걷는 사람은 여기까지 간다. */
export const quay = [[-402, 105.5], [-407.5, 92], [-418, 77.5], [last.at(-1)![0] + 1.2, last.at(-1)![2] + 2], [last.at(-1)![0] - 1.6, last.at(-1)![2] - 2.2], [-470, 36], [-474, 92], [-462, 138], [-446, 149.5]];
/** 광장 안의 둥근 잔디밭 */
export const green = { x: -446, z: 88, r: 17 };

const inside = (x: number, z: number, poly: number[][]) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit; } return hit; };
const closed = (l: number[][]) => [...l, l[0]];
const WEST = -200;                                  // 이 선의 동쪽에는 다리가 없다
const EDGE = 0.45;                                  // 난간에서 떨어져 걷는 거리

const hold = (s: Strip, x: number, z: number) => { const e = onto(s.pts, x, z); return { ...e, half: s.w[e.i] + (s.w[e.i + 1] - s.w[e.i]) * e.t, y: s.steps ? stepY(s, e) : e.p[1] }; };
/** 계단은 비탈이 아니라 단마다 평평하다. */
function stepY(s: Strip, e: { p: number[] }) { const a = s.pts[0], l = gap(a, s.pts.at(-1)!), t = (gap(a, e.p) - LANDING) / (l - LANDING); return far.y + ((SHORE - far.y) * Math.max(0, Math.min(RISERS, Math.ceil(t * RISERS)))) / RISERS; }
/** (x, z)에 있는 다리 바닥 가운데 y에 가장 가까운 높이. 다리가 없으면 null */
export function deckAt(x: number, z: number, y = 0): number | null {
  if (x > WEST) return null;
  let best: number | null = null;
  const take = (h: number) => { if (best === null || Math.abs(h - y) < Math.abs(best - y)) best = h; };
  for (const s of strips) { const e = hold(s, x, z); if (e.d <= e.half / 2) take(e.y); }
  if (inside(x, z, quay) && (best === null || Math.abs(best - y) > 0.45)) take(SHORE); // 계단과 비탈길의 끝은 광장 위에 얹혀 있다
  return best;
}
/** 다리와 육지 광장 위에서 (x, z)에 가장 가까운 설 자리. 높이가 y와 이어지는 바닥만 본다. */
export function keepOnBridge(x: number, z: number, y: number): { x: number; z: number; d: number } | null {
  if (x > WEST) return null;
  let best: { x: number; z: number; d: number } | null = null;
  const take = (a: number, b: number) => { const d = Math.hypot(a - x, b - z); if (!best || d < best.d) best = { x: a, z: b, d }; };
  for (const s of strips) {
    const e = hold(s, x, z), r = e.half / 2 - EDGE; if (Math.abs(e.y - y) > 0.5) continue;
    if (e.d <= r) return { x, z, d: 0 };
    take(e.p[0] + ((x - e.p[0]) * r) / e.d, e.p[2] + ((z - e.p[2]) * r) / e.d);
  }
  if (Math.abs(SHORE - y) < 0.5) { if (inside(x, z, quay)) return { x, z, d: 0 }; const e = onto(closed(quay), x, z); take(e.p[0] + (e.p[0] - x) * 0.001, e.p[1] + (e.p[1] - z) * 0.001); }
  return best;
}
/** 다리의 입구가 놓인 자리인지. 물가의 낮은 벽과 난간, 나무를 비운다. */
export const atGate = (x: number, z: number, pad = 0) => strips.some((s) => s.id.startsWith('gate') && (() => { const e = hold(s, x, z); return e.d < e.half / 2 + pad; })());

/** 난간의 선 [x, y, z]. 다른 갈래와 이어지는 자리와 땅에 올라온 자리는 비운다. */
export const rails: number[][][] = strips.flatMap((s) => [1, -1].flatMap((side) => {
  const out: number[][][] = []; let cur: number[][] = [];
  const flush = () => { if (cur.length) { const p = out.at(-1); if (p && gap(p.at(-1)!, cur[0]) < 2) p.push(...cur); else out.push(cur); } cur = []; };
  for (let i = 0; i + 1 < s.pts.length; i++) {
    const a = s.pts[i], b = s.pts[i + 1], n = Math.max(1, Math.round(gap(a, b) / 0.3));
    const nor = (k: number) => { const p = s.pts[Math.max(0, k - 1)], q = s.pts[Math.min(s.pts.length - 1, k + 1)], ring = gap(s.pts[0], s.pts.at(-1)!) < 0.01 && (k === 0 || k === s.pts.length - 1), u = ring ? s.pts.at(-2)! : p, v = ring ? s.pts[1] : q, l = gap(u, v); return [(v[2] - u[2]) / l, -(v[0] - u[0]) / l]; };
    const na = nor(i), nb = nor(i + 1);
    for (let k = 0; k < n; k++) {
      const t = k / n, p = mix(a, b, t), [nx, nz] = mix(na, nb, t), w = (s.w[i] + (s.w[i + 1] - s.w[i]) * t) / 2 - 0.13, q = [p[0] + nx * side * w, p[1], p[2] + nz * side * w];
      const joined = strips.some((o) => { if (o === s) return false; const e = hold(o, q[0], q[2]); return Math.abs(e.p[1] - q[1]) < 1.2 && e.d < e.half / 2 - 0.2 && !((e.i === 0 && e.t === 0) || (e.i === o.pts.length - 2 && e.t === 1)); });
      const shore = onto(closed(site.outline as number[][]), q[0], q[2]), land = q[0] > -300 && shore.d > 0.8 && inside(q[0], q[2], site.outline as number[][]);
      if (joined || land || (inside(q[0], q[2], quay) && q[1] < SHORE + 0.25)) flush(); else cur.push(q);
    }
  }
  flush();
  if (out.length > 1 && gap(out.at(-1)!.at(-1)!, out[0][0]) < 0.5) out[0] = [...out.pop()!, ...out[0]]; // 고리는 시작과 끝이 이어진다
  return out.filter((l) => l.length > 8);
}));
/** 케이블이 매이는 두 기둥: 밑동과 꼭대기. 다리의 바깥쪽으로 기운다. */
export const masts = (() => {
  const d = gap(near.c, far.c), u = [(near.c[0] - far.c[0]) / d, (near.c[1] - far.c[1]) / d];
  return [[near, 1, 46, 8.5], [far, -1, 44, 5]].map(([r, s, h, lean]) => { const { c } = r as typeof near, k = s as number, l = lean as number, base = [c[0] - u[0] * k * 1.5, -4.0, c[1] - u[1] * k * 1.5]; return { base, top: [base[0] + u[0] * k * l, h as number, base[2] + u[1] * k * l] }; });
})();
export { cross };
