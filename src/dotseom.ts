// 돝섬: 마창대교로 가는 바다 가운데의 섬. 걸어갈 수 없고 멀리서 본다(광장에서 1.2 km, 오프닝에서 400 m).
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3 } from 'three/webgpu';
import data from './dotseom.json';
import { grove, type Kind, type Plant } from './green';
import { isleMaterial } from './look';
import { level } from './quality';
import { inPolygon, nearest } from './shape';

const { x: X, z: Z, step: S, nx: N, y: Y } = data, M = Y.length / N, SEA = -4.6, BANK = SEA + 2.4;
const { lawn, quay, field, garden } = data.open;
type RGB = [number, number, number];
const SOIL: RGB = [0.1, 0.105, 0.05], ROCK: RGB = [0.22, 0.2, 0.165], GRASS: RGB = [0.24, 0.27, 0.11], PAVE: RGB = [0.24, 0.26, 0.28], FLOWER: RGB = [0.3, 0.2, 0.11];
const WHITE: RGB = [0.52, 0.52, 0.5], TILE: RGB = [0.45, 0.16, 0.1], GREY: RGB = [0.22, 0.23, 0.23], YELLOW: RGB = [0.68, 0.46, 0.06], WOOD: RGB = [0.3, 0.24, 0.17];

/** 땅의 높이 */
const high = (x: number, z: number) => {
  const u = (x - X) / S, v = (z - Z) / S, i = Math.max(0, Math.min(N - 2, Math.floor(u))), j = Math.max(0, Math.min(M - 2, Math.floor(v))), k = j * N + i, a = u - i, b = v - j;
  return (Y[k] * (1 - a) + Y[k + 1] * a) * (1 - b) + (Y[k + N] * (1 - a) + Y[k + N + 1] * a) * b;
};

