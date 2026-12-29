// 마산의 해. 한국 시간으로 해의 자리를 구하고, 그 높이에 맞는 하늘과 빛의 색을 고른다.
import { Color, Vector3 } from 'three/webgpu';

export type When = 'now' | 'day' | 'dusk' | 'night';
const D = Math.PI / 180, LAT = 35.18 * D, LON = 128.57;

export function sunAt(when: When, now = new Date()): { alt: number; az: number } {
  if (when === 'day') return { alt: 44, az: 218 };
  if (when === 'dusk') return { alt: 4.2, az: 247 };
  if (when === 'night') return { alt: -24, az: 300 };
  const days = now.getTime() / 864e5 - 10957.5, g = (357.529 + 0.98560028 * days) * D, q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = 23.439 * D;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const h = (280.46062 + 360.98564737 * days + LON) * D - ra;
  const alt = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(h));
  return { alt: alt / D, az: (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT)) / D + 180 + 360) % 360 };
}

//        높이, 하늘 위,   하늘 끝,   햇빛,     세기, 하늘빛,   세기, 해 둘레,  세기, 밤
const KEY: [number, string, string, string, number, string, number, string, number, number][] = [
  [-14, '#0b101b', '#2a3140', '#b4c2de', 0.34, '#76839c', 0.5, '#000000', 0, 1],
  [-5, '#16233f', '#6b5a66', '#9db4e0', 0.16, '#6b7da8', 0.6, '#ff8a4a', 0.35, 0.9],
  [1, '#33507e', '#e2a179', '#ff9a5a', 1.1, '#a5a6bd', 0.95, '#ff9a52', 0.9, 0.55],
  [8, '#3f6fa8', '#ecc9a2', '#ffc58c', 2.6, '#b3c0d4', 1.2, '#ffc07a', 0.7, 0.08],
  [25, '#4a83c2', '#cfdde6', '#ffeedd', 3.5, '#cddbe8', 1.8, '#fff0d6', 0.4, 0],
  [60, '#3f78bd', '#c8d9e6', '#fff6ea', 3.8, '#cfdde9', 1.9, '#fff4e0', 0.35, 0],
];
export interface Light { dir: Vector3; sun: Color; sunPower: number; zenith: Color; horizon: Color; hemi: Color; hemiPower: number; glow: Color; night: number }
export function lightFor(alt: number, az: number): Light {
  let i = 1;
  while (i < KEY.length - 1 && KEY[i][0] < alt) i++;
  const a = KEY[i - 1], b = KEY[i], t = Math.max(0, Math.min(1, (alt - a[0]) / (b[0] - a[0])));
  const c = (k: number) => new Color(a[k] as string).lerp(new Color(b[k] as string), t), v = (k: number) => (a[k] as number) + ((b[k] as number) - (a[k] as number)) * t;
  // 해가 지면 같은 쪽에 낮은 달을 둔다.
  const up = alt < -5 ? 38 : Math.max(alt, 1.5), w = (alt < -5 ? 150 : az) * D;
  return {
    dir: new Vector3(Math.sin(w) * Math.cos(up * D), Math.sin(up * D), -Math.cos(w) * Math.cos(up * D)),
    sun: c(3), sunPower: v(4), zenith: c(1), horizon: c(2), hemi: c(5), hemiPower: v(6), glow: c(7).multiplyScalar(v(8)), night: v(9),
  };
}
