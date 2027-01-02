// 건물 이름의 간판 시안. 섬의 표지(markers.ts, signs.ts)와 같은 판을 키워 쓴다. 여덟 건물이 같은 규칙이고 이름과 문의 자리만 다르다.
// 보는 법: 주소에 ?sign=wide(처마 위 가로 판) 또는 ?sign=tall(문 옆 세로 판). 붙이지 않으면 지금 간판 그대로다.
import { BoxGeometry, CanvasTexture, Group, Mesh, PlaneGeometry, SRGBColorSpace, type BufferGeometry, type Material } from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildings } from './ground';
import { outside } from './look';
import { CELL, EN, markers, THICK } from './markers';
import type { Picto } from './picto';
import { PX, tall, wide, wideCells } from './signs';

export const PROPOSAL = new URLSearchParams(location.search).get('sign');
const TIMES = 3; // 세로 간판은 이름 표지의 세 배

/** 정문. out은 건물 가운데에서 문까지, side는 문이 오른쪽으로 비켜난 거리, lip은 처마의 [앞 끝, 윗면]. 없으면 같은 처마를 새로 단다. */
const DOORS: Record<string, { out: number; side?: number; lip?: number[] }> = {
  cinema: { out: 28.2, side: -9.7, lip: [32.6, 3.5] }, library: { out: 20, lip: [24, 4.25] }, museum: { out: 30 }, convention: { out: 56 },
  observatory: { out: 13.1, lip: [14.5, 6.2] }, arena: { out: 48.4, lip: [62, 4.7] }, wellness: { out: 18, side: -17, lip: [21.5, 3.85] }, port: { out: 13 },
};
/** 표지와 같은 판: 모서리를 살짝 죽인 청동 판, 안으로 들어간 받침, 앞뒤 양면의 글 */
function board(g: Group, w: number, h: number, d: number, k: number, lit: (t: CanvasTexture) => Material, draw: (c: CanvasRenderingContext2D) => void, y = 0, z = 0) {
  const add = (o: BufferGeometry, at: number) => { const m = new Mesh(o, outside('bronze') as Material); m.position.set(0, y + at, z); m.castShadow = m.receiveShadow = true; g.add(m); };
  add(new RoundedBoxGeometry(w, h, d, 2, d * 0.06), d * 0.3 + h / 2); add(new BoxGeometry(w - d * 0.6, d * 0.3, d * 0.6), d * 0.15);
  const el = document.createElement('canvas'); el.width = w * PX * k; el.height = h * PX * k; const c = el.getContext('2d')!; c.textBaseline = 'top'; c.scale(k, k); draw(c);
  const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const m = lit(t);
  for (const e of [0, Math.PI]) { const f = new Mesh(new PlaneGeometry(w, h).translate(0, 0, d / 2 + 0.003).rotateY(e), m); f.position.set(0, y + d * 0.3 + h / 2, z); g.add(f); }
}
export function raiseNames(all: Group, lit: (t: CanvasTexture) => Material) {
  const pen = document.createElement('canvas').getContext('2d')!;
  for (const b of buildings) {
    const g = new Group(), y = (b.yaw * Math.PI) / 180, [x, z] = b.at, d = DOORS[b.id], a = { name: b.name, en: EN[b.id], icon: b.id as Picto, sub: b.topic, note: b.id === 'cinema' ? '들어와서 글을 골라 보세요' : b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요' };
    const put = (px: number, pz: number) => g.position.set(x + px * Math.cos(y) + pz * Math.sin(y), 0, z - px * Math.sin(y) + pz * Math.cos(y));
    g.rotation.y = y; all.add(g);
    if (PROPOSAL === 'wide') {
      put(d.side ?? 0, 0); const n = wideCells(pen, a.name), w = n * CELL; let lip = d.lip;
      if (!lip) { lip = [d.out + 2.4, 4.15]; const s = new Mesh(new BoxGeometry(w + 2 * CELL, 0.25, 2.4), outside('bronze') as Material); s.position.set(0, 4.025, d.out + 1.2); s.castShadow = s.receiveShadow = true; g.add(s); }
      board(g, w, 2 * CELL, THICK, 0.5, lit, (c) => wide(c, a, n), lip[1], lip[0] - 0.3);
    } else {
      const m = markers.find((k) => k.name === b.name); if (m) g.position.set(m.x, 0, m.z); else put((d.side ?? 0) + 8 * CELL, d.out + 7);
      board(g, CELL * TIMES, 3 * CELL * TIMES, THICK * TIMES, 0.7, lit, (c) => { c.scale(TIMES, TIMES); tall(c, a); });
    }
  }
}
