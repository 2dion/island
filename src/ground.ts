// 섬의 땅: 윤곽, 길, 건물 자리. 그리는 쪽과 걷는 쪽이 같은 자료를 쓴다. three.js를 쓰지 않아 검사에서 바로 불러온다.
import site from './site.json' with { type: 'json' };
import dotseom from './dotseom.json' with { type: 'json' };
import places from './places.json' with { type: 'json' };
import spots from './rests.json' with { type: 'json' };
import { deckAt, keepOnBridge, lowRails } from './bridge.ts';
import { inPolygon, inset, nearest, offset, outline } from './shape.ts';
import type { Box, Point } from './plan';

/** 지도에서 온 도로의 꺾인 선을 고르게 나누고 이웃한 점과 평균을 내어 굽이로 편다. 양 끝은 그대로다. */
const fine = (() => {
  const l = site.road as number[][], out: number[][] = [], S = 9;
  for (let i = 0; i + 1 < l.length; i++) { const [a, b] = [l[i], l[i + 1]], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); for (let k = 0; k < n; k++) out.push([0, 1].map((j) => a[j] + ((b[j] - a[j]) * k) / n)); }
  out.push(l.at(-1)!);
  return out.map((_, i) => { const r = Math.min(13, i, out.length - 1 - i), p = [0, 0]; let m = 0; for (let k = -r; k <= r; k++) { const g = Math.exp(-0.5 * ((k * 2) / S) ** 2); m += g; for (const j of [0, 1]) p[j] += out[i + k][j] * g; } return p.map((v) => v / m); });
})();
const every = (l: number[][], n: number) => l.filter((_, i) => i % n === 0 || i === l.length - 1);
export const road = every(fine, 4);
export { inPolygon, inset, nearest, offset, outline };
export interface Place { id: string; name: string; topic: string; at: number[]; half: number[]; front: number[]; door?: number[]; yaw: number; turn?: number } // door: 점자블록이 닿는 문(아레나는 가운데 기둥을 비켜 선 자리). turn: 모형을 세울 때 더 돌리는 각도(도)
export const buildings: Place[] = places;

export const EDGE = 2.2;   // 물가의 낮은 벽에서 떨어져 걷는 거리
const safe = inset(EDGE);
/** 섬 밖으로 나가지 않게 되돌린다. */
export function keepOnIsland(p: Point): Point {
  const e = nearest(p.x, p.z, outline, true), dry = inPolygon(p.x, p.z, outline);
  if (dry && e.d >= EDGE) return p;
  if (e.d < 0.01) { // 바로 물가의 선 위: 그 꼭짓점의 안쪽으로 민다
    const [ax, az] = outline[e.i], [bx, bz] = outline[(e.i + 1) % outline.length], last = Math.hypot(e.x - bx, e.z - bz) < 0.01;
    const [ix, iz] = safe[last ? (e.i + 1) % outline.length : e.i], [ox, oz] = last ? [bx, bz] : [ax, az];
    return { x: e.x + ix - ox, z: e.z + iz - oz };
  }
  const s = dry ? 1 : -1, k = EDGE / (e.d || 1);
  return { x: e.x + (p.x - e.x) * s * k, z: e.z + (p.z - e.z) * s * k };
}

/** 섬과 다리에서 떨어지지 않게 되돌린다. 다리 위에서는 난간 안쪽에 머문다. */
export function keepOutside(p: Point): Point {
  const y = p.y ?? 0, b = keepOnBridge(p.x, p.z, y); if (!b) return keepOnIsland(p);
  if (!b.d) return p;
  const i = Math.abs(y) < 0.6 ? keepOnIsland(p) : null;
  return i && Math.hypot(i.x - p.x, i.z - p.z) <= b.d ? i : { x: b.x, z: b.z };
}

/** 걷는 길. [점들, 너비] */
export const paths: [number[][], number][] = [
  [[[48, 34], [52, -38], [40, -60], [40, -88], [16, -104], [14, -200], [10, -288], [8, -430]], 7], // 시네마테크 동쪽으로 돌아 북쪽 건물들로
  [[[16, -104], [96, -104]], 9],
  [[[10, -288], [26, -288]], 9],
  [[[56, 50], [99, 50]], 8],
  [[[0, 58], [0, 86]], 11],
  [[[0, 138], [0, 160], [-16, 184], [-16, 250], [-20, 365]], 7],
  [[[26, 112], [88, 112]], 7],
  [[[88, 50], [88, 112], [160, 134], [252, 181], [306, 198]], 7],
  [[[-51, -122], [-30, -98], [-30, 22]], 7],                                                    // 북쪽 정류장에서 시네마테크로
  [[[-51, -128], [16, -104]], 6],                                                               // 북쪽 정류장에서 도서관과 북쪽 건물들로
  [[[-142, 316], [-104, 330], [-60, 338], [-20, 344]], 7],                                      // 남쪽 정류장에서 웰니스 센터로
  [[[-104, 330], [-92, 380], [-92, 440], [-62, 490], [-50, 516], [-50, 523]], 9],                            // 메가 아레나로
];
export const plaza = [[-38, 14.2], [62, 14.2], [62, 62], [-20, 62], [-38, 40]];

