// 섬의 땅: 윤곽, 길, 건물 자리. 그리는 쪽과 걷는 쪽이 같은 자료를 쓴다. three.js를 쓰지 않아 검사에서 바로 불러온다.
import site from './site.json' with { type: 'json' };
import places from './places.json' with { type: 'json' };
import { deckAt, keepOnBridge } from './bridge.ts';
import type { Box, Point } from './plan';

export const outline = site.outline as number[][];
export const road = site.road as number[][];
export interface Place { id: string; name: string; topic: string; at: number[]; half: number[]; front: number[]; yaw: number }
export const buildings: Place[] = places;

export const inPolygon = (x: number, z: number, poly: number[][]) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
};
export const nearest = (x: number, z: number, line: number[][], closed = false) => {
  let best = { d: Infinity, x: 0, z: 0, i: 0 };
  for (let i = 0; i < line.length - (closed ? 0 : 1); i++) {
    const [ax, az] = line[i], [bx, bz] = line[(i + 1) % line.length], vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
    const px = ax + vx * t, pz = az + vz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, x: px, z: pz, i };
  }
  return best;
};

/** 꺾인 선을 옆으로 d만큼 옮긴다(가는 쪽의 왼쪽이 +). */
export function offset(line: number[][], d: number, closed = false): number[][] {
  const n = line.length;
  return line.map((p, i) => {
    const a = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const u1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, u2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    let nx = (p[1] - a[1]) / u1 + (b[1] - p[1]) / u2, nz = -(p[0] - a[0]) / u1 - (b[0] - p[0]) / u2;
    const m = Math.hypot(nx, nz) || 1; nx /= m; nz /= m;
    const cos = Math.max(0.5, a === p || b === p ? 1 : (nx * (p[1] - a[1])) / u1 - (nz * (p[0] - a[0])) / u1);
    return [p[0] + (nx * d) / cos, p[1] + (nz * d) / cos];
  });
}

const area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % outline.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
const inward = area > 0 ? -1 : 1;
export const inset = (d: number) => offset(outline, inward * d, true);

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
  [[[48, 34], [52, -40], [56, -104], [54, -200], [50, -288], [48, -424]], 7],
  [[[56, -104], [118, -104]], 9],
  [[[54, -288], [66, -288]], 9],
  [[[56, 50], [139, 50]], 8],
  [[[0, 58], [0, 86]], 11],
  [[[0, 138], [4, 160], [24, 184], [24, 250], [20, 365]], 7],
  [[[26, 112], [128, 112]], 7],
  [[[24, 250], [90, 290], [172, 290]], 8],
  [[[128, 50], [128, 112], [200, 134], [300, 184], [353, 200]], 7],
  [[[-96, 130.1], [-112, 133.5], [-150, 145], [-207, 147]], 7], // 정류장 건널목에서 보도교로
];
export const plaza = [[-38, 14.2], [62, 14.2], [62, 62], [-20, 62], [-38, 40]];

/** 중앙광장: 시네마테크 정문에서 곧게 남쪽, 섬의 한가운데. 여덟 건물로 가는 길이 여기서 갈라지고 서쪽에 트램이 선다. */
export const square = { x: 0, z: 112, r: 30 };
const circle = Array.from({ length: 64 }, (_, i) => { const a = (i / 64) * Math.PI * 2; return [square.x + square.r * Math.cos(a), square.z + square.r * Math.sin(a)]; });
/** 광장과 시네마테크 둘레의 돌 포장. 까는 쪽과 풀을 비우는 쪽이 같은 자료를 쓴다. */
export const slabs: number[][][] = [plaza, circle, [[38.6, 14.3], [44, 14.3], [44, -36.3], [38.6, -36.3]], [[24.1, 14.3], [38.7, 14.3], [38.7, 4.7], [24.1, 4.7]], [[19.3, -36.2], [56, -36.2], [56, -44], [19.3, -44]], [[-19.2, 14.1], [-19.2, -38], [-22.5, -38], [-22.5, 14.1]]];
/** 선로의 단면: 레일 가운데의 거리(표준 궤간 1.435 m)와 레일을 받치는 콘크리트 띠의 반너비 */
export const RAIL = { at: 0.7525, band: 0.34, wide: 1.7 };

