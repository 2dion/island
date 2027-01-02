// 표지에 쓰는 글자와 그림. 표지의 크기와 자리는 markers.ts가 정한다.
import { FONT } from './type';
import { picto, type Picto } from './picto';
import { CELL } from './markers';

export const PX = 500; // 1 m를 그리는 점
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
/** 이름 표지의 한 면 */
export function plate(c: CanvasRenderingContext2D, a: { name: string; en: string; icon: Picto; sub: string; note: string }) {
  const w = CELL * PX, h = 3 * w, m = 35;
  c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = PALE; c.fillRect(m, m, 110, 110); c.fillStyle = INK; picto(c, a.icon, m + 11, m + 11, 88);
  let y = 180; for (const r of rows(a.name)) y = text(c, r, m - 4, y, 92, 700, PALE) - 14;
  y = text(c, a.en, m, y + 22, 27, 400, PALE, w - 2 * m);
  c.fillStyle = WARM; c.fillRect(m, 560, 50, 5); y = text(c, a.sub, m, 590, 32, 700, WARM, w - 2 * m); text(c, a.note, m, y + 14, 25, 400, PALE, w - 2 * m);
}
/** 세로 간판의 한 면: 이름 표지를 세 배로 키운 것. 1칸의 점이 6 mm가 된다. 안내 글은 키우지 않고 표지와 같은 눈높이에 둔다. */
export function tall(c: CanvasRenderingContext2D, a: { name: string; en: string; icon: Picto; sub: string; note: string }) {
  const w = CELL * PX, h = 3 * w, m = 35;
  c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = PALE; c.fillRect(m, m, 110, 110); c.fillStyle = INK; picto(c, a.icon, m + 11, m + 11, 88);
  let y = 180; for (const r of rows(a.name)) y = text(c, r, m - 4, y, 92, 700, PALE) - 14;
  text(c, a.en, m, y + 22, 27, 400, PALE, w - 2 * m);
  c.fillStyle = WARM; c.fillRect(m, 740, 25, 2.5); y = text(c, a.sub, m, 755, 16, 700, WARM, w - 2 * m); text(c, a.note, m, y + 7, 12.5, 400, PALE, w - 2 * m);
}
/** 가로 간판의 너비(칸). 높이는 두 칸이다. */
export const wideCells = (c: CanvasRenderingContext2D, name: string) => { c.font = `700 430px ${FONT}`; return Math.ceil((c.measureText(name).width + 800) / (CELL * PX)); };
/** 가로 간판의 한 면: 길 안내의 머리(그림, 이름, 영어 이름)를 한 줄로 눕힌 것 */
export function wide(c: CanvasRenderingContext2D, a: { name: string; en: string; icon: Picto }, cells: number) {
  const w = cells * CELL * PX, h = 2 * CELL * PX, m = 70, b = h - 2 * m;
  c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = PALE; c.fillRect(m, m, b, b); c.fillStyle = INK; picto(c, a.icon, m + b * 0.1, m + b * 0.1, b * 0.8);
  text(c, a.name, m + b + 62, m - 22, 430, 700, PALE, w); text(c, a.en, m + b + 74, h - m - 98, 112, 400, PALE, w);
  c.fillStyle = WARM; c.fillRect(w - m - 130, h - m - 13, 130, 13);
}
export interface Dest { icon: Picto; name: string; en: string; turn: number }
/** 길 안내의 한 면 */
export function guide(c: CanvasRenderingContext2D, a: { name: string; en: string; icon: Picto; sub: string; note: string }, to: Dest[]) {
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
  if (a.note) text(c, a.note, m, y + 8, 30, 700, WARM);
}
