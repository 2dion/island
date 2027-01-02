import { CUE, flightAt } from '../src/flight.ts';
import { gaps, tactile } from '../src/tactile.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dB, floorOf, scene, type Place } from '../src/place.ts';
import { EDGE, buildColliders, split, POST, through, buildSeating, doorY, buildHallWalls, buildTactile, buildWalls, buildWindows, drawSeat, floorAt, gait, LIP, hallOf, HALLS, isHall, lift, liftTop, lobbyBoxes, lobbySeats, callers, moveWithWalls, refugeOut, onLift, plan, ramp, restBenches, roomAt, routeOut, routeToSeat, rowZ, seatName, seats, seatsOf, seatStand, shutGates, swing, type Point } from '../src/plan.ts';

import { deckAt, PASS, passes, quay, rails, rings, SHORE, SLOPE, strips } from '../src/bridge.ts';
import { beside, buildings, CARS, crossing, crossings, down, groundAt, haltCrossings, halts, inPolygon, inset, inSight, junctions, keepOnIsland, keepOutside, kerbs, landing, LANES, loop, medianAt, nearest, outdoorWalls, outline, paths, pick, platform, RAIL, restPads, rests, restSpot, road, ROAD, roadY, SIT, shuttleStops, slabs, spot, square, toTrack, tracks, up, LANE, lanes, legLength, legs, onLane, padY, roadStops, shuttleAt } from '../src/ground.ts';
import { AWAY, CELL, markers, signWalls, SIZES, thick } from '../src/markers.ts';
import { BACK, doorSpot, besideStop, platformNear } from '../src/trip.ts';
import { findWay, tryWalk } from '../src/way.ts';
import site from '../src/site.json' with { type: 'json' };
import dotseom from '../src/dotseom.json' with { type: 'json' };
import { sunAt } from '../src/sky.ts';

const solids = [...buildColliders(), ...outdoorWalls, ...signWalls];

function walk(from: Point, to: Point): Point {
  let p: Point = { ...from };
  const close = solids.filter((b) => b.x0 < Math.max(from.x, to.x) + 4 && b.x1 > Math.min(from.x, to.x) - 4 && b.z0 < Math.max(from.z, to.z) + 4 && b.z1 > Math.min(from.z, to.z) - 4);
  for (let i = 0; i < 4000; i++) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    const s = Math.min(0.05, d) / d;
    p = moveWithWalls(p, dx * s, dz * s, close);
  }
  return p;
}
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z) < 0.05;

for (const d of plan.doors) {
  test(`${d.name}: 양쪽에서 지나간다`, () => {
    const at = (s: number): Point => (d.axis === 'z' ? { x: d.c, z: d.at + s, y: doorY(d) } : { x: d.at + s, z: through(d), y: doorY(d) });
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
    [{ x: 22, z: 5 }, { x: 27, z: 5 }], [{ x: 0, z: -40 }, { x: 0, z: -45 }],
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

test('문과 창 앞에 조명, 패널, 처마, 벤치가 겹치지 않는다', () => {
  for (const h of HALLS) {
    const { panels, lights } = buildHallWalls(h), r = plan.rooms.find((q) => q.id === h)!, w = hallOf(h).panel.w / 2;
    for (const d of plan.doors) if (d.axis === 'x' && (d.from === h || d.to === h)) {
      const side = d.at === r.x0 ? -1 : 1;
      const clear = (z0: number, z1: number, y0: number, what: string, y1 = 99) => assert.ok(y1 < doorY(d) || z1 < d.c - d.w / 2 - 0.02 || z0 > d.c + d.w / 2 + 0.02 || y0 > doorY(d) + d.h + 0.4, `${what}이 ${d.name}에 걸린다`);
      for (const p of panels) if (p.side === side) clear(p.z - w, p.z + w, p.y0, '패널', p.y1);
      for (const l of lights) if (l.side === side) clear(l.z - 0.03, l.z + 0.03, l.y0, '조명');
    }
  }
  for (const c of plan.canopies) for (const w of buildWindows()) if (w.z0 === w.z1)
    assert.ok(w.x1 < c.x0 - 0.3 || w.x0 > c.x1 + 0.3 || w.y1 < c.y0 || w.y0 > c.y1 || c.z0 < 0, `처마가 창(${w.x0})을 가로지른다`);
  for (const w of buildWindows()) for (const d of plan.doors) if (w.z0 === w.z1 && d.axis === 'z' && d.at === w.z0) assert.ok(w.x1 < d.c - d.w / 2 || w.x0 > d.c + d.w / 2, '창과 문이 겹친다');
  const boxes = [...plan.benches, ...lobbyBoxes(), ...plan.kiosks.map((k) => ({ x0: k.x - 0.22, x1: k.x + 0.22, z0: k.z - 0.23, z1: k.z + 0.23 }))];
  for (const d of plan.doors) for (const b of boxes) {
    const [x, z] = d.axis === 'z' ? [d.c, d.at] : [d.at, d.c], u = d.axis === 'z' ? [b.x0 - x, b.x1 - x] : [b.z0 - z, b.z1 - z], v = d.axis === 'z' ? [b.z0 - z, b.z1 - z] : [b.x0 - x, b.x1 - x];
    assert.ok(u[1] < -d.w / 2 || u[0] > d.w / 2 || v[1] < -1.1 || v[0] > 1.1, `${d.name} 앞에 가구가 있다`);
  }
});

test('좌석: 겹치지 않고, 앞사람 머리 위로 스크린이 보이고, 첫 줄이 너무 가깝지 않다', () => {
  assert.ok(seatsOf('hall').length > 800); assert.ok(seatsOf('hall2').length >= 60 && seatsOf('hall2').length <= 80);
  for (const h of HALLS) {
    const S = hallOf(h), list = seatsOf(h), scr = S.screen, far = (r: number) => rowZ(r, h) + 0.78 - scr.z;
    assert.ok(list.filter((s) => s.bay).length >= list.length * 0.01, '휠체어석이 백에 하나보다 적다');
    assert.equal(new Set(list.map(seatName)).size, list.length, '자리 이름이 겹친다');
    assert.ok(far(0) >= scr.w / 2, '첫 줄이 스크린 폭의 절반보다 가깝다'); assert.ok(S.depth >= 1.2);
    for (let r = 1; r < S.rows; r++) {
      const e = r * S.rise + S.eye, clear = scr.y + (e - scr.y) * (far(r - 1) / far(r)) - (e - S.rise);
      assert.ok(clear > 0.15, `${h} ${r}줄에서 앞사람 머리에 가린다(${clear.toFixed(2)} m)`);
      const row = list.filter((s) => s.row === r).sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i++) assert.ok(row[i].x - row[i - 1].x > 0.6, '옆자리와 겹친다');
      for (const s of row) assert.ok(Math.abs(Math.abs(s.x - S.cx) - (S.aisle[0] + S.aisle[1]) / 2) > 0.85, '계단 위에 좌석이 있다');
    }
  }
});

test('출구: 관람실마다 둘 이상이고, 너비의 합이 바닥 100 m²에 0.6 m를 넘는다', () => { // 건축물의 피난·방화구조 등의 기준에 관한 규칙 제10조
  for (const h of HALLS) {
    const r = plan.rooms.find((q) => q.id === h)!, area = (r.x1 - r.x0 - 0.4) * (r.z1 - r.z0 - 0.4), outs = plan.doors.filter((d) => (d.from === h || d.to === h) && d.id !== 'refuge'); // 대피 공간의 문은 출구에 넣지 않는다
    assert.ok(outs.length >= 2 && outs.every((d) => d.w >= 1.5));
    assert.ok(outs.reduce((s, d) => s + d.w - (split(d) ? POST : 0), 0) >= (area / 100) * 0.6, `${h}의 출구가 좁다`);
  }
});

/** 승강기에 오르면 사람 대신 바닥을 움직여 준다. */
function go(p: Point, list: number[][], what: string): Point {
  for (const [x, z] of list) {
    p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `${what}: (${x}, ${z}) 앞에서 막힌다 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
    if (roomAt(p) === 'hall' && onLift(p)) { lift.y = lift.y ? 0 : liftTop; p = { ...p, y: lift.y }; }
  }
  return p;
}
test('키오스크에서 어느 자리든 걸어가 앉고, 퇴장 통로로 걸어 나온다', () => {
  for (const s of seats) {
    if (!s.bay && s.hall === 'hall' && (s.n + s.row) % 7) continue; // 큰 상영관은 일곱에 하나꼴로 걸어 본다
    for (const from of [plan.kioskStand]) {
      lift.y = 0;
      const p = go({ ...from, y: 0 }, routeToSeat(s, [from.x, from.z]).slice(1), seatName(s));
      assert.ok(near(p, seatStand(s)) && Math.abs(p.y! - s.y) < 1e-6, `${seatName(s)}: 높이가 다르다 ${p.y}`);
      const q = go(p, routeOut(s), `${seatName(s)}에서 나올 때`);
      assert.equal(roomAt(q), 'lobby'); assert.equal(lift.y, 0);
    }
  }
});

test('객석의 옆면으로 떨어지거나 줄을 넘어가지 않는다', () => {
  const s = seats.find((q) => q.hall === 'hall' && q.row === 5 && q.n === 1)!, at = seatStand(s);
  assert.equal(walk(at, { x: -17.2, z: at.z }).y, s.y);
  assert.equal(walk(at, { x: at.x, z: at.z + 3 }).y, s.y);
  assert.equal(floorAt(-17.2, -8, 0), 0); assert.ok(floorAt(-17.2, -8, 6) > 6);
  lift.y = 0;
  const r = seats.find((q) => q.rear && q.bay)!; assert.equal(walk(seatStand(r), { x: -14.9, z: -20 }).y, r.y, '승강기가 내려가 있을 때 떨어진다');
  // 문이 잠기면 위에서는 낭떠러지 앞에, 아래에서는 올라간 바닥 밑에 갈 수 없다.
  const mid = (plan.lift.z0 + plan.lift.z1) / 2, edge = moveWithWalls({ x: -17.2, z: mid, y: liftTop }, 3, 0, shutGates()); assert.ok(edge.x < plan.lift.x0 - 0.3 + 1e-6, '위층 문이 막지 않는다');
  lift.y = liftTop; const under = moveWithWalls({ x: -17.2, z: mid, y: 0 }, 3, 0, shutGates()); assert.ok(under.x < plan.lift.x0 - 0.3, '아래층 문이 막지 않는다');
  lift.y = 0; assert.ok(moveWithWalls({ x: -17.2, z: mid, y: 0 }, 2.2, 0, shutGates()).x > plan.lift.x0, '승강기가 와 있는데 문이 막는다');
  // 움직이는 동안에는 칸의 문이 바닥과 함께 올라가, 어느 높이에서 어느 쪽으로 걸어도 떨어지지 않는다.
  lift.going = true;
  for (let y = 0; y <= liftTop; y += 0.1) for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
    lift.y = y; const p = moveWithWalls({ x: -14.9, z: mid, y }, dx, dz, shutGates());
    assert.ok(onLift(p), `${y.toFixed(1)} m에서 승강기 밖으로 나간다 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
  }
  lift.y = 0; assert.ok(moveWithWalls({ x: -17.2, z: mid, y: 0 }, 3, 0, shutGates()).x < plan.lift.x0, '문이 닫히는 중에 올라탄다'); lift.going = false;
});

test('뒤쪽 휠체어석: 승강기에서 내려 돌 수 있고, 대피 공간까지 0.9 m 넘게 트였고, 가장자리마다 벽이 있다', () => {
  const l = plan.lift, S = hallOf('hall'), deck = seats.filter((q) => q.rear), { guards } = buildSeating('hall'), end = rowZ(l.row + l.rows) - 0.12;
  const behind = Math.max(...deck.map((q) => q.z + (q.bay ? 0.43 : 0.28))); assert.ok(end - behind >= 1.5 && l.x0 + S.wide >= 1.5, '승강기 앞에서 휠체어가 돌 수 없다');
  assert.ok(Math.min(...deck.map((q) => q.x - (q.bay ? 0.47 : 0.3))) + S.wide >= 0.9, '대피 공간으로 가는 길이 좁다');
  // 위에서 떨어질 수 있는 가장자리를 촘촘히 걸어 본다
  lift.y = 0;
  for (let x = -18.4; x < -15.9; x += 0.5) for (const z of [-15.1, -14.1, -12.6]) for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
    if (deck.some((q) => Math.abs(q.x - x) < 0.6 && Math.abs(q.z + 0.2 - z) < 0.55)) continue;
    const p = walk({ x, z, y: liftTop }, { x: x + dx, z: z + dz }); assert.ok(p.y! >= liftTop - 0.51, `(${x}, ${z})에서 떨어진다 ${p.y}`);
  }
  assert.ok(guards.filter((g) => g.front).length === 2);
});

