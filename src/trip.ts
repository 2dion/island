// 트램이나 무인 셔틀을 타고 가는 한 번의 길: 기다리고(wait), 오르고(in), 달리고(on), 내린다(out).
// 자리와 걸음은 차 안의 좌표로 셈해서, 차가 굽어 가도 눈이 차를 따라간다.
import { Vector3 } from 'three/webgpu';
import { atStop, down, groundAt, halts, PLAT, shuttleStops, up, type Track } from './ground.ts';
import type { Carriage, Shuttle, Tram } from './island';
import type { Point } from './plan';
import type { Walker } from './walker';

export type Kind = 'tram' | 'shuttle';
/** i번 정류장에서 섬 안의 다른 정류장으로 가는 트램: 북쪽에서는 남행, 남쪽에서는 북행. face는 승강장에서 선로를 보는 쪽 */
export const BACK: { track: Track; face: number }[] = halts.map((h, i) => { const p = i ? h.east : h.west; return { track: i ? up : down, face: p.yaw + Math.PI / 2 }; });
const DOOR = -0.75; // 트램 앞 칸의 문 가운데
/** i번 정류장에서 타고 내리는 자리. way는 셔틀이 가는 쪽으로, 도로변 정류장에서만 쓴다. 트램은 from에서 to로 가는 선로를 따라 내리는 승강장이 다르다. */
function spotAt(kind: Kind, i: number, way: 1 | -1, track = BACK[kind === 'tram' ? i : 0].track): number[] {
  if (kind === 'shuttle') return atStop(shuttleStops[i], shuttleStops[i].side ? 2.5 : 4.7, 0, way);
  const p = track.at(track.berths[i] - track.way * DOOR), dx = p.ux * track.way, dz = p.uz * track.way; return [p.x - dz * 2.35, p.z + dx * 2.35];
}
/** 타는 자리 */
export const doorSpot = (kind: Kind, i: number, way: 1 | -1) => spotAt(kind, i, way);
/** 서 있는 트램 승강장. boards는 섬 안의 다른 정류장으로 가는 트램이 서는 쪽인지 */
export function platformNear(q: Point): { i: number; boards: boolean } | null {
  for (const [i, h] of halts.entries()) for (const [p, boards] of [[h.east, i === 1], [h.west, i === 0]] as const) {
    const dx = q.x - p.x, dz = q.z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw), a = dx * c - dz * s, l = dx * s + dz * c;
    if (Math.abs(l) < PLAT.long + 2 && a > -PLAT.half && a < (p.back ? 3 : PLAT.half)) return { i, boards };
  }
  return null;
}
/** 가까이 있는 셔틀 정류장의 번호, 없으면 -1 */
export const besideStop = (q: Point) => shuttleStops.findIndex((s) => (s.side ? [1] : [1, -1]).some((w) => { const [x, z] = spotAt('shuttle', shuttleStops.indexOf(s), w as 1 | -1); return Math.hypot(q.x - x, q.z - z) < 4; }));

const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const soft = (k: number) => k * k * (3 - 2 * k);
/** 앉거나 서는 자리 [이름, x, z, 눈높이(바닥에서), 앉은 자리인지] */
type Spot = { name: string; x: number; z: number; eye: number; seat: boolean };

