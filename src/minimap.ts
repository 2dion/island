// 늘 떠 있는 작은 지도. 북쪽이 위이고 걷는 사람이 가운데다. 시네마테크에 들어가면 평면도로 바뀐다. 누르면 섬 지도가 열린다.
import { quay, strips } from './bridge';
import { buildings, halts, lanes, loop, outline, paths, plaza, road, square, tracks } from './ground';
import { plan, ramp } from './plan';
import { FONT } from './type';

const RANGE = { out: 150, in: 25 }; // 가운데에서 가장자리까지의 거리(m)
const INK = '#1b1b1a', MARK = '#d9480f';
export interface Seen { x: number; z: number; yaw: number; inside: boolean; route: number[][] | null; trams: number[][] }

export class Minimap {
  private c: CanvasRenderingContext2D;
  private range = RANGE.out;
  private was = '';
  private el: HTMLCanvasElement;
  constructor(el: HTMLCanvasElement) { this.el = el; this.c = el.getContext('2d')!; }

  /** 지난번과 같은 모습이면 그리지 않는다. */
  draw(s: Seen) {
    const css = this.el.clientWidth, size = Math.round(css * Math.min(2, devicePixelRatio));
    const key = [size, s.inside, s.x.toFixed(1), s.z.toFixed(1), s.yaw.toFixed(2), s.route?.length ?? 0, s.route?.at(-1)?.join(), s.inside ? '' : s.trams.flat().map((v) => v.toFixed(0)).join()].join();
    if (!css || key === this.was) return;
    this.was = key; this.range = s.inside ? RANGE.in : RANGE.out;
    if (this.el.width !== size) this.el.width = this.el.height = size;
    const c = this.c, k = size / 2 / this.range, dot = size / css; // dot은 화면의 1 px
    const line = (pts: number[][], close = false) => { c.beginPath(); for (const [x, z] of pts) c.lineTo(x, z); if (close) c.closePath(); };
    const stroke = (pts: number[][], color: string, m: number) => { line(pts); c.strokeStyle = color; c.lineWidth = m; c.stroke(); };
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#a9c3cf'; c.fillRect(0, 0, size, size);
    c.setTransform(k, 0, 0, k, size / 2 - s.x * k, size / 2 - s.z * k); c.lineJoin = c.lineCap = 'round';
    line(outline, true); c.fillStyle = '#c9cfb4'; c.fill();
    for (const p of [plaza]) { line(p, true); c.fillStyle = '#e6dfce'; c.fill(); }
    if (!s.inside) {
      for (const [p, w] of paths) stroke(p, '#e6dfce', w);
      stroke(loop, '#a3a19c', 9); for (const l of lanes) stroke(l, '#a3a19c', 3.4); stroke(road, '#8b8a86', 17); for (const t of tracks) stroke(t.line, '#5b7f86', 1.6);
      line(quay, true); c.fillStyle = '#e6dfce'; c.fill(); for (const b of strips) stroke(b.pts.map((p) => [p[0], p[2]]), '#f4f3ef', 5);
      c.fillStyle = '#e6dfce'; c.beginPath(); c.arc(square.x, square.z, square.r, 0, 7); c.fill();
      for (const b of buildings) if (b.id !== 'cinema') { c.fillStyle = '#5e5d59'; c.fillRect(b.at[0] - b.half[0], b.at[1] - b.half[1], b.half[0] * 2, b.half[1] * 2); }
    }
    for (const [w, color] of [[2.2, INK], [1.5, '#f4f3ef']] as const) stroke([...ramp.inner, { x: plan.refuge.ramp.in, z: ramp.turn.z0 + 0.9 }, { x: plan.refuge.ramp.out, z: ramp.turn.z0 + 0.9 }, ...ramp.outer].map((p) => [p.x, p.z]), color, w); // 대피 공간의 경사로
    for (const r of plan.rooms) {
      c.fillStyle = s.inside ? { lobby: '#f4f3ef', after: '#f4f3ef' }[r.id as string] ?? '#d8d2c8' : MARK; c.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
      if (s.inside) { c.strokeStyle = INK; c.lineWidth = 0.6; c.strokeRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
    }
    if (s.inside) for (const d of plan.doors) { // 문은 벽을 끊고, 비상구는 초록으로 표시한다
      c.lineCap = 'butt';
      stroke(d.axis === 'z' ? [[d.c - d.w / 2, d.at], [d.c + d.w / 2, d.at]] : [[d.at, d.c - d.w / 2], [d.at, d.c + d.w / 2]], d.emergency ? '#0a7a45' : '#f4f3ef', 0.9); c.lineCap = 'round';
    }
    if (s.route) { stroke(s.route, '#fff', 5 * dot / k); c.setLineDash([5 * dot / k, 5 * dot / k]); stroke(s.route, MARK, 2.2 * dot / k); c.setLineDash([]); }
    if (!s.inside) for (const [x, z] of s.trams) { c.fillStyle = '#2a86e8'; c.beginPath(); c.arc(x, z, 4 * dot / k, 0, 7); c.fill(); }

    c.setTransform(dot, 0, 0, dot, 0, 0);
    const at = (x: number, z: number) => [css / 2 + ((x - s.x) * k) / dot, css / 2 + ((z - s.z) * k) / dot];
    const small = css < 110;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = 'rgb(244 243 239 / .9)'; c.font = `700 ${small ? 9 : 11}px ${FONT}`;
    const label = (t: string, x: number, z: number) => { const [u, v] = at(x, z); if (Math.hypot(u - css / 2, v - css / 2) > css / 2 - 12) return; c.strokeText(t, u, v); c.fillStyle = INK; c.fillText(t, u, v); };
    if (s.inside) for (const r of plan.rooms) label(r.name, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
    else {
      if (!small) { for (const b of buildings) label(b.name, b.at[0], b.at[1]); label('중앙광장', square.x, square.z); for (const h of halts) label(h.name, h.east.x, h.east.z); }
      // 멀리 있는 시네마테크는 가장자리의 점으로 방향을 알린다.
      const [u, v] = at(buildings[0].at[0], buildings[0].at[1]), d = Math.hypot(u - css / 2, v - css / 2), edge = css / 2 - 7;
      if (d > edge) { c.fillStyle = MARK; c.beginPath(); c.arc(css / 2 + ((u - css / 2) * edge) / d, css / 2 + ((v - css / 2) * edge) / d, 4, 0, 7); c.fill(); }
    }
    // 나: 보는 쪽을 가리키는 화살촉
    c.translate(css / 2, css / 2); c.rotate(-s.yaw); c.beginPath(); c.moveTo(0, -9); c.lineTo(6.5, 7); c.lineTo(0, 3.5); c.lineTo(-6.5, 7); c.closePath();
    c.fillStyle = INK; c.strokeStyle = '#f4f3ef'; c.lineWidth = 2.5; c.stroke(); c.fill();
  }
}