/** 트램 선로 두 줄: 간선도로의 동쪽 나란히. 우측통행이라 서쪽 선로는 남행, 동쪽(광장 쪽) 선로는 북행이다. s는 북쪽에서부터 길을 따라 잰 거리, way는 달리는 쪽이다. */
export const LANES = { down: 19, up: 22.5 }; // 도로 가운데에서 잰 거리. 선로 사이 3.5 m라 너비 2.65 m의 트램이 0.85 m를 두고 스친다.
export interface Track { line: number[][]; length: number; stop: number; berth: number; way: 1 | -1; at: (s: number) => { x: number; z: number; ux: number; uz: number } }
const TRAM_MID = 13.85; // 앞 칸의 가운데에서 다섯 칸의 가운데까지
function lay(d: number, way: 1 | -1, near: number[]): Track {
  const line = offset(road, d).filter(([x, z]) => inPolygon(x, z, outline) && nearest(x, z, outline, true).d > 14), run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const length = run.at(-1)!, e = nearest(near[0], near[1], line), stop = run[e.i] + Math.hypot(e.x - line[e.i][0], e.z - line[e.i][1]);
  return { line, length, stop, way, berth: stop + way * TRAM_MID, at: (s) => { // berth: 앞 칸의 가운데가 서는 자리. 다섯 칸의 가운데가 승강장 가운데에 온다.
    const q = Math.max(0, Math.min(length, s));
    let i = 1;
    while (i < run.length - 1 && run[i] < q) i++;
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = run[i] - run[i - 1], t = (q - run[i - 1]) / l, ux = (bx - ax) / l, uz = (bz - az) / l;
    return { x: ax + (bx - ax) * t + ux * (s - q), z: az + (bz - az) * t + uz * (s - q), ux, uz };
  } };
}
export const down = lay(LANES.down, 1, [-64, 112]), up = lay(LANES.up, -1, (() => { const p = down.at(down.stop); return [p.x, p.z]; })());
export const tracks = [down, up];
/** 가장 가까운 선로까지의 거리 */
export const toTrack = (x: number, z: number) => Math.min(...tracks.map((t) => nearest(x, z, t.line).d));
/** 마주 보는 승강장 둘의 가운데와 방향. 광장 쪽은 북행 선로의 동쪽에, 도로 쪽은 남행 선로의 서쪽에 붙는다. 방향은 +x가 선로에서 멀어지는 쪽이다. */
export const platform = (() => { const p = up.at(up.stop); return { x: p.x + p.uz * 3.2, z: p.z - p.ux * 3.2, yaw: Math.atan2(p.ux, p.uz) }; })();
export const platformWest = (() => { const p = down.at(down.stop); return { x: p.x - p.uz * 3.2, z: p.z + p.ux * 3.2, yaw: Math.atan2(p.ux, p.uz) + Math.PI }; })();

/** 트램 다섯 칸. back은 앞 칸의 가운데에서 뒤로 잰 거리, reach는 칸의 앞뒤를 선로에 맞추는 두 점까지의 거리 */
export const CARS = [['tram_cab', 0, 1.8, 7.3], ['tram_mid', 7.7, 2.6, 7.2], ['tram_cen', 13.85, 0.8, 4.2], ['tram_mid', 20, 2.6, 7.2], ['tram_cab', 27.7, 1.8, 7.3]].map(([part, back, reach, long]) => ({ part, back, reach, long }) as { part: string; back: number; reach: number; long: number });

