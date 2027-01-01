// 로비 서가: 글 한 편이 포스터 한 장이나 DVD 하나다. 누르면 앞으로 나온다.
import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshBasicNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import { attribute, color, texture } from 'three/tsl';
import { write } from './cinema';
import { plan, shelfSlots } from './plan';
import { poster } from './poster';
import { directorOf, type Post } from './posts';

export type Order = 'year' | 'director';
const SIZE = 2048, COLS = 12, CW = 162, CH = 226, ROW = 227;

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

  /** 포스터나 DVD 하나의 네 면. 선반에서는 뒤로 조금 기대고, 꺼내면 바로 서서 앞으로 나온다. 작은 DVD는 더 가까이, 더 크게 온다. */
  private place(i: number) {
    const s = shelfSlots[i], big = s.poster ? 0.35 : 1, thick = s.poster ? 0.006 : 0.022, k = this.pull[i], e = k * k * (3 - 2 * k), there = this.list[i] !== undefined;
    const w = (s.w / 2) * (1 + big * e) * (there ? 1 : 0), h = s.h * (1 + big * e) * (there ? 1 : 0), lean = 0.07 * (1 - e), cx = s.x + s.w / 2;
    const y0 = s.y + (1.2 - s.y) * (s.poster ? 0.35 : 0.8) * e, z = plan.shelf.z1 - 0.035 + 0.5 * e, a = [cx - w, y0, z], b = [cx + w, y0, z], c = [cx + w, y0 + h, z - lean], d = [cx - w, y0 + h, z - lean];
    const back = (p: number[]) => [p[0], p[1], p[2] - thick];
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
    // 남는 칸에는 새 글을 한 번 더 놓아 빈 선반이 없게 한다.
    if (shelfSlots.length - list.length > 2) list.push('새 글', ...posts.slice(0, shelfSlots.length - list.length - 1));
    this.list = list.slice(0, shelfSlots.length);
    const c = this.ctx;
    this.list.forEach((p, i) => {
      const x = (i % COLS) * CW, y = Math.floor(i / COLS) * ROW;
      c.save(); c.beginPath(); c.rect(x, y, CW, ROW); c.clip();
      if (typeof p === 'string') { c.fillStyle = '#ece8df'; c.fillRect(x, y, CW, ROW); c.fillStyle = '#1d1b19'; write(c, p, x + 14, y + 90, CW - 20, 50, 1); }
      else if (shelfSlots[i].poster) { c.fillStyle = '#f3efe6'; c.fillRect(x, y, CW, ROW); poster(c, p, x + 6, y + 6, CW - 13, CH - 13); }
      else { // DVD: 검은 상자의 비닐 속에 든 표지
        c.fillStyle = '#141312'; c.fillRect(x, y, CW, ROW); poster(c, p, x + 9, y + 4, CW - 14, CH - 9);
        const g = c.createLinearGradient(x, y, x + CW, y + CH); g.addColorStop(0.3, 'rgb(255 255 255 / 0)'); g.addColorStop(0.42, 'rgb(255 255 255 / .16)'); g.addColorStop(0.5, 'rgb(255 255 255 / 0)');
        c.fillStyle = g; c.fillRect(x + 9, y + 4, CW - 14, CH - 9);
      }
      c.restore();
    });
    this.tex.needsUpdate = true;
    for (let i = 0; i < shelfSlots.length; i++) this.place(i);
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere(); this.mesh.geometry.boundingSphere!.radius += 1; // 꺼낸 것까지 누를 수 있게
  }

  /** 눌린 삼각형이 어느 글인지 */
  at(face: number | undefined | null): Post | null {
    const i = face == null ? -1 : Math.floor(face / 8), p = this.list[i];
    if (!p || typeof p === 'string') return null;
    this.hit = i; return p;
  }
  private hit = -1; // 같은 글이 두 칸에 있으면 누른 칸의 것이 나온다
  take(p: Post | null) { this.out = !p ? -1 : this.list[this.hit] === p ? this.hit : this.list.indexOf(p); }
  /** 움직였으면 true */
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
