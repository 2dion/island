// 다리들: 바다를 건너는 보도교와, 둘레길이 간선도로를 넘는 육교 둘.
// 보도교: 섬 서쪽 산책로에서 건너편 육지의 물가 광장까지. 양쪽 끝의 둥근 고리, 고리마다 바깥으로 기운 기둥과 케이블, 가운데에서 위아래로 엇갈리는 두 갈래가 모양이다.
// 그리는 쪽(models/bridge.py)과 걷는 쪽(ground.ts)이 같은 자료를 쓴다. 높이는 섬 바닥이 0, 바다가 -4.6, 육지가 -2.4다.
import { inPolygon as inside, inset, nearest, outline } from './shape.ts';
import site from './site.json' with { type: 'json' };

/** 상판 한 줄. pts는 가운데 선 [x, y, z], w는 점마다의 너비 */
export interface Strip { id: string; pts: number[][]; w: number[]; steps?: boolean }
export const SHORE = -2.35;                         // 육지 쪽 광장의 높이
export const SLOPE = 1 / 18;                        // 계단이 아닌 길의 가장 가파른 물매. 휠체어로 쉬지 않고 오른다.
const near = { c: [-284.5, 135.2], r: 15.6, y: 0.8 }, far = { c: [-413.2, 103.1], r: 13.4, y: 0.8 }, cross = [-353.5, 118];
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
const over = [[-295.5, 146.8], cross, [-407, 91.5]], under = [[-285.9, 119.7], cross, [-415.8, 116.4]];
const pass = (l: number[][], y: number) => (all: number) => { const m = gap(l[0], l[1]); return [[0, near.y], [FLAT, near.y], [m, y], [all - FLAT, far.y], [all, far.y]]; };
/** 섬 쪽의 두 입구: 산책로의 바깥 끝에서 바닥과 같은 높이로 시작한다. 하나는 나팔처럼 넓다. */
const GATE = 0.012, gateA = [[-251.4, 143], [-270.6, 140.5]], gateB = [[-253.9, 153.9], [-281.8, 150.6]];
/** 육지 쪽: 넓은 계단과, 물가를 따라 내려가는 긴 비탈길 */
const stairs = [[-427.4, 101.5], [-454.6, 98.4]], ramp = smooth([[-414.4, 89.8], [-425.5, 86], [-438, 78.5], [-452, 68.5], [-467, 57], [-481.5, 44], [-491, 32]]);
export const RISERS = 18, LANDING = 1.4;            // 계단의 단 수와 맨 위의 평평한 길이

