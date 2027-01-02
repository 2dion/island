import data from './plan.json' with { type: 'json' };
import { groundAt } from './ground.ts';

export const plan = data;

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export type RoomId = 'lobby' | 'hall' | 'hall2' | 'after' | 'refuge' | 'outside';
export interface Point { x: number; z: number; y?: number }
type Axis = 'x' | 'z';

/** 문이 놓인 층의 높이. 대피 공간의 방화문만 위층에 있다. */
export const doorY = (d: { y?: number }) => d.y ?? 0;
/** 벽에 뚫린 곳 하나. 문은 y0가 바닥이다. */
interface Hole { a: number; b: number; y0: number; y1: number }
function holesOn(axis: Axis, at: number): Hole[] {
  const doors = plan.doors.filter((d) => d.axis === axis && d.at === at).map((d) => ({ a: d.c - d.w / 2, b: d.c + d.w / 2, y0: doorY(d), y1: doorY(d) + d.h }));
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
 * 상영관 둘. 같은 규칙으로 좌석을 놓고 치수만 다르다. 앞에서 뒤로 한 줄씩 오르는 한 덩어리이고, 세로 계단 둘이 세 구역으로 나눈다.
 * 양옆 벽을 따라 평평한 통로가 있다. 1관은 뒷줄이 그 위를 덮고, 2관은 객석 뒤로 돌아 들어온다. 치수는 상영관 가운데(cx)에서 잰다.
 * 기준: 앞뒤 간격 1.2 m, 첫 줄은 스크린 폭의 절반보다 멀리, 벽과 계단 사이는 열 석까지 (UNIC/EDCF 상영관 설계 지침).
 */
export type HallId = 'hall' | 'hall2';
export const HALLS: HallId[] = ['hall', 'hall2'];
export const isHall = (r: string): r is HallId => r === 'hall' || r === 'hall2';
type Hall = Omit<(typeof data.halls)['hall'], 'edge'>;
export const hallOf = (h: HallId): Hall => data.halls[h];
const L = data.lift;
/** 뒤쪽 휠체어석으로 오르는 승강기의 바닥 높이. 탄 사람과 함께 움직인다. */
export const lift = { y: 0, going: false, open: [0, 0] }; // going: 문을 닫고 움직이는 동안, open: 아래층과 위층 문이 열린 정도
export const liftTop = L.row * data.halls.hall.rise;
export const onLift = (p: Point) => p.x > L.x0 && p.x < L.x1 && p.z > L.z0 && p.z < L.z1;
/** 승강기의 아래층 문(통로 쪽)과 위층 문(휠체어석 쪽). 둘 다 서쪽으로 난다. 바닥이 그 층에 와 있지 않으면 잠겨서 지나갈 수 없다. */
/** 승강기를 부르는 단추의 자리. turn은 벽에서 사람 쪽(-z)을 돌린 각이다. */
export const callers = [{ x: L.x0, y: 1, z: L.z1 + 0.42, turn: Math.PI / 2 }, { x: L.x0 - 0.45, y: liftTop + 1, z: data.halls.hall.z0 + (L.row + L.rows) * data.halls.hall.depth - 0.12, turn: 0 }];
export const liftGates: Box[] = [0, liftTop].map((y) => ({ x0: L.x0, x1: L.x0 + 0.1, y0: y, y1: y + 1.1, z0: L.z0, z1: L.z1 }));
/** 잠긴 문들. 층의 문과, 바닥에 붙어 함께 오르내리는 칸의 문이 함께 움직이고, 바닥이 그 층에 멈춰 있을 때만 열린다. */
export const shutGates = (): Box[] => {
  const at = { y0: lift.y, y1: lift.y + 1.1 }, here = (g: Box) => !lift.going && Math.abs(lift.y - g.y0) < 0.02;
  return [ // 앞의 셋은 칸의 북쪽, 남쪽, 동쪽 난간이다
    { x0: L.x0, x1: L.x1, ...at, z0: L.z0, z1: L.z0 + 0.06 }, { x0: L.x0, x1: L.x1, ...at, z0: L.z1 - 0.06, z1: L.z1 }, { x0: L.x1 - 0.06, x1: L.x1, ...at, z0: L.z0, z1: L.z1 },
    ...liftGates.filter((g) => !here(g)), ...(liftGates.some(here) ? [] : [{ ...liftGates[0], ...at }])];
};
/** 승강기가 닿는 단은 세 줄을 터서 휠체어가 돌 수 있게 한다. */
const deck = (h: HallId, x: number) => h === 'hall' && x < L.x1;

export const tierY = (i: number, h: HallId = 'hall') => i * hallOf(h).rise;
export const rowZ = (i: number, h: HallId = 'hall') => hallOf(h).z0 + i * hallOf(h).depth;
/** 1관의 동쪽(출구 쪽)에는 아래로 지나는 옆 통로가 없어 첫 줄부터 벽까지 단이 오른다. 벽을 따라서는 EDGE 너비의 계단이 난다. */
export const EDGE = data.halls.hall.edge;
const onEdge = (h: HallId, u: number) => h === 'hall' && u > EDGE[0];
const full = (S: Hall, side: number) => S === (data.halls.hall as Hall) && side > 0;
const reachOf = (S: Hall, i: number, side: number) => (i >= S.wideFrom || full(S, side) ? S.wide : S.narrow);
export interface Seat { hall: HallId; row: number; n: number; x: number; y: number; z: number; bay: boolean; rear?: boolean }

export const seats: Seat[] = HALLS.flatMap((h) => {
  const S = hallOf(h), out: Seat[] = [], [a0, a1] = S.aisle;
  for (let i = 0; i < S.rows; i++) {
    const xs: { x: number; bay: boolean; rear?: boolean }[] = [];
    const fill = (from: number, to: number, less = 0) => {
      const n = Math.floor((to - from) / S.pitch + 1e-6) - less, pad = (to - from - n * S.pitch) / 2;
      for (let k = 0; k < n; k++) xs.push({ x: from + pad + (k + 0.5) * S.pitch, bay: false });
    };
    const [west, east] = [-1, 1].map((e) => { const r = reachOf(S, i, e); return h === 'hall' && e > 0 ? EDGE[0] : r - (r > S.narrow ? 0.8 : 0.25); }); // 서쪽 뒷줄도 벽에서 한 자리를 비운다
    if (h === 'hall' && i === L.row) { // 승강기로 오르는 휠체어 자리 둘과 함께 온 사람의 자리
      L.bays.forEach((x, k) => xs.push({ x, bay: true, rear: true }, { x: L.with[k], bay: false, rear: true }));
      fill(L.x1 + 0.12, -a1);
    } else if (h === 'hall' && i > L.row && i < L.row + L.rows) fill(L.x1 + 0.12, -a1); // 휠체어석 뒤로 튼 줄
    else fill(-west, -a1);
    if (i) fill(-a0, a0, i % 2); // 앞사람 머리 사이로 보이게 한 줄씩 반 칸 어긋난다
    else { // 첫 줄은 턱이 없어 휠체어 자리와 함께 온 사람의 자리를 번갈아 둔다
      const unit = S.bay.w + S.pitch, half = (S.bay.count * unit) / 2;
      fill(-a0, -half);
      for (let k = 0; k < S.bay.count; k++) { const u = -half + k * unit; xs.push({ x: u + S.bay.w / 2, bay: true }, { x: u + S.bay.w + S.pitch / 2, bay: false }); }
      fill(half, a0);
    }
    fill(a1, east);
    xs.forEach((s, k) => out.push({ hall: h, row: i, n: k + 1, ...s, x: s.x + S.cx, y: tierY(i, h), z: rowZ(i, h) + 0.78 }));
  }
  return out;
});
export const seatsOf = (h: HallId) => seats.filter((s) => s.hall === h);
export const seatName = (s: Seat) => `${String.fromCharCode(65 + s.row)}열 ${s.n}번${s.bay ? ' 휠체어석' : ''}`;
/** 표의 자리를 아무 데나 정한다. 고개를 젖혀야 하는 맨 앞 줄(1관은 두 줄)은 빼고, 휠체어 눈높이면 휠체어 자리에서 고른다. */
export function drawSeat(hall: HallId, wheelchair: boolean, random = Math.random): Seat {
  const list = seatsOf(hall).filter((s) => (wheelchair ? s.bay : !s.rear && s.row > (hall === 'hall' ? 1 : 0)));
  return list[Math.floor(random() * list.length)];
}

// ---- 대피 공간 ----
const R = data.refuge, fireDoor = data.doors.find((d) => d.id === 'refuge')!, refugeRoom = data.rooms.find((r) => r.id === 'refuge')!;
export interface Lane { x: number; z: number; y: number; top: number } // top은 양옆 벽의 윗선
/**
 * 뒤쪽 휠체어석과 같은 높이의 대피 공간에서 땅으로 내려가는 경사로. 기울기 1/12로 0.7 m 내려갈 때마다 1.5 m 참을 둔다
 * (편의증진법 시행규칙 별표 1: 1/12 이하, 0.75 m 이내마다 참, 유효폭 1.2 m 이상). 안쪽 길로 북쪽에 내려가 돌아서, 바깥 길로 정문 쪽에 닿는다.
 */
export const ramp = (() => {
  const P = R.ramp, lane = (x: number, z: number, y: number, way: number, parts: number[], top: (k: number) => number): Lane[] => {
    const out = [{ x, z, y, top: 0 }], all = parts.reduce((a, b) => a + b); let gone = 0;
    for (const l of parts) { z += way * l; y -= l === P.run ? P.drop : 0; out.push({ x, z: +z.toFixed(3), y: +y.toFixed(3), top: 0 }); }
    out.forEach((p, k) => { if (k) gone += parts[k - 1]; p.top = +top(gone / all).toFixed(3); });
    return out;
  };
  const from = refugeRoom.z0 - data.wall / 2, mid = R.top - P.drop;
  const inner = lane(P.in, from, R.top, -1, [P.rest, P.run], (k) => R.top + 1.1 - 0.62 * k), z1 = inner.at(-1)!.z, z0 = z1 - P.half * 2;
  // 벽의 윗선은 참에서 꺾이지 않는 한 줄이다. 바닥에서 1.0~1.2 m
  const outer = lane(P.out, z1, mid, 1, [P.run, P.rest, P.run, P.rest, P.run, P.rest, P.run], (k) => 1.1 + mid * (1 - k)), end = outer.at(-1)!.z;
  const h = P.half, w = P.wall, e = [P.in + h, P.in - h, P.out - h], high = R.top + 1.1;
  const walls: Box[] = [[e[0], e[0] + w, z0 - w, from], [e[1] - w, e[1], z1, end], [e[2] - w, e[2], z0 - w, end], [e[2], e[0], z0 - w, z0]].map(([x0, x1, a, b]) => ({ x0, x1, y0: 0, y1: high, z0: a, z1: b }));
  return { inner, outer, turn: { z0, z1, y: mid }, walls };
})();
/** 경사로 위면 그 바닥의 높이 */
function rampY(x: number, z: number): number | null {
  const { inner, outer, turn } = ramp, P = R.ramp, e = P.half + P.wall / 2, isIn = Math.abs(x - P.in) < e, line = isIn ? inner : outer;
  if ((!isIn && Math.abs(x - P.out) >= e) || z < turn.z0 || z > (isIn ? refugeRoom.z0 : outer.at(-1)!.z)) return null;
  if (z <= turn.z1) return turn.y;
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], k = (z - a.z) / (b.z - a.z); if (k >= 0 && k <= 1) return a.y + (b.y - a.y) * k; }
  return R.top;
}
const inRefuge = (x: number, z: number) => x > refugeRoom.x0 && x < refugeRoom.x1 && z > refugeRoom.z0 && z < refugeRoom.z1;
/** 대피 공간에서 경사로로 내려가 정문 쪽으로 나가는 길 */
export const refugeOut = [[-20.4, -15.2], [-21.1, -15.8], [-21.1, -27.6], [-23.1, -27.6], [-23.1, 12.4], [-22.4, 16]];

