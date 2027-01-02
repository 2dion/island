// 간판과 표지의 한 가지 기준. 70 cm를 한 칸으로 하고, 판의 크기와 글자 크기와 세우는 자리를 모두 여기서 정한다.
// 시안을 보는 법: 주소에 ?sign=a(처마 위 글자), b(큰 벽), c(네 면 기둥). 붙이지 않으면 지금 간판과 안내판 그대로다.
import { ExtrudeGeometry, Group, Mesh, MeshStandardNodeMaterial, Path, Shape, Vector2, type Material } from 'three/webgpu';
import { color, mix } from 'three/tsl';
import { outside, U } from './look';
import { FONT } from './type';
import { picto, type Picto } from './picto';
import glyphs from './letters.json';

export const PROPOSAL = new URLSearchParams(location.search).get('sign');
export const CELL = 0.7, PX = 500; // 한 칸(m), 1 m를 그리는 점
/** 판 셋: 문 앞의 건물 표지, 갈림길의 길 안내, 길가의 작은 표지. [너비, 높이] */
export const SIZES = { door: [1, 3], way: [2, 3], small: [1, 2] } as const;
export type Size = keyof typeof SIZES;
export const INK = '#2f2b27', PALE = '#f3ede0', WARM = '#ffb27a';

/** 이름을 세 글자씩 끊는다. 모든 건물 이름이 한 줄에 세 글자를 넘지 않아 글자 크기가 같다. */
const rows = (name: string) => name.split(' ').length > 1 ? name.split(' ') : name.length > 3 ? [name.slice(0, 2), name.slice(2)] : [name];
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, weight: number, fill: string, wide = 999, right = false) {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = fill; c.textAlign = right ? 'right' : 'left';
  const line: string[] = []; let now = '';
  for (const w of s.split(' ')) { if (now && c.measureText(`${now} ${w}`).width > wide) { line.push(now); now = w; } else now = now ? `${now} ${w}` : w; }
  line.push(now); line.forEach((l, i) => c.fillText(l, x, y + i * size * 1.35)); c.textAlign = 'left';
  return y + line.length * size * 1.35;
}
/** 건물 표지와 작은 표지의 한 면 */
export function plate(c: CanvasRenderingContext2D, size: Size, a: { name: string; en: string; icon: Picto; sub: string; note: string }) {
  const [w, h] = SIZES[size].map((n) => n * CELL * PX), m = 35;
  c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = PALE; c.fillRect(m, m, 110, 110); c.fillStyle = INK; picto(c, a.icon, m + 11, m + 11, 88);
  let y = 180; for (const r of rows(a.name)) y = text(c, r, m - 4, y, 92, 700, PALE) - 14;
  y = text(c, a.en, m, y + 22, 27, 400, PALE, w - 2 * m);
  if (size === 'door') { c.fillStyle = WARM; c.fillRect(m, 560, 50, 5); y = text(c, a.sub, m, 590, 32, 700, WARM, w - 2 * m); text(c, a.note, m, y + 14, 25, 400, PALE, w - 2 * m); }
  else text(c, a.sub, m, Math.max(y + 16, 500), 25, 700, WARM, w - 2 * m);
}
export interface Dest { icon: Picto; name: string; en: string; turn: number }
/** 길 안내의 한 면 */
export function guide(c: CanvasRenderingContext2D, a: { name: string; en: string; icon: Picto; sub: string }, to: Dest[]) {
  const w = 2 * CELL * PX, h = 3 * CELL * PX, m = 35;
  c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = PALE; c.fillRect(m, m, 110, 110); c.fillStyle = INK; picto(c, a.icon, m + 11, m + 11, 88);
  text(c, a.name, 172, m - 4, 62, 700, PALE); text(c, a.en, 174, m + 78, 27, 400, PALE);
  c.fillStyle = WARM; c.fillRect(m, 190, 50, 5); text(c, a.sub, m, 212, 32, 700, WARM);
  const step = 78; let y = 290;
  for (const d of to) {
    c.fillStyle = '#4b453e'; c.fillRect(m, y - 12, w - 2 * m, 2); c.fillStyle = PALE; picto(c, d.icon, m, y, 52);
    text(c, d.name, 108, y + 5, 36, 700, PALE); text(c, d.en, w - m - 74, y + 14, 23, 400, PALE, 999, true);
    c.save(); c.translate(w - m - 26, y + 26); c.rotate(d.turn); c.fillStyle = PALE; c.beginPath(); for (const [u, v] of [[0, -23], [18, -3], [5, -3], [5, 22], [-5, 22], [-5, -3], [-18, -3]]) c.lineTo(u, v); c.fill(); c.restore();
    y += step;
  }
}

/** 한 글자씩 세운 입체 글자. size는 글자 한 칸의 높이(m). 왼쪽 아래가 원점이다. */
export function letters(word: '시네마테크' | 'Cinematheque', size: number, deep: number, tone: string, glow = 1.9, down = false, gap = 0) {
  const g = new Group(), k = size / 1000, face = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0 }), sides = outside('bronze') as Material;
  face.colorNode = color(tone); face.emissiveNode = mix(color('#000'), color('#ffe0b4').mul(glow), U.night);
  (glyphs as any)[word].g.forEach((l: { x: number; w: number; c: number[][][] }, i: number) => {
    const area = (p: number[][]) => p.reduce((s, [x, y], j) => { const [u, v] = p[(j + 1) % p.length]; return s + x * v - u * y; }, 0);
    const big = l.c.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b)), sign = Math.sign(area(big)), solid = l.c.filter((p) => Math.sign(area(p)) === sign), holes = l.c.filter((p) => Math.sign(area(p)) !== sign);
    const inside = ([x, y]: number[], p: number[][]) => p.reduce((s, [a, b], j) => { const [u, v] = p[(j + 1) % p.length]; return (b > y) !== (v > y) && x < ((u - a) * (y - b)) / (v - b) + a ? !s : s; }, false);
    const shapes = solid.map((p) => { const s = new Shape(p.map(([x, y]) => new Vector2(x * k, y * k))); s.holes.push(...holes.filter((q) => inside(q[0], p)).map((q) => new Path(q.map(([x, y]) => new Vector2(x * k, y * k))))); return s; });
    const m = new Mesh(new ExtrudeGeometry(shapes, { depth: deep, bevelEnabled: false }), [face, sides]); m.castShadow = true;
    m.position.set(down ? (-l.w * k) / 2 : l.x * k + i * gap, down ? -i * size * 1.06 : 0, 0); g.add(m);
  });
  g.userData.width = (glyphs as any)[word].w * k + gap * ((glyphs as any)[word].g.length - 1);
  return g;
}
