import data from './plan.json' with { type: 'json' };

export const plan = data;

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export type RoomId = 'lobby' | 'hall' | 'after' | 'outside';
export interface Point { x: number; z: number }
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

/** 객석. 입구 통로 위로 천장 높이가 나오는 줄부터는 통로를 덮는다. chairs는 [x, y, z]이고 모두 스크린을 본다. */
export function buildSeating(): { steps: Box[]; solids: Box[]; chairs: number[][] } {
  const { passage, headroom, back, front, mine, pitch } = plan.seating;
  const steps: Box[] = [], chairs: number[][] = [];
  const zEnd = back.z0 + back.rows * back.depth;
  const row = (y: number, z: number, from: number, to: number) => {
    const n = Math.floor((to - from) / pitch), pad = (to - from - n * pitch) / 2;
    for (let i = 0; i < n; i++) chairs.push([from + pad + (i + 0.5) * pitch, y, z]);
  };
  for (let i = 0; i < back.rows; i++) {
    const z0 = back.z0 + i * back.depth, z1 = z0 + back.depth, y1 = (i + 1) * back.rise;
    steps.push({ x0: -back.x, x1: -passage, y0: 0, y1, z0, z1 });
    steps.push({ x0: passage, x1: back.x, y0: 0, y1, z0, z1 });
    const z = z0 + 0.78;
    // 양쪽 벽과 가운데 통로 옆은 걸어 오르는 계단으로 비운다.
    row(y1, z, -back.x + 1.2, -passage - 1.2); row(y1, z, passage + 1.2, back.x - 1.2);
    if (y1 > headroom + 0.3) steps.push({ x0: -passage, x1: passage, y0: headroom, y1, z0, z1 });
  }
  const deep = (front.z1 - front.z0) / front.rows;
  for (let i = 0; i < front.rows; i++) { row(0, front.z0 + (i + 0.62) * deep, -front.x, -0.7); row(0, front.z0 + (i + 0.62) * deep, 0.7, front.x); }
  row(0, (mine.z0 + mine.z1) / 2, -mine.x, mine.x);
  const solids: Box[] = [
    { x0: -back.x - 0.2, x1: -passage, y0: 0, y1: 3, z0: back.z0, z1: zEnd },
    { x0: passage, x1: back.x + 0.2, y0: 0, y1: 3, z0: back.z0, z1: zEnd },
    { x0: -front.x, x1: front.x, y0: 0, y1: 1, z0: front.z0, z1: front.z1 },
    { x0: -mine.x, x1: mine.x, y0: 0, y1: 1, z0: mine.z0, z1: mine.z1 },
  ];
  return { steps, solids, chairs };
}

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

/** 벽에 부딪히면 벽을 따라 미끄러지며 움직인다. inside는 걸을 수 있는 땅으로 되돌리는 함수다. */
export function moveWithWalls(p: Point, dx: number, dz: number, colliders: Box[], inside?: (p: Point) => Point, r = plan.body): Point {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
  let { x, z } = p;
  for (let i = 0; i < n; i++) {
    x += dx / n; z += dz / n;
    for (const b of colliders) {
      const cx = Math.max(b.x0, Math.min(x, b.x1)), cz = Math.max(b.z0, Math.min(z, b.z1));
      const ox = x - cx, oz = z - cz, d = Math.hypot(ox, oz);
      if (d >= r) continue;
      if (d > 1e-6) { x = cx + (ox / d) * r; z = cz + (oz / d) * r; continue; }
      const outs = [[b.x0 - r - x, 0], [b.x1 + r - x, 0], [0, b.z0 - r - z], [0, b.z1 + r - z]];
      const best = outs.reduce((m, o) => (Math.abs(o[0] + o[1]) < Math.abs(m[0] + m[1]) ? o : m));
      x += best[0]; z += best[1];
    }
    if (inside) ({ x, z } = inside({ x, z }));
  }
  return { x, z };
}
