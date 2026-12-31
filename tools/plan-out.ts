// 도면에서 나온 벽과 좌석을 Blender 스크립트가 읽을 파일로 적는다. 벽을 만드는 규칙은 src/plan.ts 한 곳에만 있다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildHallWalls, buildSeating, buildTactile, buildWalls, buildWindows, HALLS, liftTop, plan, refugeSteps, shelfSlots } from '../src/plan.ts';

import { cross, LANDING, masts, PASS, piers, rails, rings, RISERS, SHORE, SOLID, strips } from '../src/bridge.ts';
import { inward } from '../src/shape.ts';

mkdirSync('build', { recursive: true });
writeFileSync('build/plan-out.json', JSON.stringify({ plan, walls: buildWalls(), windows: buildWindows(), halls: Object.fromEntries(HALLS.map((h) => [h, { ...buildSeating(h), ...buildHallWalls(h) }])), tactile: buildTactile(), slots: shelfSlots, refuge: refugeSteps, liftTop }));
writeFileSync('build/bridge.json', JSON.stringify({ strips, rails, rings, masts, cross, SHORE, RISERS, LANDING, PASS, SOLID, piers, inward }));
