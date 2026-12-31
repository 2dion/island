// 글 제목으로 새로 그리는 포스터. 실제 영화의 포스터나 장면을 쓰지 않는다. 같은 글은 어디에서나 같은 그림이 된다.
import { write } from './cinema';
import { directorOf, type Post } from './posts';

/** 바탕, 무늬, 도드라지는 색, 글자 */
const PALETTES = [
  ['#c2452d', '#e8793f', '#f6d9a4', '#fff6e4'], ['#16343a', '#2b6a6c', '#f0b54a', '#f4efe2'], ['#ece3cf', '#c9b58f', '#b8402c', '#1f1b18'], ['#26263f', '#4c4a78', '#f07f5a', '#f6efe6'],
  ['#dfa73c', '#c7822b', '#2b2622', '#231c16'], ['#1c1b1a', '#3a3633', '#d8452f', '#f3ede1'], ['#8fb0a8', '#5f8a83', '#f3e6c6', '#17302e'], ['#54233a', '#8a3a50', '#eeb9a0', '#fbeee6'],
  ['#e6dfd6', '#9db3bd', '#2f5d74', '#1c2a32'], ['#2d4a33', '#55764f', '#e8d38a', '#f5f1e0'],
];
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

type Art = (c: CanvasRenderingContext2D, w: number, h: number, a: string, b: string, k: number) => void;
const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const poly = (c: CanvasRenderingContext2D, ...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
/** 그림은 위쪽 2/3에 놓이고 k는 0부터 1까지의 변주다. */
const ARTS: Art[] = [
  (c, w, h, a, b, k) => { c.fillStyle = b; disc(c, w * (0.3 + 0.4 * k), h * 0.3, w * 0.24); c.fillStyle = a; for (let i = 0; i < 6; i++) c.fillRect(0, h * (0.36 + i * 0.05), w, h * (0.012 + i * 0.006)); }, // 물 위의 해
  (c, w, h, a, b, k) => { const x = w * (k < 0.5 ? 0.12 : 0.88); c.fillStyle = a; poly(c, x, h * 0.06, w * 0.18, h * 0.6, w * 0.82, h * 0.6); c.fillStyle = b; c.beginPath(); c.ellipse(w / 2, h * 0.6, w * 0.32, h * 0.03, 0, 0, 7); c.fill(); disc(c, w / 2, h * 0.44, w * 0.05); poly(c, w * 0.44, h * 0.6, w * 0.47, h * 0.485, w * 0.53, h * 0.485, w * 0.56, h * 0.6); }, // 조명 아래 선 사람
  (c, w, h, a, b, k) => { c.lineWidth = w * 0.045; for (let i = 0; i < 6; i++) { c.strokeStyle = i === Math.floor(k * 5) ? b : a; c.beginPath(); c.arc(w * 0.5, h * 0.32, w * (0.06 + i * 0.075), 0, 7); c.stroke(); } }, // 겹친 고리
  (c, w, h, a, b, k) => { const lit = Math.floor(k * 12); for (let i = 0; i < 12; i++) { c.fillStyle = i === lit ? b : a; c.fillRect(w * (0.12 + (i % 3) * 0.27), h * (0.07 + Math.floor(i / 3) * 0.13), w * 0.21, h * 0.105); } }, // 불 켜진 창 하나
  (c, w, h, a, b, k) => { c.fillStyle = a; for (let i = 0; i < 7; i++) c.fillRect((i * w) / 7, h * (0.56 - i * 0.065), w / 7 + 1, h * 0.61 - h * (0.56 - i * 0.065)); c.fillStyle = b; disc(c, w * (0.2 + 0.2 * k), h * 0.17, w * 0.09); }, // 계단
  (c, w, h, a, b, k) => { c.globalAlpha = 0.92; c.fillStyle = a; disc(c, w * 0.36, h * 0.32, w * 0.27); c.fillStyle = b; c.globalAlpha = 0.75; disc(c, w * (0.6 + 0.06 * k), h * 0.36, w * 0.25); c.globalAlpha = 1; }, // 겹친 두 원
  (c, w, h, a, b, k) => { c.fillStyle = a; poly(c, w * 0.5, h * 0.24, w * 0.04, h * 0.62, w * 0.96, h * 0.62); c.fillStyle = b; for (let i = 0; i < 4; i++) { const t = 0.2 + i * 0.21, y = h * (0.24 + 0.38 * t); poly(c, w * (0.5 - 0.02 * t), y, w * (0.5 + 0.02 * t), y, w * (0.5 + 0.032 * (t + 0.1)), y + h * 0.035 * (t + 0.4), w * (0.5 - 0.032 * (t + 0.1)), y + h * 0.035 * (t + 0.4)); } disc(c, w * (0.2 + 0.6 * k), h * 0.14, w * 0.06); }, // 멀어지는 길
  (c, w, h, a, b, k) => { c.save(); c.translate(w / 2, h * 0.32); c.rotate(k < 0.5 ? -0.5 : 0.5); c.fillStyle = a; c.fillRect(-w, -h * 0.13, w * 2, h * 0.26); c.fillStyle = b; for (let i = -5; i < 6; i++) { for (const s of [-0.112, 0.088]) c.fillRect(i * w * 0.13, h * s, w * 0.07, h * 0.024); if (!(i % 2)) c.fillRect(i * w * 0.13, -h * 0.07, w * 0.22, h * 0.14); } c.restore(); }, // 지나가는 필름
];

/** (x, y)부터 w × h 칸에 포스터를 그린다. */
export function poster(c: CanvasRenderingContext2D, p: Post, x: number, y: number, w: number, h: number) {
  const n = hash(p.title), [ground, a, b, ink] = PALETTES[n % PALETTES.length], by = directorOf(p), m = w * 0.075;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y);
  c.fillStyle = ground; c.fillRect(0, 0, w, h);
  ARTS[(n >>> 5) % ARTS.length](c, w, h, a, b, ((n >>> 9) % 97) / 97);
  c.fillStyle = ink; write(c, p.title, m, h * 0.655, w - m * 2, w * (p.title.length > 11 ? 0.088 : 0.112), 3, 800, 1.2);
  c.globalAlpha = 0.8; c.fillRect(m, h * 0.905, w - m * 2, Math.max(1, h * 0.003));
  if (by) write(c, `감독 ${by}`, m, h * 0.925, w * 0.58, w * 0.055, 1, 600);
  c.textAlign = 'right'; write(c, p.date.slice(0, 7).replace('-', '. '), w - m, h * 0.925, w * 0.4, w * 0.055, 1, 500); c.textAlign = 'left';
  c.restore();
}