export class Trip {
  stage: 'wait' | 'in' | 'on' | 'out' = 'wait';
  readonly eye = new Vector3();
  /** 내려선 자리 */
  landed: number[] = [0, 0];
  /** 방금 문이 열렸다 */
  opened = false;
  readonly way: 1 | -1;
  /** 타는 자리와, 거기서 차를 보는 쪽 */
  readonly door: number[];
  readonly face: number;
  kind: Kind; from: number; to: number; car: Carriage;
  private floor: number;
  private spots: Spot[] = [];
  private pick = 0;
  private path: number[][] = [];   // 차 안의 [x, z, 눈높이]
  private gone = 0;
  private at = [0, 0, 0];
  private was = 0;
  private shut = true;
  constructor(kind: Kind, from: number, to: number, car: Carriage, wheel: boolean) {
    this.kind = kind; this.from = from; this.to = to; this.car = car; this.way = to > from ? 1 : -1; this.floor = kind === 'tram' ? 0.35 : 0.3;
    this.door = spotAt(kind, from, this.way);
    if (kind === 'tram') this.face = BACK[from].face; else { const a = spotAt(kind, from, this.way), s = shuttleStops[from]; this.face = Math.atan2(a[0] - s.x, a[1] - s.z); }
    this.sit(wheel);
  }
  /** 눈높이에 맞는 자리들. 트램에서는 섬이 보이는 창가와 앞 유리, 휠체어로는 문 맞은편의 넓은 자리다. */
  sit(wheel: boolean) {
    const isle = this.from ? 1 : -1 /* 북행은 오른쪽, 남행은 왼쪽이 섬 */, tram = this.kind === 'tram';
    this.spots = wheel ? [tram ? { name: '', x: -0.5, z: DOOR, eye: 1.2, seat: false } : { name: '', x: 0, z: 0.3, eye: 1.2, seat: false }]
      : tram ? [{ name: '앞 유리 쪽에 서기', x: 0, z: -1.9, eye: 1.6, seat: false }, { name: '창가에 앉기', x: isle * 1.0, z: 0.93, eye: 1.2, seat: true }]
      : [{ name: '의자에 앉기', x: -0.5, z: 1.72, eye: 1.03, seat: true }, { name: '앞쪽에 서기', x: 0, z: -0.95, eye: 1.6, seat: false }];
    this.pick = 0;
    if (this.stage === 'on' || this.stage === 'in') { this.stage = 'on'; this.walk([this.goal()], true); }
  }
  private goal() { const s = this.spots[this.pick]; return [s.x * this.flip, s.z * this.flip, this.floor + s.eye]; }
  /** 셔틀이 거꾸로 나와 앞뒤가 바뀌면 -1. 몸은 그 자리에 있다. */
  private flip = 1;
  /** 바꿔 앉을 수 있는 다른 자리의 이름 */
  get other() { return this.stage === 'on' ? this.spots[1 - this.pick]?.name : undefined; }
  swap() { this.pick = 1 - this.pick; const [x, z, y] = this.goal(), h = this.floor + 1.6, a = this.at, m = this.kind === 'tram' ? 0 : -0.1; this.walk([[m, a[1], h], [m, z, h], [x, z, y]]); }
  private walk(pts: number[][], now = false) { this.path = now ? [pts.at(-1)!] : [[...this.at], ...pts]; this.gone = 0; if (now) this.at = pts.at(-1)!; }
  call() { if (this.kind === 'tram') (this.car as Tram).call(this.from); else (this.car as Shuttle).call(this.from, this.to); }
  release() { if (this.kind === 'shuttle') (this.car as Shuttle).send(-1); }
  /** 곧바로 도착한 것으로 하고, 내려설 자리와 보는 쪽 [x, z, yaw]를 돌려준다. */
  arrive() {
    if (this.kind === 'tram') (this.car as Tram).park(this.to); else (this.car as Shuttle).arrive(this.to, this.way);
    return [...spotAt(this.kind, this.to, this.way, BACK[this.from]?.track), this.car.yaw - (this.side * Math.PI) / 2];
  }
  /** 탈 차가 이 정류장에 서서 문을 다 열었는지 */
  get ready() { return this.car.stand === this.from && this.car.doors > 0.95; }
  /** 문이 있는 쪽. 오른쪽이 1 */
  private get side() { return this.kind === 'tram' ? 1 : (this.car as Shuttle).door; }
  private get sill() { return this.kind === 'tram' ? DOOR : 0; }

