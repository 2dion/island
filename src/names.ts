// 건물 이름의 간판 시안. 여덟 건물이 같은 규칙을 쓰고 이름, 문의 자리, 글자색만 다르다.
// 보는 법: 주소에 ?sign=a(처마 위 글자) 또는 ?sign=c(네 면 기둥). 붙이지 않으면 지금 간판 그대로다.
import { BoxGeometry, CanvasTexture, ExtrudeGeometry, Group, Mesh, MeshStandardNodeMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace, Vector2, type Material } from 'three/webgpu';
import { color, mix, texture } from 'three/tsl';
import { buildings } from './ground';
import { outside, U } from './look';
import { CELL, EN, markers } from './markers';
import { picto, type Picto } from './picto';
import { INK, PALE } from './signs';
import glyphs from './letters.json';

export const PROPOSAL = new URLSearchParams(location.search).get('sign');
const DARK = '#2b2622', GLYPHS = glyphs as unknown as Record<string, { w: number; g: { x: number; w: number; c: number[][][] }[] }>;
const faces = new Map<string, MeshStandardNodeMaterial>();
/** 글자의 앞면. 낮에는 햇빛을 받고 밤에는 스스로 빛난다. */
function front(tone: string) {
  let m = faces.get(tone);
  if (!m) { faces.set(tone, m = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0 })); m.colorNode = color(tone); m.emissiveNode = mix(color('#000'), color('#ffe0b4').mul(1.9), U.night); }
  return m;
}
/** 입체 글자. size는 글자 한 칸의 크기(m). down이면 한 글자를 70 cm 한 칸에 하나씩 아래로 놓고, 아니면 가운데를 맞춰 옆으로 놓는다. */
function letters(word: string, size: number, deep: number, tone: string, gap = 0, down = false) {
  const g = new Group(), k = size / 1000, list = GLYPHS[word].g.filter((l) => l.c.length || !down), width = GLYPHS[word].w * k + gap * (list.length - 1);
  const area = (p: number[][]) => p.reduce((s, [x, y], j) => { const [u, v] = p[(j + 1) % p.length]; return s + x * v - u * y; }, 0);
  const inside = ([x, y]: number[], p: number[][]) => p.reduce((s, [a, b], j) => { const [u, v] = p[(j + 1) % p.length]; return (b > y) !== (v > y) && x < ((u - a) * (y - b)) / (v - b) + a ? !s : s; }, false);
  const pts = (p: number[][]) => p.map(([x, y]) => new Vector2(x * k, y * k));
  let n = -1;
  list.forEach((l, i) => {
    if (!l.c.length) return; n++;
    const sign = Math.sign(area(l.c.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b)))), holes = l.c.filter((p) => Math.sign(area(p)) !== sign);
    const shapes = l.c.filter((p) => Math.sign(area(p)) === sign).map((p) => { const s = new Shape(pts(p)); s.holes.push(...holes.filter((q) => inside(q[0], p)).map((q) => new Path(pts(q)))); return s; });
    const m = new Mesh(new ExtrudeGeometry(shapes, { depth: deep, bevelEnabled: false }), [front(tone), outside('bronze') as Material]); m.castShadow = deep > 0.05;
    m.position.set(down ? (-l.w * k) / 2 : l.x * k + i * gap - width / 2, down ? -n * CELL : 0, 0); g.add(m);
  });
  return { g, width };
}
function slab(g: Group, w: number, h: number, d: number, x: number, y: number, z: number, mat = 'bronze') { const b = new Mesh(new BoxGeometry(w, h, d), outside(mat) as Material); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); }

