// 처음 온 사람에게 보여 주는 오프닝의 카메라 길: 하늘에서 마창대교를 지나 바다를 스치고, 다리를 건너는 트램을 따라가다 떠올라 섬 전체를 본다.
// three.js를 쓰지 않아 검사에서 바로 불러온다.
import { up } from './ground.ts';

/** [초, 카메라의 x, y, z, 보는 곳의 x, y, z]. 보는 곳이 비어 있으면 트램을 본다. */
type Key = [t: number, x: number, y: number, z: number, look?: [number, number, number]];
const START: Key[] = [
  [0, 2490, 285, 3077, [1700, 470, 1817]],
  [1.7, 2372, 190, 2889, [1500, 190, 1500]],
  [3.3, 2170, 106, 2566, [900, 60, 1000]],          // 두 주탑 사이, 상판 위
  [4.7, 1390, 44, 1700, [300, 40, 500]],
  [6, 620, 17, 1130, [-20, 36, 440]],
  [7.2, 90, 11, 890, [-260, 12, 540]],              // 섬의 남쪽 끝을 돌아
  [8.2, -215, 9, 712],
  [9.2, -296, 8, 560],
  [10.4, -312, 9, 496],                             // 다리를 건너는 트램 곁에서 늦추고
  [12.6, -318, 21, 474],                            // 지나간 트램을 뒤에서 보며 떠오른다
  [14.2, -284, 42, 462, [-150, 18, 330]],
];
const WIDE: Key[] = [[15.7, -70, 82, 440, [-20, 30, 170]], [17.1, 360, 114, 450, [-20, 46, 110]], [18.8, 1000, 128, 335, [-10, 72, 90]], [22.4, 1040, 133, 300, [-10, 74, 90]]];
/** 세로 화면에서는 섬의 긴 쪽을 따라 보아야 다 들어온다. */
const TALL: Key[] = [[15.7, -110, 105, 590, [-50, 30, 220]], [17.1, 340, 205, 980, [-20, 50, 190]], [18.8, 1020, 320, 1480, [-50, 110, 130]], [22.4, 1055, 330, 1525, [-50, 112, 130]]];

/** 이름이 떠오르고 물가의 빛이 도는 때, 객실로 넘어가는 때(초) */
export const CUE = { glow: [17.4, 20.2], name: 18.7, board: 22.4 };
/** 트램이 정류장까지 남은 거리. 전망 장면이 시작될 때까지 초속 24 m로 달린다. */
export const tramLeft = (t: number) => 745 - 24 * (t - 8.8);
const tramSpot = (t: number) => { const p = up.at(up.berths[0] - up.way * (tramLeft(t) + 11)); return [p.x, 2.4, p.z]; };

const mixKeys = (tall: boolean) => [...START, ...(tall ? TALL : WIDE)].map(([t, x, y, z, look]) => [t, x, y, z, ...(look ?? tramSpot(t))]);
const paths = { wide: mixKeys(false), tall: mixKeys(true) };
/** 시각 t의 카메라 [x, y, z, 보는 x, y, z]. 점 사이를 빠르기가 끊기지 않게 잇는다(에르미트 곡선). */
export function flightAt(t: number, tall = false): number[] {
  const k = tall ? paths.tall : paths.wide, q = Math.max(0, Math.min(k.at(-1)![0], t));
  let i = 0; while (i < k.length - 2 && k[i + 1][0] <= q) i++;
  const a = k[i], b = k[i + 1], h = b[0] - a[0], s = (q - a[0]) / h, s2 = s * s, s3 = s2 * s;
  // 이웃한 두 구간의 빠르기를 시간으로 무게 둔 기울기. 느린 쪽의 세 배를 넘지 않게 해서 지나쳤다가 되돌아오지 않는다.
  const slope = (j: number, c: number) => {
    if (j === 0) return (0.6 * (k[1][c] - k[0][c])) / (k[1][0] - k[0][0]);
    if (j === k.length - 1) return 0;
    const h0 = k[j][0] - k[j - 1][0], h1 = k[j + 1][0] - k[j][0], u = (k[j][c] - k[j - 1][c]) / h0, v = (k[j + 1][c] - k[j][c]) / h1;
    return u * v <= 0 ? 0 : Math.sign(u) * Math.min(Math.abs(u * h1 + v * h0) / (h0 + h1), 3 * Math.abs(u), 3 * Math.abs(v));
  };
  const at = [1, 2, 3, 4, 5, 6].map((c) => (2 * s3 - 3 * s2 + 1) * a[c] + (s3 - 2 * s2 + s) * h * slope(i, c) + (3 * s2 - 2 * s3) * b[c] + (s3 - s2) * h * slope(i + 1, c));
  // 트램을 보는 동안에는 사이값 대신 지금 트램의 자리를 본다.
  const on = Math.max(0, Math.min(1, (q - 7.2) / 1, (14.4 - q) / 2.4)), w = on * on * (3 - 2 * on);
  if (w > 0) { const p = tramSpot(q); for (const c of [0, 1, 2]) at[3 + c] += (p[c] - at[3 + c]) * w; }
  return at;
}
/** 화면의 세로 화각(도). 전망 장면에서는 좁은 화면에도 섬이 다 들어오게 넓힌다. */
export function flightFov(t: number, aspect: number): number {
  const half = aspect < 1 ? Math.max(0.466, 0.31 / aspect) : Math.max(0.466, 0.72 / aspect), k = Math.max(0, Math.min(1, (t - 13.5) / 4)), s = k * k * (3 - 2 * k);
  return (Math.atan(0.466 + (half - 0.466) * s) * 360) / Math.PI;
}
