import data from './plan.json' with { type: 'json' };

export const plan = data;

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export type RoomId = 'lobby' | 'hall' | 'after' | 'outside';
export interface Point { x: number; z: number; y?: number }
type Axis = 'x' | 'z';

/** 벽에 뚫린 곳 하나. 문은 y0가 0이다. */
interface Hole { a: number; b: number; y0: number; y1: number }
function holesOn(axis: Axis, at: number): Hole[] {
  const doors = plan.doors.filter((d) => d.axis === axis && d.at === at).map((d) => ({ a: d.c - d.w / 2, b: d.c + d.w / 2, y0: 0, y1: d.h }));
  const wins = plan.windows.filter((w) => w.axis === axis && w.at === at)
    .flatMap((w) => w.c.map((c) => ({ a: c - w.w / 2, b: c + w.w / 2, y0: w.y0, y1: w.y1 })));
  return [...doors, ...wins];
}

/**
 * 방의 가장자리를 모아 벽을 만든다. 두 방이 맞닿은 곳의 벽은 하나라서 안과 밖이 어긋날 수 없다.
 * 문과 창 자리는 비우고, 창 아래와 위는 따로 채운다.
 */
export function buildWalls(): Box[] {
  const lines = new Map<string, { axis: Axis; at: number; spans: { a: number; b: number; h: number }[] }>();
  const add = (axis: Axis, at: number, a: number, b: number, h: number) => {
    const key = `${axis}${at}`;
    if (!lines.has(key)) lines.set(key, { axis, at, spans: [] });
    lines.get(key)!.spans.push({ a, b, h });
  };
  for (const r of plan.rooms) {
    add('z', r.z0, r.x0, r.x1, r.h);
    add('z', r.z1, r.x0, r.x1, r.h);
    add('x', r.x0, r.z0, r.z1, r.h);
    add('x', r.x1, r.z0, r.z1, r.h);
  }

  const t = plan.wall / 2;
  const out: Box[] = [];
  for (const { axis, at, spans } of lines.values()) {
    const holes = holesOn(axis, at);
    const cuts = new Set<number>();
    for (const s of [...spans, ...holes]) { cuts.add(s.a); cuts.add(s.b); }
    const xs = [...cuts].sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], mid = (a + b) / 2;
      const h = Math.max(0, ...spans.filter((s) => s.a < mid && mid < s.b).map((s) => s.h));
      if (!h) continue;
      const hole = holes.find((o) => o.a < mid && mid < o.b);
      const isJamb = (v: number) => holes.some((o) => Math.abs(v - o.a) < 1e-6 || Math.abs(v - o.b) < 1e-6);
      const covered = (v: number) => spans.some((s) => s.a < v && v < s.b);
      const isEnd = (v: number) => !(covered(v - 0.01) && covered(v + 0.01)) && !isJamb(v);
      // 벽의 끝은 두께의 절반만큼 늘려 모서리를 채운다.
      const a2 = a - (isEnd(a) ? t : 0), b2 = b + (isEnd(b) ? t : 0);
      for (const [y0, y1] of hole ? [[0, hole.y0], [hole.y1, h]] : [[0, h]]) {
        if (y1 <= y0) continue;
        out.push(axis === 'z'
          ? { x0: a2, x1: b2, y0, y1, z0: at - t, z1: at + t }
          : { x0: at - t, x1: at + t, y0, y1, z0: a2, z1: b2 });
      }
    }
  }
  return out;
}

export function buildWindows(): Box[] {
  return plan.windows.flatMap((w) => w.c.map((c) => (w.axis === 'z'
    ? { x0: c - w.w / 2, x1: c + w.w / 2, y0: w.y0, y1: w.y1, z0: w.at, z1: w.at }
    : { x0: w.at, x1: w.at, y0: w.y0, y1: w.y1, z0: c - w.w / 2, z1: c + w.w / 2 })));
}

/**
 * 객석. 앞에서 뒤로 한 줄에 0.5 m씩 오르는 한 덩어리이고, 세로 계단 둘이 세 구역으로 나눈다.
 * 양옆 벽을 따라 평평한 통로가 있다. 서쪽은 들어오는 길, 동쪽은 나가는 길이고, 뒷줄은 그 위를 덮는다.
 * 기준: 앞뒤 간격 1.2 m, 첫 줄은 스크린 폭의 절반보다 멀리, 벽과 계단 사이는 열 석까지 (UNIC/EDCF 상영관 설계 지침).
 */
const S = data.seating;
export const tierY = (i: number) => i * S.rise;
export const rowZ = (i: number) => S.z0 + i * S.depth;
const rearZ = rowZ(S.rows), reachOf = (i: number) => (i >= S.wideFrom ? S.wide : S.narrow);
export interface Seat { row: number; n: number; x: number; y: number; z: number; bay: boolean }