const hallAt = (x: number, z: number): HallId | null => HALLS.find((h) => { const r = data.rooms.find((q) => q.id === h)!; return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; }) ?? null;
/** 발밑 바닥의 높이. 통로와 그 위의 객석이 겹치는 곳에서는 지금 높이에 가까운 쪽이다. */
export function floorAt(x: number, z: number, y = 0): number {
  const way = y > 1.5 && Math.abs(x - fireDoor.at) < 0.3 && Math.abs(z - fireDoor.c) < fireDoor.w / 2; // 방화문의 문턱
  if (way || inRefuge(x, z)) return R.top;
  const down = rampY(x, z); if (down !== null) return down;
  const h = hallAt(x, z);
  if (!h) return z > 14 || x < -20 || z < -45 || x > 41 ? groundAt(x, z, y) : 0;
  const S = hallOf(h), u = Math.abs(x - S.cx);
  if (h === 'hall' && onLift({ x, z })) return lift.y;
  if (z < S.z0 || z >= S.rear || u >= S.wide) return 0;
  let i = Math.min(S.rows - 1, Math.floor((z - S.z0) / S.depth));
  if (u > S.narrow && !full(S, x - S.cx) && (i < S.wideFrom || y < 1.5)) return 0;
  if (deck(h, x) && i > L.row && i < L.row + L.rows) i = L.row;
  const step = i > 0 && z < rowZ(S.rows, h) && ((u > S.aisle[0] && u < S.aisle[1]) || onEdge(h, x - S.cx)) && z - rowZ(i, h) < S.half;
  return tierY(i, h) - (step ? S.rise / 2 : 0);
}

