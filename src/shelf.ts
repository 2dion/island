// 로비 서가: 글 한 편이 책 한 권이다. 누르면 앞으로 나온다.
import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshBasicNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import { attribute, color, texture } from 'three/tsl';
import { write } from './cinema';
import { plan, shelfSlots } from './plan';
import { directorOf, type Post } from './posts';

export type Order = 'year' | 'director';
const SIZE = 2048, COLS = 12, CW = 170, CH = 237, ROW = 256, D = 0.024;
const INKS = ['#8f3b26', '#24504d', '#2e3a57', '#6d5a2f', '#4a4a48', '#7a4a55', '#3f5a3a', '#a06a2c', '#51415f', '#2f5d74'];
const inkOf = (s: string) => INKS[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % INKS.length];

export class Shelf {
  readonly mesh: Mesh;
  order: Order = 'year';
  private list: (Post | string)[] = [];
  private pull = new Float32Array(shelfSlots.length);
  private out = -1;
  private ctx: CanvasRenderingContext2D;
  private tex: CanvasTexture;
  private pos: BufferAttribute;

  constructor() {
    const el = document.createElement('canvas'); el.width = el.height = SIZE;
    this.ctx = el.getContext('2d')!; this.ctx.textBaseline = 'top';
    this.tex = new CanvasTexture(el); this.tex.colorSpace = SRGBColorSpace; this.tex.flipY = false; this.tex.anisotropy = 8;
    const n = shelfSlots.length, g = new BufferGeometry(), uv = new Float32Array(n * 32), shade = new Float32Array(n * 16), index: number[] = [];
    for (let i = 0; i < n; i++) {
      const u0 = ((i % COLS) * CW) / SIZE, v0 = (Math.floor(i / COLS) * ROW) / SIZE, u1 = u0 + (CW - 1) / SIZE, v1 = v0 + (CH - 1) / SIZE;
      uv.set([u0, v1, u1, v1, u1, v0, u0, v0], i * 32); // 앞면. 나머지 세 면은 표지 구석의 색
      for (let k = 4; k < 16; k++) uv.set([u0 + 3 / SIZE, v0 + 3 / SIZE], i * 32 + k * 2);
      shade.set([1, 1, 1, 1, 1.1, 1.1, 1.1, 1.1, 0.6, 0.6, 0.6, 0.6, 0.7, 0.7, 0.7, 0.7], i * 16);
      for (let f = 0; f < 4; f++) { const o = i * 16 + f * 4; index.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    }
    this.pos = new BufferAttribute(new Float32Array(n * 48), 3);
    g.setAttribute('position', this.pos); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('shade', new BufferAttribute(shade, 1)); g.setIndex(index);
    const m = new MeshBasicNodeMaterial({ fog: false });
    m.colorNode = texture(this.tex).rgb.mul(color('#fff3e2')).mul(attribute('shade', 'float') as any).mul(0.82);
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false;
  }

  /** 책 하나의 네 면. 선반에서는 뒤로 조금 기대고, 꺼내면 바로 서서 앞으로 나온다. */
  private place(i: number) {
    const F = plan.shelf, s = shelfSlots[i], k = this.pull[i], e = k * k * (3 - 2 * k), there = this.list[i] !== undefined;
    const w = (F.w / 2) * (1 + 0.35 * e) * (there ? 1 : 0), h = F.h * (1 + 0.35 * e) * (there ? 1 : 0), lean = 0.07 * (1 - e), cx = s.x + F.w / 2;
    const y0 = s.y + (1.2 - s.y) * 0.35 * e, z = F.z1 - 0.035 + 0.5 * e, a = [cx - w, y0, z], b = [cx + w, y0, z], c = [cx + w, y0 + h, z - lean], d = [cx - w, y0 + h, z - lean];
    const back = (p: number[]) => [p[0], p[1], p[2] - D];
    (this.pos.array as Float32Array).set([a, b, c, d, d, c, back(c), back(d), back(a), a, d, back(d), b, back(b), back(c), c].flat(), i * 48);
  }

  fill(posts: Post[], order: Order) {
    this.order = order; this.out = -1; this.pull.fill(0);
    const list: (Post | string)[] = [];
    if (order === 'year') {
      let year = '';
      for (const p of posts) { const y = p.date.slice(0, 4); if (y !== year) { year = y; list.push(y); } list.push(p); }
    } else {
      const known = posts.filter(directorOf).sort((a, b) => directorOf(a).localeCompare(directorOf(b), 'ko')), rest = posts.filter((p) => !directorOf(p));
      list.push('감독', ...known); if (rest.length) list.push('그 밖', ...rest);
    }
    this.list = list.slice(0, shelfSlots.length);
    const c = this.ctx;
    this.list.forEach((p, i) => {
      const x = (i % COLS) * CW, y = Math.floor(i / COLS) * ROW;
      c.save(); c.beginPath(); c.rect(x, y, CW, ROW); c.clip();
      if (typeof p === 'string') { c.fillStyle = '#ece8df'; c.fillRect(x, y, CW, ROW); c.fillStyle = '#1d1b19'; write(c, p, x + 14, y + 90, CW - 20, 54, 1); }
      else {
        const by = directorOf(p);
        c.fillStyle = inkOf(by || p.title); c.fillRect(x, y, CW, ROW);
        c.fillStyle = 'rgb(255 255 255 / .16)'; c.fillRect(x + 14, y + 14, CW - 28, 3);
        c.fillStyle = '#fff'; write(c, p.title, x + 14, y + 30, CW - 26, 25, 5, 700, 1.22);
        c.fillStyle = 'rgb(255 255 255 / .82)'; if (by) write(c, by, x + 14, y + CH - 64, CW - 24, 16, 1, 500);
        write(c, p.date.slice(0, 7).replace('-', '. '), x + 14, y + CH - 42, CW - 24, 15, 1, 400);
      }
      c.restore();
    });
    this.tex.needsUpdate = true;
    for (let i = 0; i < shelfSlots.length; i++) this.place(i);
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere(); this.mesh.geometry.boundingSphere!.radius += 1; // 꺼낸 책까지 누를 수 있게
  }

  /** 눌린 삼각형이 어느 글인지 */
  at(face: number | undefined | null): Post | null { const p = face == null ? null : this.list[Math.floor(face / 8)]; return p && typeof p !== 'string' ? p : null; }
  take(p: Post | null) { this.out = p ? this.list.indexOf(p) : -1; }
  /** 책이 움직였으면 true */
  update(dt: number, calm: boolean): boolean {
    let moved = false;
    for (let i = 0; i < this.pull.length; i++) {
      const to = i === this.out ? 1 : 0, v = this.pull[i];
      if (v === to) continue;
      this.pull[i] = calm ? to : v < to ? Math.min(1, v + dt * 2.2) : Math.max(0, v - dt * 2.8); this.place(i); moved = true;
    }
    if (moved) this.pos.needsUpdate = true;
    return moved;
  }
}