export const seats: Seat[] = (() => {
  const out: Seat[] = [], [a0, a1] = S.aisle;
  for (let i = 0; i < S.rows; i++) {
    const xs: { x: number; bay: boolean }[] = [];
    const fill = (from: number, to: number, less = 0) => {
      const n = Math.floor((to - from) / S.pitch) - less, pad = (to - from - n * S.pitch) / 2;
      for (let k = 0; k < n; k++) xs.push({ x: from + pad + (k + 0.5) * S.pitch, bay: false });
    };
    const end = reachOf(i) - (i >= S.wideFrom ? 0.1 : 0.25);
    fill(-end, -a1);
    if (i) fill(-a0, a0, i % 2); // 앞사람 머리 사이로 보이게 한 줄씩 반 칸 어긋난다
    else { // 첫 줄은 턱이 없어 휠체어 자리와 함께 온 사람의 자리를 번갈아 둔다
      const unit = S.bay.w + S.pitch, half = (S.bay.count * unit) / 2;
      fill(-a0, -half);
      for (let k = 0; k < S.bay.count; k++) { const u = -half + k * unit; xs.push({ x: u + S.bay.w / 2, bay: true }, { x: u + S.bay.w + S.pitch / 2, bay: false }); }
      fill(half, a0);
    }
    fill(a1, end);
    xs.forEach((s, k) => out.push({ row: i, n: k + 1, ...s, y: tierY(i), z: rowZ(i) + 0.78 }));
  }
  return out;
})();
export const seatName = (s: Seat) => `${String.fromCharCode(65 + s.row)}열 ${s.n}번${s.bay ? ' 휠체어석' : ''}`;
/** 표의 자리를 아무 데나 정한다. 고개를 젖혀야 하는 맨 앞 두 줄은 빼고, 휠체어 눈높이면 첫 줄의 휠체어 자리에서 고른다. */
export function drawSeat(wheelchair: boolean, random = Math.random): Seat {
  const list = seats.filter((s) => (wheelchair ? s.bay : s.row > 1));
  return list[Math.floor(random() * list.length)];
}

const inRake = (x: number, z: number) => z >= S.z0 && z < -plan.wall / 2 && Math.abs(x) < S.wide;
const onAisle = (x: number) => Math.abs(x) > S.aisle[0] && Math.abs(x) < S.aisle[1];
/** 발밑 바닥의 높이. 통로와 그 위의 객석이 겹치는 곳에서는 지금 높이에 가까운 쪽이다. */
export function floorAt(x: number, z: number, y = 0): number {
  if (!inRake(x, z)) return 0;
  const i = Math.min(S.rows - 1, Math.floor((z - S.z0) / S.depth));
  if (Math.abs(x) > S.narrow && (i < S.wideFrom || y < 1.5)) return 0;
  const step = i > 0 && z < rearZ && onAisle(x) && z - rowZ(i) < S.half;
  return tierY(i) - (step ? S.rise / 2 : 0);
}

/** 보이는 단. front는 앞면이 시작하는 높이다. */
export function buildSeating() {
  const steps: (Box & { half?: boolean })[] = [], [a0, a1] = S.aisle;
  for (let i = 1; i < S.rows; i++) {
    const z0 = rowZ(i), z1 = i === S.rows - 1 ? -plan.wall / 2 : rowZ(i + 1), y0 = tierY(i - 1), y1 = tierY(i), r = reachOf(i);
    for (const [x0, x1] of [[-r, -a1], [-a0, a0], [a1, r]]) steps.push({ x0, x1, y0, y1, z0, z1 });
    for (const s of [-1, 1]) {
      const [x0, x1] = [s * a0, s * a1].sort((p, q) => p - q);
      steps.push({ x0, x1, y0, y1: y1 - S.rise / 2, z0, z1: z0 + S.half, half: true }, { x0, x1, y0: y1 - S.rise / 2, y1, z0: z0 + S.half, z1 });
    }
  }
  // 옆 통로와 객석 사이의 벽. 앞줄에서는 난간, 뒷줄 밑에서는 통로의 벽이 된다.
  const guards: Box[] = [], t = 0.12, mouth = rowZ(S.wideFrom);
  for (const s of [-1, 1]) {
    const [x0, x1] = [s * S.narrow, s * (S.narrow - t)].sort((p, q) => p - q), [w0, w1] = [s * (S.narrow - t), s * S.wide].sort((p, q) => p - q);
    for (let i = 1; i < S.wideFrom; i++) guards.push({ x0, x1, y0: 0, y1: tierY(i) + 0.95, z0: rowZ(i), z1: rowZ(i + 1) });
    guards.push({ x0, x1, y0: 0, y1: S.headroom, z0: mouth, z1: -plan.wall / 2 }, { x0: w0, x1: w1, y0: S.headroom, y1: tierY(S.wideFrom) + 0.95, z0: mouth - t, z1: mouth });
  }
  // 등받이. 앉은 사람 앞으로는 지나가고, 줄을 넘어가지는 못한다.
  const backs: Box[] = [];
  for (let i = 0; i < S.rows; i++) for (const [from, to] of [[-99, -a1], [-a0, a0], [a1, 99]]) {
    const row = seats.filter((s) => s.row === i && s.x > from && s.x < to);
    if (row.length) backs.push({ x0: row[0].x - 0.3, x1: row.at(-1)!.x + 0.3, y0: tierY(i), y1: tierY(i) + 1, z0: rowZ(i) + 0.93, z1: rowZ(i) + 1.06 });
  }
  return { steps, guards, backs, solids: [...guards, ...backs], chairs: seats.filter((s) => !s.bay).map((s) => [s.x, s.y, s.z]), bays: seats.filter((s) => s.bay).map((s) => [s.x, s.y, s.z]) };
}