/** 보이는 단. half는 세로 계단의 반 단이다. */
export function buildSeating(h: HallId) {
  const S = hallOf(h), steps: (Box & { half?: boolean })[] = [], [a0, a1] = S.aisle, X = (p: number, q: number) => ({ x0: S.cx + Math.min(p, q), x1: S.cx + Math.max(p, q) });
  for (let i = 1; i < S.rows; i++) {
    const z0 = rowZ(i, h), z1 = i === S.rows - 1 ? S.rear : rowZ(i + 1, h), y0 = tierY(i - 1, h), y1 = tierY(i, h), [r, east] = [-1, 1].map((e) => reachOf(S, i, e));
    let west = r;
    if (h === 'hall' && i >= L.row && i <= L.row + L.rows) { // 승강기가 닿는 넓은 단. 승강기 통 자리는 비운다
      west = -L.x1;
      if (i === L.row) steps.push({ ...X(-r, -west), y0, y1, z0, z1: L.z0 }, { ...X(-r, L.x0), y0, y1, z0: L.z0, z1: rowZ(i + L.rows, h) });
      if (i === L.row + L.rows) steps.push({ ...X(-r, -west), y0: tierY(L.row), y1, z0, z1 });
    }
    for (const [p, q] of [[-west, -a1], [-a0, a0], [a1, h === 'hall' ? EDGE[0] : east]]) if (q - p > 0.01) steps.push({ ...X(p, q), y0, y1, z0, z1 });
    for (const [p, q] of [[-a1, -a0], [a0, a1], ...(h === 'hall' ? [EDGE] : [])])
      steps.push({ ...X(p, q), y0, y1: y1 - S.rise / 2, z0, z1: z0 + S.half, half: true }, { ...X(p, q), y0: y1 - S.rise / 2, y1, z0: z0 + S.half, z1 });
  }
  // 옆 통로와 객석 사이의 벽. 앞줄에서는 난간, 1관 뒷줄 밑에서는 통로의 벽이 된다.
  const guards: (Box & { under?: boolean; front?: boolean; shaft?: boolean; rake?: boolean })[] = [], t = 0.12;
  for (const s of [-1, 1]) {
    if (full(S, s)) continue;
    for (let i = 1; i < Math.min(S.wideFrom, S.rows); i++) {
      guards.push({ ...X(s * S.narrow, s * (S.narrow - t)), y0: 0, y1: tierY(i, h) + 0.95, z0: rowZ(i, h), z1: rowZ(i + 1, h), rake: h === 'hall' }); // 1관은 윗선을 비탈 하나로 잇는다
    }
    if (S.wideFrom >= S.rows) continue;
    const mouth = rowZ(S.wideFrom, h), y1 = tierY(S.wideFrom, h) + 0.95;
    const low = { ...X(s * S.narrow, s * (S.narrow - t)), y0: 0, y1: S.headroom, z0: mouth, z1: S.rear, under: true };
    const back = rowZ(L.row + L.rows), side = { x0: L.x1, x1: L.x1 + t }, shaft = { y0: 0, y1: liftTop, shaft: true };
    guards.push({ ...low, z1: L.z0 }, { ...low, z0: L.z1 }, { x0: L.x0, x1: L.x0 + t, y0: L.door, y1: liftTop - 0.02, z0: L.z0, z1: L.z1 }, // 승강기 문 위
      { x0: -S.wide, x1: L.x1 + t, y0: S.headroom, y1, z0: mouth - t, z1: mouth, front: true }, // 앞의 벽: 벽에서 휠체어석 끝까지 한 높이
      // 뒤와 옆의 벽: 단이 높아지는 두 변을 한 높이로 두른다. 승강기는 그 모서리 안에 든다
      { x0: -S.wide, x1: L.x1, y0: liftTop, y1: tierY(L.row + L.rows) + 0.95, z0: back - t, z1: back, front: true }, { ...side, y0: liftTop, y1: tierY(L.row + L.rows) + 0.95, z0: rowZ(L.row + 1), z1: back },
      { x0: L.x0, x1: L.x1, y0: liftTop, y1, z0: L.z0 - t, z1: L.z0 }, // 승강기 옆
      { x0: L.x0 + t, x1: L.x1, ...shaft, z0: L.z0 - t, z1: L.z0 }, { x0: L.x0 + t, x1: L.x1, ...shaft, z0: L.z1, z1: L.z1 + t }, { ...side, ...shaft, z0: L.z0 - t, z1: L.z1 + t });
  }
  if (h === 'hall2') guards.push({ ...X(-S.narrow, S.narrow), y0: 0, y1: tierY(S.rows - 1, h) + 0.95, z0: S.rear, z1: S.rear + t });
  // 등받이. 앉은 사람 앞으로는 지나가고, 줄을 넘어가지는 못한다.
  const backs: Box[] = [], mine = seatsOf(h).map((s) => ({ ...s, u: s.x - S.cx }));
  for (let i = 0; i < S.rows; i++) for (const [from, to] of [[-99, -a1], [-a0, a0], [a1, 99]]) for (const rear of [false, true]) {
    const row = mine.filter((s) => s.row === i && s.u > from && s.u < to && !!s.rear === rear);
    for (const q of rear ? row.filter((s) => !s.bay) : []) backs.push({ x0: q.x - 0.3, x1: q.x + 0.3, y0: tierY(i, h), y1: tierY(i, h) + 1, z0: q.z + 0.15, z1: q.z + 0.28 }); // 휠체어는 뒤에서 들어온다
    if (row.length && !rear) backs.push({ x0: row[0].x - 0.3, x1: row.at(-1)!.x + 0.3, y0: tierY(i, h), y1: tierY(i, h) + 1, z0: row[0].z + 0.15, z1: row[0].z + 0.28 });
  }
  const at = (bay: boolean) => mine.filter((s) => s.bay === bay).map((s) => [s.x, s.y, s.z]);
  return { steps, guards, backs, solids: [...guards, ...backs], chairs: at(false), bays: at(true) };
}

