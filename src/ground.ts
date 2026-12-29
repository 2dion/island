// 섬의 땅: 윤곽, 길, 건물 자리. 그리는 쪽과 걷는 쪽이 같은 자료를 쓴다. three.js를 쓰지 않아 검사에서 바로 불러온다.
import site from './site.json' with { type: 'json' };
import places from './places.json' with { type: 'json' };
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

/** 걷는 길. [점들, 너비] */
export const paths: [number[][], number][] = [
  [[[48, 34], [52, -40], [56, -104], [54, -200], [50, -288], [48, -424]], 7],
  [[[56, -104], [118, -104]], 9],
  [[[54, -288], [66, -288]], 9],
  [[[56, 50], [139, 50]], 8],
  [[[20, 56], [24, 150], [24, 250], [20, 365]], 7],
  [[[24, 250], [90, 290], [172, 290]], 8],
  [[[128, 50], [128, 112], [200, 134], [300, 184], [353, 200]], 7],
];
export const plaza = [[-38, 14.2], [62, 14.2], [62, 62], [-20, 62], [-38, 40]];

/** 광장과 시네마테크 둘레의 돌 포장. 까는 쪽과 풀을 비우는 쪽이 같은 자료를 쓴다. */
export const slabs = [plaza, [[38.6, 14.3], [44, 14.3], [44, -36.3], [38.6, -36.3]], [[19.3, -36.2], [56, -36.2], [56, -44], [19.3, -44]], [[-19.2, 14.1], [-19.2, -38], [-22.5, -38], [-22.5, 14.1]]];

/** 트램 선로: 간선도로의 동쪽 나란히. s는 길을 따라 잰 거리 */
const TRACK = 19;
export const track = offset(road, TRACK).filter(([x, z]) => inPolygon(x, z, outline) && nearest(x, z, outline, true).d > 14);
const run = [0];
for (let i = 1; i < track.length; i++) run.push(run[i - 1] + Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]));
export const trackLength = run.at(-1)!;
export function onTrack(s: number) {
  const q = Math.max(0, Math.min(trackLength, s));
  let i = 1;
  while (i < run.length - 1 && run[i] < q) i++;
  const [ax, az] = track[i - 1], [bx, bz] = track[i], l = run[i] - run[i - 1], t = (q - run[i - 1]) / l, ux = (bx - ax) / l, uz = (bz - az) / l;
  return { x: ax + (bx - ax) * t + ux * (s - q), z: az + (bz - az) * t + uz * (s - q), ux, uz };
}
export const stopAt = (() => { const e = nearest(-42, 22, track); return run[e.i] + Math.hypot(e.x - track[e.i][0], e.z - track[e.i][1]); })();
/** 승강장 가운데와 방향. 승강장은 선로의 동쪽에 붙는다. */
export const platform = (() => { const p = onTrack(stopAt); return { x: p.x + p.uz * 3.2, z: p.z - p.ux * 3.2, yaw: Math.atan2(p.ux, p.uz) }; })();

/** 정류장 뒤쪽 벽. 선로를 따라 비스듬해서 짧은 상자를 이어 막는다. */
const shelter: Box[] = [-5.4, -4.5, -3.6, -2.7, -1.9, 1.9, 2.7, 3.6, 4.5, 5.4].map((l) => {
  const c = Math.cos(platform.yaw), s = Math.sin(platform.yaw), x = platform.x + 1.2 * c + l * s, z = platform.z - 1.2 * s + l * c;
  return { x0: x - 0.12, x1: x + 0.12, y0: 0, y1: 2.5, z0: z - 0.45, z1: z + 0.45 };
});
export const outdoorWalls: Box[] = shelter.concat(buildings.filter((b) => b.id !== 'cinema').map((b) => ({
  x0: b.at[0] - b.half[0], x1: b.at[0] + b.half[0], y0: 0, y1: 3, z0: b.at[1] - b.half[1], z1: b.at[1] + b.half[1],
})));