test('무작위 자리: 맨 앞줄은 빼고 고르고, 휠체어 눈높이에서는 휠체어 자리를 준다', () => {
  for (const h of HALLS) {
    const got = new Set<string>();
    for (let i = 0; i < 400; i++) { const s = drawSeat(h, false); assert.ok(s.hall === h && !s.bay && !s.rear && s.row > 0); got.add(seatName(s)); }
    assert.ok(got.size > (h === 'hall' ? 200 : 50));
    for (let i = 0; i < 50; i++) assert.ok(drawSeat(h, true).bay);
  }
});

test('키오스크가 오늘의 상영 바로 아래에 있고, 올라와도 화면을 가리지 않는다', () => {
  const b = plan.boards.schedule;
  for (const k of plan.kiosks) { assert.ok(k.x - 0.22 > b.x0 && k.x + 0.22 < b.x1); assert.ok(1.42 + 0.35 < b.y0 - 0.3); // 몸통 1.42 m에 0.35 m 올라온다
    for (const q of [...lobbyBoxes(), ...plan.benches, { x0: plan.projector.x - 0.42, x1: 5.1, z0: 0, z1: 1.5 }]) assert.ok(q.x0 > k.x + 0.75 || q.x1 < k.x - 0.75 || q.z0 > k.z + 2.2 || q.z1 < 0, '휠체어로 다가갈 자리가 좁다'); }
});

