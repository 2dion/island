// 처음 온 사람에게 한 번 보여 주는 오프닝. 카메라 길은 flight.ts에 있고, 여기서는 그 길을 따라가며 물가의 빛과 이름을 얹는다.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { abs, attribute, color, exp, float, smoothstep, uniform } from 'three/tsl';
import { CUE, flightAt, flightFov, tramLeft } from './flight';
import type { Stage } from './scene';
import { inset, nearest } from './shape';

const KEY = 'island-opened';
/** 이 기기에서 이미 보았는지. 적어 둘 수 없으면 올 때마다 보인다. */
export const seen = () => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } };
const keep = () => { try { localStorage.setItem(KEY, '1'); } catch { /* 위와 같다 */ } };

const el = (id: string) => document.getElementById(id)!;
const soft = (k: number) => { const s = Math.max(0, Math.min(1, k)); return s * s * (3 - 2 * s); };

/** 물가의 벽을 따라 선 얇은 띠. u는 트램이 들어오는 다리에서부터 한 바퀴, v는 위아래(-1에서 1) */
function shoreline() {
  const line = inset(0.6), from = nearest(-320, 462, line, true).i + 1, pts = [...line.slice(from), ...line.slice(0, from)], all = [...pts, pts[0]];
  const run = [0]; for (let i = 1; i < all.length; i++) run.push(run[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
  const pos: number[] = [], at: number[] = [], idx: number[] = [], H = 9;
  all.forEach(([x, z], i) => { for (const v of [-1, 1]) { pos.push(x, 1.2 + v * H, z); at.push(run[i] / run.at(-1)!, v); } if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('along', new BufferAttribute(new Float32Array(at), 2)); g.setIndex(idx);
  const reach = uniform(0), glow = uniform(0), thick = uniform(1), m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2, fog: false, blending: AdditiveBlending });
  const a = attribute('along', 'vec2') as any, lit = smoothstep(0, 0.012, reach.sub(a.x)), head = exp(reach.sub(a.x).mul(-26)).mul(lit);
  const v = abs(a.y), core = smoothstep(thick.mul(0.2), thick.mul(0.08), v), halo = exp(v.mul(v).mul(-9)).mul(0.22).mul(smoothstep(1, 0.7, v));
  m.colorNode = color('#ffdca6').mul(core.mul(1.5).add(halo)).mul(float(1).add(head.mul(2.2))).mul(lit).mul(glow) as any;
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false;
  return { mesh, reach, glow, thick };
}

export class Opening {
  private t = 0;
  /** 지금 몇 초째인지 */
  get time() { return this.t; }
  private shore = shoreline();
  private stage: Stage;
  /** 그림자와 가까운 나무를 챙길 자리. 카메라는 너무 빨리 움직여 트램 둘레로 정한다. */
  readonly focus = new Vector3();
  constructor(stage: Stage) { this.stage = stage; stage.scene.add(this.shore.mesh); document.body.classList.add('opening'); }

  /** 가림막 뒤에서 몇 장면을 미리 그려, 날아가는 도중에 준비하느라 멈칫하지 않게 한다. */
  async warm(frame: () => Promise<unknown>) {
    for (const t of [3.4, 9, 13, 16, 20]) { this.t = t; this.shore.mesh.visible = true; await frame(); }
    this.cabin = true; await frame(); this.cabin = false;
    this.t = 0; await frame();
  }
  private cabin = false;
  running = false;
  /** 한 장면만큼 나아간다. 객실로 넘어갈 때가 되면 true */
  update(dt: number): boolean {
    if (this.running) this.t += dt;
    const { t, shore } = this, aspect = innerWidth / innerHeight, [x, y, z, a, b, c] = flightAt(t, aspect < 1);
    this.stage.island.ride(tramLeft(t), this.running ? dt : 0);
    this.stage.fly(x, y, z, a, b, c, flightFov(t, aspect));
    if (this.cabin) { this.stage.island.ride(32, 0); const s = this.stage.island.seatInTram(new Vector3(), 0, 1.95, -1.9), w = this.stage.island.tramYaw; this.stage.fly(s.x, s.y, s.z, s.x - Math.sin(w), s.y, s.z - Math.cos(w), 62); }
    const [tx, tz] = this.stage.island.tramAt; this.focus.set(tx, 0, tz);
    if (this.running) shore.mesh.visible = t > CUE.glow[0];
    shore.reach.value = soft((t - CUE.glow[0]) / (CUE.glow[1] - CUE.glow[0])) * 1.02;
    shore.glow.value = soft((t - CUE.glow[0]) / 0.4);
    el('title').classList.toggle('on', this.running && t > CUE.name);
    return t >= CUE.board;
  }
  /** 그 시각의 장면에 멈춰 세운다(사진 찍기용). */
  hold(t: number) { this.t = t; this.running = true; this.update(0); }
  end() {
    keep(); this.stage.scene.remove(this.shore.mesh); this.shore.mesh.geometry.dispose(); (this.shore.mesh.material as MeshBasicNodeMaterial).dispose();
    this.stage.land(); document.body.classList.remove('opening'); el('title').classList.remove('on');
  }
}

/** 지금 화면을 그대로 덮었다가 천천히 걷어, 다음 장면으로 녹아들게 한다. 그린 바로 뒤에 불러야 한다. */
export function melt(from: HTMLCanvasElement) {
  const c = document.createElement('canvas'); c.id = 'melt'; c.setAttribute('aria-hidden', 'true');
  c.width = innerWidth; c.height = innerHeight; c.getContext('2d')!.drawImage(from, 0, 0, c.width, c.height);
  from.after(c);
  requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('off')));
  setTimeout(() => { c.width = c.height = 0; c.remove(); }, 2200);
}