/** 중앙광장: 시네마테크 정문에서 곧게 남쪽, 섬의 한가운데. 남동쪽으로 마창대교가 보인다. */
export const square = { x: 0, z: 112, r: 30 };
const circle = Array.from({ length: 64 }, (_, i) => { const a = (i / 64) * Math.PI * 2; return [square.x + square.r * Math.cos(a), square.z + square.r * Math.sin(a)]; });
/** 점들을 감싸는 볼록한 둘레 */
const hull = (pts: number[][]) => {
  const all = pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (l2: number[][]) => { const out: number[][] = []; for (const p of l2) { while (out.length > 1 && (out.at(-1)![0] - out.at(-2)![0]) * (p[1] - out.at(-2)![1]) - (out.at(-1)![1] - out.at(-2)![1]) * (p[0] - out.at(-2)![0]) <= 0) out.pop(); out.push(p); } return out.slice(0, -1); };
  return [...half(all), ...half(all.reverse())];
};
/** 비워 두는 시야: 광장 어디서나 마창대교 전체(가운데에서 양쪽 870 m)가 보이도록 건물과 큰 나무를 두지 않는 볼록한 자리 */
export const sight = (() => {
  const [a, b] = site.machang, l = Math.hypot(b[0] - a[0], b[1] - a[1]), far = [-870, 870].map((s) => [0, 1].map((k) => (a[k] + b[k]) / 2 + ((b[k] - a[k]) / l) * s));
  return hull([...circle, ...far]);
})();
/** 광장 가운데에서 돝섬까지. 큰 나무를 두지 않는다. */
const isleSight = hull([...circle.map(([x, z]) => [square.x + (x - square.x) / 5, square.z + (z - square.z) / 5]), ...dotseom.shore]);
export const seesIsle = (x: number, z: number, pad = 0) => inPolygon(x, z, isleSight) || nearest(x, z, isleSight, true).d < pad;
export const inSight = (x: number, z: number, pad = 0) => inPolygon(x, z, sight) || nearest(x, z, sight, true).d < pad;
/** 광장과 시네마테크 둘레의 돌 포장. 까는 쪽과 풀을 비우는 쪽이 같은 자료를 쓴다. */
export const slabs: number[][][] = [plaza, circle, [[38.6, 14.3], [44, 14.3], [44, -36.3], [38.6, -36.3]], [[24.1, 14.3], [38.7, 14.3], [38.7, 4.7], [24.1, 4.7]], [[19.3, -36.2], [56, -36.2], [56, -44], [19.3, -44]], [[-19.2, 14.3], [-19.2, -38], [-26.6, -38], [-26.6, 14.3]]];
/** 선로의 단면: 레일 가운데의 거리(표준 궤간 1.435 m)와 레일을 받치는 콘크리트 띠의 반너비 */
export const RAIL = { at: 0.7525, band: 0.34, wide: 1.7 };

