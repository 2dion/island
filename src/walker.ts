import { keepOnIsland, outdoorWalls, platform } from './ground';
import { buildColliders, floorAt, moveWithWalls, shutGates, roomAt, type Point } from './plan';

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** 걷기와 둘러보기. 안내를 받는 동안 직접 움직이면 안내가 멈춘다. */
export class Walker {
  pos: Point = { x: platform.x, z: platform.z };
  yaw = 0;
  pitch = 0;
  enabled = true;
  /** 앉아 있는 동안은 고개만 돌린다. */
  rooted = false;
  /** 발밑 높이를 부드럽게 따라가는 눈의 바닥 */
  foot = 0;
  /** 안내를 받아 걷는 동안 고개만 돌려 본 만큼. 손을 떼면 천천히 앞을 본다. */
  private glance = { yaw: 0, pitch: 0, rest: 0 };
  get lookYaw() { return this.yaw + this.glance.yaw; }
  get lookPitch() { return Math.max(-1.2, Math.min(1.2, this.pitch + this.glance.pitch)); }
  /** 짧게 누른 자리를 알린다(끌지 않았을 때). */
  onTap: (x: number, y: number) => void = () => {};
  private solids = [...buildColliders(), ...outdoorWalls];
  private fast = false;
  private held = new Set<string>();
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0, moved: 0, at: 0 };
  private route: number[][] | null = null;
  private face = 0;
  private tilt = 0;
  private done: ((arrived: boolean) => void) | null = null;

  private stickEl: HTMLElement;

  constructor(el: HTMLElement, stickEl: HTMLElement) {
    this.stickEl = stickEl;
    addEventListener('keydown', (e) => {
      if (!KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || !this.enabled || document.querySelector('dialog[open]')) return;
      this.held.add(e.code); e.preventDefault();
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    for (const t of ['keydown', 'keyup'] as const) addEventListener(t, (e) => { this.fast = e.shiftKey; });
    addEventListener('blur', () => this.held.clear());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture(e.pointerId);
      const b = this.stickEl.getBoundingClientRect();
      const near = e.pointerType === 'touch' && Math.hypot(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2) < 90;
      if (near && this.stick.id < 0) { this.stick = { id: e.pointerId, x: b.x + b.width / 2, y: b.y + b.height / 2, dx: 0, dy: 0 }; this.push(e); }
      else if (this.look.id < 0) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: e.timeStamp };
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) this.push(e);
      if (e.pointerId === this.look.id && this.enabled) {
        const k = e.pointerType === 'touch' ? 0.006 : 0.004;
        const dx = (e.clientX - this.look.x) * k, dy = (e.clientY - this.look.y) * k;
        if (this.route) {
          this.glance.yaw = Math.max(-2.6, Math.min(2.6, this.glance.yaw + dx));
          this.glance.pitch = Math.max(-1.2, Math.min(1.2, this.glance.pitch + dy)); this.glance.rest = 1.2;
        } else { this.yaw += dx; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + dy)); }
        this.look.moved += Math.abs(e.clientX - this.look.x) + Math.abs(e.clientY - this.look.y);
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.look.id) {
        this.look.id = -1;
        if (e.type === 'pointerup' && this.look.moved < 8 && e.timeStamp - this.look.at < 400) this.onTap(e.clientX, e.clientY);
      }
      if (e.pointerId === this.stick.id) { this.stick.id = -1; this.stick.dx = this.stick.dy = 0; this.drawStick(); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  private push(e: PointerEvent) {
    const dx = (e.clientX - this.stick.x) / 44, dy = (e.clientY - this.stick.y) / 44, m = Math.max(1, Math.hypot(dx, dy));
    this.stick.dx = dx / m; this.stick.dy = dy / m; this.drawStick();
  }
  private drawStick() {
    (this.stickEl.firstElementChild as HTMLElement).style.transform = `translate(${this.stick.dx * 30}px, ${this.stick.dy * 30}px)`;
  }

  stop() { this.held.clear(); this.stick.id = this.look.id = -1; this.stick.dx = this.stick.dy = 0; this.drawStick(); this.finish(false); }
  private finish(arrived: boolean) {
    this.yaw = this.lookYaw; this.pitch = this.lookPitch; this.glance = { yaw: 0, pitch: 0, rest: 0 }; // 보던 쪽을 그대로 본다
    const f = this.done; this.route = this.done = null; f?.(arrived);
  }

  place([x, z]: number[], yaw: number, y = 0) { this.finish(false); this.foot = floorAt(x, z, y); this.pos = { x, z, y: this.foot }; this.yaw = yaw; this.pitch = 0; }

  /** 안내 길을 따라 걷는다. 이미 지나온 구간은 건너뛰고 가장 가까운 곳에서 시작한다. */
  follow(route: number[][], face: number, tilt = 0): Promise<boolean> {
    this.finish(false);
    this.face = face; this.tilt = tilt;
    let best = 0, dist = Infinity;
    for (let i = 0; i + 1 < route.length; i++) {
      const [ax, az] = route[i], [bx, bz] = route[i + 1], vx = bx - ax, vz = bz - az;
      const t = Math.max(0, Math.min(1, ((this.pos.x - ax) * vx + (this.pos.z - az) * vz) / (vx * vx + vz * vz)));
      const d = Math.hypot(ax + vx * t - this.pos.x, az + vz * t - this.pos.z);
      if (d < dist - 0.01) { dist = d; best = i; }
    }
    this.route = route.slice(best + 1).map((p) => [...p]);
    return new Promise((r) => { this.done = r; });
  }

  private go(dx: number, dz: number) {
    const inside = roomAt(this.pos) === 'outside' ? keepOnIsland : undefined;
    this.pos = moveWithWalls(this.pos, dx, dz, [...this.solids, ...shutGates()], inside);
  }

  update(dt: number): boolean {
    this.foot += ((this.pos.y ?? 0) - this.foot) * Math.min(1, dt * 9);
    if (Math.abs((this.pos.y ?? 0) - this.foot) < 0.002) this.foot = this.pos.y ?? 0;
    if (this.look.id < 0 && (this.glance.rest -= dt) < 0) { const k = 1 - Math.min(1, dt * 2.5); this.glance.yaw *= k; this.glance.pitch *= k; }
    if (this.rooted) return false;
    let mx = this.stick.dx, my = -this.stick.dy;
    for (const k of this.held) { mx += KEYS[k][0]; my += KEYS[k][1]; }
    const m = Math.hypot(mx, my);
    if (m > 0.08) {
      if (this.route) this.finish(false);
      const s = ((this.fast ? 9 : 3.2) * dt) / Math.max(1, m), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      this.go((mx * cos - my * sin) * s, (-mx * sin - my * cos) * s);
      return true;
    }
    if (!this.route) return false;
    if (!this.route.length) {
      // 다 왔으면 볼 쪽으로 돌아선 뒤에 안내를 마친다.
      const left = turn(this.yaw, this.face);
      this.yaw += left * Math.min(1, dt * 5);
      this.pitch += (this.tilt - this.pitch) * Math.min(1, dt * 3);
      if (Math.abs(left) < 0.02 && Math.abs(this.tilt - this.pitch) < 0.02) this.finish(true);
      return true;
    }
    const [tx, tz] = this.route[0], dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.08) { this.route.shift(); return true; }
    const off = turn(this.yaw, Math.atan2(-dx, -dz));
    this.yaw += off * Math.min(1, dt * 4);
    this.pitch *= 1 - Math.min(1, dt * 3);
    const s = Math.min(d, (roomAt(this.pos) === 'after' ? 1.9 : 3.6) * dt * Math.max(0.15, Math.cos(Math.min(Math.abs(off), 1.5)))) / d;
    const before = this.pos;
    this.go(dx * s, dz * s);
    // 벽이나 키오스크에 걸려 제자리면 안내를 끝내고 직접 걷게 한다.
    this.stuck = Math.hypot(this.pos.x - before.x, this.pos.z - before.z) < 0.0005 && Math.abs(off) < 0.2 ? this.stuck + dt : 0;
    if (this.stuck > 1) { this.stuck = 0; this.finish(false); }
    return true;
  }
  private stuck = 0;
}
