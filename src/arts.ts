// 글의 본문을 읽고 새로 그린 포스터 그림. 실제 영화의 포스터나 장면을 옮기지 않고, 그 글이 말한 것을 그린다.
// 그림 칸은 가로 100, 세로 104로 보고 그린다.
type C = CanvasRenderingContext2D;
const T = '#1f4a4d', t = '#3c7472', B = '#b9492f', b = '#dd7f4d', Y = '#e9a94b', P = '#ecc9a4', p = '#d99a72', L = '#f4dcb0', K = '#232626', k = '#45484a', N = '#12292c';

const fill = (c: C, color: string, d: string) => { c.fillStyle = color; c.fill(new Path2D(d)); };
const line = (c: C, color: string, w: number, d: string, dash: number[] = []) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.setLineDash(dash); c.stroke(new Path2D(d)); c.setLineDash([]); };
const dot = (c: C, color: string, x: number, y: number, r: number, ry = r) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, 7); c.fill(); };
const sky = (c: C, ...colors: string[]) => { const g = c.createLinearGradient(0, 0, 0, 104); colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v)); c.fillStyle = g; c.fillRect(0, 0, 100, 105); };
const inside = (c: C, d: string, draw: () => void) => { c.save(); c.clip(new Path2D(d)); draw(); c.restore(); };
const stars = (c: C, n: number, top: number) => { for (let i = 0; i < n; i++) dot(c, L, (i * 61.8 + 7) % 100, (i * 37.3 + 5) % top, 0.25 + (i % 4) * 0.13); };

