// 자리마다 무엇이 얼마나 들리는지 정한다. 소리를 내는 일은 sound.ts가 한다.
import { deckAt, green as park, SHORE } from './bridge.ts';
import { buildings, halts, inPolygon, loop, nearest, onLane, outline, paths, road, slabs, square } from './ground.ts';
import { onLift, plan } from './plan.ts';

/** 깔리는 소리와 그것이 지나는 길. 'out'은 벽에 막히는 바깥 소리다. */
export const BEDS = {
  sea: 'out', wind: 'out', birds: 'out', crickets: 'out', tram: 'out', cabin: 'in',
  room: 'in', cafe: 'in', tune: 'music', deep: 'in', small: 'in', glow: 'in', vent: 'in',
} as const;
export type Bed = keyof typeof BEDS;
/** 발소리 파일의 차례. tools/sound.py와 같다. 바닥마다 TAKES번, TAKE초씩 담겨 있다. */
export const FLOORS = ['carpet', 'stone', 'paving', 'grass', 'deck'] as const, TAKES = 8, TAKE = 0.5;
export type Floor = (typeof FLOORS)[number];
/** 방의 울림: 잦아드는 시간(초), 크기, 밝기(딱딱한 벽일수록 밝다). 흡음한 상영관은 짧고 콘크리트 방은 길다. */
export const ECHO: Record<string, { sec: number; wet: number; bright: number }> = {
  lobby: { sec: 1.7, wet: 0.5, bright: 0.5 }, hall: { sec: 1.0, wet: 0.22, bright: 0.2 }, hall2: { sec: 0.35, wet: 0.2, bright: 0.25 },
  after: { sec: 1.1, wet: 0.6, bright: 0.4 }, refuge: { sec: 1.6, wet: 0.9, bright: 0.6 },
};
export interface Place {
  x: number; y: number; z: number; room: string; reading: boolean;
  riding: number;                              // 트램을 타고 있으면 그 빠르기(m/s), 아니면 -1
  tram: { d: number; v: number } | null;       // 가장 가까운 트램까지의 거리와 그 빠르기
  trees: number; night: number;                // 둘레의 나무 수, 밤이면 1
}
export const dB = (v: number) => 10 ** (v / 20);
const between = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
const mixed = (a: number, b: number, k: number) => a + (b - a) * k;
const door = plan.doors.find((d) => d.id === 'main')!, till = plan.lobby.cafe;

/** 보도교나 육교 위인지. 건너편 물가 광장은 다리가 아니다. */
const onBridge = (x: number, y: number, z: number) => y > (inPolygon(x, z, outline) ? 0.6 : SHORE + 0.6) && deckAt(x, z, y) !== null;
/** 바깥에서 들리는 것. 물가는 파도, 나무 밑은 새(밤에는 풀벌레), 광장과 다리는 트인 바람, 정류장은 바람이 막히고 트램이 들린다. */
function outdoors(p: Place) {
  const on = inPolygon(p.x, p.z, outline), near = 1 - between(on ? nearest(p.x, p.z, outline, true).d : 0, 12, 170), bridge = onBridge(p.x, p.y, p.z);
  const open = 1 - between(Math.hypot(p.x - square.x, p.z - square.z), square.r, square.r + 14), stop = 1 - between(Math.min(...halts.map((h) => Math.hypot(p.x - h.east.x, p.z - h.east.z))), 16, 32);
  const wood = between(p.trees, 0, 9) * (1 - 0.6 * near) * (1 - 0.7 * open), { tram } = p, day = 1 - p.night;
  const sea = bridge ? -10 : mixed(-27, -6, near ** 1.4) - 5 * stop, wind = bridge ? -7 : mixed(mixed(mixed(-15, -17, near), -8, open), -21, stop);
  const beds: Partial<Record<Bed, number>> = {
    sea: dB(sea), wind: dB(wind), birds: day * mixed(dB(-27), dB(-8), wood), crickets: p.night * mixed(dB(-26), dB(-12), wood) * (bridge ? 0.2 : 1),
    // 달리면 바퀴 소리, 서 있으면 낮게 웅웅거리는 소리
    tram: tram ? Math.max(dB(-3) * between(tram.v, 0, 8) * Math.min(1, 9 / Math.max(1, tram.d)) * (1 - between(tram.d, 60, 110)), dB(-15) * (1 - between(tram.d, 6, 30))) : 0,
  };
  return { beds, gulls: near > 0.3 && p.night < 0.5 ? near : 0 };
}
/** 그 자리의 소리: 깔리는 소리들, 바깥 소리가 벽을 지나 남는 크기(outer)와 높이(cut, Hz), 갈매기의 크기 */
export function scene(p: Place): { beds: Partial<Record<Bed, number>>; outer: number; cut: number; gulls: number } {
  const inside = (beds: Partial<Record<Bed, number>>) => ({ beds, outer: 0, cut: 300, gulls: 0 });
  if (p.riding >= 0) return inside({ cabin: dB(-4) * (0.35 + 0.65 * between(p.riding, 0, 12)) });
  if (p.reading) return inside({});            // 글을 읽는 동안에는 고요하다
  switch (p.room) {
    case 'outside': return { ...outdoors(p), outer: 1, cut: 18000 };
    case 'lobby': {                            // 높은 천장의 공기. 문 쪽에서는 바깥이, 카페 쪽에서는 냉장고와 잔과 피아노가 들린다
      const c = 1 - between(Math.hypot(p.x - (till.x0 + till.x1) / 2, p.z - (till.z0 + till.z1) / 2), 3, 17), out = 1 - between(Math.hypot(p.x - door.c, p.z - door.at), 1.5, 16), { beds } = outdoors(p);
      return { beds: { ...beds, room: dB(-10 - 5 * c), cafe: c * dB(-10), tune: dB(mixed(-30, -13, c)) }, outer: dB(mixed(-32, -9, out)), cut: mixed(260, 1500, out * out), gulls: 0 };
    }
    case 'hall': return inside({ deep: dB(-15) });
    case 'hall2': return inside({ small: dB(-19) });
    case 'after': return inside({ glow: dB(-14) });
    default: return inside({ vent: dB(-11) });
  }
}
/** 밟고 있는 바닥 */
export function floorOf(x: number, y: number, z: number, room: string): Floor {
  if (room === 'hall' || room === 'hall2') return onLift({ x, z }) ? 'stone' : 'carpet';
  if (room === 'lobby') { const r = plan.lobby.rug; return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 ? 'carpet' : 'stone'; }
  if (room === 'after') return 'stone';
  if (room !== 'outside') return 'paving';
  if (onBridge(x, y, z)) return 'deck';
  if (!inPolygon(x, z, outline)) return Math.hypot(x - park.x, z - park.z) < park.r ? 'grass' : 'paving';
  const edge = nearest(x, z, outline, true).d;
  return (edge > 5.75 && edge < 12.25) || nearest(x, z, road).d < 14.2 || nearest(x, z, loop).d < 8.8 || onLane(x, z) || paths.some(([l, w]) => nearest(x, z, l).d < w / 2) || slabs.some((s) => inPolygon(x, z, s))
    || buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 9 && Math.abs(z - b.at[1]) < b.half[1] + 9) ? 'paving' : 'grass';
}
