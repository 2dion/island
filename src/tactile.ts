// 바깥의 점자블록. 시네마테크 정문에서 온 길을 광장, 승강장, 건널목, 보도교와 모든 건물의 문 앞까지 끊김 없이 잇는다.
// 선형(tactx)은 가는 쪽을, 점형(tactile)은 꺾이는 곳, 갈라지는 곳, 멈출 곳을 알린다. 판은 30 cm라 폭과 길이를 그 배수로 맞춘다.
import { atStop, beside, buildings, crossing, crossings, groundAt, halts, kerbs, LANE, lanes, LANES, nearest, onLane, PLAT, platform, ROAD, shuttleStops, type Platform } from './ground.ts';
import { ramp } from './plan.ts';
import { offset, outline } from './shape.ts';
import { strips } from './bridge.ts';

type Pt = number[];
export interface Strip { mat: 'tactile' | 'tactx'; line: Pt[]; w: number }
const G = 0.3, W = 2 * G, len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a: Pt, b: Pt) => { const l = len(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const go = (p: Pt, u: Pt, d: number) => [p[0] + u[0] * d, p[1] + u[1] * d];
export const tactile: Strip[] = [];
/** p를 가운데로 u 쪽으로 길게 놓은 점형 한 줄. 길이는 판의 배수로 올린다. */
const row = (p: Pt, u: Pt, long: number, w = W) => { const h = (Math.ceil(long / G - 0.01) * G) / 2; tactile.push({ mat: 'tactile', line: [go(p, u, -h), go(p, u, h)], w }); };
/** 점들을 선형으로 잇는다. 크게 꺾이는 곳에는 점형을 놓는다. from, to는 양 끝에서 비우는 길이 */
function guide(pts: Pt[], from = 0, to = 0) {
  let cur = [go(pts[0], unit(pts[0], pts[1]), from)];
  for (let i = 1; i < pts.length; i++) {
    const u = unit(pts[i - 1], pts[i]), v = pts[i + 1] && unit(pts[i], pts[i + 1]);
    if (!v) cur.push(go(pts[i], u, -to));
    else if (u[0] * v[0] + u[1] * v[1] > Math.cos(0.32)) cur.push(pts[i]);
    else { cur.push(go(pts[i], u, -G * 0.8)); tactile.push({ mat: 'tactx', line: cur, w: W }); const size = Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.02 ? W : W + G; row(pts[i], u, size, size); cur = [go(pts[i], v, G * 0.8)]; }
  }
  tactile.push({ mat: 'tactx', line: cur, w: W });
}

// 승강장: a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽
const on = (p: Platform, a: number, l: number) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + a * c + l * s, p.z - a * s + l * c]; };
const FRONT = -PLAT.half + 0.72, WALK = -0.2, cut = 26.2; // 앞 경고 줄의 가운데, 승강장을 따라 걷는 줄, 건널목까지의 거리
for (const h of halts) for (const [p, way] of [[h.east, h.end], [h.west, -h.end]] as const) {
  const along = unit(on(p, 0, 0), on(p, 0, way)), mid = on(p, WALK, 0), end = on(p, WALK, way * cut);
  row(on(p, FRONT, 0), along, PLAT.long * 2);                       // 승강장 끝의 경고
  row(mid, along, W); row(end, along, W);
  guide([mid, end], G, G);
  row(on(p, WALK - W, way * cut), along, 4.8);                      // 선로 앞의 경고
}
// 시네마테크 정문에서 광장을 지나 보도교 건널목까지. 두 선로의 앞에는 경고 줄을 둔다.
const DOOR = [0, 21.15], WAY = -30, PAIR = LANES.up - LANES.down, before = beside(crossing.track, PAIR + 2.4), after = beside(crossing.track, -2.4), rails = unit(beside(crossing.track - 1, 0), beside(crossing.track, 0));
row([0, 107.4], [0, 1], W); row(before, rails, 4.8); row(after, rails, 4.8); row(DOOR, [0, 1], W);
guide([[0, 107.4], [0, 118], [-27, 118], [-60, 126], before], G, G);
/** 북쪽 정류장과 시네마테크 사이에서 안쪽 도로를 건너는 건널목 */
const home = crossings.findIndex((c) => c.on === 'loop' && c.ends.every(([x]) => Math.abs(x - WAY) < 2));

