// 섬의 표지: 어디에 무엇을 세우는가. 크기는 둘뿐이고(signs.ts의 SIZES) 자리는 아래 규칙 셋으로만 정한다. 새 표지도 여기에 더한다.
import { passes } from './bridge.ts';
import { buildings, halts, loop, outline, PLAT, ROAD, shuttleStops, spot, square, type Place, type Platform } from './ground.ts';
import { inset } from './shape.ts';
import type { Picto } from './picto';

export const CELL = 0.7;   // 한 칸(m)
export const THICK = 0.1;
export const AWAY = 0.5;   // 걷는 폭에서 비켜 서는 거리
/** 이름 표지와 길 안내. [너비, 높이] 칸 */
export const SIZES = { name: [1, 3], way: [2, 3] } as const;
/** 안내판에 적는 영어 이름 */
export const EN: Record<string, string> = { cinema: 'Cinematheque', convention: 'Convention Center', library: 'Library', museum: 'Art Museum', observatory: 'Observatory', arena: 'Mega Arena', wellness: 'Wellness Center', port: 'Ferry Terminal' };
/** 정류장에서 내려 걷기 가까운 건물. 가까운 차례다. */
const NEAR: Picto[][] = [['cinema', 'library', 'museum', 'convention', 'observatory'], ['wellness', 'arena', 'port']];
/** yaw는 앞면이 보는 쪽(0이 남쪽) */
export interface Marker { size: keyof typeof SIZES; name: string; en: string; icon: Picto; sub: string; note: string; to?: Picto[]; x: number; z: number; y?: number; yaw: number }

/** 1. 건물: 벽에서 7 m 앞, 문의 가운데에서 오른쪽으로 여덟 칸(5.6 m). 벽과 나란하다. */
function atDoor(b: Place) {
  const y = (b.yaw * Math.PI) / 180, fx = -Math.sin(y), fz = -Math.cos(y);
  const r = (b.id === 'museum' ? -8 : 8) * CELL - (b.id === 'wellness' ? 17 : 0); // 미술관은 오른쪽이 물이라 왼쪽에 세운다. 웰니스 센터의 문은 건물 가운데에서 동쪽으로 17 m에 있다.
  const d = Math.abs((b.front[0] - b.at[0]) * fx + (b.front[1] - b.at[1]) * fz) - b.half[Math.abs(fx) > 0.5 ? 0 : 1] - 7;
  return { x: b.front[0] + fx * d - fz * r, z: b.front[1] + fz * d + fx * r, yaw: y };
}
/** 2. 갈림길: 승강장의 끝. a는 선로에서 멀어지는 쪽, l은 선로를 따르는 쪽 */
const onPlatform = (p: Platform, a: number, l: number) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return { x: p.x + a * c + l * s, z: p.z - a * s + l * c, y: PLAT.top, yaw: p.yaw - Math.PI / 2 }; };
const ring = 21.9 * Math.SQRT1_2, walk = inset(9), round = [...walk, walk[0]], side = Math.sign(nearestInside()); // 광장 바닥의 고리와 살이 만나는 점, 둘레길의 안쪽
function nearestInside() { const p = spot(round, 10, 1), q = spot(round, 10, -1), d = (a: { x: number; z: number }) => Math.min(...outline.map(([x, z]) => Math.hypot(x - a.x, z - a.z))); return d(p) - d(q); }

export const markers: Marker[] = [
  ...buildings.filter((b) => b.id !== 'cinema').map((b): Marker => ({ size: 'name', name: b.name, en: EN[b.id], icon: b.id as Picto, sub: b.topic, note: b.id === 'library' ? '문 앞에서 글을 읽을 수 있어요' : '지금은 바깥만 볼 수 있어요', ...atDoor(b) })), // 시네마테크는 간판이 이름을 맡는다
  ...halts.flatMap((h, i): Marker[] => [
    { size: 'way', name: h.name, en: h.en, icon: 'tram', sub: '북쪽으로 가는 트램', note: '', to: NEAR[i], ...onPlatform(h.east, 1, -9.6 * h.end) },
    { size: 'way', name: h.name, en: h.en, icon: 'tram', sub: '남쪽으로 가는 트램', note: `건물은 ${h.end > 0 ? '남쪽' : '북쪽'} 끝 건널목을 건너서`, to: NEAR[i], ...onPlatform(h.west, 1, 9.6 * h.end) }]),
  { size: 'way', name: '중앙광장', en: 'Central Plaza', icon: 'square', sub: '가고 싶은 곳을 고르세요', note: '', to: buildings.map((b) => b.id as Picto), x: square.x - ring, z: square.z - ring, yaw: Math.PI / 4 },
  // 3. 길가: 걷는 폭의 끝에서 50 cm 밖
  ...shuttleStops.map((s, i): Marker => { const e = i ? -1 : 1, p = spot(loop, s + (i === 2 ? -5 : 5), e * (ROAD.inner + ROAD.walk + AWAY + THICK / 2)); return { size: 'name', name: '무인 셔틀', en: 'Driverless Shuttle', icon: 'shuttle', sub: '두 정류장과 여객 터미널', note: '지금은 볼 수만 있어요', x: p.x, z: p.z, yaw: Math.atan2(-e * p.uz, e * p.ux) }; }),
  ...passes.map(([a, , b], i): Marker => { const s = i ? b : a, p = spot(round, s), q = spot(round, s, side * (3 + AWAY + CELL / 2)); return { size: 'name', name: '둘레길', en: 'Island Loop', icon: 'walk', sub: '한 바퀴 3.3 km', note: '찻길은 육교로 건너요. 붉은 길은 달리는 길이에요', x: q.x, z: q.z, yaw: Math.atan2(p.ux, p.uz) }; }),
  { size: 'name', name: '보도교', en: 'Footbridge', icon: 'bridge', sub: '건너편 육지의 물가 광장까지', note: '휠체어로도 건널 수 있어요', x: -249.5, z: 136.2 - AWAY - CELL / 2, yaw: Math.PI / 2 },
];