/** 옆벽의 흡음 패널(가운데 z)과 그 사이의 세로 조명. 문이 있는 칸에서는 문과 비상구 표지 위로 올린다. */
export function buildHallWalls(h: HallId) {
  const panels: { side: number; z: number; y0: number; y1?: number }[] = [], lights: { side: number; z: number; y0: number; y1: number }[] = [];
  const S = hallOf(h), P = S.panel, r = data.rooms.find((q) => q.id === h)!, long = h === 'hall' ? 3.4 : 2;
  for (const side of [-1, 1]) {
    const doors = plan.doors.filter((d) => d.axis === 'x' && d.at === (side < 0 ? r.x0 : r.x1) && (d.from === h || d.to === h));
    for (let z = P.z0; z < P.z1; z += P.step) {
      const by = (at: number, w: number) => doors.find((d) => Math.abs(at - d.c) < d.w / 2 + w), pd = by(z, P.w / 2 + 0.05), l = z + P.step / 2, ld = by(l, 0.6);
      panels.push({ side, z, y0: pd ? doorY(pd) + pd.h + 0.6 : 0.5 }); if (pd && doorY(pd)) panels.push({ side, z, y0: 0.5, y1: S.headroom - 0.1 }); // 위층 문 아래의 통로
      if (l > r.z1 - 0.5) continue;
      const y0 = Math.max(1.6, floorAt(S.cx + side * (S.wide - 0.1), l, 9) + 1.4, ld ? doorY(ld) + ld.h + 0.6 : 0);
      lights.push({ side, z: l, y0, y1: y0 + long });
    }
  }
  return { panels, lights };
}