/** 연석 위의 점에서 가장 가까운 연석과, 차도에서 멀어지는 쪽 */
function kerbAt(x: number, z: number) {
  const e = kerbs.map(({ line, closed }) => ({ ...nearest(x, z, line, closed), line })).reduce((a, b) => (b.d < a.d ? b : a)), u = unit(e.line[e.i], e.line[(e.i + 1) % e.line.length]);
  return { p: [e.x, e.z], u, out: [-u[1], u[0]] }; // 왼쪽이 차도다
}
/** 걷는 길이 지나가는 안쪽 도로의 건널목 */
const walks = new Set<(typeof crossings)[number]>();
/** (x, z)에 가장 가까운 건널목 끝의 연석 앞 */
function curb(x: number, z: number) {
  const c = crossings.flatMap((q) => q.ends.map((e) => ({ q, e, d: len(e, [x, z]) }))).reduce((m, t) => (t.d < m.d ? t : m)), { p, out } = kerbAt(c.e[0], c.e[1]);
  walks.add(c.q); return go(p, out, 0.9);
}
/** 건물의 문에서 30 cm 앞에 놓는 경고 줄. 문의 자리는 places.json에 있다. */
function door(id: string) {
  const b = buildings.find((q) => q.id === id)!, y = (b.yaw * Math.PI) / 180, u = [-Math.sin(y), -Math.cos(y)], p = go(b.door!, u, -0.6);
  row(p, [-u[1], u[0]], 3); return p;
}
// 건물로 가는 길. 갈라지는 곳마다 점형을 놓고, 안쪽 도로에서는 건널목의 경고 줄에서 끊었다가 건너편에서 잇는다.
const fork = (p: Pt, u: Pt, size = W) => { row(p, u, size, size); return p; }, off = (i: number) => on(halts[i].east, 7, 0);
const north = fork([16, -104], [0, 1], 4 * G), west = fork([10, -290], [0, 1]), hub = fork([0, 112], [0, 1]), turn = fork([88, 112], [1, 0], W + G), side = fork([88, 50], [1, 0]), south = fork([-104, 330], [1, 0], 4 * G), spa = fork([-20, 344], [0, 1], W + G);
guide([[0, 34.2], [48, 34.2], [52, -38], [40, -60], curb(40, -70)], G); guide([curb(40, -78), [40, -88], north], 0, G);
guide([off(0), north], G, G); guide([north, [56, -104], door('library')], G, G); guide([north, [14, -200], west], G, G); guide([west, door('museum')], G, G); guide([west, [8, -418], [9.2, -426], door('observatory')], G, G);
guide([[0, 50.1], side], G, G); guide([side, door('convention')], G, G); guide([side, turn], G, G); guide([hub, turn], G, G);
guide([turn, [160, 134], [252, 181], curb(265, 186)], G); guide([curb(273, 189), [296, 200], door('port')], 0, G);
guide([[0, 118], [0, 160], [-16, 184], curb(-16.5, 201)], G); guide([curb(-15, 208), [-16, 250], spa], 0, G); guide([spa, [-20, 360], [-3, 360], door('wellness')], G, G);
guide([on(halts[1].east, WALK, 0), off(1), south], G, G); guide([south, [-60, 338], spa], G, G); guide([south, [-92, 380], [-92, 440], [-62, 490], [-47.6, 516], door('arena')], G, G);
// 대피 공간 경사로의 아래 끝
row([ramp.outer.at(-1)!.x, ramp.outer.at(-1)!.z + 0.6], [1, 0], 1.5);

// 건널목 끝마다: 연석 앞의 경고 줄과, 보도 안쪽에서 그 줄로 이끄는 선
crossings.forEach((c, i) => c.ends.forEach(([x, z], k) => {
  const { p, u, out } = kerbAt(x, z), edge = go(p, out, 0.9);
  row(go(p, out, 0.6), u, c.half * 2);
  const h = i > 0 && i <= halts.length ? halts[i - 1] : null;
  if (h && !k) guide([edge, on(h.west, WALK, -h.end * cut)], 0, G);   // 도로를 건너 남행 승강장으로
  else if (i === home) guide(z < -71.6 ? [edge, [WAY, -98], on(platform, 7, 0), on(platform, WALK, 0)] : [edge, [WAY, DOOR[1]], DOOR], 0, G);
  else if (i) { if (!walks.has(c)) guide([edge, go(edge, out, 3)]); }
  else if (!k) guide([edge, after], 0, G);
  else { // 도로를 건너 보도교의 두 입구까지
    const fork = [-243.4, 146], gate = (id: string) => { const s = strips.find((q) => q.id === id)!.pts, a = [s[0][0], s[0][2]]; return go(a, unit(a, [s[1][0], s[1][2]]), 0.5); };
    guide([edge, go(edge, out, 3.3), [-152, 133.5], [-190, 145], fork, gate('gateA')]); guide([fork, gate('gateB')], G);
  }
}));
// 육교의 비탈이 시작하는 곳: 걷는 쪽 반에만 놓아 달리는 길은 비워 둔다.
for (const s of strips.filter((q) => q.id.startsWith('pass'))) for (const [a, b] of [[s.pts[0], s.pts[1]], [s.pts.at(-1)!, s.pts.at(-2)!]]) {
  const p = [a[0], a[2]], u = unit(p, [b[0], b[2]]), n = [u[1], -u[0]], e = nearest(p[0], p[1], outline, true), inland = n[0] * (p[0] - e.x) + n[1] * (p[1] - e.z) > 0 ? 1 : -1;
  row(go(go(p, u, -0.6), n, inland * 1.35), n, 2.1);
}

