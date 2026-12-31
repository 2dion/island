// 섬의 윤곽과, 꺾인 선을 다루는 작은 셈. 땅(ground.ts)과 다리(bridge.ts)가 함께 쓴다.
import site from './site.json' with { type: 'json' };

export const outline = site.outline as number[][];
export const inPolygon = (x: number, z: number, poly: number[][]) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
};
export const nearest = (x: number, z: number, line: number[][], closed = false) => {
  let best = { d: Infinity, x: 0, z: 0, i: 0 };
  for (let i = 0; i < line.length - (closed ? 0 : 1); i++) {
    const [ax, az] = line[i], [bx, bz] = line[(i + 1) % line.length], vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
    const px = ax + vx * t, pz = az + vz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, x: px, z: pz, i };
  }
  return best;
};

/** 꺾인 선을 옆으로 d만큼 옮긴다(가는 쪽의 왼쪽이 +). */
export function offset(line: number[][], d: number, closed = false): number[][] {
  const n = line.length;
  return line.map((p, i) => {
    const a = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const u1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, u2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    let nx = (p[1] - a[1]) / u1 + (b[1] - p[1]) / u2, nz = -(p[0] - a[0]) / u1 - (b[0] - p[0]) / u2;
    const m = Math.hypot(nx, nz) || 1; nx /= m; nz /= m;
    const cos = Math.max(0.5, a === p || b === p ? 1 : (nx * (p[1] - a[1])) / u1 - (nz * (p[0] - a[0])) / u1);
    return [p[0] + (nx * d) / cos, p[1] + (nz * d) / cos];
  });
}

const area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % outline.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
/** 안쪽이 왼쪽이면 1 */
export const inward = area > 0 ? -1 : 1;
export const inset = (d: number) => offset(outline, inward * d, true);