// ---- 높이: 차도는 연석보다 15 cm 낮고, 승강장은 트램 바닥 가까이 28 cm 높다 ----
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
const lengthOf = (l: number[][]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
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
const PAIR = LANES.up - LANES.down, stopAt = down.stop;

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

/** 섬 안쪽 도로: 간선도로의 두 교차로를 이으며 도서관, 컨벤션 센터, 여객 터미널, 메가 아레나 앞을 지난다. */
export const junctions = [along(road, -45, -76).s, along(road, -107, 225).s];
export const loop = (() => {
  const [a, b] = junctions.map((s) => spot(road, s)), out = (p: typeof a, d: number) => [p.x + p.uz * d, p.z - p.ux * d];
  return pick(rounded([out(a, 0), out(a, 46), [60, -74], [238, -74], [304, 18], [312, 204], [150, 204], [24, 204], out(b, 60), out(b, 0)], 26), 0, 1e9, 12);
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
/** 정류장 남쪽 끝의 건널목. 차도와 선로를 이어서 건넌다. */
export const crossing = (() => { const s = stopAt + 26.2, [x, z] = beside(s, 0); return { track: s, road: along(road, x, z).s }; })();
const MOUTH = 12, SET = 14.5;
export const crossings: Crossing[] = [
  cross('road', crossing.road, 2), cross('road', junctions[0] + SET, 2), cross('road', junctions[1] - SET, 2),
  cross('loop', MOUTH, 1.7, ROAD.inner + 0.96), cross('loop', loopLength - MOUTH, 1.7, ROAD.inner + 0.96),
  ...[[55, -74], [312, 189], [24, 204]].map(([x, z]) => cross('loop', along(loop, x, z).s, 2.6)),
];
/** 연석을 낮춘 정도(0에서 1). x, z는 연석 위의 점 */
export const dipAt = (x: number, z: number) => Math.max(0, ...crossings.map((c) => Math.min(1, (c.half + 1.8 - Math.min(...c.ends.map(([a, b]) => Math.hypot(x - a, z - b)))) / 1.5)));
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

export const PLAT = { half: 1.75, long: 20, top: 0.28, slope: 3.4 };
/** 승강장의 높이. a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽. 뒤와 양 끝은 1/12 비탈이라 휠체어로 오르내린다. */
export const platformY = (a: number, l: number, back = true) => (a < -PLAT.half || (!back && a > PLAT.half) ? 0 : PLAT.top * Math.max(0, Math.min(1, 1 - (a - PLAT.half) / PLAT.slope, 1 - (Math.abs(l) - PLAT.long) / PLAT.slope)));
/** 바깥 땅의 높이. 다리는 위아래로 겹치므로 지금 높이 y에 가까운 바닥을 고른다. */
export function groundAt(x: number, z: number, y = 0): number {
  const deck = deckAt(x, z, y); if (deck !== null) return deck;
  for (const p of [platform, platformWest]) { // 도로 쪽 승강장은 뒤가 보도라 비탈 없이 난간으로 막았다
    const dx = x - p.x, dz = z - p.z;
    if (Math.hypot(dx, dz) < 27) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), h = platformY(dx * c - dz * s, dx * s + dz * c, p === platform); if (h > 0) return h; }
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

slabs.push(
  [beside(stopAt - 24, PAIR + 1.6), beside(crossing.track + 2.4, PAIR + 1.6), beside(crossing.track + 2.4, PAIR + 8.4), beside(stopAt - 24, PAIR + 8.4)],
  [beside(stopAt - 12, PAIR + 8.2), beside(stopAt + 12, PAIR + 8.2), [square.x - 26, square.z + 14], [square.x - 26, square.z - 14]],
  [beside(stopAt - 24, -5.9), beside(crossing.track + 2.4, -5.9), beside(crossing.track + 2.4, -1.6), beside(stopAt - 24, -1.6)],
  [[-196, 139], [-203, 136.2], [-210.8, 136.2], [-212.4, 149.2], [-213.9, 151.5], [-214.5, 156.6], [-206, 161], [-199, 161]], // 보도교 앞
);

/** 정류장에 서 있는 트램. 비스듬해서 짧은 상자를 이어 막는다. */
export const parkedWalls = (t: Track): Box[] => Array.from({ length: 36 }, (_, i) => { const p = t.at(t.berth + t.way * (3.3 - i * 0.985)); return { x0: p.x - 1.24, x1: p.x + 1.24, y0: 0, y1: 3.4, z0: p.z - 0.5, z1: p.z + 0.5 }; });

/** 승강장에서 선로를 따라 l, 선로에서 멀어지는 쪽으로 a인 자리의 짧은 벽 */
const post = (p: typeof platform, a: number, l: number, y1: number): Box => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = p.x + a * c + l * s, z = p.z - a * s + l * c; return { x0: x - 0.12, x1: x + 0.12, y0: 0, y1, z0: z - 0.45, z1: z + 0.45 }; };
/** 정류장 뒤쪽 벽과, 도로 쪽 승강장 뒤의 난간 */
const shelter: Box[] = [platform, platformWest].flatMap((p) => [-5.4, -4.5, -3.6, -2.7, -1.9, 1.9, 2.7, 3.6, 4.5, 5.4].map((l) => post(p, 1.2, l, 2.8)))
  .concat(Array.from({ length: 47 }, (_, i) => post(platformWest, 1.66, -20.7 + i * 0.9, 1.4)));
export const outdoorWalls: Box[] = shelter.concat(buildings.filter((b) => b.id !== 'cinema').map((b) => ({
  x0: b.at[0] - b.half[0], x1: b.at[0] + b.half[0], y0: 0, y1: 3, z0: b.at[1] - b.half[1], z1: b.at[1] + b.half[1],
})));
