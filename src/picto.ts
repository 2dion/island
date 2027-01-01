// 안내판의 그림 표시. 글을 읽지 못해도 알아보도록 면으로만 그린다. 칸은 48×48이고 even-odd로 구멍을 낸다. |로 나눈 조각은 따로 칠해 겹친 곳에 구멍이 나지 않는다.
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, bar = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const SHAPES = {
  cinema: bar(4, 10, 40, 28) + [7, 15, 21, 27, 33, 39].map((x) => bar(x, 12.5, 3, 3.5) + bar(x, 32, 3, 3.5)).join('') + 'M20 18.5l10 5.5l-10 5.5z',
  library: 'M4 11q11-4 18.5 1v27q-8-4.500-18.500-1zM44 11q-11-4-18.500 1v27q8-4.500 18.500-1z',
  museum: bar(5, 8, 38, 32) + bar(9, 12, 30, 24) + 'M11 34l8-12l6 8l4-5l8 9z' + dot(32, 17.5, 2.6),
  convention: bar(6, 7, 36, 20) + bar(10, 11, 28, 12) + dot(12, 34, 3.4) + dot(24, 34, 3.4) + dot(36, 34, 3.4) + 'M6.500 44q0-5.500 5.500-5.500t5.500 5.500zM18.500 44q0-5.500 5.500-5.500t5.500 5.500zM30.500 44q0-5.500 5.500-5.500t5.500 5.500z',
  arena: 'M17 9l23-4v27h-4v-16.500l-15 2.600v18.900h-4z|' + dot(15, 37, 6) + '|' + dot(34, 33, 6),
  wellness: dot(24, 9, 5) + 'M6 17l12 2h12l12-2v5l-11 3v7l8 12h-5.500l-9.500-11l-9.500 11h-5.500l8-12v-7l-11-3z',
  observatory: 'M14 8h20l4 8h-28zM12 18h24l-4 5h-16zM21 25h6l3 19h-12z',
  port: 'M22 5h4v6h8v9l8 3l-5 13h-26l-5-13l8-3v-9h8zM18 15v3.500l6-2.200l6 2.200v-3.500zM5 39q5 4 9.500 0t9.500 0t9.500 0t9.500 0v4q-5 4-9.500 0t-9.500 0t-9.500 0t-9.500 0z',
  tram: 'M12 9q0-3 3-3h18q3 0 3 3v25q0 3-3 3h-18q-3 0-3-3zM15.500 11v11h17v-11z' + dot(18, 30, 2.4) + dot(30, 30, 2.4) + 'M15 39h4l-3 5h-4zM29 39h4l3 5h-4z',
  shuttle: 'M5 13q0-3 3-3h32q3 0 3 3v22h-38zM8.500 14v9h9v-9zM20 14v9h9v-9zM31.500 14v9h8v-9z|' + dot(14, 36, 5) + '|' + dot(34, 36, 5),
  walk: dot(25, 7.500, 4.500) + 'M21 14h7l4 7l7 3l-1.500 4l-9-3.500l-1.500-2.500l-1 7l6 6l1.500 10h-5l-1.500-8l-6-5l-3 7l-7 6.500l-3-3.500l6-6l4-15l-4 2.500l-1 7h-4.500l1.500-9.500z',
  bridge: 'M4 30h40v5h-40zM8 35h4v8h-4zM36 35h4v8h-4zM22 6h4v24h-4zM20.500 10l-14 18h3.500l10.500-12.500zM27.500 10l14 18h-3.500l-10.500-12.500z',
  square: dot(24, 24, 19) + dot(24, 24, 14) + dot(24, 24, 5),
} as const;
export type Picto = keyof typeof SHAPES;
/** (x, y)에서 한 변이 size인 칸에 그린다. */
export function picto(c: CanvasRenderingContext2D, kind: Picto, x: number, y: number, size: number) {
  c.save(); c.translate(x, y); c.scale(size / 48, size / 48); for (const d of SHAPES[kind].split('|')) c.fill(new Path2D(d), 'evenodd'); c.restore();
}