/** 트램 선로 두 줄: 간선도로의 동쪽 나란히. 우측통행이라 서쪽 선로는 남행, 동쪽(광장 쪽) 선로는 북행이다. s는 북쪽에서부터 길을 따라 잰 거리, way는 달리는 쪽이다. */
export const LANES = { down: 19, up: 22.5 }; // 도로 가운데에서 잰 거리. 선로 사이 3.5 m라 너비 2.65 m의 트램이 0.85 m를 두고 스친다.
export interface Track { line: number[][]; length: number; stops: number[]; berths: number[]; way: 1 | -1; at: (s: number) => { x: number; z: number; ux: number; uz: number } }
const TRAM_MID = 13.85; // 앞 칸의 가운데에서 다섯 칸의 가운데까지
function lay(line: number[][], way: 1 | -1, near: number[][]): Track {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const length = run.at(-1)!, stops = near.map(([x, z]) => { const e = nearest(x, z, line); return run[e.i] + Math.hypot(e.x - line[e.i][0], e.z - line[e.i][1]); });
  return { line, length, stops, way, berths: stops.map((s) => s + way * TRAM_MID), at: (s) => { // berths: 앞 칸의 가운데가 서는 자리. 다섯 칸의 가운데가 승강장 가운데에 온다.
    const q = Math.max(0, Math.min(length, s));
    let i = 1;
    while (i < run.length - 1 && run[i] < q) i++;
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = run[i] - run[i - 1], t = (q - run[i - 1]) / l, ux = (bx - ax) / l, uz = (bz - az) / l;
    return { x: ax + (bx - ax) * t + ux * (s - q), z: az + (bz - az) * t + uz * (s - q), ux, uz };
  } };
}
/** 정류장 둘은 북쪽과 남쪽에 있다. 여덟 건물까지 걷는 거리가 가운데 하나일 때보다 짧고, 광장에서 사람이 흩어진다. */
const STOPS = [[-61, -135], [-155, 308]];
/** 서쪽 선로: 도로와 나란히 섬을 지나 양쪽 다리를 건넌다. 정류장에서는 승강장과 틈이 고르도록 곧게 펴고, 그 앞뒤에서 도로의 굽이로 돌아온다. */
const west = (() => {
  const l = offset(fine, LANES.down), run = [0]; for (let i = 1; i < l.length; i++) run.push(run[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  const marks = STOPS.map(([x, z]) => { const { i } = nearest(x, z, l), a = l[i - 12], b = l[i + 12], n = Math.hypot(b[0] - a[0], b[1] - a[1]); return { s: run[i], p: [0, 1].map((k) => (l[i][k] + (a[k] + b[k]) / 2) / 2), u: [(b[0] - a[0]) / n, (b[1] - a[1]) / n] }; });
  return l.map((q, i) => { const m = marks.find((k) => Math.abs(run[i] - k.s) < 80); if (!m) return q; const d = run[i] - m.s, t = Math.max(0, Math.min(1, (80 - Math.abs(d)) / 54)), w = t * t * t * (10 - 15 * t + 6 * t * t); return [0, 1].map((k) => q[k] + (m.p[k] + m.u[k] * d - q[k]) * w); });
})();
export const down = lay(west, 1, STOPS), up = lay(offset(west, LANES.up - LANES.down), -1, down.stops.map((s) => { const p = down.at(s); return [p.x, p.z]; }));
export const tracks = [down, up];
/** 가장 가까운 선로까지의 거리 */
export const toTrack = (x: number, z: number) => Math.min(...tracks.map((t) => nearest(x, z, t.line).d));
/** 승강장의 가운데와 방향. 방향은 +x가 선로에서 멀어지는 쪽이다. back은 뒤가 비탈로 열려 있는지 */
export interface Platform { x: number; z: number; yaw: number; back: boolean }
/** 정류장. east는 섬 안쪽의 북행, west는 도로 쪽의 남행 승강장. end는 건널목이 놓인 끝(남쪽이 +)으로, 교차로에서 먼 쪽이다. */
/** 선로 가운데에서 승강장 가운데까지. 너비 2.65 m의 트램과 승강장 사이에 5 cm만 남아 바퀴가 빠지지 않는다. */
const REACH = 3.155;
/** 정류장 이름은 섬 이름에 방향을 붙인 것이다. 가까운 건물은 안내판에 적는다(island.ts의 NEAR). 글에서는 뒤에 '정류장'을 붙인다. */
export interface Halt { name: string; en: string; east: Platform; west: Platform; end: 1 | -1; stop: number }
export const halts: Halt[] = ([['이디온섬 북쪽', '2dion Island North', -1], ['이디온섬 남쪽', '2dion Island South', 1]] as const).map(([name, en, end], i) => {
  const p = up.at(up.stops[i]), q = down.at(down.stops[i]);
  return { name, en, end, stop: down.stops[i], east: { x: p.x + p.uz * REACH, z: p.z - p.ux * REACH, yaw: Math.atan2(p.ux, p.uz), back: true }, west: { x: q.x - q.uz * REACH, z: q.z + q.ux * REACH, yaw: Math.atan2(q.ux, q.uz) + Math.PI, back: false } };
});
const platforms = halts.flatMap((h) => [h.east, h.west]);
/** 손님이 처음 내리는 승강장. 시네마테크에 가까운 북쪽 정류장이다. */
export const platform = halts[0].east;
/** 트램에서 내려서는 자리와, 시네마테크 쪽을 보는 방향 */
export const landing = { at: [platform.x + 2.3, platform.z + 0.4], yaw: -2.8 };

/** 트램 다섯 칸. back은 앞 칸의 가운데에서 뒤로 잰 거리, reach는 칸의 앞뒤를 선로에 맞추는 두 점까지의 거리 */
export const CARS = [['tram_cab', 0, 1.8, 7.3], ['tram_mid', 7.7, 2.6, 7.2], ['tram_cen', 13.85, 0.8, 4.2], ['tram_mid', 20, 2.6, 7.2], ['tram_cab', 27.7, 1.8, 7.3]].map(([part, back, reach, long]) => ({ part, back, reach, long }) as { part: string; back: number; reach: number; long: number });

// ---- 높이: 차도는 연석보다 15 cm 낮고, 승강장은 트램 바닥(35 cm)과 1 cm만 차이 나게 34 cm 높다 ----
/** 선을 따라 잰 거리(s)와 옆으로 벗어난 거리(가는 쪽의 왼쪽, 곧 동쪽이 +). */
export function along(line: number[][], x: number, z: number) {
  const e = nearest(x, z, line), [ax, az] = line[e.i], [bx, bz] = line[e.i + 1];
  let s = Math.hypot(e.x - ax, e.z - az);
  for (let i = 0; i < e.i; i++) s += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  return { s, off: e.d * Math.sign((bz - az) * (x - ax) - (bx - ax) * (z - az)) };
}
/** 선에서 s0부터 s1까지를 step마다 나눈 점 */
export function pick(line: number[][], s0: number, s1: number, step: number): number[][] {
  const run = [0]; for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const end = Math.min(s1, run.at(-1)!), from = Math.max(0, s0), marks = [...new Set([from, end, ...run])].filter((s) => s >= from && s <= end).sort((p, q) => p - q), all: number[] = [];
  marks.forEach((p, i) => { const q = marks[i + 1]; if (q === undefined) { all.push(p); return; } const n = Math.max(1, Math.round((q - p) / step)); for (let k = 0; k < n; k++) all.push(p + ((q - p) * k) / n); });
  let i = 1;
  return all.map((s) => { while (i < run.length - 1 && run[i] < s) i++; const t = (s - run[i - 1]) / (run[i] - run[i - 1] || 1); return [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t); });
}
export const lengthOf = (l: number[][]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** 선의 s에서 옆으로 d만큼(왼쪽이 +) 떨어진 점과 가는 방향 */
export function spot(line: number[][], s: number, d = 0) {
  let i = 1, r = 0, l = 0;
  for (; i < line.length; i++) { l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (r + l >= s || i === line.length - 1) break; r += l; }
  const [ax, az] = line[i - 1], [bx, bz] = line[i], ux = (bx - ax) / l, uz = (bz - az) / l;
  return { x: ax + ux * (s - r) + uz * d, z: az + uz * (s - r) - ux * d, ux, uz };
}

/** 길의 단면(m). 도로의 구조·시설 기준에 관한 규칙을 따랐다: 간선도로는 왕복 4차로에 차로 3.25, 중앙분리대 3, 왼쪽 측대 0.5, 오른쪽 길어깨 0.75,
 *  섬 안쪽 도로는 왕복 2차로에 차로 3, 길어깨 0.75. 연석(15 cm) 뒤로 가로수 띠 1.3과 보도 2.5가 이어지고, 차도는 1.8% 기울어 빗물이 연석 쪽 빗물받이로 흐른다.
 *  실제 마산해양신도시의 간선도로도 상행과 하행이 나뉘어 있다(OpenStreetMap). */
export const ROAD = { half: 9.25, median: 1.5, lane: 3.25, inner: 3.75, verge: 1.5, walk: 4, kerb: 0.15, fall: 0.018, turn: 6 };
/** 서쪽 선로 옆 d만큼(동쪽이 +) 떨어진 점. 동쪽 선로는 d가 3.5다. */
export const beside = (s: number, d: number) => { const p = down.at(s); return [p.x + p.uz * d, p.z - p.ux * d]; };
const PAIR = LANES.up - LANES.down;

/** 모서리를 반지름 r로 둥글린다. */
function rounded(line: number[][], r: number): number[][] {
  const out = [line[0]];
  for (let i = 1; i < line.length - 1; i++) {
    const p = line[i], a = line[i - 1], b = line[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const u = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], v = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb], half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
    const t = Math.min(r / Math.tan(half), la * 0.48, lb * 0.48);
    out.push(...bend([p[0] + u[0] * t, p[1] + u[1] * t], p, [p[0] + v[0] * t, p[1] + v[1] * t], Math.max(2, Math.ceil((Math.PI - 2 * half) / 0.13))));
  }
  return [...out, line.at(-1)!];
}
/** a에서 c까지 모서리 p를 둥글게 도는 점들 */
function bend(a: number[], p: number[], c: number[], n: number) {
  const k = 0.5523, q = (i: number) => a[i] + (p[i] - a[i]) * k, r = (i: number) => c[i] + (p[i] - c[i]) * k;
  return Array.from({ length: n + 1 }, (_, j) => { const t = j / n, s = 1 - t; return [0, 1].map((i) => s * s * s * a[i] + 3 * s * s * t * q(i) + 3 * s * t * t * r(i) + t * t * t * c[i]); });
}

/** 섬 안쪽 도로: 간선도로의 두 교차로를 이으며 도서관, 컨벤션 센터, 여객 터미널 앞을 지난다. 무인 셔틀이 다닌다. */
export const junctions = [along(road, -85, -76).s, along(road, -147, 225).s];
export const loop = (() => {
  const [a, b] = junctions.map((s) => spot(road, s)), out = (p: typeof a, d: number) => [p.x + p.uz * d, p.z - p.ux * d];
  return pick(rounded([out(a, 0), out(a, 46), [20, -74], [198, -74], [264, 18], [272, 204], [110, 204], [-16, 204], out(b, 60), out(b, 0)], 26), 0, 1e9, 12);
})();
export const loopLength = lengthOf(loop);
/** 두 선이 만나는 곳을 각 선을 따라 잰 거리 */
function meet(a: number[][], b: number[][]) {
  let ra = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    const [p, q] = [a[i], a[i + 1]], la = Math.hypot(q[0] - p[0], q[1] - p[1]); let rb = 0;
    for (let j = 0; j + 1 < b.length; j++) {
      const [c, e] = [b[j], b[j + 1]], lb = Math.hypot(e[0] - c[0], e[1] - c[1]), den = (q[0] - p[0]) * (e[1] - c[1]) - (q[1] - p[1]) * (e[0] - c[0]);
      const u = ((c[0] - p[0]) * (e[1] - c[1]) - (c[1] - p[1]) * (e[0] - c[0])) / den, t = ((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) / den;
      if (u >= 0 && u < 1 && t >= 0 && t < 1) return { a: ra + u * la, b: rb + t * lb };
      rb += lb;
    }
    ra += la;
  }
  throw new Error('길이 만나지 않는다');
}

/** 연석의 선 셋. 모두 왼쪽(+)이 차도다: 서쪽 연석, 섬 안쪽 도로의 바깥을 도는 연석, 두 도로에 둘러싸인 터의 연석(닫힌 선).
 *  corners는 교차로 모퉁이의 [두 연석이 만날 점, 둥근 선] */
export const { kerbs, corners } = (() => {
  const T = ROAD.turn, M = offset(road, ROAD.half), lm = lengthOf(M), half = loop.slice(0, loop.length >> 1), rest = loop.slice(loop.length >> 1);
  const side = (d: number) => { // 안쪽 도로의 한쪽 연석과 두 모퉁이
    const E = offset(loop, d), le = lengthOf(E), n = meet(M, offset(half, d)), back = meet(M, offset(rest, d).reverse()), up = d > 0 ? -1 : 1;
    const at = (l: number[][], s: number) => { const p = spot(l, s); return [p.x, p.z]; };
    const north = bend(at(M, n.a + up * T), at(M, n.a), at(E, n.b + T), 9), south = bend(at(E, le - back.b - T), at(M, back.a), at(M, back.a - up * T), 9);
    return { n, back, up, north, south, run: pick(E, n.b + T, le - back.b - T, 12), tips: [at(M, n.a), at(M, back.a)] };
  };
  const o = side(ROAD.inner), i = side(-ROAD.inner);
  const outer = [...pick(M, o.back.a + T, lm, 12).reverse(), ...o.south.slice().reverse(), ...o.run.slice().reverse(), ...o.north.slice().reverse(), ...pick(M, 0, o.n.a - T, 12).reverse()];
  const block = [...pick(M, i.n.a + T, i.back.a - T, 12).reverse(), ...i.north, ...i.run, ...i.south];
  const tidy = (l: number[][]) => l.filter((p, k) => !k || Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]) > 0.05);
  const ring = tidy(block); if (Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.05) ring.pop();
  return {
    kerbs: [{ line: offset(road, -ROAD.half), closed: false }, { line: tidy(outer), closed: false }, { line: ring, closed: true }],
    corners: [[o.tips[0], o.north], [o.tips[1], o.south], [i.tips[0], i.north], [i.tips[1], i.south]] as [number[], number[][]][],
  };
})();