  /** 내리면 'off', 기다리던 사람이 떠나면 'gone' */
  update(dt: number, who: Walker, tall: number): 'off' | 'gone' | null {
    const c = this.car;
    if (this.shut && c.doors > 0 && (this.stage === 'wait' || this.stage === 'on')) this.opened = true;
    this.shut = c.doors === 0;
    if (this.stage === 'wait') {
      const d = Math.hypot(who.pos.x - this.door[0], who.pos.z - this.door[1]);
      if (d > 40) return 'gone';
      if (c.stand === this.from) { c.hold(); if (this.ready && d < 1.2) this.start(who, tall); }
      return null;
    }
    // 눈이 차와 함께 돈다. 셔틀이 거꾸로 나올 때는 앞뒤가 바뀌므로 자리를 뒤집고 보던 쪽은 그대로 둔다.
    const spin = turn(this.was, c.yaw); this.was = c.yaw;
    if (Math.abs(spin) > 2) { this.flip *= -1; for (const p of [...new Set([this.at, ...this.path])]) { p[0] *= -1; p[1] *= -1; } } else who.yaw += spin;
    if (this.stage !== 'on') c.hold();
    const moving = this.step(dt * (this.stage === 'on' ? 1.1 : 1.7));
    if (moving && this.stage === 'in') who.yaw += turn(who.yaw, this.ahead()) * Math.min(1, dt * 2.2);
    if (this.stage === 'in' && !moving) { this.stage = 'on'; if (this.kind === 'shuttle') (c as Shuttle).send(this.to); }
    if (this.stage === 'on' && c.stand === this.to && c.doors > 0.95) { this.stage = 'out'; const h = this.floor + tall, s = this.side, w = this.out(); this.walk([[this.kind === 'tram' ? 0 : s * 0.2, this.at[1], h], [s * 0.5, this.sill, h], [s * 1.3, this.sill, h], [...w, this.ground(w) + tall]]); this.landed = this.world(w); }
    else if (this.stage === 'out') { if (!moving) return 'off'; who.yaw += turn(who.yaw, c.yaw - (this.side * Math.PI) / 2) * Math.min(1, dt * 1.5); }
    c.out(this.eye, this.at[0], this.at[2], this.at[1]);
    who.rooted = true; who.pos = { x: this.eye.x, z: this.eye.z, y: 0 }; who.foot = 0;
    return null;
  }
  /** 앞(차가 가는 쪽)을 보는 방향. 셔틀 의자는 차 가운데를 본다. */
  private ahead() { return this.car.yaw + (this.flip < 0 ? Math.PI : 0); }
  private out() { return this.kind === 'tram' ? [2.35, DOOR] : [this.side * (shuttleStops[this.to].side ? 2.5 : 2.85), 0]; }
  private world([x, z]: number[]) { const v = this.car.out(new Vector3(), x, 0, z); return [v.x, v.z]; }
  /** 차 안의 좌표로 나타낸 그 자리의 땅 높이 */
  private ground(p: number[]) { const [x, z] = this.world(p), v = this.car.out(new Vector3(), 0, 0, 0); return groundAt(x, z) - v.y; }
  private start(who: Walker, tall: number) {
    who.stop(); this.stage = 'in'; this.was = this.car.yaw; const c = this.car, v = c.out(new Vector3(), 0, 0, 0), p = c.local(who.pos.x, who.pos.z), h = this.floor + tall, s = this.side, [x, z, y] = this.goal();
    this.at = [p[0], p[1], who.foot + tall - v.y]; this.walk([[s * 1.3, this.sill, h], [this.kind === 'tram' ? 0 : s * 0.2, this.sill, h], [this.kind === 'tram' ? 0 : s * 0.2, z, h], [x, z, y]]);
  }
  /** 길을 따라 d만큼 간다. 다 갔으면 false */
  private step(d: number): boolean {
    if (this.path.length < 2) return false;
    this.gone += d; let left = this.gone;
    for (let i = 1; i < this.path.length; i++) {
      const [a, b] = [this.path[i - 1], this.path[i]], l = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1]), Math.abs(b[2] - a[2]) * 1.4);
      if (left < l) { const t = left / l; this.at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * soft(t)]; return true; }
      left -= l;
    }
    this.at = [...this.path.at(-1)!]; this.path = []; return false;
  }
}