// ---- 안내 길 ----
const door = (id: string) => data.doors.find((q) => q.id === id)!;
/** 3.6 m 문은 가운데 기둥(POST) 양쪽에 두 짝씩 단다. 사람은 남쪽 짝으로 지나간다 */
export const POST = 0.1, split = (d: { w: number }) => d.w > 3.5, through = (d: { c: number; w: number }) => d.c + (split(d) ? (d.w + POST) / 4 : 0);
/** 여닫이문이 열리는 쪽. 상영관에서 나가는 쪽으로 열린다(안여닫이 금지). 1이면 x나 z가 커지는 쪽이다. */
export function swing(d: (typeof data.doors)[number]): number {
  const inner = data.rooms.find((r) => r.id === (isHall(d.to) ? d.to : d.from))!;
  return (d.axis === 'z' ? (inner.z0 + inner.z1) / 2 : (inner.x0 + inner.x1) / 2) < d.at ? 1 : -1;
}
/** 자리 앞에 서는 곳 */
export const seatStand = (s: Seat): Point => ({ x: s.x, z: s.z - 0.43, y: s.y });
/** 승강기에 타서 서는 곳 */
export const LIFT = [(L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2 - 0.05];
function climb(s: Seat, out = false): number[][] { // out: 나갈 때. 출구 쪽 자리에서는 벽을 따라 난 계단이 가깝다
  const at = seatStand(s), S = hallOf(s.hall), [a0, a1] = S.aisle, front = S.z0 - 1.5;
  if (s.rear) { // 승강기에서 내려 뒤에서 휠체어 자리로 들어간다
    const bay = L.bays.reduce((a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a));
    return [[-S.side[0], LIFT[1]], LIFT, [-S.side[0], LIFT[1]], [bay, L.z0 - 0.5], [bay, at.z], ...(s.bay ? [] : [[at.x, at.z]])];
  }
  const a = out && s.hall === 'hall' && s.x > (a1 + EDGE[0]) / 2 ? (EDGE[0] + EDGE[1] - 0.16) / 2 : S.cx + ((a0 + a1) / 2) * (s.x < S.cx ? -1 : 1);
  return s.row ? [[a, front], [a, at.z], [at.x, at.z]] : [[at.x, front], [at.x, at.z]];
}
/** 로비에서 자리까지. from은 표를 받은 곳(키오스크 앞)이다. */
export function routeToSeat(s: Seat, from: number[] = [data.kioskStand.x, data.kioskStand.z]): number[][] {
  const d = door(s.hall), S = hallOf(s.hall), front = S.z0 - 1.5, near = from[1] < 3.6;
  if (s.hall === 'hall') return [from, ...(near ? [[-13.6, 2.4]] : [[-12.6, 5.7]]), [d.c, 2.6], [d.c, -1.2], [-S.side[0], -3.5], ...(s.rear ? [] : [[-S.side[0], front]]), ...climb(s)];
  const w = S.cx - S.side[0];
  return [from, ...(near ? [[19, 2.4]] : from[0] < 4 ? [[4, 4.6]] : []), [22.4, d.c], [w, d.c], [w, front], ...climb(s)];
}
export function routeOut(s: Seat): number[][] {
  const d = door(s.hall === 'hall' ? 'after' : 'after2'), S = hallOf(s.hall), front = S.z0 - 1.5, c = through(d), end = [[21.4, c], [21.5, -1.5], [21.5, 1.6], [18.6, 4.2]];
  if (s.hall === 'hall2') return [...climb(s, true).reverse(), [S.cx - S.side[0], front], [S.cx - S.side[0], c], ...end];
  return [...climb(s, true).reverse(), ...(s.rear ? [[-S.side[0], front]] : []), [S.side[1], front], [S.side[1], c], ...end];
}

/** 퇴장 통로의 긴 의자와 그 앞의 벽 */
export const restBenches = data.benches.filter((b) => b.x0 > 20).map((b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }));