/** 건널목. road의 s에서 half의 두 배 폭으로 건넌다. ends는 연석을 낮추는 두 끝 */
export interface Crossing { on: 'road' | 'loop'; s: number; half: number; ends: number[][] }
const cross = (on: 'road' | 'loop', s: number, half: number, w = on === 'road' ? ROAD.half : ROAD.inner): Crossing => ({ on, s, half, ends: [w, -w].map((d) => { const p = spot(on === 'road' ? road : loop, s, d); return [p.x, p.z]; }) });
/** 차도와 두 선로를 이어서 건너는 건널목 */
const over = (track: number) => { const [x, z] = beside(track, 0); return { track, road: along(road, x, z).s }; };
/** 중앙광장에서 보도교로 건너는 건널목 */
export const crossing = over((() => { const [x, z] = [-100, 138]; return along(down.line, x, z).s; })());
/** 정류장마다 교차로에서 먼 끝에 하나씩 */
export const haltCrossings = halts.map((h) => over(h.stop + h.end * 26.2));
paths.push(
  [[beside(crossing.track, PAIR + 0.6), beside(crossing.track, PAIR + 2.4), [-60, 126], [-27, 118]], 7.2],                            // 광장에서 보도교 건널목으로
  [[[-136, 130.1], [-152, 133.5], [-190, 145], [-247, 147]], 7],                                // 건널목에서 보도교로
);
const MOUTH = 12, SET = 14.5;
export const crossings: Crossing[] = [
  ...[crossing, ...haltCrossings].map((c) => cross('road', c.road, 2)), cross('road', junctions[0] + SET, 2), cross('road', junctions[1] - SET, 2),
  cross('loop', MOUTH, 1.7, ROAD.inner + 0.96), cross('loop', loopLength - MOUTH, 1.7, ROAD.inner + 0.96),
  ...[[40, -74], [272, 189], [-16, 204], [-30, -74]].map(([x, z]) => cross('loop', along(loop, x, z).s, 2.6)),
];
// ---- 무인 셔틀: 안쪽 도로와, 걷는 길 옆에 따로 낸 셔틀 길을 오간다 ----
/** 셔틀 길의 반너비와, 길 높이에 놓인 낮은 승강장. near는 길 가운데에서 승강장 앞 모서리까지, deep은 평평한 깊이의 끝, long은 평평한 길이의 반이다. 뒤와 양 끝은 1/12 비탈 */
export const LANE = { half: 1.6, near: 1.35, deep: 2.95, long: 2.2, slope: 1.8, top: 0.15 };
/** 셔틀이 서는 곳. at은 길 전체를 따라 잰 거리, side는 승강장이 놓인 쪽(북쪽 끝에서 떠날 때의 왼쪽이 1). 0이면 도로변이라 가는 쪽의 오른쪽 보도에서 탄다. */
export interface ShuttleStop { id: string; name: string; en: string; at: number; side: 1 | -1 | 0; x: number; z: number; ux: number; uz: number }
export const { legs, lanes, shuttleStops, drives } = (() => {
  const P = (l: number[][], s: number) => { const p = spot(l, s); return [p.x, p.z]; }, tail = (l: number[][], s: number) => pick(l, s, 1e9, 6), head = (l: number[][], s: number) => pick(l, 0, s, 6), R = 9;
  /** a의 끝에서 b의 처음으로 둥글게 돈다. 두 선은 같은 점에서 만난다. */
  const turn = (a: number[][], b: number[][]) => { const la = lengthOf(a), p = a.at(-1)!; return [...head(a, la - R).slice(0, -1), ...bend(P(a, la - R), p, P(b, R), 12), ...tail(b, R).slice(1)]; };
  /** 두 선을 만나는 점에서 자른다: a의 앞쪽과 b의 뒤쪽 */
  const join = (a: number[][], b: number[][]) => { const m = meet(a, b); return [head(a, m.a), tail(b, m.b)]; };
  const up0 = offset(paths[0][0].slice(4, 8), 8.3), north = [...head(up0, lengthOf(up0) - 10).reverse(), [up0[0][0], -60]];
  const middle = [[78, -90], [78, 42.5]], soft = (l: number[][], d: number) => rounded(offset(l, d), 16), wellness = soft([[-16, 190], [-16, 250], [-20, 365]], -8.3), west = soft([[-4, 346.4], [-20, 344], [-60, 338], [-104, 330]], -8.3), arena = soft([[-106.4, 320], [-104, 330], [-92, 380], [-92, 440], [-62, 490], [-50, 516]], 9.5);
  const [n, l1] = join(north, loop), [l2, c] = join(l1, middle), c2 = [...c].reverse(), [l3, w] = join(tail(loop, along(loop, 78, -74).s), wellness), [w1, v] = join(w, west), [v1, a] = join(v, arena);
  const last = head(a, lengthOf(a) - 8), legs = [turn(turn(n, l2), c), turn(turn(turn(turn(c2, l3), w1), v1), last)];
  const size = legs.map(lengthOf);
  const stop = (id: string, name: string, en: string, leg: number, x: number, z: number, side: 1 | -1 | 0): ShuttleStop => { const q = along(legs[leg], x, z).s, p = spot(legs[leg], q); return { id, name, en, side, at: (leg ? size[0] : 0) + q, ...p }; };
  const shuttleStops = [
    stop('observatory', '전망대', 'Observatory', 0, 0, -414.4, 1), stop('museum', '미술관', 'Art Museum', 0, 2, -279, 1), stop('library', '도서관과 북쪽 정류장', 'Library and North Stop', 0, 8, -126.5, 1),
    stop('cinema', '시네마테크와 컨벤션 센터', 'Cinematheque and Convention Center', 0, 78, 37, -1), stop('port', '여객 터미널', 'Ferry Terminal', 1, 272, 160, 0),
    stop('wellness', '웰니스 센터', 'Wellness Center', 1, -27, 318, 1), stop('south', '이디온섬 남쪽 정류장', '2dion Island South', 1, -66, 328, 1), stop('arena', '메가 아레나', 'Mega Arena', 1, -44, 500, -1),
  ];
  // 도로와 만나는 세 곳. 연석을 낮추고 보도를 잇는다.
  const drives = ([[north, loop], [middle, loop], [wellness, loop]] as const).map(([l, m], i) => { const e = meet(l as number[][], m as number[][]), s = spot(loop, e.b), d = i ? -1 : 1, k = spot(loop, e.b, d * ROAD.inner), u = spot(l as number[][], e.a); return { s: e.b, half: 4.4, x: s.x + u.ux * (((k.x - s.x) * u.ux + (k.z - s.z) * u.uz)), z: s.z + u.uz * (((k.x - s.x) * u.ux + (k.z - s.z) * u.uz)) }; });
  // 그리는 길: 도로에서 보도 뒤까지는 도로와 보도의 면이 맡는다
  const B = ROAD.inner + ROAD.walk - 0.05, clearOf = (l: number[][]) => pick(l, 0, 1e9, 1).filter(([x, z]) => nearest(x, z, loop).d >= B), lanes = [clearOf(legs[0]).filter(([, z]) => z < -74), clearOf(legs[0]).filter(([, z]) => z > -74), clearOf(legs[1]).filter(([x]) => x < 0)];
  return { legs, lanes, shuttleStops, drives };
})();
export const legLength = legs.map(lengthOf), routeLength = legLength[0] + legLength[1];
/** 셔틀 길 위인지(w만큼 넓혀서) */
export const onLane = (x: number, z: number, w = 0) => lanes.some((l) => nearest(x, z, l).d < LANE.half + w);
/** 정류장에서 길을 따라 l, 승강장 쪽으로 a만큼 간 자리. 도로변 정류장은 가는 쪽(way)의 오른쪽이다. */
export function atStop(s: ShuttleStop, a: number, l: number, way: 1 | -1 = 1): number[] { const e = s.side || -way; return [s.x + s.uz * a * e + s.ux * l, s.z - s.ux * a * e + s.uz * l]; }
/** 셔틀 승강장의 높이 */
export const padY = (a: number, l: number) => (a < LANE.near ? 0 : LANE.top * Math.max(0, Math.min(1, 1 - (a - LANE.deep) / LANE.slope, 1 - (Math.abs(l) - LANE.long) / LANE.slope)));
const padAt = (x: number, z: number) => { for (const s of shuttleStops) if (s.side) { const dx = x - s.x, dz = z - s.z; if (Math.abs(dx) + Math.abs(dz) < 9) { const h = padY((dx * s.uz - dz * s.ux) * s.side, dx * s.ux + dz * s.uz); if (h > 0) return h; } } return 0; };
/** 도로변 정류장에서 가로수 띠 대신 돌을 까는 자리 */
export const bays = shuttleStops.filter((s) => !s.side).flatMap((s) => ([1, -1] as const).map((way) => atStop(s, ROAD.inner, 0, way)));
/** 도로변 정류장을 안쪽 도로를 따라 잰 자리 */
export const roadStops = shuttleStops.filter((s) => !s.side).map((s) => along(loop, s.x, s.z).s);
/** 셔틀의 자리. leg는 두 구간(북쪽, 남쪽) 가운데 하나, s는 그 구간을 따라 잰 거리, way는 가는 쪽이다. 도로에서는 오른쪽 차로로, 셔틀 길에서는 가운데로 달린다. */
export function shuttleAt(leg: number, s: number, way: 1 | -1) {
  const l = legs[leg], side = (q: number) => { const p = spot(l, q), d = Math.min(nearest(p.x, p.z, loop).d, 9); let k = 1 - Math.min(1, Math.max(0, (d - 0.3) / 4)); k = k * k * (3 - 2 * k); return -1.85 * way * k; };
  const mean = (e: number) => { let x = 0, z = 0; for (let k = 0; k < 8; k++) { const q = s + e * (0.35 + k * 0.35), p = spot(l, q, side(q)); x += p.x / 8; z += p.z / 8; } return { x, z }; }, a = mean(-1), b = mean(1), n = Math.hypot(b.x - a.x, b.z - a.z), fx = ((b.x - a.x) / n) * way, fz = ((b.z - a.z) / n) * way;
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: (landAt(a.x, a.z) + landAt(b.x, b.z)) / 2, yaw: Math.atan2(-fx, -fz) };
}
/** 굽은 곳에서 늦추는 빠르기(m/s). 구간을 1 m마다 잰다. */
const limits = legs.map((l) => {
  const n = Math.ceil(lengthOf(l)), v = Array.from({ length: n + 1 }, (_, s) => { const a = spot(l, Math.max(0, s - 4)), b = spot(l, Math.min(n, s + 4)), t = Math.abs(Math.atan2(a.ux * b.uz - a.uz * b.ux, a.ux * b.ux + a.uz * b.uz)); return Math.min(8, Math.sqrt((1.3 * 8) / Math.max(t, 1e-3))); });
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 1.6)); for (let i = n; i--;) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 1.6));
  return v;
});
export const shuttleSpeed = (leg: number, s: number) => limits[leg][Math.max(0, Math.min(limits[leg].length - 1, Math.round(s)))];