/** 옆벽의 흡음 패널(가운데 z)과 그 사이의 세로 조명. 문이 있는 칸에서는 문 위로 올린다. */
export function buildHallWalls() {
  const panels: { side: number; z: number; y0: number }[] = [], lights: { side: number; z: number; y0: number; y1: number }[] = [];
  const doors = plan.doors.filter((d) => d.axis === 'x' && d.at === 19);
  for (const side of [-1, 1]) for (let z = -36.5; z < -3; z += 3) {
    const by = (at: number, w: number) => doors.find((d) => side > 0 && Math.abs(at - d.c) < d.w / 2 + w), pd = by(z, 1.25), l = z + 1.5, ld = by(l, 0.6);
    panels.push({ side, z, y0: pd ? pd.h + 0.6 : 0.5 });
    const y0 = Math.max(1.6, floorAt(side * 18.7, l, 9) + 1.4, ld ? ld.h + 0.6 : 0);
    lights.push({ side, z: l, y0, y1: y0 + 3.4 });
  }
  return { panels, lights };
}

// ---- 안내 길 ----
const STAND = [data.kioskStand.x, data.kioskStand.z], side = S.narrow + 1.6, FRONT = S.z0 - 1.5;
/** 자리 앞에 서는 곳 */
export const seatStand = (s: Seat): Point => ({ x: s.x, z: rowZ(s.row) + 0.35, y: s.y });
function climb(s: Seat): number[][] {
  const at = seatStand(s), [a0, a1] = S.aisle, a = (a0 + a1) / 2 * (s.x < 0 ? -1 : 1);
  return s.row ? [[a, FRONT], [a, at.z], [at.x, at.z]] : [[at.x, FRONT], [at.x, at.z]];
}
export const routeToSeat = (s: Seat): number[][] => {
  const d = plan.doors.find((q) => q.id === 'hall')!;
  return [STAND, [-12.6, 5.7], [d.c, 2.6], [d.c, -1.2], [-side, -3.5], [-side, FRONT], ...climb(s)];
};
export const routeOut = (s: Seat): number[][] => {
  const d = plan.doors.find((q) => q.id === 'after')!;
  return [...climb(s).reverse(), [side, FRONT], [side, d.c], [21.4, d.c], [21.4, 12], [21.4, 24]];
};

export function buildKiosks(): Box[] {
  const { w, d } = plan.kiosk;
  return plan.kiosks.map((k) => ({ x0: k.x - w / 2, x1: k.x + w / 2, y0: 0, y1: 1.4, z0: k.z - d / 2, z1: k.z + d / 2 }));
}

/** 건물 안에서 사람이 지나갈 수 없는 것 전부. 보이는 벽과 같은 상자를 쓴다. */
export function buildColliders(): Box[] {
  return [
    ...buildWalls().filter((b) => b.y0 < 2), ...buildSeating().solids, ...buildKiosks(),
    ...plan.benches.map((b) => ({ ...b, y0: 0, y1: 0.45 })),
  ];
}

export function roomAt(p: Point): RoomId {
  const r = plan.rooms.find((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1);
  return (r?.id as RoomId) ?? 'outside';
}

/** 벽에 부딪히면 벽을 따라 미끄러지며 움직인다. 한 걸음에 오르내릴 수 있는 턱은 0.3 m까지다. inside는 걸을 수 있는 땅으로 되돌리는 함수다. */
export function moveWithWalls(p: Point, dx: number, dz: number, colliders: Box[], inside?: (p: Point) => Point, r = plan.body): Point {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
  let { x, z } = p, y = p.y ?? 0;
  for (let i = 0; i < n; i++) {
    const ox0 = x, oz0 = z;
    x += dx / n; z += dz / n;
    for (const b of colliders) {
      if (b.y1 < y + 0.3 || b.y0 > y + 1.7) continue;
      const cx = Math.max(b.x0, Math.min(x, b.x1)), cz = Math.max(b.z0, Math.min(z, b.z1));
      const ox = x - cx, oz = z - cz, d = Math.hypot(ox, oz);
      if (d >= r) continue;
      if (d > 1e-6) { x = cx + (ox / d) * r; z = cz + (oz / d) * r; continue; }
      const outs = [[b.x0 - r - x, 0], [b.x1 + r - x, 0], [0, b.z0 - r - z], [0, b.z1 + r - z]];
      const best = outs.reduce((m, o) => (Math.abs(o[0] + o[1]) < Math.abs(m[0] + m[1]) ? o : m));
      x += best[0]; z += best[1];
    }
    if (inside) ({ x, z } = inside({ x, z }));
    if (Math.abs(floorAt(x, z, y) - y) > 0.3) { x = ox0; z = oz0; }
    y = floorAt(x, z, y);
  }
  return { x, z, y };
}