// ---- 둘레길 육교: 섬을 한 바퀴 도는 길이 간선도로와 만나는 두 곳을 찻길 위로 넘는다 ----
/** 둘레길의 가운데 선(물가에서 9 m)과 한 바퀴의 길이 */
export const ring = inset(9);
export const PASS = { w: 5, top: 5.7, slope: 1 / 20, flat: 17, aside: 5.6, deep: 0.82, rest: 13 };
/** 비탈을 셋으로 나누는 평평한 쉼터 둘의 [시작, 끝] (비탈이 시작하는 자리에서 잰 거리) */
const RUN = PASS.top / PASS.slope / 3, FLATS = [[RUN, RUN + PASS.rest], [RUN * 2 + PASS.rest, RUN * 2 + PASS.rest * 2]], UPHILL = RUN * 3 + PASS.rest * 2;
const lap = [...ring, ring[0]], laps = [0]; for (let i = 1; i < lap.length; i++) laps.push(laps[i - 1] + gap(lap[i], lap[i - 1]));
export const lapLength = laps.at(-1)!;
const onLap = (s: number) => { const q = ((s % lapLength) + lapLength) % lapLength; let i = 1; while (i < laps.length - 1 && laps[i] < q) i++; return mix(lap[i - 1], lap[i], (q - laps[i - 1]) / (laps[i] - laps[i - 1])); };
const road = site.road as number[][];
/** 둘레길을 따라 잰 육교의 [시작, 가운데, 끝] */
export const passes = (() => {
  const near = Array.from({ length: Math.floor(lapLength) }, (_, s) => { const [x, z] = onLap(s); return nearest(x, z, road).d; }), half = PASS.flat + UPHILL + 3;
  return near.flatMap((d, s) => (d < 20 && d <= Math.min(...[-3, -2, -1, 1, 2, 3].map((k) => near[(s + k + near.length) % near.length])) ? [s] : [])).filter((s, i, a) => !i || s - a[i - 1] > 50).map((s) => [s - half, s, s + half]);
})();
/** 비탈은 둘레길에서 섬 안쪽으로 비켜서 오른다. 땅의 길은 그대로 남아 간선도로의 보도로 이어진다. */
const over2 = passes.map(([a, , b], i) => {
  const deep = inset(9 + PASS.aside), pts: number[][] = [];
  for (let s = a; s <= b + 0.01; s += 1) { const p = onLap(s), e = nearest(p[0], p[1], deep, true), u = Math.max(0, Math.min(1, Math.min(s - a - 3, b - s - 3) / 32)); pts.push(mix(p, [e.x, e.z], u * u * (3 - 2 * u))); }
  const R = 9, soft = pts.map((_, k) => { const r = Math.min(R, k, pts.length - 1 - k); let x = 0, z = 0; for (let j = -r; j <= r; j++) { x += pts[k + j][0]; z += pts[k + j][1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; });
  return strip(`pass${i + 1}`, soft, PASS.w, (l) => { const up = [[0, GATE], [3, GATE], ...FLATS.flatMap(([a, b], k) => [a, b].map((s) => [3 + s, (PASS.top * (k + 1)) / 3])), [3 + UPHILL, PASS.top]]; return [...up, ...up.map(([s, y]) => [l - s, y]).reverse()]; }, 3);
});
/** 쉼터마다 섬 안쪽으로 내민 자리. 의자를 두어도 달리는 길과 걷는 길의 폭이 그대로다. */
export const bays = over2.flatMap((s, i) => {
  const run = [0]; for (let k = 1; k < s.pts.length; k++) run.push(run[k - 1] + gap(s.pts[k], s.pts[k - 1]));
  const l = run.at(-1)!;
  return FLATS.flatMap(([a, b]) => [3 + (a + b) / 2, l - 3 - (a + b) / 2]).map((mid, k) => {
    const pts = Array.from({ length: 8 }, (_, j) => { const q = mid - 4.55 + (9.1 * j) / 7, h = run.findIndex((r) => r > q), t = (q - run[h - 1]) / (run[h] - run[h - 1]), p = mix(s.pts[h - 1], s.pts[h], t), u = s.pts[Math.min(s.pts.length - 1, h + 2)], v = s.pts[Math.max(0, h - 3)], d = gap(u, v), n = [(u[2] - v[2]) / d, -(u[0] - v[0]) / d];
      const far = [1, -1].map((e) => [p[0] + n[0] * e * 3.15, s.pts[Math.round(mid / l * (s.pts.length - 1))][1], p[2] + n[1] * e * 3.15]), deep = far.map((c) => nearest(c[0], c[2], ring, true).d); return deep[0] > deep[1] ? far[0] : far[1]; });
    return { id: `bay${i + 1}${k}`, pts, w: pts.map(() => 2.3) };
  });
});
export const strips: Strip[] = [
  hoop('near', near), hoop('far', far),
  strip('over', over, 5, pass(over, HIGH)), strip('under', under, 4, pass(under, LOW)),
  strip('gateA', gateA, (s, l) => 6 + 6 * (1 - s / l) ** 2.4 + 2 * Math.max(0, s / l - 0.6) ** 2 / 0.16, (l) => [[0, GATE], [l - 1.4, near.y], [l, near.y]], 0.6),
  strip('gateB', gateB, 4.4, (l) => [[0, GATE], [l - 7, near.y], [l, near.y]], 0.6),
  { ...strip('stairs', stairs, (s, l) => 5.6 + 5 * (s / l) ** 2, (l) => [[0, far.y], [LANDING, far.y], [l, SHORE]], 0.01), steps: true },
  strip('ramp', ramp, 4, (l) => [[0, far.y], [10, far.y], [l - 1, SHORE], [l, SHORE]], 1),
  ...over2, ...bays,
];
const last = strips.find((s) => s.id === 'ramp')!.pts;
/** 육지 쪽 광장: 두 물가 사이의 뾰족한 땅. 걷는 사람은 여기까지 간다. */
export const quay = [[-442, 105.5], [-447.5, 92], [-458, 77.5], [last.at(-1)![0] + 1.2, last.at(-1)![2] + 2], [last.at(-1)![0] - 1.6, last.at(-1)![2] - 2.2], [-510, 36], [-514, 92], [-502, 138], [-486, 149.5]];
/** 광장 안의 둥근 잔디밭 */
export const green = { x: -486, z: 88, r: 17 };

const closed = (l: number[][]) => [...l, l[0]];
const EDGE = 0.45;                                  // 난간에서 떨어져 걷는 거리

const boxes = new Map(strips.map((s) => [s, [0, 2].flatMap((k) => { const v = s.pts.map((p) => p[k]), m = Math.max(...s.w) / 2 + 3; return [Math.min(...v) - m, Math.max(...v) + m]; })]));
/** (x, z) 가까이 있는 상판들 */
const around = (x: number, z: number) => strips.filter((s) => { const [a, b, c, d] = boxes.get(s)!; return x > a && x < b && z > c && z < d; });
const hold = (s: Strip, x: number, z: number) => { const e = onto(s.pts, x, z); return { ...e, half: s.w[e.i] + (s.w[e.i + 1] - s.w[e.i]) * e.t, y: s.steps ? stepY(s, e) : e.p[1] }; };
/** 계단은 비탈이 아니라 단마다 평평하다. */
function stepY(s: Strip, e: { p: number[] }) { const a = s.pts[0], l = gap(a, s.pts.at(-1)!), t = (gap(a, e.p) - LANDING) / (l - LANDING); return far.y + ((SHORE - far.y) * Math.max(0, Math.min(RISERS, Math.ceil(t * RISERS)))) / RISERS; }
/** (x, z)에 있는 다리 바닥 가운데 y에서 디딜 수 있는 가장 높은 것. 모두 머리 위에 있으면 가장 낮은 것, 다리가 없으면 null */
export function deckAt(x: number, z: number, y = 0): number | null {
  const all = around(x, z).flatMap((s) => { const e = hold(s, x, z); return e.d <= e.half / 2 ? [e.y] : []; });
  if (x < -430 && inside(x, z, quay)) all.push(SHORE);
  if (!all.length) return null;
  const low = all.filter((h) => h <= y + 0.3); return low.length ? Math.max(...low) : Math.min(...all);
}
/** 다리와 육지 광장 위에서 (x, z)에 가장 가까운 설 자리. 높이가 y와 이어지는 바닥만 본다. */
export function keepOnBridge(x: number, z: number, y: number): { x: number; z: number; d: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  const take = (a: number, b: number) => { const d = Math.hypot(a - x, b - z); if (!best || d < best.d) best = { x: a, z: b, d }; };
  let lie = 0; // 육교와 쉼터가 겹치는 띠에는 난간이 없다
  for (const s of around(x, z)) {
    const e = hold(s, x, z);
    if (s.id.startsWith('bay') && Math.abs(e.y - y) <= 0.5) { // 쉼터는 양 끝도 난간이다
      const a = s.pts[0], b = s.pts.at(-1)!, l = gap(a, b), u = [(b[0] - a[0]) / l, (b[2] - a[2]) / l], t = (x - a[0]) * u[0] + (z - a[2]) * u[1], o = (x - e.p[0]) * -u[1] + (z - e.p[2]) * u[0], h = e.half / 2 - EDGE;
      if (t >= EDGE && t <= l - EDGE) { if (Math.abs(o) <= h) return { x, z, d: 0 }; if (Math.abs(o) <= e.half / 2) lie++; }
      const q = onto(s.pts, a[0] + u[0] * Math.max(EDGE, Math.min(l - EDGE, t)), a[2] + u[1] * Math.max(EDGE, Math.min(l - EDGE, t))).p, k = Math.max(-h, Math.min(h, o)); take(q[0] - u[1] * k, q[2] + u[0] * k);
      continue;
    }
    const r = e.half / 2 - EDGE; if (Math.abs(e.y - y) > 0.5) continue;
    if (e.d <= r) return { x, z, d: 0 };
    if (s.id.startsWith('pass') && e.d <= e.half / 2) lie++;
    take(e.p[0] + ((x - e.p[0]) * r) / e.d, e.p[2] + ((z - e.p[2]) * r) / e.d);
  }
  if (x < -420 && Math.abs(SHORE - y) < 0.5) { if (inside(x, z, quay)) return { x, z, d: 0 }; const e = onto(closed(quay), x, z); take(e.p[0] + (e.p[0] - x) * 0.001, e.p[1] + (e.p[1] - z) * 0.001); }
  if (lie > 1) return { x, z, d: 0 };
  return best;
}
/** atPass는 육교의 자리, atGate는 보도교의 입구가 놓인 자리인지. 물가의 낮은 벽과 난간, 나무를 비운다. */
export const atPass = (x: number, z: number, pad = 0) => around(x, z).some((s) => /^(pass|bay)/.test(s.id) && (() => { const e = hold(s, x, z); return e.d < e.half / 2 + pad; })());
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
      const shore = onto(closed(outline), q[0], q[2]), land = s.id.startsWith('gate') && shore.d > 0.8 && inside(q[0], q[2], outline);
      if (joined || land || (inside(q[0], q[2], quay) && q[1] < SHORE + 0.25)) flush(); else cur.push(q);
    }
  }
  flush();
  if (out.length > 1 && gap(out.at(-1)!.at(-1)!, out[0][0]) < 0.5) out[0] = [...out.pop()!, ...out[0]]; // 고리는 시작과 끝이 이어진다
  return out.filter((l) => l.length > (s.id.startsWith('bay') ? 3 : 8));
}));
/** 육교 비탈에서 밑으로 사람이 지나갈 수 없게 낮은 곳의 난간 자리. 이 구간은 밑을 옹벽으로 막는다. */
export const SOLID = 3;
export const lowRails = strips.filter((s) => /^(pass|bay)/.test(s.id)).flatMap((s) => rails.filter((r) => r[0] && hold(s, r[0][0], r[0][2]).d < s.w[0] / 2 + 0.1).flat().filter((p) => p[1] < SOLID));
/** 육교의 기둥 [x, 상판 높이, z, 반지름]. 차도와 보도를 비우고, 중앙분리대에 하나를 세운다. */
export const piers = strips.filter((s) => s.id.startsWith('pass')).flatMap((s) => {
  const free = s.pts.map((p) => nearest(p[0], p[2], road).d), mid = free.indexOf(Math.min(...free)), out = [mid], hi = (i: number) => s.pts[i] && s.pts[i][1] > SOLID + 0.4;
  for (const k of [1, -1]) { let i = mid; while (hi(i) && free[i] < 14.4) i += k; for (; hi(i); i += 13 * k) out.push(i); }
  return out.map((i) => [...s.pts[i], i === mid ? 0.42 : 0.36]);
});
/** 케이블이 매이는 두 기둥: 밑동과 꼭대기. 다리의 바깥쪽으로 기운다. */
export const masts = (() => {
  const d = gap(near.c, far.c), u = [(near.c[0] - far.c[0]) / d, (near.c[1] - far.c[1]) / d];
  return [[near, 1, 46, 8.5], [far, -1, 44, 5]].map(([r, s, h, lean]) => { const { c } = r as typeof near, k = s as number, l = lean as number, base = [c[0] - u[0] * k * 1.5, -4.0, c[1] - u[1] * k * 1.5]; return { base, top: [base[0] + u[0] * k * l, h as number, base[2] + u[1] * k * l] }; });
})();
export { cross };