/** 연석을 낮춘 정도(0에서 1). x, z는 연석 위의 점 */
export const dipAt = (x: number, z: number) => Math.max(0, ...crossings.map((c) => Math.min(1, (c.half + 1.8 - Math.min(...c.ends.map(([a, b]) => Math.hypot(x - a, z - b)))) / 1.5)), ...drives.map((d) => Math.min(1, (d.half + 1.8 - Math.hypot(x - d.x, z - d.z)) / 1.5)));
/** 보도의 높이. d는 연석에서 들어온 거리다. 건널목 앞에서는 2 cm 턱만 남기고 낮춘다. */
export const walkY = (d: number, dip: number) => -0.13 * dip * Math.max(0, Math.min(1, (2.4 - d) / 2.2));

/** 왼쪽으로 도는 차로: 교차로 북쪽에서 중앙분리대를 깎아 만든다. */
export const pockets = junctions.map((j) => ({ from: j - 66, full: j - 52, to: j - 9 }));
const gaps = [...junctions.map((j) => [j - 9, j + 9]), ...crossings.filter((c) => c.on === 'road').map((c) => [c.s - 2.3, c.s + 2.3])];
/** 중앙분리대의 [서쪽 끝, 동쪽 끝]. 교차로와 건널목에서는 끊긴다. */
export function medianAt(s: number): [number, number] | null {
  if (gaps.some(([a, b]) => s > a && s < b)) return null;
  const p = pockets.find((q) => s > q.from && s < q.to), t = p ? Math.min(1, (s - p.from) / (p.full - p.from)) : 0;
  return [-ROAD.median + t * t * (3 - 2 * t) * (ROAD.median * 2 - 0.3), ROAD.median];
}
/** 중앙분리대가 이어지는 구간들 */
export const medians = (() => { const cuts = gaps.slice().sort((a, b) => a[0] - b[0]), out: number[][] = []; let from = 0; for (const [a, b] of cuts) { if (a - from > 1) out.push([from, a]); from = Math.max(from, b); } return [...out, [from, lengthOf(road)]]; })();

