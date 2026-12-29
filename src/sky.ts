// 마산의 해. 한국 시간으로 해의 자리를 구하고, 그 높이에 맞는 찍은 하늘과 빛의 세기를 고른다.
import { Color, Vector3 } from 'three/webgpu';
import skies from './skies.json' with { type: 'json' };

export type When = 'now' | 'day' | 'dusk' | 'night';
const D = Math.PI / 180, LAT = 35.18 * D, LON = 128.57;

export function sunAt(when: When, now = new Date()): { alt: number; az: number } {
  if (when === 'day') return { alt: 44, az: 218 };
  if (when === 'dusk') return { alt: 8.5, az: 243 };
  if (when === 'night') return { alt: -24, az: 300 };
  const days = now.getTime() / 864e5 - 10957.5, g = (357.529 + 0.98560028 * days) * D, q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = 23.439 * D;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const h = (280.46062 + 360.98564737 * days + LON) * D - ra;
  const alt = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(h));
  return { alt: alt / D, az: (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT)) / D + 180 + 360) % 360 };
}

export type SkyName = keyof typeof skies;
//  이 높이부터, 하늘 그림,  햇빛 세기, 하늘 밝기, 눈의 밝기, 밤
const KEY: [number, SkyName, number, number, number, number][] = [
  [20, 'high', 5.4, 1, 0.73, 0],
  [10, 'low', 4.6, 1, 0.98, 0],
  [-1, 'dusk', 4.4, 1.1, 1.2, 0.35],
  [-9, 'blue', 0.16, 1, 1.6, 0.85],
  [-91, 'night', 0.3, 1.25, 1.9, 1],
];
export interface Light { sky: SkyName; dir: Vector3; az: number; lift: [number, number]; sun: Color; amb: Color; gain: number; expose: number; night: number }
export function lightFor(alt: number, az: number): Light {
  const [, sky, power, gain, expose, night] = KEY.find((k) => alt >= k[0])!, s = skies[sky];
  // 해가 지면 해가 진 쪽의 노을빛을, 밤에는 남동쪽 높이 뜬 달을 쓴다.
  const up = sky === 'night' ? 48 : sky === 'blue' ? 14 : Math.max(alt, 2), w = (sky === 'night' ? 150 : az) * D;
  return {
    sky, az: w, lift: [up, s.alt], gain, expose, night,
    dir: new Vector3(Math.sin(w) * Math.cos(up * D), Math.sin(up * D), -Math.cos(w) * Math.cos(up * D)),
    sun: new Color(...(s.sun as [number, number, number])).multiplyScalar(power), amb: new Color(...(s.sky as [number, number, number])).multiplyScalar(gain / 1.45),
  };
}
