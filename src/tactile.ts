// 바깥의 점자블록. 시네마테크 정문에서 온 길을 광장, 승강장, 건널목, 보도교 앞까지 끊김 없이 잇는다.
// 선형(tactx)은 가는 쪽을, 점형(tactile)은 꺾이는 곳, 갈라지는 곳, 멈출 곳을 알린다. 판은 30 cm라 폭과 길이를 그 배수로 맞춘다.
import { crossing, crossings, down, groundAt, kerbs, nearest, PLAT, platform, platformWest } from './ground.ts';
import { offset, outline } from './shape.ts';
import { strips } from './bridge.ts';

type Pt = number[];
export interface Strip { mat: 'tactile' | 'tactx'; line: Pt[]; w: number }
const G = 0.3, W = 2 * G, len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a: Pt, b: Pt) => { const l = len(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const go = (p: Pt, u: Pt, d: number) => [p[0] + u[0] * d, p[1] + u[1] * d];
export const tactile: Strip[] = [];
/** p를 가운데로 u 쪽으로 길게 놓은 점형 한 줄. 길이는 판의 배수로 올린다. */
const row = (p: Pt, u: Pt, long: number) => { const h = (Math.ceil(long / G - 0.01) * G) / 2; tactile.push({ mat: 'tactile', line: [go(p, u, -h), go(p, u, h)], w: W }); };
/** 점들을 선형으로 잇는다. 크게 꺾이는 곳에는 점형을 놓는다. from, to는 양 끝에서 비우는 길이 */
function guide(pts: Pt[], from = 0, to = 0) {
  let cur = [go(pts[0], unit(pts[0], pts[1]), from)];
  for (let i = 1; i < pts.length; i++) {
    const u = unit(pts[i - 1], pts[i]), v = pts[i + 1] && unit(pts[i], pts[i + 1]);
    if (!v) cur.push(go(pts[i], u, -to));
    else if (u[0] * v[0] + u[1] * v[1] > Math.cos(0.32)) cur.push(pts[i]);
    else { cur.push(go(pts[i], u, -G * 0.8)); tactile.push({ mat: 'tactx', line: cur, w: W }); row(pts[i], u, W); cur = [go(pts[i], v, G * 0.8)]; }
  }
  tactile.push({ mat: 'tactx', line: cur, w: W });
}

// 승강장: a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽
const on = (p: typeof platform, a: number, l: number) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + a * c + l * s, p.z - a * s + l * c]; };
const FRONT = -PLAT.half + 0.72, WALK = -0.2, cut = crossing.track - down.stop; // 앞 경고 줄의 가운데, 승강장을 따라 걷는 줄, 건널목까지의 거리
const spine = (() => { const a = on(platform, 0, 0), u = unit(a, on(platform, 1, 0)); return [0, a[1] - (a[0] / u[0]) * u[1]]; })(); // 정문에서 곧게 내려온 줄이 승강장 앞줄과 만나는 곳
for (const [p, way] of [[platform, 1], [platformWest, -1]] as const) {
  const along = unit(on(p, 0, 0), on(p, 0, way)), mid = on(p, WALK, 0), end = on(p, WALK, way * cut);
  row(on(p, FRONT, 0), along, PLAT.long * 2);                       // 승강장 끝의 경고
  row(mid, along, W); row(end, along, W);
  guide([mid, end], G, G);
  row(on(p, WALK - W, way * cut), along, 4.8);                      // 선로 앞의 경고
}
row([0, 107.4], [0, 1], W); row(spine, [0, 1], W);
guide([[0, 107.4], spine], G, G); guide([spine, on(platform, WALK, 0)], G * 0.8, G);

/** 연석 위의 점에서 가장 가까운 연석과, 차도에서 멀어지는 쪽 */
function kerbAt(x: number, z: number) {
  const e = kerbs.map(({ line, closed }) => ({ ...nearest(x, z, line, closed), line })).reduce((a, b) => (b.d < a.d ? b : a)), u = unit(e.line[e.i], e.line[(e.i + 1) % e.line.length]);
  return { p: [e.x, e.z], u, out: [-u[1], u[0]] }; // 왼쪽이 차도다
}
// 건널목 끝마다: 연석 앞의 경고 줄과, 보도 안쪽에서 그 줄로 이끄는 선
crossings.forEach((c, i) => c.ends.forEach(([x, z], k) => {
  const { p, u, out } = kerbAt(x, z), edge = go(p, out, 0.9);
  row(go(p, out, 0.6), u, c.half * 2);
  if (i) guide([edge, go(edge, out, 3)]);
  else if (!k) guide([edge, on(platformWest, WALK, -cut)], 0, G);
  else { // 도로를 건너 보도교의 두 입구까지
    const fork = [-203.4, 146], gate = (id: string) => { const s = strips.find((q) => q.id === id)!.pts, a = [s[0][0], s[0][2]]; return go(a, unit(a, [s[1][0], s[1][2]]), 0.5); };
    guide([edge, go(edge, out, 3.3), [-112, 133.5], [-150, 145], fork, gate('gateA')]); guide([fork, gate('gateB')], G);
  }
}));
// 육교의 비탈이 시작하는 곳: 걷는 쪽 반에만 놓아 달리는 길은 비워 둔다.
for (const s of strips.filter((q) => q.id.startsWith('pass'))) for (const [a, b] of [[s.pts[0], s.pts[1]], [s.pts.at(-1)!, s.pts.at(-2)!]]) {
  const p = [a[0], a[2]], u = unit(p, [b[0], b[2]]), n = [u[1], -u[0]], e = nearest(p[0], p[1], outline, true), inland = n[0] * (p[0] - e.x) + n[1] * (p[1] - e.z) > 0 ? 1 : -1;
  row(go(go(p, u, -0.6), n, inland * 1.35), n, 2.1);
}

/** 그릴 삼각형. 땅의 높낮이를 따라가고, uv는 m로 잰 (가는 쪽, 옆) 자리다. */
export function tactileMesh(mat: Strip['mat']) {
  const pos: number[] = [], uv: number[] = [];
  for (const s of tactile) if (s.mat === mat) {
    const all = s.line.reduce((t, p, i) => (i ? t + len(p, s.line[i - 1]) : 0), 0), n = Math.max(1, Math.round(all / G)), k = (n * G) / all, L = offset(s.line, s.w / 2), R = offset(s.line, -s.w / 2);
    let run = 0; const pts: Pt[] = []; // [왼쪽 x, z, 오른쪽 x, z, u]
    s.line.forEach((p, i) => { if (!i) { pts.push([...L[0], ...R[0], 0]); return; } const d = len(p, s.line[i - 1]), m = Math.max(1, Math.round(d / G)); for (let j = 1; j <= m; j++) { const t = j / m, f = (a: Pt[], q: number) => a[i - 1][q] + (a[i][q] - a[i - 1][q]) * t; pts.push([f(L, 0), f(L, 1), f(R, 0), f(R, 1), (run + d * t) * k]); } run += d; });
    const at = pts.map(([a, b, c, d, u]) => [[a, groundAt(a, b) + 0.006, b, u, s.w], [c, groundAt(c, d) + 0.006, d, u, 0]]);
    for (let i = 1; i < at.length; i++) for (const q of [at[i - 1][0], at[i - 1][1], at[i][0], at[i - 1][1], at[i][1], at[i][0]]) { pos.push(q[0], q[1], q[2]); uv.push(q[3], q[4]); }
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv) };
}
