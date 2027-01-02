// 지금 선 자리에서 안내 길까지 벽과 건물을 돌아가는 길을 찾는다. 걷는 길과 문을 점으로 잇고 그 위에서 가장 짧은 길을 고른다.
import { signWalls } from './markers.ts';
import { atStop, buildings, crossings, halts, inPolygon, keepOutside, LANE, loop, nearest, outdoorWalls, outline, paths, pick, restWalls, PLAT, road, shuttleStops, spot } from './ground.ts';
import { buildColliders, hallOf, isHall, moveWithWalls, plan, roomAt, shutGates, through, type Box, type Point } from './plan.ts';

interface Node { x: number; z: number; line: number; i: number } // line, i: 어느 길의 몇 번째 점인지. 이어진 두 점은 길을 따라 걷는다
const BODY = plan.body + 0.12, REACH = 60;
const solids: Box[] = [...buildColliders(), ...outdoorWalls, ...signWalls];
// 바닥에 선 사람을 막는 것. 비상구는 열려 있어도 길로 쓰지 않는다.
const low = new Set(restWalls); // 길가의 의자는 길을 고를 때는 빼고, 걸어 볼 때(tryWalk) 막힌다
const walls = solids.filter((b) => !low.has(b) && b.y0 < 1.7 && b.y1 > 0.3).concat(plan.doors.filter((d) => d.emergency).map((d) => { const a = [d.at - 0.1, d.at + 0.1], c = [d.c - d.w / 2, d.c + d.w / 2], [x, z] = d.axis === 'z' ? [c, a] : [a, c]; return { x0: x[0], x1: x[1], y0: 0, y1: d.h, z0: z[0], z1: z[1] }; }));

/** 선분이 상자에 몸 너비보다 가까이 지나가는지 */
function hits(a: number[], b: number[], w: Box) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a[0], b[0] - a[0], w.x0 - BODY, w.x1 + BODY], [a[1], b[1] - a[1], w.z0 - BODY, w.z1 + BODY]]) {
    if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) return false; continue; }
    const u = (lo - p) / d, v = (hi - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); if (t0 >= t1) return false;
  }
  return true;
}
const shell = walls.filter((w) => roomAt({ x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 }) === 'outside' || (w.x1 - w.x0 < 0.6 || w.z1 - w.z0 < 0.6) && w.y1 > 2);
/** 몸이 걸리지 않고 곧게 갈 수 있는지. 양 끝이 바깥이면 시네마테크 안의 의자는 보지 않는다. */
const clear = (a: number[], b: number[], out: boolean) => !(out ? shell : walls).some((w) => hits(a, b, w));
const cuts = (a: number[], b: number[], line: number[][]) => line.some((q, i) => {
  if (!i) return false; const p = line[i - 1], side = (u: number[], v: number[], w: number[]) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  return side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0;
});
/** 건널목이 아닌 곳에서 찻길을 건너는 만큼 길을 늘려 잡는다. */
const jaywalk = (a: number[], b: number[]) => ([[road, 'road'], [loop, 'loop']] as const).some(([l, on]) => cuts(a, b, l) && !crossings.some((c) => c.on === on && c.ends.every((e) => nearest(e[0], e[1], [a, b]).d < 3))) ? 200 : 0;

// 승강장의 옆 턱. 오르내릴 수 없으니 길을 고를 때부터 넘지 않는다.
const at = (p: { x: number; z: number; yaw: number }, a: number, l: number) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + a * c + l * s, p.z - a * s + l * c]; };
const ledges = halts.flatMap((h) => [h.east, h.west].flatMap((p) => (p.back ? [-1] : [-1, 1]).map((e) => [at(p, e * PLAT.half, -PLAT.long - 2), at(p, e * PLAT.half, PLAT.long + 2)])))
  .concat(shuttleStops.filter((s) => s.side).map((s) => [atStop(s, LANE.near, -LANE.long - 1), atStop(s, LANE.near, LANE.long + 1)]));

let fixed: Node[] | null = null;
/** 섬의 길, 건널목, 건물의 모서리, 시네마테크의 문과 통로 */
function nodes(): Node[] {
  if (fixed) return fixed;
  const out: Node[] = [], add = (l: number[][]) => { const line = out.length; l.forEach(([x, z], i) => out.push({ x, z, line, i })); };
  for (const [l] of paths) add(pick(l, 0, 1e9, 12));
  for (const c of crossings) { const l = c.on === 'road' ? road : loop, half = Math.hypot(c.ends[0][0] - c.ends[1][0], c.ends[0][1] - c.ends[1][1]) / 2 + 3; add([half, -half].map((d) => { const p = spot(l, c.s, d); return [p.x, p.z]; })); }
  for (const h of halts) for (const p of [h.east, h.west]) add([-26, -22, -18, 0, 18, 22, 26].map((e) => [p.x + e * Math.sin(p.yaw), p.z + e * Math.cos(p.yaw)])); // 승강장은 양 끝의 비탈로 오르내린다
  for (const b of buildings) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add([[b.at[0] + u * (b.half[0] + 4), b.at[1] + v * (b.half[1] + 4)]]);
  for (const d of plan.doors) if (!d.emergency) add([-1.4, 1.4].map((o) => (d.axis === 'z' ? [d.c, d.at + o] : [d.at + o, through(d)])));
  add([[0, 17.5], [0, 11], [0, 5.7], [0, 1.8], [-6, 5.35], [-12.6, 5.7], [4, 4.6], [11.4, 3], [19, 2.4], [18.6, 4.2]]);
  { const S = hallOf('hall'), T = hallOf('hall2'); add([[-S.side[0], -3.5]]); for (const x of [-S.side[0], S.side[1]]) add([[x, S.z0 - 1.5]]); for (const z of [2.9, T.z0 - 1.5]) add([[T.cx - T.side[0], z]]); add([[21.4, -32], [21.4, -12.5], [21.5, -1.5], [21.5, 1.6]]); }
  return fixed = out.filter((n) => roomAt(n) !== 'outside' || inPolygon(n.x, n.z, outline));
}