test('로비의 의자마다 앉았다 일어설 자리가 트여 있고, 휠체어 자리는 비어 있고, 카페 카운터는 창 사이의 벽에 닿는다', () => {
  const solid = buildColliders(), blocked = (x: number, z: number, r: number) => solid.find((b) => b.y0 < 1 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
  assert.ok(lobbySeats.length >= 20 && lobbySeats.filter((s) => s.wheel).length >= 3);
  for (const s of lobbySeats) {
    assert.ok(!blocked(s.out[0], s.out[1], 0.29), `(${s.out})에서 일어설 수 없다`); if (s.wheel) assert.ok(!blocked(s.x - 0.05, s.z, 0.3), '휠체어 자리가 막혔다');
  }
  const c = plan.lobby.cafe, w = plan.windows[0], i = w.c.findIndex((x) => x > c.x0); assert.ok(c.x0 - 0.06 > w.c[i - 1] + w.w / 2 && c.x1 + 0.04 < w.c[i] - w.w / 2, '카운터가 창을 가린다');
  for (const b of callers) assert.ok(b.y % 3.5 >= 0.8 && b.y % 3.5 <= 1.2, '부르는 단추에 앉아서 닿지 않는다');
});

test('안내 길의 끝과 다음 시작이 이어진다', () => {
  assert.deepEqual(plan.routes.toKiosk.at(-1), routeToSeat(seats[100])[0]);
});

test('점자블록이 끊기지 않고, 가구에 막히지 않고, 문과 키오스크와 카운터 앞에 점형이 있다', () => {
  const tiles = buildTactile(), fixed = [...plan.benches, ...lobbyBoxes()], key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`, all = new Map(tiles.map((t) => [key(t.x, t.z), t]));
  for (const { x, z, kind } of tiles) {
    assert.ok(!fixed.some((b) => x > b.x0 - 0.42 && x < b.x1 + 0.42 && z > b.z0 - 0.42 && z < b.z1 + 0.42), `(${x}, ${z})의 점자블록 옆이 막혔다`);
    if (kind === 'dot') continue;
    for (const s of [-0.3, 0.3]) { // 선형은 앞뒤로 같은 결의 선형이나 점형이 이어진다. 문턱의 쇠판만 건너뛴다.
      const n = all.get(kind === 'x' ? key(x + s, z) : key(x, z + s));
      assert.ok(n ? n.kind === kind || n.kind === 'dot' : kind === 'z' && z + s > 13.8 && z + s < 14.4, `(${x.toFixed(2)}, ${z.toFixed(2)})에서 끊긴다`);
    }
  }
  const dots = tiles.filter((t) => t.kind === 'dot');
  for (const id of ['hall', 'hall2', 'main', 'exit']) { const d = plan.doors.find((q) => q.id === id)!, [x, z] = d.axis === 'z' ? [d.c, d.at] : [d.at, d.c]; assert.ok(dots.some((t) => Math.hypot(t.x - x, t.z - z) < 0.8), `${d.name} 앞에 점형 블록이 없다`); }
  for (const k of plan.kiosks) assert.ok(dots.some((t) => Math.abs(t.x - k.x) < 0.3 && t.z - k.z > 0.5 && t.z - k.z < 0.9), '키오스크 앞에 점형 블록이 없다');
  // 정문에서 모두 이어진다
  const seen = new Set<string>(), go = [dots.find((t) => t.z < 13.8 && t.z > 13)!];
  while (go.length) { const t = go.pop()!, k = key(t.x, t.z); if (seen.has(k)) continue; seen.add(k); for (const [a, b] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) { const n = all.get(key(t.x + a, t.z + b)); if (n) go.push(n); } }
  for (const t of tiles) if (roomAt(t) === 'lobby') assert.ok(seen.has(key(t.x, t.z)), `(${t.x}, ${t.z})의 점자블록이 정문과 이어지지 않는다`);
});

test('벤치 맞은편에 퇴장 통로 벽이 있다', () => {
  restBenches.forEach((b, i) => assert.ok(Math.abs(b.z - plan.boards.echo.z[i]) < 0.5));
  for (const d of plan.doors) if (!d.emergency && (d.from === 'outside' || d.to === 'outside')) for (const w of plan.windows) assert.ok(w.y0 >= plan.barrier, '창 턱이 물막이보다 낮다');
  assert.ok(!isHall('lobby'));
});

test('정류장에서 내려 키오스크까지 걸어간다', () => {
  let p: Point = { x: landing.at[0], z: landing.at[1] };
  assert.ok(Math.hypot(plan.routes.toKiosk[0][0] - p.x, plan.routes.toKiosk[0][1] - p.z) < 1.5, '안내가 내린 자리에서 시작하지 않는다');
  for (const [x, z] of plan.routes.toKiosk.slice(1)) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `(${x}, ${z}) 앞에서 막힌다`); }
  const s = up.at(up.stops[0]);
  assert.ok(Math.abs(Math.hypot(platform.x - s.x, platform.z - s.z) - 3.2) < 0.05, '승강장이 선로에 붙어 있지 않다');
});

test('건물과 그 앞자리가 섬 안에 있고, 서로 겹치지 않고, 선로를 막지 않는다', () => {
  for (const b of buildings) {
    const [x, z] = b.at, [w, d] = b.half;
    for (const [px, pz] of [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d], b.front]) assert.ok(inPolygon(px, pz, outline), `${b.name}이 섬 밖에 있다`);
    const f = { x: b.front[0], z: b.front[1] };
    assert.ok(near(moveWithWalls(f, 0, 0, solids), f), `${b.name} 앞자리가 벽 속이다`);
    for (const o of buildings) if (o !== b) assert.ok(Math.abs(x - o.at[0]) > w + o.half[0] || Math.abs(z - o.at[1]) > d + o.half[1], `${b.name}과 ${o.name}이 겹친다`);
    for (const [tx, tz] of tracks.flatMap((t) => t.line)) assert.ok(Math.abs(tx - x) > w + 2 || Math.abs(tz - z) > d + 2, `${b.name}이 선로를 막는다`);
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

test('어디에서 안내를 받아도 건물을 돌아 걸어간다. 비상구로는 들어가지 않는다', () => {
  const exits = plan.doors.filter((d) => d.emergency), ends = [plan.routes.toKiosk];
  const starts: number[][] = buildings.map((b) => b.front).concat([[50, -20], [0, -60], [-60, -60], [120, -44], [165, 100], [240, 60], [-26, -44], [56, -175], [-130, 60], [-65, -135], [60, 250], [21, -20], [26, -10]]);
  for (let x = -195; x < 190; x += 55) for (let z = -160; z < 205; z += 55) starts.push([x, z]);
  for (const [x, z] of starts) for (const route of ends) {
    if (Math.hypot(x, z - 20) > 190 || !inPolygon(x, z, outline) || solids.some((b) => x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5)) continue;
    const way = findWay({ x, z, y: 0 }, route); assert.ok(way, `(${x}, ${z})에서 길을 찾지 못한다`);
    let p: Point = { x, z, y: 0 };
    for (const q of way) {
      for (const d of exits) { const c = d.axis === 'z' ? [[d.c, d.at - 0.2], [d.c, d.at + 0.2]] : [[d.at - 0.2, d.c], [d.at + 0.2, d.c]]; for (const e of c) assert.ok(nearest(e[0], e[1], [[p.x, p.z], q]).d > 0.5, `(${x}, ${z})에서 비상구로 지나간다`); }
      const n = tryWalk(p, q); assert.ok(n, `(${x}, ${z})에서 가다가 (${q}) 앞에서 막힌다`); p = n;
    }
    assert.ok(near(p, { x: route.at(-1)![0], z: route.at(-1)![1] }));
  }
  for (const s of [seats[40], seats[500]]) { const back = routeToSeat(s); assert.ok(findWay({ x: 50, z: -20, y: 0 }, back)?.at(-1) === back.at(-1), '바깥에서 자리까지 길이 없다'); }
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

test('도로의 폭과 높이가 우리나라 기준에 맞는다', () => {
  assert.ok(ROAD.lane >= 3.25 && ROAD.inner - 0.75 >= 3, '차로가 좁다');                                    // 제10조
  assert.ok(ROAD.median * 2 >= 1 && ROAD.half - ROAD.median - 2 * ROAD.lane >= 0.25 + 0.75, '측대나 길어깨가 좁다'); // 제11조, 제12조
  assert.ok(ROAD.walk - ROAD.verge >= 2 && ROAD.kerb <= 0.25, '보도가 좁거나 연석이 높다');                      // 제16조
  assert.ok(ROAD.fall >= 0.015 && ROAD.fall <= 0.02, '물매가 기준을 벗어난다');                                  // 제28조
  assert.ok(roadY(ROAD.half) < roadY(2), '빗물이 연석 쪽으로 흐르지 않는다');
  for (const j of junctions) { // 왼쪽으로 도는 차로의 폭과 직각에 가까운 교차
    const [w] = medianAt(j - 20)!; assert.ok(w + 1.9 >= 2.75, '왼쪽으로 도는 차로가 좁다');
    const a = spot(road, j), b = j === junctions[0] ? spot(loop, 5) : spot(loop.slice().reverse(), 5);
    assert.ok(Math.abs(a.ux * b.ux + a.uz * b.uz) < 0.1, '교차로가 비스듬하다');
  }
});

test('길이 건물과 겹치지 않고 섬 안에 있으며, 건널목에서 턱 없이 건넌다', () => {
  for (const [x, z] of loop) {
    assert.ok(inPolygon(x, z, outline) && nearest(x, z, outline, true).d > ROAD.inner + ROAD.walk + 3, `안쪽 도로가 물가에 붙었다 (${x}, ${z})`);
    for (const b of buildings) assert.ok(Math.abs(x - b.at[0]) > b.half[0] + 7.7 || Math.abs(z - b.at[1]) > b.half[1] + 7.7, `${b.name}과 겹친다`);
  }
  for (const c of crossings) {
    const [a, b] = c.ends, n = 200, k = (4.5 / Math.hypot(b[0] - a[0], b[1] - a[1])); let last: number | null = null;
    for (let i = 0; i <= n; i++) { const t = -k + ((1 + 2 * k) * i) / n, y = groundAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); if (last !== null) assert.ok(Math.abs(y - last) < 0.035, `${c.on} ${c.s | 0} 건널목에 ${Math.abs(y - last).toFixed(3)} m 턱이 있다`); last = y; }
  }
});

test('두 정류장에서 건널목을 지나 두 승강장과 서쪽 보도를 오가고, 보도교 건널목도 건넌다', () => {
  const go = (p: Point, x: number, z: number, why: string) => { const q = walk(p, { x, z }); assert.ok(near(q, { x, z }), `${why} (${x.toFixed(1)}, ${z.toFixed(1)}) 앞에서 막힌다`); return q; };
  halts.forEach((h, i) => {
    const c = haltCrossings[i], far = spot(road, c.road, -12), mid = down.at(c.track), [wx, wz] = beside(c.track, 9), [ax, az] = beside(c.track, -3.6), on = { x: h.west.x, z: h.west.z };
    const u = [Math.cos(h.east.yaw), -Math.sin(h.east.yaw)], out = { x: h.east.x + u[0] * 2.3, z: h.east.z + u[1] * 2.3 };
    let p = go(out, h.east.x + u[0] * 6, h.east.z + u[1] * 6, h.name); p = go(p, wx, wz, h.name); p = go(p, mid.x, mid.z, h.name); go(p, far.x, far.z, h.name);
    p = go(p, ax, az, h.name); go(p, on.x, on.z, `${h.name}의 도로 쪽 승강장`);
    for (const q of [h.east, h.west]) assert.ok(Math.abs(groundAt(q.x, q.z) - 0.34) < 0.001);
    const back = { x: on.x - u[0] * 6, z: on.z - u[1] * 6 }, r = walk(on, back); assert.ok(Math.hypot(r.x - on.x, r.z - on.z) < 2.4, '승강장 뒤 난간을 넘어간다');
  });
  const e = beside(crossing.track, 9), w = spot(road, crossing.road, -12);
  go(go({ x: square.x, z: square.z }, e[0], e[1], '광장'), w.x, w.z, '보도교 건널목');
});

test('선로가 꺾이지 않고 섬 밖까지 이어지며, 승강장과 트램 사이의 틈과 턱이 작다', () => {
  for (const { line } of tracks) {
    for (const e of [line[0], line.at(-1)!]) assert.ok(!inPolygon(e[0], e[1], outline) && nearest(e[0], e[1], outline, true).d > 50, '선로가 섬 안에서 끊긴다');
    for (let i = 1; i + 1 < line.length; i++) {
      const [p, q, r] = [line[i - 1], line[i], line[i + 1]], u = [q[0] - p[0], q[1] - p[1]], v = [r[0] - q[0], r[1] - q[1]], turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
      assert.ok(turn < 0.05 && Math.hypot(v[0], v[1]) / (turn || 1e-9) > 40, `(${q.map(Math.round)})에서 선로가 꺾인다`);
    }
  }
  for (const h of halts) for (const [p, t] of [[h.east, up], [h.west, down]] as const) for (let l = -20; l <= 20; l += 2) { // 트램의 반너비 1.325, 갓돌은 1.78까지 나온다
    const d = nearest(p.x - 1.78 * Math.cos(p.yaw) + l * Math.sin(p.yaw), p.z + 1.78 * Math.sin(p.yaw) + l * Math.cos(p.yaw), t.line).d - 1.325;
    assert.ok(d > 0.02 && d < 0.1, `${h.name} 승강장의 틈이 ${d.toFixed(3)} m다`);
  }
});

test('걷는 길은 양 끝이 모두 포장이나 보도에 이어진다', () => {
  const paved = (x: number, z: number, i: number) => slabs.some((s) => inPolygon(x, z, s)) || paths.some(([l, w], j) => j !== i && nearest(x, z, l).d <= w / 2 + 0.05)
    || buildings.some((b) => b.id !== 'cinema' && Math.abs(x - b.at[0]) <= b.half[0] + 9.05 && Math.abs(z - b.at[1]) <= b.half[1] + 9.05) || nearest(x, z, road).d < ROAD.half + ROAD.walk || nearest(x, z, loop).d < ROAD.inner + ROAD.walk || strips.some((s) => s.id.startsWith('gate') && nearest(x, z, lineOf(s.id)).d < 8);
  const open: string[] = [];
  paths.forEach(([l, w], i) => { for (const line of [l, [...l].reverse()]) { const p = spot(line, 0); if (![0, 1, -1].some((e) => { const q = spot(line, -0.05, e * (w / 2)); return paved(q.x, q.z, i); })) open.push(`${i}: (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`); } });
  assert.deepEqual(open, []);
});

test('정류장은 북쪽과 남쪽에 하나씩이고, 건널목은 교차로와 떨어져 있다. 광장은 시네마테크 정문과 한 줄에 놓인다', () => {
  assert.equal(halts.length, 2); assert.ok(halts[1].stop - halts[0].stop > 400, '두 정류장이 가깝다');
  for (const c of haltCrossings) for (const j of junctions) assert.ok(Math.abs(c.road - j) > 70, '정류장 건널목이 교차로의 차로와 겹친다');
  assert.equal(square.x, buildings.find((b) => b.id === 'cinema')!.front[0]);
  for (const b of buildings) assert.ok(Math.abs(b.at[0] - square.x) > b.half[0] + square.r || Math.abs(b.at[1] - square.z) > b.half[1] + square.r, `${b.name}과 겹친다`);
  const c = buildings.find((b) => b.id === 'cinema')!; assert.ok(toTrack(c.at[0] - c.half[0], c.at[1]) > 40, '시네마테크가 선로에 붙었다');
  const doors = CARS.flatMap((c, i) => (c.part === 'tram_cab' ? [c.back + (i ? -0.75 : 0.75) * -1] : c.part === 'tram_mid' ? [c.back] : []));
  for (const t of tracks) t.stops.forEach((s, i) => { for (const d of doors) assert.ok(Math.abs(t.berths[i] - t.way * d - s) < 19, '문이 승강장 밖에 선다'); });
});

test('중앙광장 어디서나 마창대교 전체가 건물에 가리지 않는다', () => {
  const [a, b] = site.machang, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let k = 0; k < 16; k++) for (let s = -870; s <= 870; s += 30) {
    const t = (k / 16) * Math.PI * 2, eye = [square.x + (square.r - 1) * Math.cos(t), square.z + (square.r - 1) * Math.sin(t)], far = [0, 1].map((q) => (a[q] + b[q]) / 2 + ((b[q] - a[q]) / l) * s);
    assert.ok(inSight((eye[0] + far[0]) / 2, (eye[1] + far[1]) / 2));
    for (let d = 0; d <= 0.3; d += 0.001) { const x = eye[0] + (far[0] - eye[0]) * d, z = eye[1] + (far[1] - eye[1]) * d; for (const q of buildings) assert.ok(Math.abs(x - q.at[0]) > q.half[0] + 9 || Math.abs(z - q.at[1]) > q.half[1] + 9, `${q.name}이 마창대교를 가린다`); }
  }
});

test('광장에서 돝섬이 건물에 가리지 않고, 오프닝의 카메라가 돝섬에 부딪히지 않는다', () => {
  assert.ok(Math.max(...dotseom.y) > 38 && dotseom.y.length % dotseom.nx === 0);
  for (const [x, z] of dotseom.shore) for (let d = 0; d <= 0.5; d += 0.001) { const a = square.x + (x - square.x) * d, b = square.z + (z - square.z) * d; for (const q of buildings) assert.ok(Math.abs(a - q.at[0]) > q.half[0] || Math.abs(b - q.at[1]) > q.half[1], `${q.name}이 돝섬을 가린다`); }
  for (const tall of [false, true]) for (let t = 0; t < CUE.board; t += 0.05) { const [x, y, z] = flightAt(t, tall); assert.ok(y > 75 || (!inPolygon(x, z, dotseom.shore) && nearest(x, z, dotseom.shore, true).d > 60), `${t.toFixed(1)}초에 돝섬에 부딪힌다`); }
});

test('두 정류장에서 여객 터미널까지 걸어갈 수 있다', () => {
  const port = buildings.find((b) => b.id === 'port')!, front = { x: port.front[0], z: port.front[1] };
  for (const h of halts) { const way = findWay({ x: h.east.x + 2.3, z: h.east.z, y: groundAt(h.east.x + 2.3, h.east.z) }, [[front.x - 8, front.z], [front.x, front.z]]); assert.ok(way && near({ x: way.at(-1)![0], z: way.at(-1)![1] }, front), `${h.name}에서 여객 터미널까지 걸어갈 수 없다`); }
  // 셔틀은 건널목을 막고 서지 않는다
  for (const s of roadStops) for (const c of crossings) if (c.on === 'loop') assert.ok(Math.abs(c.s - s) > c.half + 4, '셔틀이 건널목에 선다');
});

test('비상구가 흩어져 있고, 승강기가 입장하는 길을 막지 않는다', () => {
  const outs = plan.doors.filter((d) => (d.from === 'hall' || d.to === 'hall') && d.id !== 'refuge'), r = plan.rooms.find((q) => q.id === 'hall')!;
  const corner = (d: (typeof outs)[number]) => { const [x, z] = d.axis === 'x' ? [d.at, d.c] : [d.c, d.at]; return `${x < 0 ? '왼' : '오른'}쪽 ${z < (r.z0 + r.z1) / 2 ? '앞' : '뒤'}`; };
  assert.equal(new Set(outs.map(corner)).size, 3, '출구가 한쪽에 몰려 있다');
  const S = hallOf('hall'), inner = plan.lift.x0 - 0.05, solid = buildColliders();
  // 동쪽 벽을 따라 난 계단: 벽의 흡음 패널(16 cm)을 빼고도 1.2 m가 남고, 맨 뒷줄에서 앞까지 막힘없이 걷는다
  assert.ok(EDGE[1] - 0.16 - EDGE[0] >= 1.2, '출구 쪽 벽의 통로가 좁다'); assert.ok(Math.max(...seatsOf('hall').map((s) => s.x)) + 0.31 <= EDGE[0], '좌석이 통로에 걸린다');
  let edge: Point = { x: 18, z: -2.5, y: 8.5 }; for (let k = 0; k < 400; k++) edge = moveWithWalls(edge, 0, -0.1, solid); assert.ok(edge.z < S.z0 - 1 && Math.abs(edge.y!) < 0.01, `옆 계단이 막혔다 (${edge.z})`);
  // 동쪽에는 아래로 지나는 옆 통로가 없다. 가장 먼 자리에서도 출구까지 50 m 안이다(건축법 시행령 제34조, 내화구조)
  const east = buildSeating('hall'); assert.ok(!east.guards.some((g) => g.x0 > 0)); assert.ok(seatsOf('hall').every((s) => s.x < hallOf('hall').wide));
  const front = S.z0 - 1.5, mid = (S.aisle[0] + S.aisle[1]) / 2, exit = plan.doors.find((d) => d.id === 'after')!; // 양쪽 앞문은 같은 자리라 가까운 쪽 하나만 잰다
  for (const s of seatsOf('hall').filter((q) => !q.rear)) { const d = Math.abs(Math.abs(s.x) - mid) + (s.z - front) + (S.side[1] - mid) + (front - exit.c) + (exit.at - S.side[1]); assert.ok(d < 50, `${seatName(s)}에서 출구까지 ${d.toFixed(1)} m`); }
  for (let z = -23; z < -1.5; z += 0.5) for (const x of [-18.4, inner - 0.4]) assert.ok(near(moveWithWalls({ x, z, y: 0 }, 0, 0.01, solid), { x, z: z + 0.01 }), `(${x}, ${z})에서 옆 통로가 좁다`);
  assert.ok(S.narrow <= -plan.lift.x0);
});

test('밖으로 난 문마다 포치가 문을 덮는다', () => {
  for (const d of plan.doors) if (d.to === 'outside' || d.from === 'outside') {
    const o = d.at > 0 ? 1 : -1, [x, z] = d.axis === 'z' ? [d.c, d.at + o * 1.2] : [d.at + o * 1.2, d.c], w = d.w / 2;
    assert.ok(plan.canopies.some((c) => (d.axis === 'z' ? c.x0 <= x - w && c.x1 >= x + w && c.z0 < z && z < c.z1 : c.z0 <= z - w && c.z1 >= z + w && c.x0 < x && x < c.x1) && c.y0 > d.h), `${d.name}에 포치가 없다`);
  }
});

test('복선: 두 트램이 부딪히지 않고 스치며, 승강장 둘이 마주 본다', () => {
  assert.ok(LANES.up - LANES.down - 2.65 >= 0.6, '스치는 틈이 좁다');
  assert.ok(LANES.down - 1.45 - 3.5 > ROAD.half + ROAD.walk, '도로 쪽 승강장이 보도를 침범한다');
  assert.ok(up.way === -1 && down.way === 1 && up.length - up.berths[0] > 330 + 32, '타고 들어올 선로가 짧다');
  halts.forEach((h, i) => { const mid = { x: (h.east.x + h.west.x) / 2, z: (h.east.z + h.west.z) / 2 }, c = down.at(down.stops[i]), d = up.at(up.stops[i]);
    assert.ok(Math.hypot(mid.x - (c.x + d.x) / 2, mid.z - (c.z + d.z) / 2) < 0.1); });
});

/** 난간과 물가를 지키며 한 점씩 걷는다. */
function cross(p: Point, l: number[][]): Point {
  for (const [x, z] of l) { for (let i = 0; i < 4000 && Math.hypot(x - p.x, z - p.z) > 0.02; i++) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), s = Math.min(0.1, d) / d; p = moveWithWalls(p, dx * s, dz * s, [], keepOutside); } assert.ok(near(p, { x, z }), `보도교 (${x.toFixed(1)}, ${z.toFixed(1)}) 앞에서 막힌다 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${p.y?.toFixed(2)})`); }
  return p;
}
const lineOf = (id: string) => strips.find((s) => s.id === id)!.pts.filter((_, i, a) => i % 4 === 0 || i === a.length - 1).map((p) => [p[0], p[2]]);
/** 고리의 위(북)나 아래(남)로 돌아 b까지 가는 점들 */
const round = (r: (typeof rings)[number], a: number[], b: number[], way: 1 | -1) => { const f = (p: number[]) => Math.atan2(p[1] - r.c[1], p[0] - r.c[0]), s = f(a); let e = f(b); while ((e - s) * way < 0) e += way * Math.PI * 2; const n = Math.ceil(Math.abs(e - s) / 0.2); return Array.from({ length: n + 1 }, (_, i) => { const t = s + ((e - s) * i) / n; return [r.c[0] + r.r * Math.cos(t), r.c[1] + r.r * Math.sin(t)]; }); };

test('보도교: 두 갈래 모두 섬에서 건너편 광장까지 걸어서 건너고, 계단 없는 길이 있다', () => {
  const [near1, far1] = rings, start = [-245, 145];
  for (const [id, gate, down1] of [['over', 'gateA', 'stairs'], ['under', 'gateA', 'ramp'], ['over', 'gateB', 'ramp']] as const) {
    const g = lineOf(gate), s = lineOf(id), d = lineOf(down1), end = id === 'over' && gate === 'gateA' ? [-465, 95] : [-492, 40];
    const go2 = [...g, ...round(near1, g.at(-1)!, s[0], id === 'over' ? 1 : -1), ...s, ...round(far1, s.at(-1)!, d[0], id === 'over' ? (down1 === 'stairs' ? 1 : 1) : -1), ...d, end];
    const p = cross({ x: start[0], z: start[1], y: 0 }, go2); assert.ok(Math.abs(p.y! - SHORE) < 0.01, `${id}: 광장에 닿지 않는다 ${p.y}`);
    const q = cross(p, [...go2].reverse().slice(1).concat([start])); assert.ok(Math.abs(q.y!) < 0.05, `${id}: 섬으로 돌아오지 못한다`);
  }
  for (const s of strips) if (!s.steps) for (let i = 1; i < s.pts.length; i++) { const [a, b] = [s.pts[i - 1], s.pts[i]]; assert.ok(Math.abs(b[1] - a[1]) / Math.hypot(b[0] - a[0], b[2] - a[2]) <= SLOPE + 1e-6, `${s.id}: 비탈이 가파르다`); }
});

test('보도교: 엇갈리는 곳에서 머리가 닿지 않고, 난간 밖으로 떨어지지 않는다', () => {
  const [hi, lo] = [deckAt(-353.5, 118, 9)!, deckAt(-353.5, 118, -9)!]; assert.ok(hi - lo - 0.92 >= 2.5, `머리 위가 낮다 ${hi - lo}`);
  assert.ok(rails.length >= 12 && rails.flat().every(([x, y, z]) => Number.isFinite(x + y + z)));
  for (const s of strips) for (let i = 2; i < s.pts.length - 2; i += 5) for (const [dx, dz] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) { // 어느 쪽으로 걸어도 바닥 위에 있다
    const [x, y, z] = s.pts[i], p = moveWithWalls({ x, z, y: s.steps ? deckAt(x, z, y)! : y }, dx, dz, [], keepOutside);
    assert.ok(deckAt(p.x, p.z, p.y) !== null || (inPolygon(p.x, p.z, outline) && Math.abs(p.y!) < 0.2), `${s.id}에서 (${p.x.toFixed(1)}, ${p.z.toFixed(1)})로 떨어진다`);
  }
  assert.ok(quay.every(([x, z]) => !inPolygon(x, z, outline)));
});

test('둘레길 육교: 찻길 위로 멈추지 않고 넘고, 밑으로 차가 지나간다', () => {
  assert.equal(passes.length, 2);
  for (const n of [1, 2]) {
    const s = strips.find((q) => q.id === `pass${n}`)!, line = lineOf(s.id), [a, b] = [s.pts[0], s.pts.at(-1)!];
    for (const l of [line, [...line].reverse()]) { let p: Point = { x: l[0][0], z: l[0][1], y: 0 }; for (const [x, z] of l) { for (let i = 0; i < 900 && Math.hypot(x - p.x, z - p.z) > 0.02; i++) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = Math.min(0.1, d) / d; p = moveWithWalls(p, dx * k, dz * k, outdoorWalls.filter((w) => Math.abs(w.x0 - p.x) < 4 && Math.abs(w.z0 - p.z) < 4), keepOutside); } assert.ok(near(p, { x, z }), `육교 ${n}: (${x.toFixed(1)}, ${z.toFixed(1)}) 앞에서 막힌다 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${p.y})`); } }
    assert.ok(a[1] < 0.02 && b[1] < 0.02, '육교가 턱으로 시작한다');
    for (const [x, y, z] of s.pts) if (nearest(x, z, road).d < ROAD.half) assert.ok(y - PASS.deep - 0.15 >= 4.5, '찻길 위의 높이가 4.5 m보다 낮다');
    // 난간을 넘지 못하고, 다리 밑의 보도는 그대로 걷는다.
    const m = s.pts[s.pts.length >> 1], side = moveWithWalls({ x: m[0], z: m[2], y: m[1] }, 6, 3, [], keepOutside); assert.ok(Math.abs(side.y! - m[1]) < 0.3);
    const f = s.pts.find(([x, , z]) => { const d = nearest(x, z, road).d; return d > 11 && d < 12.6; })!; assert.ok(groundAt(f[0], f[2], 0) < 0.1, '육교 밑의 보도에서 위로 튀어 오른다');
    const low = s.pts[12], out = { x: low[0], z: low[2], y: low[1] }, q = s.pts[13], u = [-(q[2] - low[2]), q[0] - low[0]], l = Math.hypot(u[0], u[1]);
    for (const e of [6, -6]) { const p = moveWithWalls(out, (u[0] / l) * e, (u[1] / l) * e, outdoorWalls, keepOutside); assert.ok(Math.hypot(p.x - out.x, p.z - out.z) < 2.8, '낮은 비탈의 난간을 넘는다'); }
  }
});

test('점자블록: 정문에서 승강장, 건널목, 보도교, 모든 건물의 문 앞까지 끊기지 않고 벽과 찻길을 비켜 간다', () => {
  const dots = tactile.filter((t) => t.mat === 'tactile'), guides = tactile.filter((t) => t.mat === 'tactx');
  const laid = buildTactile().filter((t) => t.kind === 'dot');
  const touch = ([x, z]: number[]) => dots.some((t) => nearest(x, z, t.line).d < t.w / 2 + 0.12) || laid.some((t) => Math.hypot(t.x - x, t.z - z) < 0.35) || strips.some((s) => s.id.startsWith('gate') && Math.hypot(x - s.pts[0][0], z - s.pts[0][2]) < 0.7);
  for (const g of guides) {
    assert.ok(touch(g.line[0]), `(${g.line[0]})에서 끊긴다`);
    if (!touch(g.line.at(-1)!)) assert.ok(kerbs.some(({ line, closed }) => Math.abs(nearest(g.line.at(-1)![0], g.line.at(-1)![1], line, closed).d - ROAD.walk) < 0.6), `(${g.line.at(-1)})에서 끊긴다`);
    for (const [x, z] of pick(g.line, 0, 1e9, 0.5)) {
      assert.ok(!onLane(x, z), `(${x}, ${z})는 셔틀 길이다`);
      assert.ok(toTrack(x, z) > RAIL.wide && nearest(x, z, road).d > ROAD.half && groundAt(x, z) > -0.12, `(${x}, ${z})는 찻길이나 선로다`);
      if (!buildings.some((b) => b.door && Math.hypot(x - b.door[0], z - b.door[1]) < 17)) // 처마 밑의 문 앞은 걸어 들어갈 수 없게 막아 둔 자리라 빼고 본다
      assert.ok(!outdoorWalls.some((w) => x > w.x0 - 0.3 && x < w.x1 + 0.3 && z > w.z0 - 0.3 && z < w.z1 + 0.3), `(${x}, ${z})에 벽이 있다`);
    }
  }
});

test('점자블록: 승강장에서 모든 건물의 문 앞까지 이어지고, 실내에서는 단이 없는 바닥에만 놓인다', () => {
  const ends = crossings.flatMap((c) => c.ends.map((e, k) => [e, c.ends[1 - k]])), seen = new Set<object>(), near2 = (a: number[][], b: number[][]) => [...pick(a, 0, 1e9, 0.3)].some(([x, z]) => nearest(x, z, b).d < 0.75);
  const start = tactile.find((t) => nearest(platform.x, platform.z, t.line).d < 1)!, go = [start];
  const inner = [[0, 106.8], [0, 15]]; // 정문 앞의 줄은 시네마테크 쪽에서 깐다
  let door = false;
  while (go.length) {
    const t = go.pop()!; if (seen.has(t)) continue; seen.add(t);
    const hop = [...ends, ...gaps.flatMap(([a, b]) => [[a, b], [b, a]])].filter(([e]) => nearest(e[0], e[1], t.line).d < 1.1).map(([, f]) => f); // 건널목은 건너편에서 이어진다
    const touch = !door && near2(t.line, inner); if (touch) door = true;
    for (const q of tactile) if (!seen.has(q) && (near2(q.line, t.line) || near2(t.line, q.line) || hop.some(([x, z]) => nearest(x, z, q.line).d < 1.1) || (touch && near2(q.line, inner)))) go.push(q);
  }
  for (const b of buildings) { const reach = [...seen].some((t) => (t as typeof start).mat === 'tactile' && Math.min(...(t as typeof start).line.map(([x, z]) => Math.hypot(x - (b.door ?? b.front)[0], z - (b.door ?? b.front)[1]))) < (b.door ? 2.5 : 5)); assert.ok(reach, `${b.name} 앞까지 이어지지 않는다`); }
  for (const t of buildTactile()) if (roomAt(t) !== 'outside') assert.ok(Math.abs(floorAt(t.x, t.z)) < 0.02, `(${t.x}, ${t.z})의 점자블록이 단에 묻힌다`);
});

test('상영관 문은 모두 나가는 쪽으로 열리고, 열린 문짝이 가구나 벽에 부딪히지 않는다', () => {
  const boxes = [...plan.benches, ...lobbyBoxes()];
  for (const d of plan.doors) if (d.id !== 'main') {
    const s = swing(d), v = d.at + s * (plan.wall / 2 + d.w / 4), w = d.w / 4;
    const to = roomAt(d.axis === 'z' ? { x: d.c, z: v } : { x: v, z: d.c }); assert.ok(!isHall(to), `${d.name}이 상영관 안으로 열린다`);
    for (const e of [-1, 1]) { const a = d.c + e * d.w / 2, [x0, x1, z0, z1] = d.axis === 'z' ? [a - 0.1, a + 0.1, v - w, v + w] : [v - w, v + w, a - 0.1, a + 0.1];
      assert.ok(!boxes.some((b) => b.x0 < x1 && b.x1 > x0 && b.z0 < z1 && b.z1 > z0), `${d.name}의 문짝이 가구에 부딪힌다`); }
  }
});

test('대피 공간: 뒤쪽 휠체어석에서 턱 없이 들어가고, 휠체어로 혼자 경사로를 내려가고, 휠체어 두 대가 돌 수 있다', () => {
  const R = plan.refuge, room = plan.rooms.find((r) => r.id === 'refuge')!, r = seats.find((q) => q.rear && q.bay)!;
  lift.y = 0;
  assert.equal(R.top, liftTop);
  let p = seatStand(r); const start = p.y;
  for (const q of [{ x: -17.6, z: -15 }, { x: -20.3, z: -15 }]) { p = walk(p, q); assert.ok(near(p, q), `(${q.x}, ${q.z})에 가지 못한다 (${p.x}, ${p.z})`); assert.equal(p.y, start); }
  assert.equal(roomAt(p), 'refuge');
  { const b = R.bench, out = plan.doors.find((d) => d.id === 'out5')!; // 의자는 벽에 접혀 문 앞, 도는 자리, 기다리는 자리를 비운다
    assert.ok(b.x1 - b.x0 <= 0.1 && b.z0 - out.at >= 1.5, '의자가 문 앞을 막는다');
    for (const [x, z] of R.spots) assert.ok(b.x1 < x - 0.47 || b.z1 < z - 0.68, '의자가 기다리는 자리에 걸린다');
    assert.ok(room.x1 - 0.2 - b.x1 >= 1.5, '휠체어가 돌 수 없다'); }
  for (const [x, z] of R.spots) { const q = walk(p, { x, z }); assert.ok(near(q, { x, z })); assert.equal(q.y, start); }
  try { gait.lip = LIP.wheel; // 휠체어로 내려갔다가 다시 올라온다
    for (const [x, z] of refugeOut) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `(${x}, ${z})에서 막힌다 (${p.x}, ${p.z})`); }
    assert.equal(roomAt(p), 'outside'); assert.ok(Math.abs(p.y!) < 0.05);
    for (const [x, z] of [...refugeOut].reverse()) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `올라오다가 (${x}, ${z})에서 막힌다`); }
    assert.equal(p.y, start);
  } finally { gait.lip = LIP.walk; }
  for (const l of [ramp.inner, ramp.outer]) l.forEach((b, i) => { // 기울기, 참, 벽의 높이
    assert.ok(b.top - b.y >= 0.95 && b.top - b.y <= 1.25, `벽이 바닥에서 ${(b.top - b.y).toFixed(2)} m다`); if (!i) return;
    const a = l[i - 1], far = Math.abs(b.z - a.z), fall = a.y - b.y; assert.ok(fall <= 0.75 && fall / far <= 1 / 12 + 1e-6 && (fall > 0 || far >= 1.5), '경사로의 기울기나 참이 기준을 벗어난다');
  });
  for (const q of ramp.outer.slice(0, -1)) for (const s of [-3, 3]) { const o = walk({ x: q.x, z: q.z, y: q.y }, { x: q.x + s, z: q.z + 0.01 }); assert.ok(Math.abs(o.x - q.x) < 2.3 && o.y! > q.y - 0.3, `경사로 옆으로 떨어진다 (${o.x}, ${o.z})`); }
  assert.equal(floorAt(-18, -15, 0), 0, '아래 통로에서 위로 튀어 오른다');
  const low = walk({ x: -18.4, z: -15, y: 0 }, { x: -20.5, z: -15 }); assert.equal(roomAt(low), 'hall', '아래 통로에서 벽을 지나간다');
  assert.ok(room.x1 - room.x0 - plan.wall >= 1.5);
});

test('휠체어: 턱과 계단으로 가지 않고도 정류장, 키오스크, 모든 휠체어석, 퇴장 통로, 보도교 건너편까지 다닌다', () => {
  lift.y = 0; gait.lip = LIP.wheel;
  try {
    const go = (p: Point, route: number[][], why: string) => { for (const [x, z] of route) { p = walk(p, { x, z }); assert.ok(near(p, { x, z }), `${why}: (${x}, ${z}) 앞에서 막힌다`); } return p; };
    const start = { x: landing.at[0], z: landing.at[1], y: 0.28 };
    for (const r of [plan.routes.toKiosk]) go(start, r, '정류장에서');
    for (const s of seats.filter((q) => q.bay && !q.rear)) { const p = go({ x: plan.kioskStand.x, z: plan.kioskStand.z, y: 0 }, routeToSeat(s), seatName(s)); go(p, routeOut(s), `${seatName(s)}에서 나오는 길`); }
    for (const [x, z] of [[50, -20], [-60, -60], [120, -44], [165, 100], [-130, 60]]) { // 안내가 건물과 연석을 돌아간다
      const way = findWay({ x, z, y: groundAt(x, z) }, plan.routes.toKiosk); assert.ok(way, `(${x}, ${z})에서 길을 찾지 못한다`);
      let p: Point = { x, z, y: groundAt(x, z) }; for (const q of way) { const n = tryWalk(p, q); assert.ok(n, `(${x}, ${z})에서 가다가 (${q}) 앞에서 막힌다`); p = n; }
    }
    const S = hallOf('hall'), aisle = S.cx + (S.aisle[0] + S.aisle[1]) / 2, up = walk({ x: aisle, z: S.z0 - 1, y: 0 }, { x: aisle, z: S.z0 + 6 }); assert.ok(up.y! < 0.05, '휠체어가 객석 계단을 오른다');
    const c = crossings[0], [a, b] = c.ends, k = (t: number) => ({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t }), over = walk({ ...k(-0.2), y: groundAt(k(-0.2).x, k(-0.2).z) }, k(1.2)); assert.ok(near(over, k(1.2)), '건널목의 턱에 걸린다');
  } finally { gait.lip = LIP.walk; }
});

test('쉴 자리: 길과 찻길을 막지 않고, 걸어서도 휠체어로도 다가간다', () => {
  const walls = outdoorWalls.filter((b) => b.y1 < 1);
  rests.forEach((r, i) => {
    const name = `${r.kind} (${r.x}, ${r.z})`, go = (from: number[], to: number[], lip: number) => { let p: Point = { x: from[0], z: from[1] }; for (let k = 0; k < 400; k++) { const dx = to[0] - p.x, dz = to[1] - p.z, d = Math.hypot(dx, dz); if (d < 0.03) return true; const s = Math.min(0.05, d) / d; p = moveWithWalls(p, dx * s, dz * s, outdoorWalls, keepOutside, plan.body, lip); } return false; };
    for (const [x, z] of restPads[i]) {
      assert.ok(nearest(x, z, road).d > ROAD.half + ROAD.walk && nearest(x, z, loop).d > ROAD.inner + ROAD.walk && toTrack(x, z) > 3, `${name}이 찻길이나 선로에 닿는다`);
      assert.ok(!buildings.some((b) => Math.abs(x - b.at[0]) < b.half[0] + 3 && Math.abs(z - b.at[1]) < b.half[1] + 3), `${name}이 건물에 붙었다`);
    }
    const end = r.kind === 'A' ? [-3.6, 3.4] : [-3.7, 3.7];
    for (let u = end[0]; u <= end[1]; u += 0.3) for (const d of [0, 0.5]) { const [x, z] = restSpot(r, u, d); for (const [l, w] of paths) assert.ok(nearest(x, z, l).d > w / 2 + 0.9, `${name}에 앉은 사람의 발이 길을 막는다`); }
    const front = restSpot(r, 0, 3.2);
    assert.ok(go(front, restSpot(r, ...(SIT.wheel as [number, number])), LIP.wheel), `${name}의 휠체어 자리에 들어가지 못한다`);
    assert.ok(go(front, restSpot(r, SIT.seat[0], 1.1), LIP.wheel), `${name}의 앉는 자리 앞까지 가지 못한다`);
    assert.ok(!go(front, restSpot(r, SIT.seat[0], -1), LIP.walk), `${name}의 의자를 뚫고 지나간다`);
  });
  assert.ok(walls.length > 0);
});

test('상영관에서 두 단 넘게 떨어지는 가장자리마다 난간이 있고, 난간이 앉은 눈에서 화면을 가리지 않는다', () => {
  const was = lift.y; lift.y = liftTop;
  for (const h of HALLS) {
    const S = hallOf(h), { guards } = buildSeating(h), blocked = (x: number, z: number, y: number) => guards.some((g) => x > g.x0 - 0.13 && x < g.x1 + 0.13 && z > g.z0 - 0.13 && z < g.z1 + 0.13 && g.y1 >= y + 0.9);
    for (let x = S.cx - S.wide + 0.3; x < S.cx + S.wide - 0.2; x += 0.1) for (let z = S.z0; z < S.rear - 0.1; z += 0.1) {
      const l = plan.lift; if (h === 'hall' && x > l.x0 - 0.2 && x < l.x1 + 0.2 && z > l.z0 - 0.2 && z < l.z1 + 0.2) continue; // 승강기는 제 문과 난간이 막는다
      const y = floorAt(x, z, 99);
      for (const [a, b] of [[0.1, 0], [0, 0.1], [0, -0.1]]) if (y - floorAt(x + a, z + b, y) > S.rise + 0.01 && z + b < S.rear) assert.ok(blocked(x, z, y) || blocked(x + a, z + b, y), `${h} (${x.toFixed(1)}, ${z.toFixed(1)}) ${y} m에 난간이 없다`);
    }
    for (const g of guards.filter((q) => q.front)) for (const s of seatsOf(h).filter((q) => q.y === g.y1 - 0.95 && q.x > g.x0 && q.x < g.x1)) {
      const k = (s.z - g.z0) / (s.z - S.screen.z), eye = s.y + S.eye;
      assert.ok(eye + (S.screen.y - eye) * k > g.y1 + 0.05, `${seatName(s)}에서 난간이 화면을 가린다`);
    }
  }
  lift.y = was;
});

test('오프닝의 카메라는 아무것에도 부딪히지 않고 부드럽게 난다', () => {
  for (const tall of [false, true]) {
    let was: number[] | null = null, yaw = 0;
    for (let t = 0; t <= CUE.board; t += 0.05) {
      const p = flightAt(t, tall), [x, y, z] = p, where = `${tall ? '세로' : '가로'} ${t.toFixed(2)}초 (${x.toFixed()}, ${y.toFixed()}, ${z.toFixed()})`;
      assert.ok(y > 5, `${where}: 너무 낮다`);
      for (const s of strips) for (const q of s.pts) assert.ok(Math.hypot(x - q[0], y - q[1], z - q[2]) > 6, `${where}: 다리에 닿는다`);
      for (const b of buildings) if (Math.abs(x - b.at[0]) < b.half[0] + 8 && Math.abs(z - b.at[1]) < b.half[1] + 8) assert.ok(y > 60 && b.id !== 'observatory', `${where}: ${b.name}에 부딪힌다`);
      const now = Math.atan2(x - p[3], z - p[5]);
      if (was) { const turn = Math.abs(Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw))) / 0.05; assert.ok(turn < 1.1, `${where}: 너무 빨리 돈다 ${turn.toFixed(2)}`); }
      was = p; yaw = now;
    }
  }
});

test('자리마다 들리는 소리의 종류나 크기가 다르다', () => {
  const at = (x: number, z: number, room = 'outside', more: Partial<Place> = {}): Place => ({ x, y: 0, z, room, reading: false, riding: -1, tram: null, trees: 0, night: 0, ...more });
  const shore = outline.reduce((a, p) => (p[1] > a[1] ? p : a)), span = strips.find((s) => s.id === 'near')!.pts, mid = span[span.length >> 1];
  const spots: Record<string, Place> = {
    광장: at(square.x, square.z), '나무 밑': at(150, 200, 'outside', { trees: 9 }), '나무 밑의 밤': at(150, 200, 'outside', { trees: 9, night: 1 }), 물가: at(shore[0], shore[1] - 6), 다리: { ...at(mid[0], mid[2]), y: mid[1] }, 정류장: at(halts[0].east.x, halts[0].east.z, 'outside', { tram: { d: 4, v: 0 } }),
    '트램 안': at(0, 0, 'outside', { riding: 12 }), 로비: at(-8, 7, 'lobby'), '로비 문 앞': at(0, 12.5, 'lobby'), 카페: at(17, 10.5, 'lobby'), '1관': at(0, -20, 'hall'), '2관': at(30, -5, 'hall2'), '퇴장 통로': at(21, -20, 'after'), '대피 공간': at(-20, -14, 'refuge'),
  };
  const heard = Object.entries(spots).map(([name, p]) => {
    const s = scene(p), on = Object.entries(s.beds).map(([b, v]) => [b, v! * (['sea', 'wind', 'birds', 'crickets', 'tram'].includes(b) ? s.outer : 1)] as const).filter(([, v]) => v > 0.012).sort((a, b) => b[1] - a[1]);
    if (process.env.SHOW) console.log(name, on.map(([b, v]) => `${b} ${Math.round(20 * Math.log10(v))}`).join(', '));
    assert.ok(on.length, `${name}: 아무 소리도 없다`); for (const [b, v] of on) assert.ok(v <= dB(-2), `${name}: ${b}이 너무 크다`);
    return [name, new Map(on)] as const;
  });
  for (const [i, [a, p]] of heard.entries()) for (const [b, q] of heard.slice(0, i)) {
    const gap = Math.max(...[...p.keys(), ...q.keys()].map((k) => Math.abs(20 * Math.log10((p.get(k) ?? 0.004) / (q.get(k) ?? 0.004)))));
    assert.ok(gap >= 6, `${a}와 ${b}의 소리가 비슷하다(${gap.toFixed(1)} dB)`);
  }
  assert.equal(Object.keys(scene(at(0, -20, 'hall', { reading: true })).beds).length, 0);
  // 바깥 소리는 안으로 갈수록 작고 둔해지고, 상영관에서는 들리지 않는다
  const [front, deep, hall] = [spots['로비 문 앞'], at(-17, 2, 'lobby'), spots['1관']].map(scene); assert.ok(front.outer < 0.5 && deep.outer < front.outer / 4 && deep.cut < front.cut && hall.outer === 0);
  // 바닥
  const rug = plan.lobby.rug, bench = rests[0];
  for (const [want, x, y, z, room] of [['carpet', 0, 0, -20, 'hall'], ['carpet', (rug.x0 + rug.x1) / 2, 0, (rug.z0 + rug.z1) / 2, 'lobby'], ['stone', 4, 0, 7, 'lobby'], ['stone', 21, 0, -20, 'after'], ['paving', -20, 0, -14, 'refuge'], ['paving', square.x, 0, square.z, 'outside'], ['paving', bench.x, 0, bench.z, 'outside'], ['deck', mid[0], mid[1], mid[2], 'outside'], ['grass', -486, -2.3, 88, 'outside']] as const) assert.equal(floorOf(x, y, z, room), want, `${x}, ${z}의 바닥`);
});

test('표지: 정한 크기, 걷는 길과 찻길과 선로 밖, 쉴 자리와 떨어져 선다', () => {
  assert.equal(markers.length, 25);
  const walk = inset(9);
  for (const a of markers) {
    const name = `${a.name} (${a.x.toFixed(1)}, ${a.z.toFixed(1)})`, w = (SIZES[a.size][0] * CELL) / 2, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
    for (const u of [-w, 0, w]) for (const v of [-thick(a) / 2, thick(a) / 2]) {
      const x = a.x + u * c + v * s, z = a.z - u * s + v * c;
      assert.ok(inPolygon(x, z, outline), `${name}가 물에 선다`);
      assert.ok(toTrack(x, z) > 1.7, `${name}가 선로에 닿는다`);
      if (!a.y) assert.ok(nearest(x, z, road).d > ROAD.half + ROAD.walk && nearest(x, z, loop).d > ROAD.inner + ROAD.walk + AWAY - 0.1, `${name}가 찻길이나 그 보도에 선다`);
      assert.ok(nearest(x, z, walk, true).d > 3 + AWAY - 0.1, `${name}가 둘레길을 막는다`);
      if (a.name !== '중앙광장') for (const [l, wide] of paths) assert.ok(nearest(x, z, l).d > wide / 2 + AWAY - 0.1, `${name}가 걷는 길을 막는다`);
      for (const b of outdoorWalls) assert.ok(x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || (a.y ?? 0) > b.y1, `${name}가 벽이나 의자에 박힌다`);
      for (const r of rests) assert.ok(Math.hypot(x - r.x, z - r.z) > 3.5, `${name}가 쉴 자리를 가린다`);
      if (!a.y) for (const t of tactile) assert.ok(nearest(x, z, t.line).d > t.w / 2 + 0.6, `${name}가 점자블록에 너무 가깝다`);
    }
  }
});

test('트램과 셔틀을 타는 자리까지 걸어서도 휠체어로도 갈 수 있다', () => {
  const from = { x: landing.at[0], z: landing.at[1], y: groundAt(landing.at[0], landing.at[1]) };
  const go = (to: number[], name: string) => { const way = findWay(from, [to]); assert.ok(way && near({ x: way.at(-1)![0], z: way.at(-1)![1] }, { x: to[0], z: to[1] }), `${name}까지 갈 수 없다`); };
  for (const lip of [gait.lip, LIP.wheel]) { const was = gait.lip; gait.lip = lip; try {
    BACK.forEach((_, i) => { const to = doorSpot('tram', i, 1); assert.ok(platformNear({ x: to[0], z: to[1] })?.boards, '타는 승강장이 아니다'); go(to, `${halts[i].name} 승강장`); });
    shuttleStops.forEach((s, i) => { for (const w of s.side ? [1] as const : [1, -1] as const) { const to = doorSpot('shuttle', i, w); assert.equal(besideStop({ x: to[0], z: to[1] }), i); go(to, `${s.name} 정류장`); } });
  } finally { gait.lip = was; } }
});

test('셔틀 길이 건물, 쉴 자리, 선로, 물가를 비켜 가고, 승강장은 완만하고, 셔틀이 끊김 없이 달린다', () => {
  for (const l of lanes) for (const [x, z] of pick(l, 0, 1e9, 1)) {
    assert.ok(inPolygon(x, z, outline) && nearest(x, z, outline, true).d > 4, `(${x}, ${z}) 물가에 너무 가깝다`);
    for (const b of buildings) assert.ok(Math.abs(x - b.at[0]) > b.half[0] + 2 || Math.abs(z - b.at[1]) > b.half[1] + 2, `${b.name}에 부딪힌다`);
    assert.ok(toTrack(x, z) > RAIL.wide + LANE.half, `(${x}, ${z}) 선로에 걸린다`);
    for (const pad of restPads) assert.ok(nearest(x, z, pad, true).d > LANE.half + 0.4 && !inPolygon(x, z, pad), `(${x}, ${z}) 쉴 자리에 걸린다`);
    assert.ok(!outdoorWalls.some((w) => x > w.x0 - 1.5 && x < w.x1 + 1.5 && z > w.z0 - 1.5 && z < w.z1 + 1.5), `(${x}, ${z})에 벽이 있다`);
  }
  for (let a = LANE.near; a < 6; a += 0.1) for (let l = 0; l < 5; l += 0.1) { const h = padY(a, l); for (const d of [padY(a + 0.1, l), padY(a, l + 0.1)]) assert.ok(Math.abs(h - d) <= 0.1 / 11.9, '승강장 비탈이 1/12보다 가파르다'); }
  legs.forEach((_, leg) => { for (const way of [1, -1] as const) { let p = shuttleAt(leg, 0.5, way); for (let s = 1; s < legLength[leg]; s += 0.5) { const q = shuttleAt(leg, s, way), d = Math.hypot(q.x - p.x, q.z - p.z), t = Math.abs(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw))); assert.ok(d > 0.3 && d < 0.75 && t < 0.13 && Math.abs(q.y - p.y) < 0.08, `${leg}구간 ${s} m에서 튄다 (${d.toFixed(2)}, ${t.toFixed(2)}, ${(q.y - p.y).toFixed(2)})`); p = q; } } });
});