const slopeY = (d: number) => -ROAD.kerb + ROAD.fall * d;
export const roadY = (off: number) => slopeY(ROAD.half - Math.abs(off));
/** 안쪽 도로의 높이. 간선도로에 닿는 곳은 평평하고, 두 선로를 건너는 곳은 레일 높이까지 올라온다. */
export function loopY(off: number, s: number) {
  const e = Math.min(s, loopLength - s), k = Math.max(0, Math.min(1, 1 - (Math.abs(e - 20.75) - 3.65) / 6.5)), y = slopeY((ROAD.inner - Math.abs(off)) * Math.max(0, Math.min(1, (e - ROAD.half) / 12)));
  return y * (1 - k);
}

/** 빗물받이(길가 물길에 20 m마다)와 맨홀(차로 가운데에 46 m마다)의 자리. 건널목, 교차로, 선로 위에는 두지 않는다.
 *  노면 재질(look.ts)이 같은 간격으로 구멍을 뚫으므로, 비우는 자리는 dry와 solid로 함께 알려 준다. */
export function irons(on: 'road' | 'loop') {
  const main = on === 'road', len = main ? lengthOf(road) : loopLength, half = main ? ROAD.half : ROAD.inner, Y = (d: number, s: number) => (main ? roadY(d) : loopY(d, s));
  const shut = crossings.filter((c) => c.on === on).map((c) => [c.s - c.half - 3, c.s + c.half + 3]); if (!main) shut.push([0, 27], [len - 27, len], ...drives.map((d) => [d.s - 9, d.s + 9]), ...roadStops.map((q) => [q - 5, q + 5]));
  const arms = main ? junctions.map((j) => [j - ROAD.inner - ROAD.turn - 1, j + ROAD.inner + ROAD.turn + 1]) : [], hit = (l: number[][], s: number) => l.some(([a, b]) => s > a && s < b);
  const dry: number[][] = [], solid: number[][] = [], inlets: number[][] = [], lids: number[][] = [];
  for (let s = 10; s < len; s += 20) { if (hit(shut, s) || hit(arms, s)) dry.push([s - 1, s + 1]); else for (const e of [1, -1]) inlets.push([s, e * (half - 0.25)]); }
  for (let k = 0, s; (s = (k + 0.19) * 46) < len; k++) { if (hit(shut, s) || hit(arms, s)) solid.push([s - 1, s + 1]); else lids.push([s, main ? (k % 2 ? 6.875 : -3.625) : 1.5]); }
  // 차도 면(island.ts의 sweep)과 같은 세모 위에 놓아야 굽은 길에서도 구멍과 모형이 맞는다.
  const mid = main ? pick(road, 0, len, 8) : pick(loop, half, len - half, 3), rim = [half, -half].map((o) => offset(mid, o)), run = [main ? 0 : half]; for (let i = 1; i < mid.length; i++) run.push(run[i - 1] + Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]));
  const at = (s: number, d: number) => {
    let i = 1; while (i < mid.length - 1 && run[i] < s) i++;
    const u = (s - run[i - 1]) / (run[i] - run[i - 1]), [a, b] = d > 0 ? [rim[0], mid] : [mid, rim[1]], v = d > 0 ? 1 - d / half : -d / half, [o, q, r, t] = [a[i - 1], b[i - 1], a[i], b[i]];
    return [0, 1].map((k) => (u + v <= 1 ? o[k] + u * (r[k] - o[k]) + v * (q[k] - o[k]) : t[k] + (1 - u) * (q[k] - t[k]) + (1 - v) * (r[k] - t[k])));
  };
  const place = ([s, d]: number[]) => { const p = at(s, d), a = at(s, d + 0.1), b = at(s, d - 0.1), c = at(s + 0.1, d), l = Math.hypot(c[0] - p[0], c[1] - p[1]); return { x: p[0], y: Y(d, s), z: p[1], side: [a[0] - b[0], Y(d + 0.1, s) - Y(d - 0.1, s), a[1] - b[1]], on: [(c[0] - p[0]) / l, 0, (c[1] - p[1]) / l] }; };
  return { dry, solid, inlets: inlets.map(place), lids: lids.map(place) };
}