/** 로비에서 앉는 자리: 카페 의자, 소파, 긴 의자. wheel은 의자를 빼 둔 탁자 앞의 휠체어 자리다. yaw는 앉아서 보는 쪽, out은 일어서는 곳 */
export interface LobbySeat { x: number; z: number; yaw: number; out: number[]; wheel: boolean }
export const lobbySeats: LobbySeat[] = (() => {
  const Q = data.lobby, out: LobbySeat[] = [], E = -Math.PI / 2;
  Q.tables.forEach(([x, z], i) => {
    const w = Q.wheel.includes(i); out.push({ x: x - 0.74, z, yaw: E, out: w ? [x - 0.74, z] : [x - 1.34, z], wheel: w }, { x: x + 0.74, z, yaw: -E, out: [x + 1.34, z], wheel: false });
  });
  for (const [x, z, deg, w, n] of Q.sofas) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < n; i++) { const u = ((w - 0.36) / n) * (i - (n - 1) / 2), at = (d: number) => [x + u * c + d * s, z - u * s + d * c], [px, pz] = at(-0.08); out.push({ x: px, z: pz, yaw: a, out: at(-0.78), wheel: false }); }
  }
  for (const b of data.benches.filter((q) => q.x0 < 20)) for (const k of [0.27, 0.73]) { const x = b.x0 + (b.x1 - b.x0) * k; out.push({ x, z: (b.z0 + b.z1) / 2, yaw: 0, out: [x, b.z0 - 0.34], wheel: false }); }
  return out;
})();