/** 걷는 쪽의 셈으로 a에서 b까지 정말 걸어 본다. 닿지 못하거나 옆으로 밀려나면 null */
export function tryWalk(p: Point, to: number[]): Point | null {
  let q = p; const from = [p.x, p.z], len = Math.hypot(to[0] - p.x, to[1] - p.z), n = Math.ceil(len / 0.3);
  for (let i = 1; i <= n + 2; i++) {
    const t = Math.min(1, i / n), x = from[0] + (to[0] - from[0]) * t, z = from[1] + (to[1] - from[1]) * t;
    const near = solids.filter((b) => b.x0 < q.x + 2 && b.x1 > q.x - 2 && b.z0 < q.z + 2 && b.z1 > q.z - 2);
    q = moveWithWalls(q, x - q.x, z - q.z, [...near, ...shutGates()], roomAt(q) === 'outside' ? keepOutside : undefined);
    if (Math.hypot(q.x - x, q.z - z) > 0.5) return null;
  }
  return Math.hypot(q.x - to[0], q.z - to[1]) < 0.15 ? q : null;
}

/** pos에서 route의 끝까지 가는 길. route의 점은 그대로(같은 배열로) 돌려준다. 길이 없으면 null */
export function findWay(pos: Point, route: number[][]): number[][] | null {
  const here = roomAt(pos), free = [...nodes()];
  { // 안내 길 가까이에 있고 바로 걸어 들어갈 수 있으면 그대로 따라간다.
    const e = nearest(pos.x, pos.z, route), q = route[e.i + 1];
    if ((here !== 'outside' || e.d < 8) && q && !(here === 'outside' && jaywalk([pos.x, pos.z], q)) && tryWalk(pos, q)) return route.slice(e.i + 1);
  }
  if (isHall(here)) { const S = hallOf(here); for (const x of here === 'hall' ? [-1, 1].map((e) => (e * (S.aisle[0] + S.aisle[1])) / 2) : [-S.side[0]]) free.push({ x: S.cx + x, z: pos.z, line: -1 - free.length, i: 0 }); } // 객석에서는 먼저 줄을 따라 세로 계단이나 옆 통로로 나간다
  const pts: number[][] = [[pos.x, pos.z], ...route, ...free.map((n) => [n.x, n.z])], outer = pts.map(([x, z]) => roomAt({ x, z }) === 'outside'), N = pts.length, R = route.length, banned = new Set<number>();
  const joined = (a: number, b: number) => { // 안내 길이나 섬의 길을 따라 이어진 두 점
    if (a >= 1 && a <= R && b >= 1 && b <= R) return b === a + 1;
    if (a <= R || b <= R) return false; const p = free[a - R - 1], q = free[b - R - 1]; return p.line === q.line && Math.abs(p.i - q.i) === 1;
  };
  for (let tries = 0; tries < 24; tries++) {
    const cost = new Array<number>(N).fill(Infinity), from = new Array<number>(N).fill(-1), done = new Array<boolean>(N).fill(false); cost[0] = 0;
    for (;;) {
      let a = -1; for (let i = 0; i < N; i++) if (!done[i] && cost[i] < Infinity && (a < 0 || cost[i] < cost[a])) a = i;
      if (a < 0) break; done[a] = true; if (a === R) break;
      for (let b = 1; b < N; b++) {
        if (done[b] || banned.has(a * N + b)) continue;
        const d = Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]), on = joined(a, b); if (!on && a && d > REACH) continue;
        if (cost[a] + d * (on ? 1 : 1.25) >= cost[b]) continue;
        const own = on && a <= R; // 안내 길은 이미 걸어 본 길이다
        if (!own && (!clear(pts[a], pts[b], outer[a] && outer[b]) || (outer[a] && ledges.some((l) => cuts(pts[a], pts[b], l))))) continue;
        const c = cost[a] + d * (on ? 1 : 1.25) + (own ? 0 : jaywalk(pts[a], pts[b])); if (c < cost[b]) { cost[b] = c; from[b] = a; }
      }
    }
    if (from[R] < 0) return null;
    const way: number[] = []; for (let i = R; i > 0; i = from[i]) way.unshift(i);
    // 안내 길에 들어서기 전까지는 실제로 걸어 보고, 막히면 그 구간을 빼고 다시 찾는다.
    let p: Point | null = pos, prev = 0, bad = false;
    for (const i of way) { if (prev >= 1 && prev <= R && i === prev + 1) break; p = tryWalk(p!, pts[i]); if (!p) { banned.add(prev * N + i); bad = true; break; } prev = i; }
    if (!bad) return way.map((i) => pts[i]);
  }
  return null;
}