export const PLAT = { half: 1.75, long: 20, top: 0.34, slope: 4.1 };
/** 승강장의 높이. a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽. 뒤와 양 끝은 1/12 비탈이라 휠체어로 오르내린다. */
export const platformY = (a: number, l: number, back: boolean) => (a < -PLAT.half || (!back && a > PLAT.half) ? 0 : PLAT.top * Math.max(0, Math.min(1, 1 - (a - PLAT.half) / PLAT.slope, 1 - (Math.abs(l) - PLAT.long) / PLAT.slope)));
/** 바깥 땅의 높이. 다리는 위아래로 겹치므로 지금 높이 y에 가까운 바닥을 고른다. */
export function groundAt(x: number, z: number, y = 0): number {
  const deck = deckAt(x, z, y); if (deck === null) return landAt(x, z);
  if (!inPolygon(x, z, outline)) return deck;
  const land = landAt(x, z); // 육교 밑은 땅이고, 비탈의 시작에서는 상판이 땅 위에 얹혀 있다
  return deck <= y + 0.3 ? Math.max(deck, land) : Math.min(deck, land);
}
function landAt(x: number, z: number): number {
  const pad = padAt(x, z); if (pad > 0) return pad;
  for (const p of platforms) { // 도로 쪽 승강장은 뒤가 보도라 비탈 없이 난간으로 막았다
    const dx = x - p.x, dz = z - p.z;
    if (Math.hypot(dx, dz) < 27) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), h = platformY(dx * c - dz * s, dx * s + dz * c, p.back); if (h > 0) return h; }
  }
  let best = { d: Infinity, x: 0, z: 0, street: false };
  for (const { line, closed } of kerbs) {
    const e = nearest(x, z, line, closed); if (e.d >= best.d) continue;
    const [ax, az] = line[e.i], [bx, bz] = line[(e.i + 1) % line.length];
    best = { ...e, street: (bz - az) * (x - ax) - (bx - ax) * (z - az) > 0 };
  }
  if (!best.street) return best.d > ROAD.walk ? 0 : walkY(best.d, dipAt(best.x, best.z));
  const m = along(road, x, z), mid = medianAt(m.s);
  if (Math.abs(m.off) < ROAD.half) return mid && m.off > mid[0] && m.off < mid[1] ? ROAD.kerb : roadY(m.off);
  const l = along(loop, x, z);
  return loopY(Math.min(ROAD.inner, Math.abs(l.off)), l.s);
}

/** 정류장의 [북쪽 끝, 남쪽 끝]. 건널목까지 돌로 덮는다. */
export const haltZones = halts.map((h, i) => { const c = haltCrossings[i].track; return [Math.min(h.stop - 24.4, c - 2.4), Math.max(h.stop + 24.4, c + 2.4)]; });
const apron = ([a, b]: number[], p: number, q: number) => { const n = Math.ceil((b - a) / 4), at = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); return [...at.map((s) => beside(s, p)), ...at.reverse().map((s) => beside(s, q))]; };
export const BRIDGEHEAD = [[-236, 139], [-243, 136.2], [-250.8, 136.2], [-252.4, 149.2], [-253.9, 151.5], [-254.5, 156.6], [-246, 161], [-239, 161]];
slabs.push(
  ...haltZones.flatMap((z) => [apron(z, PAIR + 1.6, PAIR + 9.2), apron(z, -6.9, -1.6)]), // 승강장과 그 뒤
  apron([crossing.track - 3.6, crossing.track + 3.6], -6.9, PAIR + 2.4),
  [beside(halts[0].stop - 5, PAIR + 8.2), beside(halts[0].stop + 23, PAIR + 8.2), [-33.5, -97], [-26.5, -97], [-15, -111.4], [-17, -119.2]],        // 북쪽 정류장 앞마당: 두 길이 갈라진다
  [beside(halts[1].stop - 17, PAIR + 8.2), beside(halts[1].stop + 17, PAIR + 8.2), [-105, 333.4], [-98, 328], [-116, 303]],                         // 남쪽 정류장 앞마당
  BRIDGEHEAD, // 보도교 앞
);

