import test from 'node:test';
import assert from 'node:assert/strict';
import { buildColliders, buildHallWalls, buildWalls, buildWindows, drawSeat, floorAt, moveWithWalls, plan, roomAt, routeOut, routeToSeat, rowZ, seatName, seats, seatStand, type Point } from '../src/plan.ts';

import { buildings, inPolygon, keepOnIsland, onTrack, outdoorWalls, outline, paths, platform, stopAt, track } from '../src/ground.ts';
import { sunAt } from '../src/sky.ts';

const solids = [...buildColliders(), ...outdoorWalls];

function walk(from: Point, to: Point): Point {
  let p: Point = { ...from };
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

test('벽끼리 겹치지 않는다', () => {
  const lines = new Map<string, number>();
  for (const w of buildWalls()) {
    const k = [w.x0, w.x1, w.z0, w.z1, w.y0].join();
    assert.ok(!lines.has(k), '같은 자리에 벽이 두 장 있다');
    lines.set(k, 1);
  }
});

test('문과 창 앞에 조명, 패널, 처마가 겹치지 않는다', () => {
  const { panels, lights } = buildHallWalls(), out = plan.doors.find((d) => d.id === 'after')!;
  const clear = (z0: number, z1: number, y0: number, what: string) => assert.ok(z1 < out.c - out.w / 2 - 0.1 || z0 > out.c + out.w / 2 + 0.1 || y0 > out.h + 0.2, `${what}이 상영관 출구에 걸린다`);
  for (const p of panels) if (p.side > 0) clear(p.z - 1.25, p.z + 1.25, p.y0, '패널');
  for (const l of lights) if (l.side > 0) clear(l.z - 0.03, l.z + 0.03, l.y0, '조명');
  for (const c of plan.canopies) for (const w of buildWindows()) if (w.z0 === w.z1)
    assert.ok(w.x1 < c.x0 - 0.3 || w.x0 > c.x1 + 0.3 || w.y1 < c.y0 || w.y0 > c.y1, `처마가 창(${w.x0})을 가로지른다`);
  for (const w of buildWindows()) for (const d of plan.doors) if (w.z0 === w.z1 && d.axis === 'z' && d.at === w.z0) assert.ok(w.x1 < d.c - d.w / 2 || w.x0 > d.c + d.w / 2, '창과 문이 겹친다');
});

test('좌석: 겹치지 않고, 앞사람 머리 위로 스크린이 보이고, 첫 줄이 너무 가깝지 않다', () => {
  assert.ok(seats.length > 800 && seats.filter((s) => s.bay).length >= seats.length * 0.008);
  assert.equal(new Set(seats.map(seatName)).size, seats.length, '자리 이름이 겹친다');
  const eye = plan.seating.eye, far = (r: number) => rowZ(r) + 0.78 - plan.screen.z, { depth, rise } = plan.seating;
  assert.ok(far(0) >= plan.screen.w / 2, '첫 줄이 스크린 폭의 절반보다 가깝다');
  for (let r = 1; r < plan.seating.rows; r++) {
    const e = r * rise + eye, clear = plan.screen.y + (e - plan.screen.y) * (far(r - 1) / far(r)) - (e - rise);
    assert.ok(clear > 0.15, `${r}줄에서 앞사람 머리에 가린다(${clear.toFixed(2)} m)`);
    const row = seats.filter((s) => s.row === r);
    for (let i = 1; i < row.length; i++) assert.ok(row[i].x - row[i - 1].x > 0.6, '옆자리와 겹친다');
    for (const s of row) assert.ok(Math.abs(Math.abs(s.x) - (plan.seating.aisle[0] + plan.seating.aisle[1]) / 2) > 0.85, '계단 위에 좌석이 있다');
  }
  assert.ok(depth >= 1.2);
});

test('어느 자리든 걸어가 앉고, 여운 길로 걸어 나온다', () => {
  for (const s of seats) {
    if (!s.bay && (s.n + s.row) % 5) continue; // 다섯에 하나꼴로 걸어 본다
    const to = routeToSeat(s), out = routeOut(s), at = seatStand(s);
    let p: Point = { x: to[0][0], z: to[0][1], y: 0 };
    for (const [x, z] of to.slice(1)) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `${seatName(s)}: (${x}, ${z}) 앞에서 막힌다`); }
    assert.ok(near(p, at) && Math.abs(p.y! - s.y) < 1e-6, `${seatName(s)}: 높이가 다르다 ${p.y}`);
    for (const [x, z] of out) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `${seatName(s)}에서 나올 때 (${x}, ${z}) 앞에서 막힌다`); }
    assert.equal(roomAt(p), 'outside');
  }
});

test('객석의 옆면으로 떨어지거나 줄을 넘어가지 않는다', () => {
  const s = seats.find((q) => q.row === 5 && q.n === 1)!, at = seatStand(s);
  assert.equal(walk(at, { x: -17.2, z: at.z }).y, s.y);
  assert.equal(walk(at, { x: at.x, z: at.z + 3 }).y, s.y);
  assert.equal(floorAt(-17.2, -8, 0), 0); assert.ok(floorAt(-17.2, -8, 6) > 6);
});

test('무작위 자리: 맨 앞 두 줄은 빼고 고르고, 휠체어 눈높이에서는 휠체어 자리를 준다', () => {
  const got = new Set<string>();
  for (let i = 0; i < 400; i++) { const s = drawSeat(false); assert.ok(!s.bay && s.row > 1); got.add(seatName(s)); }
  assert.ok(got.size > 200);
  for (let i = 0; i < 50; i++) assert.ok(drawSeat(true).bay);
});

test('안내 길의 끝과 다음 시작이 이어진다', () => {
  assert.deepEqual(plan.routes.toKiosk.at(-1), routeToSeat(seats[100])[0]);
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