/** 로비에 놓은 것이 바닥을 차지하는 자리: 카페, 원탁과 의자, 소파, 전시, 화분, 읽는 등 */
export function lobbyBoxes(): Box[] {
  const Q = data.lobby, C = Q.cafe, round = (r: number, h: number) => ([x, z]: number[]): Box => ({ x0: x - r, x1: x + r, y0: 0, y1: h, z0: z - r, z1: z + r });
  return [
    { x0: C.x0, x1: 23.8, y0: 0, y1: 1.1, z0: C.z0, z1: C.z1 }, ...Q.tables.map(([x, z], i) => ({ x0: x - (Q.wheel.includes(i) ? 0.38 : 1), x1: x + 1, y0: 0, y1: 0.9, z0: z - 0.38, z1: z + 0.38 })),
    ...Q.sofas.map(([x, z, a, w]): Box => { const [u, v] = a % 180 ? [0.44, w / 2] : [w / 2, 0.44]; return { x0: x - u, x1: x + u, y0: 0, y1: 0.8, z0: z - v, z1: z + v }; }),
    { x0: Q.low[0] - 0.7, x1: Q.low[0] + 0.7, y0: 0, y1: 0.4, z0: Q.low[1] - 0.32, z1: Q.low[1] + 0.32 }, { ...Q.set, y0: 0, y1: 1.9 }, ...Q.plants.map(round(0.3, 2)), ...Q.reading.map(round(0.15, 1.7)),
  ];
}

/**
 * 점자블록. 지금은 섬 전체에서 치워 두었다(plan.json의 tactile.shown). 나중에 안팎과 다리를 한꺼번에 다시 맞춘다. 30 cm 판을 0.3 m 눈금에 맞춰 틈 없이 잇고, 두 장 너비로 깐다. 가는 길은 선형, 꺾이거나 갈라지는 곳과 문, 키오스크, 카운터, 승강기 앞은 점형이다.
 * 물막이판은 문턱 속에 숨어 있으므로 정문 앞에서도 높이가 그대로다.
 */