/** 정문. out은 건물 가운데에서 문까지, side는 문이 오른쪽으로 비켜난 거리, lip은 처마의 [앞 끝, 윗면, 너비]. 없으면 같은 처마를 새로 단다. */
const DOORS: Record<string, { out: number; side?: number; lip?: number[]; tone: string }> = {
  cinema: { out: 28.2, side: -9.7, lip: [32.6, 3.5, 9.2], tone: DARK }, library: { out: 20, lip: [24, 4.25, 12], tone: PALE }, museum: { out: 30, tone: DARK }, convention: { out: 56, tone: DARK },
  observatory: { out: 13.1, lip: [14.5, 6.2, 12], tone: DARK }, arena: { out: 48.4, lip: [62, 4.7, 18], tone: PALE }, wellness: { out: 18, side: -17, lip: [21.5, 3.85, 8.8], tone: DARK }, port: { out: 13, tone: DARK },
};
/** 1안: 처마의 앞 끝에서 30 cm 물러나 세운 글자. 영어 이름은 처마의 이마에 왼쪽을 맞춰 쓴다. */
function overDoor(g: Group, b: (typeof buildings)[number]) {
  const d = DOORS[b.id]; let lip = d.lip;
  if (!lip) { lip = [d.out + 2.4, 4.15, 9.8]; slab(g, lip[2], 0.25, 2.4, 0, 4.025, d.out + 1.2); }
  const [z, y, w] = lip, size = Math.min(1.6, 1.6 * ((w - 1) / (GLYPHS[b.name].w * 0.0016 + 0.14 * (GLYPHS[b.name].g.length - 1)))), n = letters(b.name, size, 0.16, d.tone, 0.14);
  n.g.position.set(0, y + 0.1 + size * 0.085, z - 0.46); g.add(n.g);
  slab(g, n.width, 0.05, 0.1, 0, y + 0.075, z - 0.38); for (const e of [-1, -1 / 3, 1 / 3, 1]) slab(g, 0.05, 0.06, 0.05, e * (n.width / 2 - 0.3), y + 0.025, z - 0.38);
  const en = letters(EN[b.id], 0.2, 0.012, PALE); en.g.position.set(-n.width / 2 + en.width / 2, y - 0.195, z + (b.id === 'observatory' ? 0.1 : 0.002)); g.add(en.g);
}
/** 3안: 한 변이 한 칸, 높이가 열 칸인 기둥. 맨 위 칸은 그림 표시, 그 아래로 한 칸에 한 글자. 이름 표지가 서던 자리에 대신 선다. */
function pillar(g: Group, b: (typeof buildings)[number]) {
  const H = 10 * CELL; slab(g, CELL, H, CELL, 0, 0.03 + H / 2, 0); slab(g, CELL - 0.08, 0.03, CELL - 0.08, 0, 0.015, 0);
  const el = document.createElement('canvas'); el.width = el.height = 256; const c = el.getContext('2d')!; c.fillStyle = PALE; c.fillRect(0, 0, 256, 256); c.fillStyle = INK; picto(c, b.id as Picto, 38, 38, 180);
  const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const lamp = new MeshStandardNodeMaterial({ roughness: 0.6 }); lamp.colorNode = texture(t).rgb; lamp.emissiveNode = texture(t).rgb.mul(color('#ffe0b4')).mul(U.night).mul(1.3);
  for (let i = 0; i < 4; i++) {
    const s = new Group(); s.rotation.y = (i * Math.PI) / 2; g.add(s);
    const p = new Mesh(new PlaneGeometry(CELL - 0.14, CELL - 0.14), lamp); p.position.set(0, 0.03 + H - CELL / 2, CELL / 2 + 0.004); s.add(p);
    const n = letters(b.name, 0.6, 0.02, PALE, 0, true); n.g.position.set(0, 0.03 + H - 2 * CELL + 0.1, CELL / 2); s.add(n.g);
    const en = EN[b.id], k = Math.min(0.085, (0.56 / GLYPHS[en].w) * 1000), e = letters(en, k, 0.006, PALE); e.g.position.set(-0.28 + e.width / 2, 1.5, CELL / 2); s.add(e.g);
    const line = new Mesh(new PlaneGeometry(0.1, 0.01), front('#ffb27a')); line.position.set(-0.23, 1.68, CELL / 2 + 0.004); s.add(line);
  }
}
export function raiseNames(all: Group) {
  for (const b of buildings) {
    const g = new Group(), y = (b.yaw * Math.PI) / 180, [x, z] = b.at, d = DOORS[b.id]; g.rotation.y = y; all.add(g);
    const put = (px: number, pz: number) => g.position.set(x + px * Math.cos(y) + pz * Math.sin(y), 0, z - px * Math.sin(y) + pz * Math.cos(y));
    if (PROPOSAL === 'a') { put(d.side ?? 0, 0); overDoor(g, b); }
    else { const m = markers.find((k) => k.name === b.name); if (m) g.position.set(m.x, 0, m.z); else put((d.side ?? 0) + 8 * CELL, d.out + 7); pillar(g, b); }
  }
}