export function dotseom() {
  const pos: number[] = [], nor: number[] = [], tint: number[] = [], idx: number[] = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const x = X + i * S, z = Z + j * S, k = j * N + i, y = Y[k], n = new Vector3(high(x - S, z) - high(x + S, z), 2 * S, high(x, z - S) - high(x, z + S)).normalize();
    const c = y < BANK - 0.2 ? ROCK : inPolygon(x, z, lawn) ? GRASS : inPolygon(x, z, quay) ? PAVE : inPolygon(x, z, field) || inPolygon(x, z, garden) ? FLOWER : SOIL;
    pos.push(x, y, z); nor.push(n.x, n.y, n.z); tint.push(...c);
    if (i + 1 < N && j + 1 < M && Math.max(y, Y[k + 1], Y[k + N], Y[k + N + 1]) > SEA) idx.push(k, k + N, k + 1, k + 1, k + N, k + N + 1);
  }
  /** 가운데 (x, z), 너비 w, 깊이 d, 바닥 y0에서 꼭대기 y1까지의 상자. ridge를 주면 그만큼 솟은 박공지붕을 얹는다. */
  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, turn: number, wall: RGB, roof = wall, ridge = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn), P = (u: number, y: number, v: number) => new Vector3(x + c * u * w / 2 - s * v * d / 2, y, z + s * u * w / 2 + c * v * d / 2);
    const face = (pts: Vector3[], col: RGB) => {
      const n = pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0])).normalize(), at = pos.length / 3;
      for (const p of pts) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); tint.push(...col); }
      for (let i = 2; i < pts.length; i++) idx.push(at, at + i - 1, at + i);
    };
    const Q = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
    Q.forEach(([u, v], i) => { const [a, b] = Q[(i + 1) % 4]; face([P(u, y0, v), P(a, y0, b), P(a, y1, b), P(u, y1, v)], wall); });
    if (!ridge) return face(Q.map(([u, v]) => P(u, y1, v)), roof);
    const l = P(-1, y1 + ridge, 0), r = P(1, y1 + ridge, 0);
    face([P(-1, y1, 1), P(1, y1, 1), r, l], roof); face([P(1, y1, -1), P(-1, y1, -1), l, r], roof); face([P(1, y1, 1), P(1, y1, -1), r], wall); face([P(-1, y1, -1), P(-1, y1, 1), l], wall);
  };
  const house = (x: number, z: number, w: number, d: number, h: number, turn: number, wall: RGB, roof: RGB, ridge = 0) => { const y = high(x, z); box(x, z, w, d, y - 3, y + h, turn, wall, roof, ridge); };
  house(1166, 894, 20, 14, 4, -0.5, WHITE, TILE, 3); house(1059, 921, 11, 8, 3, 0, WHITE, TILE, 2); house(1115, 926, 19, 7, 3.4, 0.25, WHITE, WHITE);
  house(1208, 979, 13, 11, 3.5, 0.9, WHITE, WHITE, 3); house(1102, 838, 30, 16, 5, 0.1, GREY, WHITE); house(954, 879, 40, 11, 3.4, 0.24, GREY, GREY, 1.5);
  // 배를 대는 곳: 남쪽 선착장과 북쪽의 뜬 부두
  const dock = (a: number[], b: number[], w: number, top = SEA + 1, c = GREY) => box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), w, SEA - 1, top, Math.atan2(b[1] - a[1], b[0] - a[0]), c);
  dock([961, 918], [959, 930], 4, SEA + 2); dock([959, 930], [950, 956], 9, SEA + 1.2, WOOD);
  dock([794, 698], [781, 676], 3.5); dock([781, 676], [821, 653], 3.5); dock([821, 653], [838, 690], 3); dock([844, 654], [861, 690], 6, SEA + 1.4, WOOD); box(864, 647, 17, 11, SEA - 1, SEA + 4.5, -0.5, WHITE);
  { // 출렁다리: 잔디광장 앞 물가를 따라 놓인 노란 다리
    const a = [783, 874], b = [922, 889], turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 2, SEA + 3, SEA + 3.5, turn, YELLOW);
    for (let i = 0; i <= 4; i++) for (const e of [-1.3, 1.3]) { const t = i / 4; box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + e, 0.6, 0.6, SEA - 1, SEA + 9, turn, YELLOW); }
  }
  const g = new BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['tint', tint]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(v), 3));
  g.setIndex(idx);

  // 숲: 북쪽 비탈은 소나무가 빽빽하고, 남쪽은 넓은잎나무가 섞여 있다.
  let seed = 31; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), gap = level === 'low' ? 6.5 : 4.8, plants: (Plant & { y: number })[] = [];
  const built = [[1166, 894, 14], [1059, 921, 9], [1115, 926, 12], [1208, 979, 11], [1102, 838, 19], [954, 879, 20]], bare = [lawn, quay, field, garden];
  for (let z = Z; z < Z + M * S; z += gap) for (let x = X; x < X + N * S; x += gap) {
    const a = x + (rnd() - 0.5) * gap, b = z + (rnd() - 0.5) * gap, c = rnd(), turn = rnd() * 6.28, size = rnd();
    if (!inPolygon(a, b, data.shore) || nearest(a, b, data.shore, true).d < 4.5 || nearest(a, b, data.walk).d < 2.6 || bare.some((p) => inPolygon(a, b, p)) || built.some(([u, v, r]) => Math.hypot(a - u, b - v) < r)) continue;
    const pine = c < (b < 745 || a < 790 ? 0.85 : 0.4), kind: Kind = pine ? (c * 50 % 1 < 0.5 ? 'pine' : 'pine2') : c > 0.92 ? 'ash' : 'zelkova';
    if (!pine && size < 0.35) continue;
    plants.push({ kind, x: a, z: b, y: high(a, b) - 0.3, turn, size: pine ? 0.7 + size * 0.4 : 0.55 + size * 0.4 });
  }
  const group = new Group();
  group.add(new Mesh(g, isleMaterial()), grove(plants, new Sphere(new Vector3(985, 15, 840), 330)));
  return group;
}