/** 바깥의 쉴 자리. 걷는 길에는 곧은 의자(A), 정류장 앞마당과 광장 둘레에는 둥근 의자(B)를 놓는다. 모형은 models/rest.py.
 *  rests.json의 한 줄은 [모양, 등받이 가운데의 x, z, 앞이 보는 쪽(도, 남쪽이 0이고 동쪽이 90)]. 가운데 1.2 m는 휠체어 자리로 비어 있다. */
export interface Rest { kind: 'A' | 'B'; x: number; z: number; yaw: number }
export const rests: Rest[] = (spots as [string, number, number, number][]).map(([kind, x, z, deg]) => ({ kind: kind as 'A' | 'B', x, z, yaw: (deg * Math.PI) / 180 }));
const BOW = 3.5; // 둥근 의자의 반지름
/** 의자를 따라 u, 앞으로 d만큼 간 자리. 둥근 의자는 u를 따라 휜다. */
export function restSpot(r: Rest, u: number, d: number): number[] {
  const a = r.kind === 'B' ? u / BOW : 0, x = r.kind === 'B' ? (BOW - d) * Math.sin(a) : u, z = r.kind === 'B' ? BOW - (BOW - d) * Math.cos(a) : d, c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  return [r.x + x * c + z * s, r.z - x * s + z * c];
}
/** 그 자리에 앉은 사람이 보는 쪽(걷는 사람의 yaw) */
export const restFace = (r: Rest, u: number) => r.yaw + Math.PI - (r.kind === 'B' ? u / BOW : 0);
/** 앉는 자리 [u, d]. 의자는 48 cm 높이의 가운데 칸, 휠체어는 빈 가운데에 그대로 선다. */
export const SIT = { seat: [-2.05, 0.3], wheel: [0, 0.42] };
/** 쉴 자리 밑의 포장. 길의 포장과 겹치게 이어 깐다. */
export const restPads = rests.map((r) => (r.kind === 'A' ? [[-4, -0.45], [3.8, -0.45], [3.8, 1.9], [-4, 1.9]].map(([u, d]) => restSpot(r, u, d))
  : Array.from({ length: 29 }, (_, i) => { const a = -1.7 + (i / 28) * 3.4, c = Math.cos(r.yaw), s = Math.sin(r.yaw), x = 4.2 * Math.sin(a), z = BOW - 4.2 * Math.cos(a); return [r.x + x * c + z * s, r.z - x * s + z * c]; })));
slabs.push(...restPads);
export const restWalls: Box[] = rests.flatMap((r) => {
  const ends = r.kind === 'A' ? [-3.6, 3.4] : [-3.7, 3.7], out: Box[] = [], block = (u: number, d: number, h: number, y0: number, y1: number) => { const [x, z] = restSpot(r, u, d); out.push({ x0: x - h, x1: x + h, y0, y1, z0: z - h, z1: z + h }); };
  for (const [a, b] of [[ends[0], -0.6], [0.6, ends[1]]]) { const n = Math.ceil((b - a - 0.5) / 0.6); for (let i = 0; i <= n; i++) block(a + 0.25 + ((b - a - 0.5) * i) / n, 0.25, 0.25, 0, 0.94); }
  for (const u of [-0.4, 0, 0.4]) block(u, -0.03, 0.05, 0.65, 0.94); // 휠체어 자리 뒤의 등받이
  return out;
});

/** 정류장에 서 있는 트램. 비스듬해서 짧은 상자를 이어 막는다. */
export const parkedWalls = (t: Track, berth: number): Box[] => Array.from({ length: 36 }, (_, i) => { const p = t.at(berth + t.way * (3.3 - i * 0.985)); return { x0: p.x - 1.24, x1: p.x + 1.24, y0: 0, y1: 3.4, z0: p.z - 0.5, z1: p.z + 0.5 }; });

/** 승강장에서 선로를 따라 l, 선로에서 멀어지는 쪽으로 a인 자리의 짧은 벽 */
const post = (p: Platform, a: number, l: number, y1: number): Box => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = p.x + a * c + l * s, z = p.z - a * s + l * c; return { x0: x - 0.12, x1: x + 0.12, y0: 0, y1, z0: z - 0.45, z1: z + 0.45 }; };
/** 정류장 뒤쪽 벽과, 도로 쪽 승강장 뒤의 난간 */
const shelter: Box[] = platforms.flatMap((p) => [-5.4, -4.5, -3.6, -2.7, -1.9, 1.9, 2.7, 3.6, 4.5, 5.4].map((l) => post(p, 1.2, l, 2.8)))
  .concat(halts.flatMap((h) => Array.from({ length: 47 }, (_, i) => post(h.west, 1.66, -20.7 + i * 0.9, 1.4))));
/** 육교 비탈의 낮은 쪽 난간과 옹벽. 옆에서 올라서거나 밑으로 지나가지 못한다. */
const ramps: Box[] = lowRails.map(([x, y, z]) => ({ x0: x - 0.2, x1: x + 0.2, y0: -1, y1: y + 1.1, z0: z - 0.2, z1: z + 0.2 }));
export const outdoorWalls: Box[] = shelter.concat(ramps, restWalls, buildings.filter((b) => b.id !== 'cinema').map((b) => ({
  x0: b.at[0] - b.half[0], x1: b.at[0] + b.half[0], y0: 0, y1: 3, z0: b.at[1] - b.half[1], z1: b.at[1] + b.half[1],
})));
