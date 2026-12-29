import test from 'node:test';
import assert from 'node:assert/strict';
import { buildColliders, buildSeating, buildWalls, moveWithWalls, plan, roomAt, type Point } from '../src/plan.ts';

import { buildings, inPolygon, keepOnIsland, onTrack, outdoorWalls, outline, paths, platform, stopAt, track } from '../src/ground.ts';
import { sunAt } from '../src/sky.ts';

const solids = [...buildColliders(), ...outdoorWalls];

function walk(from: Point, to: Point): Point {
  let p = { ...from };
  for (let i = 0; i < 4000; i++) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    const s = Math.min(0.05, d) / d;
    p = moveWithWalls(p, dx * s, dz * s, solids);
  }
  return p;
}
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z) < 0.05;

for (const d of plan.doors) {
  test(`${d.name}: 양쪽에서 지나간다`, () => {
    const at = (s: number): Point => (d.axis === 'z' ? { x: d.c, z: d.at + s } : { x: d.at + s, z: d.c });
    const a = at(-1.5), b = at(1.5);
    assert.deepEqual(new Set([roomAt(a), roomAt(b)]), new Set([d.from, d.to]), '도면에 적힌 두 방을 잇지 않는다');
    assert.ok(near(walk(a, b), b), '한쪽에서 막힌다');
    assert.ok(near(walk(b, a), a), '반대쪽에서 막힌다');
  });
}

for (const [name, pts] of Object.entries(plan.routes)) {
  test(`안내 길 ${name}: 양방향으로 막히지 않는다`, () => {
    const go = (list: number[][]) => {
      let p = { x: list[0][0], z: list[0][1] };
      for (const [x, z] of list.slice(1)) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `(${x}, ${z}) 앞에서 막힌다`); }
    };
    go(pts); go([...pts].reverse());
  });
}

test('문이 아닌 벽은 지나갈 수 없다', () => {
  for (const [a, b] of [
    [{ x: 10, z: 16 }, { x: 10, z: 10 }], [{ x: 21.5, z: -20 }, { x: 26, z: -20 }],
    [{ x: 10, z: 5 }, { x: 22, z: 5 }], [{ x: 0, z: -40 }, { x: 0, z: -45 }],
  ]) assert.ok(!near(walk(a, b), b), `(${a.x}, ${a.z})에서 벽을 뚫는다`);
});

test('벽끼리 겹치지 않고, 객석이 입구 통로를 막지 않는다', () => {
  const lines = new Map<string, number>();
  for (const w of buildWalls()) {
    const k = [w.x0, w.x1, w.z0, w.z1, w.y0].join();
    assert.ok(!lines.has(k), '같은 자리에 벽이 두 장 있다');
    lines.set(k, 1);
  }
  for (const s of buildSeating().steps)
    if (s.x0 < plan.seating.passage && s.x1 > -plan.seating.passage) assert.ok(s.y0 >= 2.8, '통로 천장이 낮다');
});

test('좌석이 벽, 통로, 다른 좌석과 겹치지 않는다', () => {
  const { chairs } = buildSeating();
  assert.ok(chairs.length > 600);
  const seen = new Set<string>();
  for (const [x, y, z] of chairs) {
    assert.ok(Math.abs(x) < 18.6 && (Math.abs(x) > plan.seating.passage || y === 0), `(${x}, ${z}) 자리가 벗어난다`);
    const k = `${x.toFixed(2)},${z.toFixed(2)}`;
    assert.ok(!seen.has(k)); seen.add(k);
  }
});

test('안내 길의 끝과 다음 시작이 이어진다', () => {
  const r = plan.routes;
  assert.deepEqual(r.toKiosk.at(-1), r.toSeat[0]);
  assert.deepEqual(r.toSeat.at(-1), r.toOutside[0]);
  assert.deepEqual(r.toSeat.at(-1), [plan.seat.x, plan.seat.front]);
});

test('정류장에서 내려 키오스크까지 걸어간다', () => {
  let p: Point = { x: platform.x + 2.3, z: platform.z + 0.4 };
  for (const [x, z] of plan.routes.toKiosk.slice(1)) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `(${x}, ${z}) 앞에서 막힌다`); }
  const s = onTrack(stopAt);
  assert.ok(Math.abs(Math.hypot(platform.x - s.x, platform.z - s.z) - 3.2) < 0.05, '승강장이 선로에 붙어 있지 않다');
});

test('건물과 그 앞자리가 섬 안에 있고, 서로 겹치지 않고, 선로를 막지 않는다', () => {
  for (const b of buildings) {
    const [x, z] = b.at, [w, d] = b.half;
    for (const [px, pz] of [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d], b.front]) assert.ok(inPolygon(px, pz, outline), `${b.name}이 섬 밖에 있다`);
    const f = { x: b.front[0], z: b.front[1] };
    assert.ok(near(moveWithWalls(f, 0, 0, solids), f), `${b.name} 앞자리가 벽 속이다`);
    for (const o of buildings) if (o !== b) assert.ok(Math.abs(x - o.at[0]) > w + o.half[0] || Math.abs(z - o.at[1]) > d + o.half[1], `${b.name}과 ${o.name}이 겹친다`);
    for (const [tx, tz] of track) assert.ok(Math.abs(tx - x) > w + 2 || Math.abs(tz - z) > d + 2, `${b.name}이 선로를 막는다`);
  }
});

test('모든 건물 앞까지 길을 따라 걸어갈 수 있다', () => {
  for (const [line] of paths) {
    let p: Point = { x: line[0][0], z: line[0][1] };
    for (const [x, z] of line.slice(1)) {
      const q = walk(p, { x, z });
      const front = buildings.some((b) => Math.hypot(q.x - b.front[0], q.z - b.front[1]) < 24);
      assert.ok(near(q, { x, z }) || front, `(${x}, ${z}) 앞에서 막힌다`);
      p = q;
    }
  }
});

test('물가에서 섬 밖으로 나가지 않는다', () => {
  for (const [x, z] of outline) for (const k of [0.9, 1, 1.2]) {
    const p = keepOnIsland({ x: x * k, z: z * k });
    assert.ok(inPolygon(p.x, p.z, outline), `(${x}, ${z}) 근처에서 물에 빠진다`);
  }
});

test('마산의 해: 동지 무렵 정오의 높이와 밤', () => {
  const noon = sunAt('now', new Date('2026-12-22T03:24:00Z')), night = sunAt('now', new Date('2026-12-22T15:00:00Z'));
  assert.ok(Math.abs(noon.alt - 31.4) < 0.5 && Math.abs(noon.az - 180) < 3, JSON.stringify(noon));
  assert.ok(night.alt < -60);
});