export const ARTS: Record<string, (c: C) => void> = {
  // 엔조: 찬란한 여름 풍경, 달아오른 소년, 멀리 떨어진 블라드
  'wp-enzo'(c) {
    sky(c, B, b, Y, L);
    dot(c, '#f7e6bd', 56, 42, 25); dot(c, '#fff4d6', 56, 42, 19);
    fill(c, T, 'M0 62H100V105H0Z');
    for (let i = 0; i < 8; i++) { const w = 20 - i * 1.6 + (i % 2) * 7; fill(c, i < 3 ? L : Y, `M${56 - w} ${64 + i * 3.6}h${w * 2}v${0.8 + i * 0.1}h${-w * 2}Z`); }
    fill(c, N, 'M0 66L29 66.6V68.6L0 70Z'); for (const x of [6, 15, 24]) fill(c, N, `M${x} 68h1.2v8h-1.2Z`);
    dot(c, N, 24, 54.4, 1.5); fill(c, N, 'M22.3 57Q24 55.6 25.7 57L26 62 25.2 62 25 66.8H24.2L24 62.6 23.6 66.8H22.8L22.6 62 21.9 62Z');
    fill(c, P, 'M46 91H100V105H46Z'); fill(c, p, 'M46 91H100V93.4H46Z');
    fill(c, K, 'M69 91C67 80 69 71 75 69.5 82 69 86 75 86 91Z'); fill(c, K, 'M71 74C64 79 61 84 60 91H65C66 86 69 83 74 80Z');
    dot(c, K, 75.4, 62.6, 6, 6.6); fill(c, K, 'M69 61C68 54 76 52 80 55 84 57 82 64 81 66 80 60 74 62 69 61Z'); fill(c, b, 'M70.4 78Q77 76 85.3 78L85.7 84Q77 82 69.3 84Z');
  },
  // 디스클로저 데이: 폭로했지만 알맹이는 가려진 채 이어지는 추격전
  'wp-disclosure-day'(c) {
    sky(c, N, T, t); stars(c, 34, 60);
    dot(c, L, 50, 31, 24); dot(c, '#fff1cf', 50, 31, 21.5);
    [[34, 18, 22], [60, 18, 7], [31, 24.5, 12], [47, 24.5, 21], [31, 31, 30], [33, 37.5, 9], [45, 37.5, 22], [38, 44, 17]].forEach(([x, y, w]) => { c.fillStyle = K; c.fillRect(x, y, w, 3.3); });
    fill(c, '#183a3d', 'M0 66Q20 54 42 63T100 57V105H0Z'); fill(c, N, 'M0 74Q30 64 60 72T100 68V105H0Z');
    fill(c, '#b9a27c', 'M57 69C73 74 75 77 53 81 27 86 26 92 44 105H78C52 95 50 90 67 86 92 80 86 73 59 69Z');
    line(c, N, 0.6, 'M70 75.4C70 79 42 84 40 90 40 95 52 100 60 105', [2.4, 2.6]);
    const car = (x: number, y: number, r: number, s: number, body: string) => { c.save(); c.translate(x, y); c.rotate(r); c.scale(s, s); c.fillStyle = 'rgba(255,238,190,.75)'; c.beginPath(); c.moveTo(4, -1.7); c.lineTo(17, -6); c.lineTo(17, 6); c.lineTo(4, 1.7); c.fill(); fill(c, body, 'M-5 -2.4Q0 -3 5 -2.2Q5.8 0 5 2.2Q0 3 -5 2.4Q-5.6 0 -5 -2.4Z'); fill(c, N, 'M-2.4 -1.9H1.8V1.9H-2.4Z'); c.restore(); };
    car(74, 75.5, 3.5, 0.6, B); car(44, 94, -1.9, 1.15, K);
  },
  // 악마는 프라다를 입는다 2: 저널리즘의 위기를 입은 패션, 신문지로 지은 드레스
  'wp-the-devil-wears-prada-2'(c) {
    sky(c, '#e3b98f', P); fill(c, p, 'M0 90H100V105H0Z'); dot(c, 'rgba(90,45,25,.28)', 52, 95, 31, 3.2);
    line(c, K, 1.3, 'M50 15V11.5C50 10 54 10 54 7.2 54 4.6 50.4 3.6 48.6 5.8'); line(c, K, 1.7, 'M34.5 23.5L50 15 65.5 23.5');
    const dress = 'M37.5 20.5C38 30 44 32 50 32 56 32 62 30 62.5 20.5L66 22C67 33 63 38 60.5 47 68 62 78 78 84 92 62 99 38 99 16 92 22 78 32 62 39.5 47 37 38 33 33 34 22Z';
    fill(c, '#f6f0e2', dress);
    inside(c, dress, () => {
      c.fillStyle = K; for (const [x, y, w, h] of [[36, 35, 28, 2.4], [30, 57, 40, 3.4], [18, 78, 34, 2.6]]) c.fillRect(x, y, w, h);
      c.fillStyle = '#8c877b'; for (let col = 0; col < 7; col++) for (let y = 24; y < 97; y += 1.9) { if ((y > 33 && y < 39) || (y > 55 && y < 62) || (y > 76 && y < 82 && col < 4)) continue; c.fillRect(13 + col * 11.4, y, 9.4 - ((col * 7 + Math.round(y)) % 4), 0.62); }
      c.fillStyle = k; c.fillRect(47.2, 64, 20.8, 12); c.fillStyle = '#b7b0a0'; c.beginPath(); c.moveTo(47.2, 76); c.lineTo(54, 68); c.lineTo(58, 72); c.lineTo(62, 66.5); c.lineTo(68, 76); c.fill();
      c.fillStyle = 'rgba(60,40,25,.16)'; for (const d of ['M50 48L38 98H29Z', 'M52 48L62 98H55Z', 'M58 48L80 94 73 97Z']) c.fill(new Path2D(d));
    });
    fill(c, B, 'M39 44.6Q50 48 61 44.6L61 49Q50 52.4 39 49Z'); fill(c, B, 'M58 48L68 60 64.4 61.6 56 49.6Z');
  },
  // 프로젝트 헤일메리: 홀로 남은 우주에서 만난 두 존재의 동지애
  'wp-project-hail-mary'(c) {
    sky(c, '#0f2023', N, T); stars(c, 60, 104);
    const g = c.createRadialGradient(50, 32, 3, 50, 32, 40); g.addColorStop(0, 'rgba(244,190,110,.75)'); g.addColorStop(1, 'rgba(244,190,110,0)'); c.fillStyle = g; c.fillRect(0, 0, 100, 80);
    dot(c, L, 50, 32, 9.5); for (let i = 0; i < 16; i++) dot(c, b, 61 + i * 2.5, 29 - Math.sin(i / 5) * 15, 0.95 - i * 0.045);
    fill(c, '#0d1c1f', 'M0 88Q50 79 100 88V105H0Z');
    // 우주 비행사
    fill(c, '#efe7d6', 'M17 58Q27 53 36 58L37 74 36 86H29L27.6 76 26 86H18.6L16.6 74Z'); fill(c, '#cbbfa8', 'M12.6 59.6H17.6V74H12.6Z'); line(c, '#efe7d6', 5, 'M34 61L46 58.5');
    dot(c, '#efe7d6', 27, 47.5, 9.2); fill(c, K, 'M24 43.2Q33 40 35.2 46 35.4 51.6 31 53 25 53 24 50Z'); line(c, Y, 0.9, 'M30.4 44.2Q33.4 44.6 33.6 47.4'); fill(c, B, 'M20.5 63h6v3.4h-6Z');
    // 돌처럼 생긴 동지
    fill(c, '#8a5f43', 'M64 62L73 55.6 84 58.4 87.6 67 80 74.4 68 73Z'); fill(c, '#a97a57', 'M64 62L73 55.6 76 63.6 68 73Z'); fill(c, '#6c4833', 'M76 63.6L87.6 67 80 74.4 68 73Z');
    for (const d of ['M67 62L60 56.6 52.6 58.4', 'M69 71L61 75 59 86', 'M74 73L72 80 74 87', 'M80 72L85 78 84 87', 'M85 66L93 71 94 86']) line(c, '#8a5f43', 3.3, d);
    dot(c, L, 49.4, 58.4, 1.3);
  },
  // 호퍼스: 고속도로가 밀려오는 할머니의 연못, 동물을 쫓는 소리
  'wp-hoppers'(c) {
    sky(c, '#e8c98f', L); dot(c, '#fbeecb', 24, 20, 8);
    fill(c, '#8ba283', 'M0 46Q22 32 48 42T100 36V105H0Z'); fill(c, t, 'M0 58Q30 47 58 55T100 50V105H0Z');
    fill(c, k, 'M100 17L46 33V38L100 25Z'); fill(c, '#777870', 'M100 17L46 33V34.2L100 19Z'); for (const [x, y, w] of [[90, 26, 4], [73, 30, 3.2], [59, 34, 2.6]]) fill(c, '#5b5d5a', `M${x} ${y}h${w}V54h${-w}Z`);
    fill(c, K, 'M46 31.5L37 27V42L46 38Z'); for (let i = 0; i < 3; i++) line(c, B, 1.5, `M${33 - i * 6} ${29 - i * 2.6}Q${28 - i * 7} 34.5 ${33 - i * 6} ${40 + i * 2.6}`);
    dot(c, T, 52, 84, 43, 17); dot(c, '#2b5f61', 52, 83, 39, 14.4);
    for (const r of [29, 21, 13]) { c.strokeStyle = '#7fa69c'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(52, 85, r, r * 0.35, 0, 0, 7); c.stroke(); }
    fill(c, '#6b4229', 'M40 86C39 73 44 67 52 67 60 67 65 73 64 86Q52 89.6 40 86Z'); dot(c, '#6b4229', 43.4, 69, 2.6); dot(c, '#6b4229', 60.6, 69, 2.6); dot(c, '#a8764c', 52, 79.6, 6.4, 5); dot(c, K, 52, 76.6, 2.1, 1.5); dot(c, K, 46.6, 74, 1.1); dot(c, K, 57.4, 74, 1.1); fill(c, '#fff4d6', 'M50.4 82h3.2v3.2h-3.2Z');
    line(c, Y, 0.9, 'M52 67V61'); dot(c, Y, 52, 60, 1.5);
    for (const [x, h] of [[7, 32], [11, 26], [91, 30], [95, 24]]) { line(c, N, 0.9, `M${x} 100Q${x + 1} ${100 - h / 2} ${x} ${100 - h}`); fill(c, '#6b4229', `M${x - 1.3} ${100 - h}h2.6v7h-2.6Z`); }
  },
  // 레이디 두아: 진짜와 가짜 사이의 명품
  'wp-the-art-of-sarah'(c) {
    c.fillStyle = B; c.fillRect(0, 0, 50, 105); c.fillStyle = L; c.fillRect(50, 0, 50, 105);
    const bag = 'M21 45H79L86 86Q86.6 90 82 90H18Q13.4 90 14 86Z', arm = 'M33 47C33 12 67 12 67 47', flap = 'M21 45H79L74 64Q50 72 26 64Z';
    inside(c, 'M0 0H50V105H0Z', () => { dot(c, 'rgba(50,10,5,.35)', 50, 92, 40, 3); line(c, '#4d1a10', 3.6, arm); fill(c, K, bag); fill(c, '#33383a', flap); line(c, '#6b6f6e', 0.5, 'M23.6 48L28.2 62.4Q50 69.6 71.8 62.4', [1.6, 1.2]); dot(c, Y, 33, 47, 2.2); });
    inside(c, 'M50 0H100V105H50Z', () => { for (const d of [arm, bag, flap]) line(c, B, 0.9, d, [2.6, 2.2]); dot(c, B, 67, 47, 1.2); });
    fill(c, Y, 'M45 61H55V73Q50 76 45 73Z'); fill(c, '#b57a25', 'M50 61H55V73Q52.6 75.4 50 75.4Z'); dot(c, K, 50, 67.6, 1.7);
    line(c, K, 0.6, 'M67 47Q76 52 80 60'); c.save(); c.translate(80, 60); c.rotate(-0.25); fill(c, '#fff8e8', 'M-5 3L0 -1 5 3V20H-5Z'); line(c, K, 0.5, 'M-5 3L0 -1 5 3V20H-5Z'); dot(c, K, 0, 3, 0.9); line(c, K, 0.7, 'M-2.6 9H2.6M-2.6 12.4H2.6'); c.restore();
  },
  // 왕과 사는 남자: 둥글게 흐르는 강과 산, 마을에 온 어린 왕
  'wp-the-kings-warden'(c) {
    sky(c, '#dca985', L); dot(c, '#fff1d2', 70, 24, 13);
    for (const [x, y, r, v] of [[14, 62, 25, '#9db0a0'], [55, 66, 28, '#86a095'], [92, 62, 24, '#9db0a0'], [30, 74, 24, t], [78, 76, 26, '#2f6264']] as [number, number, number, string][]) dot(c, v, x, y, r);
    fill(c, T, 'M0 78Q50 66 100 78V105H0Z');
    fill(c, '#c9dccf', 'M100 78C78 77 62 79 66 84 71 90 42 86 26 92 14 97 22 102 30 105H74C52 100 50 96 66 94 92 91 88 84 82 82 84 81 92 81 100 82Z');
    fill(c, '#6b4229', 'M15 74H37V85H15Z'); fill(c, N, 'M23 77h6v8h-6Z'); fill(c, '#d8b06a', 'M10 76C11 63 19 59 26 59 33 59 41 63 42 76 32 72 20 72 10 76Z'); line(c, '#a87f3f', 0.6, 'M26 59.4V72.4M18 62Q15 68 14.6 74M34 62Q37 68 37.4 74');
    const man = (x: number, s: number, coat: string, hat: () => void) => { c.save(); c.translate(x, 91); c.scale(s, s); fill(c, coat, 'M-5 0C-5 -9 -3 -12.4 0 -12.4 3 -12.4 5 -9 5 0Z'); dot(c, '#e3b48c', 0, -14.6, 2.5); hat(); c.restore(); };
    man(50, 1.05, '#fbf5e6', () => { dot(c, K, 0, -16.2, 2.5, 1.5); dot(c, K, 0, -18.4, 1); });
    man(63, 1.15, '#9a5a38', () => { dot(c, K, 0, -16.2, 5, 0.9); fill(c, K, 'M-2.2 -16.2L-1.8 -20H1.8L2.2 -16.2Z'); });
  },
  // 로마의 휴일: 껌껌한 영화관의 큰 화면으로 다시 본 흑백영화
  'cinema-81'(c) {
    sky(c, '#191919', '#0f0f0f'); fill(c, '#dedbd3', 'M9 11H91V61H9Z');
    inside(c, 'M9 11H91V61H9Z', () => {
      dot(c, '#f6f4ee', 72, 22, 6); dot(c, '#c2beb5', 20, 62, 24, 12); dot(c, '#cbc7be', 84, 62, 22, 9);
      fill(c, '#8b8880', 'M24 26Q50 20 70 27V30L80 38V61H20V27Z'); fill(c, '#a5a198', 'M24 26Q50 20 70 27V29.4Q50 23 24 28.6Z');
      for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) { const x = 23.4 + i * 6.3, y = 32 + r * 10; if (r || i < 7) fill(c, '#3f3d39', `M${x} ${y + 6.6}V${y + 1.6}Q${x + 2} ${y - 1.6} ${x + 4} ${y + 1.6}V${y + 6.6}Z`); }
      fill(c, '#6d6a63', 'M9 58H91V61H9Z');
    });
    const g = c.createLinearGradient(0, 61, 0, 104); g.addColorStop(0, 'rgba(222,219,211,.3)'); g.addColorStop(1, 'rgba(222,219,211,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(9, 61); c.lineTo(91, 61); c.lineTo(104, 104); c.lineTo(-4, 104); c.fill();
    for (let r = 0; r < 3; r++) for (let i = -1; i < 8 - r; i++) { const w = 12 + r * 2.4, x = 4 + i * (w + 1.4) + (r % 2) * 5, y = 71 + r * 10.5; fill(c, ['#3c3a37', '#2b2a28', '#1b1a19'][r], `M${x} ${y + 14}V${y + 2.4}Q${x} ${y} ${x + 2.4} ${y}H${x + w - 2.4}Q${x + w} ${y} ${x + w} ${y + 2.4}V${y + 14}Z`); }
    for (const [x, y, s] of [[43, 78, 4], [56.5, 77.6, 4.3]]) { dot(c, '#080808', x, y, s, s * 1.12); fill(c, '#080808', `M${x - 7} ${y + 12}Q${x - 6} ${y + 5} ${x} ${y + 4.4}Q${x + 6} ${y + 5} ${x + 7} ${y + 12}Z`); } fill(c, '#1b1a19', 'M33 88.6H67V92H33Z');
  },
  // 좀비딸: 웃음과 눈물 사이, 아빠와 달라진 딸이 사는 집
  'cinema-80'(c) {
    sky(c, '#28474b', t, '#c58a5c'); dot(c, L, 80, 17, 7); dot(c, '#31585b', 77, 15.4, 6.4);
    fill(c, N, 'M0 84Q50 76 100 84V105H0Z'); fill(c, '#7c3326', 'M14 41L50 19 86 41V45H14Z'); fill(c, '#9b4630', 'M14 41L50 19 50 23 20 42Z'); fill(c, '#d9c19a', 'M19 45H81V90H19Z'); fill(c, '#bfa47c', 'M19 45H81V47.6H19Z');
    fill(c, '#5b3422', 'M26 50H74V84H26Z'); fill(c, '#fbd98a', 'M28 52H72V82H28Z');
    fill(c, K, 'M33 82C33 70 35 66 40 65.6 45 66 47 70 47 82Z'); dot(c, K, 40, 60.6, 4.2, 4.8); line(c, K, 2.5, 'M45 70Q51 71 54.5 68.6');
    fill(c, '#3f5b3c', 'M58 82L60 69.6Q63 67.4 66 69.6L68.6 82Z'); dot(c, '#3f5b3c', 62.6, 64.8, 3.9, 4.3); fill(c, K, 'M58 66C57 58 62 58.4 65 59 69 60 68 68 69 72 66 70 66 64 64 62.4 62 62 60 63 58 66Z'); line(c, '#3f5b3c', 2, 'M60.6 71.4L55 69.4 54 72M60.4 73.6L55.4 74.6 54.6 77');
    line(c, '#5b3422', 1.4, 'M50 52V82'); fill(c, '#5b3422', 'M25 82H75V85H25Z'); for (const x of [33, 67]) { dot(c, '#3c7472', x, 82, 4, 2.6); }
    for (let i = 0; i < 12; i++) fill(c, '#e4d4b4', `M${2 + i * 8.4} 89h3.6v12h-3.6Z`); fill(c, '#e4d4b4', 'M0 92H100V94H0Z');
  },
  // 케이팝 데몬 헌터스: 기와지붕 위의 무대, 노래로 여는 문
  'cinema-79'(c) {
    sky(c, '#2b1f33', '#5a2d3c', B);
    c.globalAlpha = 0.5; for (const [x, a, v] of [[20, 42, Y], [50, 50, L], [80, 58, b]] as [number, number, string][]) fill(c, v, `M${a - 1} 74L${x - 13} 0H${x + 13}L${a + 1} 74Z`); c.globalAlpha = 1;
    dot(c, '#fff1d2', 50, 30, 15); for (let i = 0; i < 15; i++) { const h = 3 + Math.abs(Math.sin(i * 1.3)) * 15; fill(c, B, `M${38.9 + i * 1.5} ${30 - h / 2}h.8v${h}h-.8Z`); }
    for (const [x, h] of [[34, 15], [50, 18], [66, 15]]) { fill(c, N, `M${x - 3.6} 72L${x - 2.6} ${72 - h + 5}Q${x} ${72 - h + 3} ${x + 2.6} ${72 - h + 5}L${x + 3.6} 72Z`); dot(c, N, x, 72 - h + 1.6, 2.3); line(c, N, 1.3, `M${x + 2} ${72 - h + 6}L${x + 6} ${72 - h - 1}`); }
    fill(c, N, 'M20 71H80V75H20Z'); fill(c, '#1b3134', 'M20 75H80C84 83 92 87 102 88L100 92C70 88 30 88 0 92L-2 88C8 87 16 83 20 75Z');
    for (let i = 0; i < 17; i++) line(c, '#35595b', 0.7, `M${22 + i * 3.5} 75.6L${6 + i * 5.5} 89`); for (let i = 0; i < 17; i++) dot(c, '#4f7a78', 5 + i * 5.62, 89.6 - Math.sin((i / 16) * 3.14) * 1.4, 1.5);
    fill(c, '#7c3326', 'M10 92H90V105H10Z'); for (let i = 0; i < 6; i++) fill(c, '#fbd98a', `M${14 + i * 12.4} 95h9.6v10h-9.6Z`); for (let i = 0; i < 6; i++) line(c, '#7c3326', 0.7, `M${17.2 + i * 12.4} 95V105M${20.4 + i * 12.4} 95V105M${14 + i * 12.4} 99.4h9.6`);
  },
  // 엘리오: 무전기로 우주에 말을 거는 아이
  'cinema-78'(c) {
    sky(c, '#14262f', T, t, '#d99a72'); stars(c, 46, 64);
    dot(c, Y, 72, 25, 11); inside(c, 'M61 25a11 11 0 1 0 22 0a11 11 0 1 0 -22 0', () => { fill(c, b, 'M58 27Q72 21 86 26V31Q72 26 58 32Z'); fill(c, B, 'M58 34Q72 30 86 33V35.4Q72 32.6 58 37Z'); }); c.save(); c.translate(72, 25); c.rotate(-0.35); c.strokeStyle = L; c.lineWidth = 1.5; c.beginPath(); c.ellipse(0, 0, 19, 5, 0, 0.1, 3.05); c.stroke(); c.restore();
    for (let i = 0; i < 5; i++) { c.strokeStyle = L; c.globalAlpha = 0.95 - i * 0.16; c.lineWidth = 1.1; c.beginPath(); c.arc(30, 53, 5 + i * 6, -1.15, -0.15); c.stroke(); } c.globalAlpha = 1;
    fill(c, N, 'M0 92Q40 78 100 90V105H0Z'); line(c, N, 1.3, 'M25 88L30 53 35 88M26.4 79H33.6M27.6 71H32.4M28.6 63H31.4M26.4 79L32.4 71M33.6 79L27.6 71');
    fill(c, B, 'M52 88C52 77 54 73 59 72.6 64 73 66.4 77 66.4 88Z'); dot(c, '#e3b48c', 59.4, 66.4, 5); fill(c, K, 'M54 67C52.6 59 59 58 63 60 66 62 65 66 64.6 67 62 63.6 57 63 54 67Z'); line(c, L, 1.2, 'M54.6 65.6Q56 59 60.4 59.8 65 61 64.4 66'); dot(c, L, 54.8, 67, 1.7); fill(c, '#6b4229', 'M70 80H86V89H70Z'); dot(c, L, 74.4, 84.4, 2.4); line(c, L, 0.7, 'M79 82.6H84M79 85H84'); line(c, K, 0.9, 'M64 80Q68 78 70 82');
  },
  // 파과: 흠이 난 과일
  'cinema-76'(c) {
    sky(c, '#1a1b1c', K); fill(c, '#3a2a24', 'M0 76H100V105H0Z'); dot(c, 'rgba(0,0,0,.5)', 52, 86, 34, 5);
    fill(c, b, 'M50 30C66 20 86 33 83 57 81 76 64 86 50 86 36 86 19 76 17 57 14 33 34 20 50 30Z'); inside(c, 'M50 30C66 20 86 33 83 57 81 76 64 86 50 86 36 86 19 76 17 57 14 33 34 20 50 30Z', () => { dot(c, '#e9a06a', 34, 46, 20, 24); dot(c, '#b9492f', 84, 62, 24, 38); dot(c, '#6a2a1e', 65, 58, 12, 10); dot(c, '#42180f', 66, 59, 7.5, 6); line(c, '#8f3a26', 1.1, 'M50 30C43 44 42 66 50 86'); });
    line(c, '#6b4229', 2, 'M50 31Q49 23 54 18'); fill(c, t, 'M54 20C62 9 74 11 80 17 72 25 62 26 54 20Z'); line(c, T, 0.6, 'M54 20Q66 16 79 17');
    fill(c, '#d9d5ca', 'M8 92.6L62 89.4 62 93.6Q30 97 8 92.6Z'); fill(c, '#8f2c1c', 'M62 88.6H92Q94 91.4 92 94.4H62Z'); dot(c, L, 69, 91.5, 0.8); dot(c, L, 84, 91.5, 0.8);
  },
  // 파라노이드 키드 & 안경: 언덕 위의 집이 비치는 안경과 맴도는 생각
  'cinema-72'(c) {
    sky(c, '#e4d4b4', L); for (let i = 0; i < 7; i++) { c.strokeStyle = '#d9bf8f'; c.lineWidth = 1; c.beginPath(); c.arc(50 + (i % 2) * 2, 50, 10 + i * 9, i, i + 5.2); c.stroke(); }
    const eye = (x: number, draw: () => void) => { c.save(); c.beginPath(); c.arc(x, 52, 19, 0, 7); c.clip(); draw(); c.restore(); c.strokeStyle = K; c.lineWidth = 3; c.beginPath(); c.arc(x, 52, 19, 0, 7); c.stroke(); };
    eye(27, () => { c.fillStyle = '#7fa69c'; c.fillRect(0, 30, 50, 45); dot(c, '#fff1d2', 36, 42, 4); fill(c, T, 'M5 71Q27 50 50 71V80H5Z'); fill(c, '#f6f0e2', 'M21.6 52H32.4V62H21.6Z'); fill(c, B, 'M19.6 52.6L27 45 34.4 52.6Z'); fill(c, K, 'M25.6 56.6h2.8v5.4h-2.8Z'); });
    eye(73, () => { c.fillStyle = T; c.fillRect(50, 30, 50, 45); let d = 'M73 52'; for (let a = 0; a < 20; a += 0.3) d += `L${73 + Math.cos(a) * a * 0.86} ${52 + Math.sin(a) * a * 0.86}`; line(c, Y, 1.1, d); dot(c, L, 73, 55, 3.4, 4.6); dot(c, L, 73, 49, 2.6); });
    line(c, K, 3, 'M45.4 48Q50 43 54.6 48M8.6 47L1 42M91.4 47L99 42');
  },
  // 페니키안 스킴: 칸칸이 넘쳐나는 현란함, 뜻은 끝내 모를 상자
  'cinema-71'(c) {
    sky(c, '#dca544', Y); fill(c, '#7c3326', 'M8 8H92V96H8Z');
    const cell = (i: number, j: number, color: string, draw: () => void) => { c.save(); c.translate(10.4 + i * 26.9, 10.4 + j * 28.1); c.fillStyle = color; c.fillRect(0, 0, 25.4, 26.9); c.beginPath(); c.rect(0, 0, 25.4, 26.9); c.clip(); draw(); c.restore(); };
    cell(0, 0, '#7fa69c', () => { fill(c, L, 'M3 14L22 9.6 23.6 11.4 16 14.6 12 21H10L11.6 15.6 6 16.4 3.4 19H2Z'); });
    cell(1, 0, L, () => { dot(c, B, 12.7, 13.4, 9); dot(c, L, 12.7, 13.4, 7.2); line(c, K, 1, 'M12.7 8.4V13.4L16.4 15.4'); });
    cell(2, 0, T, () => { fill(c, p, 'M2 24L12.7 7 23.4 24Z'); fill(c, b, 'M12.7 7L23.4 24H15Z'); });
    cell(0, 1, P, () => { fill(c, '#6b4229', 'M4 10.4H21.4V21.6H4Z'); line(c, '#6b4229', 1.4, 'M9.6 10V7.4H15.8V10'); fill(c, Y, 'M11 14.4h3.4v3H11Z'); });
    cell(1, 1, K, () => { dot(c, L, 12.7, 10.6, 5.4); dot(c, K, 12.7, 10.6, 3); fill(c, L, 'M11.5 15h2.4v3.6h-2.4Z'); dot(c, L, 12.7, 21.8, 1.6); fill(c, K, 'M5 8H11.4V14H5Z'); });
    cell(2, 1, '#9db0a0', () => { fill(c, K, 'M7 16L8 7.6H17.4L18.4 16Z'); fill(c, K, 'M2.8 16H22.6V18.4H2.8Z'); fill(c, B, 'M7.3 13.2H18.1L18.4 16H7Z'); });
    cell(0, 2, T, () => { for (let i = 0; i < 4; i++) { fill(c, [Y, B, L, '#7fa69c'][i], `M${3.6 + i * 4.8} ${7 + (i % 2) * 2}h4v20h-4Z`); } });
    cell(1, 2, '#7fa69c', () => { fill(c, L, 'M6 27V13Q6 6 12.7 6 19.4 6 19.4 13V27Z'); fill(c, B, 'M8 27V13.4Q8 8 12.7 8 17.4 8 17.4 13.4V27Z'); dot(c, L, 15.4, 18, 0.9); });
    cell(2, 2, L, () => { line(c, K, 1.4, 'M5 9L12.7 20 20.4 9'); dot(c, B, 5, 9, 2.6); dot(c, T, 20.4, 9, 2.6); dot(c, Y, 12.7, 20, 2.6); });
  },
  // 미야자키 하야오: 자연과 평화를 사랑한 이상주의자가 남긴 고민의 흔적, 연필에서 자란 나무
  'cinema-70'(c) {
    sky(c, '#8fb3ab', '#cfdcc4', L);
    for (const [x, y, r] of [[14, 30, 7], [22, 27, 9], [32, 31, 7], [80, 17, 6], [88, 19, 7]]) dot(c, '#fbf5e6', x, y, r, r * 0.62);
    fill(c, '#7d9a72', 'M0 82Q30 70 62 80T100 76V105H0Z');
    fill(c, '#5f8264', 'M0 92Q40 82 100 92V105H0Z');
    for (const [x, y, r, v] of [[36, 40, 14, '#2f6264'], [64, 40, 15, '#2f6264'], [50, 28, 17, t], [44, 46, 12, t], [60, 48, 11, '#4c8479'], [42, 30, 9, '#4c8479'], [57, 24, 8, '#5d9484']] as [number, number, number, string][]) dot(c, v, x, y, r);
    line(c, '#6b4229', 1.8, 'M50 58L42 46M50 54L59 42'); fill(c, Y, 'M46 52H54V84H46Z'); fill(c, '#c98a35', 'M51.4 52H54V84H51.4Z'); fill(c, '#f2c777', 'M46 52H48.4V84H46Z'); fill(c, L, 'M46 84H54L50 95Z'); fill(c, K, 'M48.4 90.6H51.6L50 95Z');
    line(c, K, 0.8, 'M50 95C60 100 72 92 66 90 60 89 60 99 78 97 86 96 88 92 93 94'); line(c, '#fbf5e6', 0.9, 'M8 54Q20 48 27 54T12 60M76 58Q88 52 92 58');
  },
  // 씨너스: 죄인들: 첫날 밤의 주점, 블루스에 이끌려 문밖에 선 그림자들
  'cinema-69'(c) {
    sky(c, '#1c1517', '#4d1a10', B); dot(c, b, 50, 32, 21); dot(c, Y, 50, 32, 17);
    fill(c, '#1c1517', 'M0 78Q50 72 100 78V105H0Z'); fill(c, '#2c1f1c', 'M23 52L50 40 77 52V56H23Z'); fill(c, '#4a2c20', 'M27 56H73V88H27Z'); for (let i = 0; i < 7; i++) line(c, '#331d16', 0.5, `M27 ${60 + i * 4}H73`);
    fill(c, '#fbd98a', 'M42 62H58V88H42Z'); fill(c, '#fbd98a', 'M30.6 63H38V73H30.6ZM62 63H69.4V73H62Z'); fill(c, 'rgba(251,217,138,.35)', 'M42 88H58L70 104H30Z');
    fill(c, '#1c1517', 'M47 88V75Q47 71.4 50 71.4 53 71.4 53 75V88Z'); dot(c, '#1c1517', 50, 68.8, 2.3); fill(c, '#1c1517', 'M46.6 67.6H53.4V68.4H46.6Z'); dot(c, B, 48.6, 80.4, 3); dot(c, B, 51.4, 78.2, 2.2); line(c, B, 1, 'M52 77.6L57.4 73');
    for (const [x, y, s] of [[9, 101, 1.25], [20, 99, 1.1], [81, 99, 1.1], [92, 101, 1.25]]) { dot(c, '#0c0909', x, y - 19 * s, 2.8 * s, 3.2 * s); fill(c, '#0c0909', `M${x - 5 * s} 105L${x - 4.4 * s} ${y - 12 * s}Q${x} ${y - 18 * s} ${x + 4.4 * s} ${y - 12 * s}L${x + 5 * s} 105Z`); dot(c, b, x - 1.1 * s, y - 19.4 * s, 0.5); dot(c, b, x + 1.1 * s, y - 19.4 * s, 0.5); }
  },
};
