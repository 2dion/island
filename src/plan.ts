import data from './plan.json' with { type: 'json' };

export const plan = data;

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
export type RoomId = 'lobby' | 'hall' | 'after' | 'outside';
export interface Point { x: number; z: number }

/** 방의 가장자리를 모아 벽을 만든다. 두 방이 맞닿은 곳의 벽은 하나라서 안과 밖이 어긋날 수 없다. */
export function buildWalls(): Box[] {
  const lines = new Map<string, { axis: 'x' | 'z'; at: number; spans: { a: number; b: number; h: number }[] }>();
  const add = (axis: 'x' | 'z', at: number, a: number, b: number, h: number) => {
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
    const doors = plan.doors.filter((d) => d.axis === axis && d.at === at);
    const cuts = new Set<number>();
    for (const s of spans) { cuts.add(s.a); cuts.add(s.b); }
    for (const d of doors) { cuts.add(d.c - d.w / 2); cuts.add(d.c + d.w / 2); }
    const xs = [...cuts].sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], mid = (a + b) / 2;
      const h = Math.max(0, ...spans.filter((s) => s.a < mid && mid < s.b).map((s) => s.h));
      if (!h) continue;
      const door = doors.find((d) => Math.abs(mid - d.c) < d.w / 2);
      // 문 옆이 아닌 끝은 벽 두께의 절반만큼 늘려 모서리를 채운다.
      const isJamb = (v: number) => doors.some((d) => Math.abs(Math.abs(v - d.c) - d.w / 2) < 1e-6);
      const a2 = a - (isJamb(a) ? 0 : t), b2 = b + (isJamb(b) ? 0 : t);
      const y0 = door ? door.h : 0;
      out.push(axis === 'z'
        ? { x0: a2, x1: b2, y0, y1: h, z0: at - t, z1: at + t }
        : { x0: at - t, x1: at + t, y0, y1: h, z0: a2, z1: b2 });
    }
  }
  return out;
}

/** 객석. 입구 통로 위로 천장 높이가 나오는 줄부터는 통로를 덮는다. */
export function buildSeating(): { steps: Box[]; solids: Box[] } {
  const { passage, headroom, back, front } = plan.seating;
  const steps: Box[] = [];
  const zEnd = back.z0 + back.rows * back.depth;
  for (let i = 0; i < back.rows; i++) {
    const z0 = back.z0 + i * back.depth, z1 = z0 + back.depth, y1 = (i + 1) * back.rise;
    steps.push({ x0: -back.x, x1: -passage, y0: 0, y1, z0, z1 });
    steps.push({ x0: passage, x1: back.x, y0: 0, y1, z0, z1 });
    if (y1 > headroom + 0.3) steps.push({ x0: -passage, x1: passage, y0: headroom, y1, z0, z1 });
  }
  const solids: Box[] = [
    { x0: -back.x, x1: -passage, y0: 0, y1: 3, z0: back.z0, z1: zEnd },
    { x0: passage, x1: back.x, y0: 0, y1: 3, z0: back.z0, z1: zEnd },
    { x0: -front.x, x1: front.x, y0: 0, y1: 1, z0: front.z0, z1: front.z1 },
  ];
  return { steps, solids };
}

export function buildKiosks(): Box[] {
  const { w, d, h } = plan.kiosk;
  return plan.kiosks.map((k) => ({ x0: k.x - w / 2, x1: k.x + w / 2, y0: 0, y1: h, z0: k.z - d / 2, z1: k.z + d / 2 }));
}

/** 사람이 지나갈 수 없는 것 전부. 보이는 벽과 같은 상자를 쓴다. */
export function buildColliders(): Box[] {
  return [...buildWalls().filter((b) => b.y0 < 2), ...buildSeating().solids, ...buildKiosks()];
}

export function roomAt(p: Point): RoomId {
  const r = plan.rooms.find((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1);
  return (r?.id as RoomId) ?? 'outside';
}

/** 벽에 부딪히면 벽을 따라 미끄러지며 움직인다. */
export function moveWithWalls(p: Point, dx: number, dz: number, colliders: Box[], r = plan.body): Point {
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
    const g = plan.ground;
    x = Math.max(g.x0 + 1, Math.min(g.x1 - 1, x));
    z = Math.max(g.z0 + 1, Math.min(g.z1 - 1, z));
  }
  return { x, z };
}