// 셔틀 승강장: 앞 모서리의 경고 줄과, 걷는 길의 줄까지 잇는 선. 도로변에서는 연석 앞의 경고 줄에서 보도 안쪽으로 이끈다.
for (const s of shuttleStops) for (const way of s.side ? [1] as const : [1, -1] as const) {
  const near = s.side ? LANE.near + 0.72 : ROAD.inner + 0.6, p = atStop(s, near, 0, way), u = [s.ux, s.uz], o = unit(p, atStop(s, near + 1, 0, way)); row(p, u, LANE.long * 2);
  if (!s.side) { guide([p, go(p, o, 3.3)], G); continue; }
  const best = tactile.filter((t) => t.mat === 'tactx').map((t) => ({ ...nearest(p[0], p[1], t.line), line: t.line })).reduce((a, b) => (b.d < a.d ? b : a)), foot = [best.x, best.z];
  row(foot, unit(best.line[best.i], best.line[best.i + 1]), W, W); guide([p, foot], G, G);
}
// 셔틀 길을 건너는 곳: 선을 끊고 양쪽 앞에 경고 줄을 놓는다.
export const gaps: Pt[][] = [];
for (const t of tactile.filter((q) => q.mat === 'tactx' && lanes.some((l) => q.line.some(([x, z]) => nearest(x, z, l).d < 60)))) {
  const pts = t.line.flatMap((a, i): Pt[] => { const b = t.line[i + 1]; if (!b) return [a]; const n = Math.ceil(len(a, b) / 0.1); return Array.from({ length: n }, (_, k) => go(a, unit(a, b), (len(a, b) * k) / n)); }), hit = pts.map(() => false);
  for (let i = 0; i < pts.length;) { const [x, z] = pts[i], d = Math.min(...lanes.map((l) => nearest(x, z, l).d)); hit[i] = d < 4 && onLane(x, z, 0.9); i += Math.max(1, Math.floor((d - 4) / 0.1)); } // 먼 곳은 성큼 건너뛴다
  const from = hit.indexOf(true); if (from < 1) continue;
  const to = hit.lastIndexOf(true), cut2 = (i: number, j: number) => pts.slice(i, j + 1).filter((_, k, all) => k === 0 || k === all.length - 1 || t.line.some((q) => len(q, all[k]) < 0.051));
  const l = lanes.reduce((a, b) => (nearest(pts[from][0], pts[from][1], a).d < nearest(pts[from][0], pts[from][1], b).d ? a : b)), e = nearest(pts[from][0], pts[from][1], l), v = unit(l[e.i], l[e.i + 1]);
  tactile.splice(tactile.indexOf(t), 1, { ...t, line: cut2(0, from - 3) }, { ...t, line: cut2(to + 3, pts.length - 1) });
  for (const k of [from, to]) row(pts[k], v, 3); gaps.push([pts[from], pts[to]]);
}

/** 그릴 삼각형. 땅의 높낮이를 따라가고, uv는 m로 잰 (가는 쪽, 옆) 자리다. */
export function tactileMesh(mat: Strip['mat'] | 'tactedge') {
  const edge = mat === 'tactedge', seam = edge ? 0.014 : 0, high = edge ? 0.005 : 0.006; // tactedge는 띠보다 조금 넓게 깔아 둘레의 줄눈이 된다
  const pos: number[] = [], uv: number[] = [];
  for (const q of tactile) if (edge || q.mat === mat) {
    const s = { ...q, w: q.w + seam * 2, line: q.line.map((p): Pt => [...p]) }, last = s.line.length - 1;
    if (edge) for (const [i, j] of [[0, 1], [last, last - 1]]) s.line[i] = go(q.line[i], [(q.line[i][0] - q.line[j][0]) / len(q.line[i], q.line[j]), (q.line[i][1] - q.line[j][1]) / len(q.line[i], q.line[j])], seam);
    const all = s.line.reduce((t, p, i) => (i ? t + len(p, s.line[i - 1]) : 0), 0), n = Math.max(1, Math.round(all / G)), k = (n * G) / all, L = offset(s.line, s.w / 2), R = offset(s.line, -s.w / 2);
    let run = 0; const pts: Pt[] = []; // [왼쪽 x, z, 오른쪽 x, z, u]
    s.line.forEach((p, i) => { if (!i) { pts.push([...L[0], ...R[0], 0]); return; } const d = len(p, s.line[i - 1]), m = Math.max(1, Math.round(d / G)); for (let j = 1; j <= m; j++) { const t = j / m, f = (a: Pt[], q: number) => a[i - 1][q] + (a[i][q] - a[i - 1][q]) * t; pts.push([f(L, 0), f(L, 1), f(R, 0), f(R, 1), (run + d * t) * k]); } run += d; });
    const at = pts.map(([a, b, c, d, u]) => [[a, groundAt(a, b) + high, b, u, s.w], [c, groundAt(c, d) + high, d, u, 0]]);
    for (let i = 1; i < at.length; i++) for (const q of [at[i - 1][0], at[i - 1][1], at[i][0], at[i - 1][1], at[i][1], at[i][0]]) { pos.push(q[0], q[1], q[2]); uv.push(q[3], q[4]); }
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv) };
}
