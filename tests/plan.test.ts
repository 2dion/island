import test from 'node:test';
import assert from 'node:assert/strict';
import { buildColliders, buildSeating, buildWalls, moveWithWalls, plan, roomAt, type Point } from '../src/plan.ts';

const solids = buildColliders();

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
    const k = [w.x0, w.x1, w.z0, w.z1].join();
    assert.ok(!lines.has(k), '같은 자리에 벽이 두 장 있다');
    lines.set(k, 1);
  }
  for (const s of buildSeating().steps)
    if (s.x0 < plan.seating.passage && s.x1 > -plan.seating.passage) assert.ok(s.y0 >= 2.8, '통로 천장이 낮다');
});

test('안내 길의 끝과 다음 시작이 이어진다', () => {
  const r = plan.routes;
  assert.deepEqual(r.toKiosk.at(-1), r.toSeat[0]);
  assert.deepEqual(r.toSeat.at(-1), r.toOutside[0]);
  assert.deepEqual(r.toSeat.at(-1), [plan.seat.x, plan.seat.z]);
});