export interface Tile { x: number; z: number; y: number; kind: 'dot' | 'x' | 'z' }
export function buildTactile(): Tile[] {
  const G = 0.3, out = new Map<string, Tile>(), put = (i: number, j: number, kind: Tile['kind']) => {
    const k = `${i},${j}`, z = (j + 0.5) * G, x = (i + 0.5) * G; // i, j는 판의 왼쪽과 북쪽 변의 눈금
    if (z > 13.8 && z < 14.2) return; // 문턱의 쇠판
    if (kind === 'dot' || !out.has(k)) out.set(k, { x, z, y: 0.005, kind });
  };
  const n = (v: number) => Math.round(v / G);
  for (const [x0, x1, z0, z1] of data.tactile.dots) for (let i = n(x0); i < n(x1); i++) for (let j = n(z0); j < n(z1); j++) put(i, j, 'dot');
  for (const l of data.tactile.lines) {
    for (const [x, z] of l) for (const i of [-1, 0]) for (const j of [-1, 0]) put(n(x) + i, n(z) + j, 'dot');
    for (let k = 0; k + 1 < l.length; k++) {
      const [[ax, az], [bx, bz]] = [l[k], l[k + 1]].map((p) => p.map(n));
      if (az === bz) for (let i = Math.min(ax, bx); i < Math.max(ax, bx); i++) for (const j of [-1, 0]) put(i, az + j, 'x');
      else for (let j = Math.min(az, bz); j < Math.max(az, bz); j++) for (const i of [-1, 0]) put(ax + i, j, 'z');
    }
  }
  return [...out.values()];
}

export function buildKiosks(): Box[] {
  const { w, d } = plan.kiosk;
  return plan.kiosks.map((k) => ({ x0: k.x - w / 2, x1: k.x + w / 2, y0: 0, y1: 1.4, z0: k.z - d / 2, z1: k.z + d / 2 }));
}

/** 건물 안에서 사람이 지나갈 수 없는 것 전부. 보이는 벽과 같은 상자를 쓴다. */
export function buildColliders(): Box[] {
  return [
    ...buildWalls().filter((b) => b.y0 < 6), ...HALLS.flatMap((h) => buildSeating(h).solids), ...buildKiosks(),
    ...lobbyBoxes(),
    { x0: plan.projector.x - plan.projector.half, x1: plan.projector.x + plan.projector.half, y0: 0, y1: 1.8, z0: plan.projector.z - plan.projector.half, z1: plan.projector.z + plan.projector.half },
    ...plan.benches.map((b) => ({ ...b, y0: 0, y1: 0.45 })), { ...R.bench, y0: R.top, y1: R.top + 0.86 }, ...ramp.walls,
    ...plan.doors.filter(split).map((d) => ({ x0: d.at - 0.2, x1: d.at + 0.2, y0: 0, y1: d.h, z0: d.c - POST / 2, z1: d.c + POST / 2 })), // 넓은 문의 가운데 기둥
  ];
}

export function roomAt(p: Point): RoomId {
  const r = plan.rooms.find((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1);
  return (r?.id as RoomId) ?? 'outside';
}

/** 걷는 사람은 0.3 m 턱까지 오른다. 휠체어는 2 cm 턱과 1/12 비탈까지만 간다(한 걸음 0.15 m에 3.5 cm). */
export const LIP = { walk: 0.3, wheel: 0.035 };
export const gait = { lip: LIP.walk };

/** 벽에 부딪히면 벽을 따라 미끄러지며 움직인다. 한 걸음에 오르내릴 수 있는 턱은 lip까지다. inside는 걸을 수 있는 땅으로 되돌리는 함수다. */
export function moveWithWalls(p: Point, dx: number, dz: number, colliders: Box[], inside?: (p: Point) => Point, r = plan.body, lip = gait.lip): Point {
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
    if (inside) ({ x, z } = inside({ x, z, y }));
    if (Math.abs(floorAt(x, z, y) - y) > lip) { x = ox0; z = oz0; }
    y = floorAt(x, z, y);
  }
  return { x, z, y };
}
