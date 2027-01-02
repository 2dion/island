// 시네마테크: 구운 실내, 저절로 열리는 문, 다가가면 올라오는 키오스크, 게시판, 스크린, 바닥 안내.
import {
  BufferAttribute, BufferGeometry, BoxGeometry, CanvasTexture, Group, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry,
  Shape, ShapeGeometry, SRGBColorSpace, Vector3, type Material, type Object3D,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, texture, uniform } from 'three/tsl';
import { arrowMaterial, litProbe, baked, beamMaterial, clearGlass, curtainMaterial, outside, probe, ROOMS, tactileFloor, U, type Room } from './look';
import { put, scatter, type Part } from './models';
import { callers, doorY, buildSeating, buildTactile, buildWindows, floorAt, hallOf, HALLS, isHall, lift, LIFT, liftGates, onLift, plan, roomAt, split, POST, swing, type HallId, type Point, type RoomId } from './plan';
import { poster } from './poster';
import { firstLines, meta, type nextOf, type Post } from './posts';
import { FONT } from './type';
import { letters, PROPOSAL } from './signs';

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** 글자를 칸에 맞춰 줄바꿈해 쓰고, 다음 줄의 자리를 돌려준다. */
export function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number, lines: number, weight = 700, gap = 1.3): number {
  c.font = `${weight} ${size}px ${FONT}`;
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width <= width) { line = next; continue; }
    if (line) out.push(line);
    line = word;
    while (c.measureText(line).width > width) {
      let n = line.length;
      while (n > 1 && c.measureText(line.slice(0, n)).width > width) n--;
      out.push(line.slice(0, n)); line = line.slice(n);
    }
  }
  if (line) out.push(line);
  if (out.length > lines) { out.length = lines; out[lines - 1] = `${out[lines - 1].slice(0, -1)}…`; }
  for (const l of out) { c.fillText(l, x, y); y += size * gap; }
  return y;
}

/** 글자를 그려 넣는 판 */
class Panel {
  readonly tex: CanvasTexture;
  private c: CanvasRenderingContext2D;
  constructor(w: number, h: number, flip = true) {
    const el = document.createElement('canvas');
    el.width = w; el.height = h;
    this.c = el.getContext('2d')!;
    this.c.textBaseline = 'top';
    this.tex = new CanvasTexture(el);
    this.tex.colorSpace = SRGBColorSpace; this.tex.flipY = flip; this.tex.anisotropy = 8;
  }
  draw(f: Draw) { f(this.c, this.c.canvas.width, this.c.canvas.height); this.tex.needsUpdate = true; }
}

const INK = '#1d1b19', PAPER = '#f1eee6';

/** 바닥의 자리(x, z)가 구운 빛 그림의 어디인지: 그 자리를 덮는 바닥 삼각형에서 [x, z, 1]에 곱할 계수를 구한다. */
function floorLight(parts: Part[], mat: string, p: Point): number[][] {
  const v = new Vector3();
  for (const { geo, at } of parts.filter((q) => q.mat === mat)) {
    const pos = geo.attributes.position, uv = geo.attributes.uv1, ix = geo.index!;
    for (let i = 0; i < ix.count; i += 3) {
      const k = [0, 1, 2].map((j) => ix.getX(i + j)), q = k.map((j) => { v.fromBufferAttribute(pos, j).applyMatrix4(at); return [v.x, v.y, v.z]; });
      if (q.some((c) => Math.abs(c[1]) > 0.02)) continue;
      const [[ax, , az], [bx, , bz], [cx, , cz]] = q, det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1) continue;
      const s = ((p.x - ax) * (cz - az) - (cx - ax) * (p.z - az)) / det, t = ((bx - ax) * (p.z - az) - (p.x - ax) * (bz - az)) / det;
      if (s < -0.001 || t < -0.001 || s + t > 1.001) continue;
      return ['getX', 'getY'].map((f) => { const [a, b, c] = k.map((j) => uv[f as 'getX'](j)), gx = ((b - a) * (cz - az) - (c - a) * (bz - az)) / det, gz = ((c - a) * (bx - ax) - (b - a) * (cx - ax)) / det; return [gx, gz, a - gx * ax - gz * az]; });
    }
  }
  throw new Error(`${mat} 바닥을 찾지 못했다`);
}

/** 휠체어를 탄 사람 */
function wheelchair(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
  c.save(); c.translate(x, y); c.scale(k, k); c.strokeStyle = c.fillStyle; c.lineWidth = 11; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.arc(42, 14, 10, 0, 7); c.fill(); c.beginPath(); c.moveTo(42, 34); c.lineTo(45, 66); c.lineTo(74, 66); c.lineTo(88, 98); c.moveTo(43, 46); c.lineTo(66, 50); c.stroke();
  c.lineWidth = 8; c.beginPath(); c.arc(46, 78, 32, -2.2, 0.75, true); c.stroke(); c.restore();
}

interface Door { d: (typeof plan.doors)[number]; leaves: Object3D[]; turn: number; open: number }

export class Cinema {
  readonly group = new Group();
  readonly kioskScreens: Mesh[] = [];
  private rooms = {} as Record<Room, Group>;
  private shell = new Group(); // 바깥 껍데기
  private doors: Door[] = [];
  private heads: { group: Object3D[]; x: number; z: number; up: number }[] = [];
  private arrows: Mesh | null = null;
  private arrowMat = arrowMaterial();
  private stages = Object.fromEntries(HALLS.map((h) => [h, {
    panel: new Panel(1600, Math.round((1600 * hallOf(h).screen.h) / hallOf(h).screen.w)), on: uniform(0), drapes: [] as Object3D[], drawn: -1, beam: null as Mesh | null, cloth: null as Mesh | null,
  }])) as Record<HallId, { panel: Panel; on: any; drapes: Object3D[]; drawn: number; beam: Mesh | null; cloth: Mesh | null }>;
  private open = 0;     // 막이 걷힌 만큼
  private openTo = 0;
  private playing: HallId | null = null;
  private liftParts: Object3D | null = null;
  private gates: { q: Object3D; car: Object3D; wide: number; y: number; open: number; x: number; z: number }[] = [];
  /** 문이 움직이기 시작할 때 알린다. */
  onDoor: () => void = () => {};
  private kiosk = new Panel(512, 788, false);
  private schedule = new Panel(1280, 440);
  private posters = plan.boards.posters.x.map(() => new Panel(512, 734));
  private stills = plan.lobby.stills.x.map(() => new Panel(256, 366));
  private menu = new Panel(1488, 197);
  private echo = plan.boards.echo.z.map(() => new Panel(1056, 528));
  /** 키오스크가 올라오는 높이. 앉은 눈높이에서는 낮은 자리에 그대로 둔다. */
  rise = 0.35;

  build(parts: Record<string, Part[]>) {
    for (const r of ROOMS) {
      const g = this.rooms[r] = new Group();
      put(g, parts[r], (m) => baked(r, m)).forEach((m) => { m.receiveShadow = true; if (m.name === 'terrazzo') m.renderOrder = 2; });
      if (r === 'lobby') put(g, parts.slats, (m) => baked('lobby', m));
      if (!isHall(r) && r !== 'refuge') { // 갈아 낸 바닥에 비치는 방
        const mirror = new Group();
        mirror.scale.y = -1;
        put(mirror, parts[r], (m) => (m === 'terrazzo' ? null : baked(r, m, true)));
        if (r === 'lobby') put(mirror, parts.slats, (m) => baked('lobby', m, true));
        this.windowsInMirror(mirror, r);
        g.add(mirror); g.userData.mirror = mirror;
      }
      this.group.add(g);
    }
    put(this.shell, parts.ext, (m) => outside(m), true); this.group.add(this.shell);
    put(this.shell, parts.inlay, (m) => outside(m, 3.3)).forEach((m) => { m.renderOrder = 0.04; }); // 문 앞 바닥의 틈: 포장보다 위, 점자블록보다 아래
    put(this.group, parts.glass, () => clearGlass()).forEach((m) => { m.renderOrder = 5; });
    this.buildDoors();
    this.buildKiosks(parts);
    for (const h of HALLS) scatter(this.rooms[h], parts.chair, buildSeating(h).chairs.map(([x, y, z]) => new Matrix4().makeTranslation(x, y, z)), (m) => probe(h, h === 'hall2' && m === 'seat' ? 'seat2' : m));
    this.buildStages(parts);
    if (plan.tactile.shown) this.layTactile(parts);
    for (const to of [this.rooms.lobby, this.rooms.lobby.userData.mirror as Group]) put(to, parts.filmprops, (m) => probe('lobby', m)); // 영화 소품과 로비의 작은 가구
    this.buildBoards();
  }

  /** 점자블록을 방마다, 결마다 한 덩어리로 깐다. */
  private layTactile(parts: Record<string, Part[]>) {
    const tiles = buildTactile(), key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`, laid = new Set(tiles.map((t) => key(t.x, t.z))), seam = 0.014;
    // 이웃한 판이 없는 변마다 줄눈을 둘러, 바닥을 따내고 묻은 것처럼 보이게 한다.
    const edges = tiles.flatMap((t) => ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([a, b]) => !laid.has(key(t.x + a * 0.3, t.z + b * 0.3)))
      .map(([a, b]) => ({ x: t.x + a * (0.15 + seam / 2), z: t.z + b * (0.15 + seam / 2), y: 0.004, kind: 'edge' as const, hx: a ? seam / 2 : 0.15 + seam, hz: b ? seam / 2 : 0.15 + seam })));
    const all = [...tiles.map((t) => ({ ...t, hx: 0.15, hz: 0.15 })), ...edges];
    for (const room of ['outside', ...ROOMS] as const) for (const kind of ['edge', 'dot', 'x', 'z'] as const) {
      const list = all.filter((t) => t.kind === kind && roomAt({ x: t.x, z: t.z }) === room);
      if (!list.length) continue;
      const pos: number[] = [], at: number[] = [], index: number[] = [];
      for (const { x, z, y, hx, hz } of list) { const o = pos.length / 3; for (const [a, b] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { const u = x + a * hx, v = z + b * hz; pos.push(u, y, v); at.push(u + 300, v + 300); } index.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(at), 2)); g.setIndex(index); g.computeVertexNormals();
      const m = new Mesh(g, (room === 'outside' ? outside({ edge: 'tactedge', dot: 'tactile', x: 'tactx', z: 'tactz' }[kind], kind === 'edge' ? 3.5 : 4) : tactileFloor(room, kind, floorLight(parts[room], isHall(room) ? 'carpet' : 'terrazzo', list[0]))) as Material);
      m.receiveShadow = true; m.renderOrder = room === 'outside' ? 0.05 : 3; (room === 'outside' ? this.shell : this.rooms[room]).add(m);
    }
  }

  /** 막과 영사기의 빛줄기, 휠체어 승강기 */
  private buildStages(parts: Record<string, Part[]>) {
    const cloth = curtainMaterial();
    for (const h of HALLS) {
      const S = hallOf(h), st = this.stages[h], big = h === 'hall';
      for (const s of [-1, 1]) {
        // 묶은 모형은 제 크기로 되돌리는 행렬을 따로 가지므로, 늘이고 옮기는 일은 바깥 묶음이 맡는다.
        const m = new Group(); put(m, parts[big ? 'curtain' : 'curtain2'], () => cloth)[0].frustumCulled = false;
        this.rooms[h].add(m); m.userData.side = s;
        m.position.set(S.cx + s * (S.screen.w / 2 + (big ? 2.4 : 1.2)), big ? 0.52 : 0.27, S.screen.z + 0.6);
        st.drapes.push(m);
      }
      const p: number[] = [], P = S.port, z = S.screen.z + 0.1, lens = big ? 0.22 : 0.12;
      for (const k of [0.3, 0.44, 0.58, 0.7, 0.8, 0.88, 0.94, 1]) {
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], a = c.map(([u, v]) => [S.cx + u * lens * k, P.y + v * lens * k * 0.7, P.z]), b = c.map(([u, v]) => [S.cx + (u * S.screen.w * k) / 2, S.screen.y + S.screen.h / 2 + (v * S.screen.h * k) / 2, z]);
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; p.push(...a[i], ...a[j], ...b[j], ...a[i], ...b[j], ...b[i]); }
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
      st.beam = new Mesh(g, beamMaterial(h)); st.beam.frustumCulled = false; st.beam.renderOrder = 8; st.beam.visible = false; this.rooms[h].add(st.beam);
    }
    const l = plan.lift, g = this.liftParts = new Group(); g.position.set((l.x0 + l.x1) / 2, 0, (l.z0 + l.z1) / 2);
    const look = (m: string) => litProbe('hall', m); put(g, parts.lift, look); this.rooms.hall.add(g);
    // 아래층 문은 통로를 막지 않게 벽을 따라 미닫이로, 위층 문은 제자리에서 한쪽으로 접혀 열린다. 바닥이 그 층에 와 있고 사람이 다가올 때만 열린다.
    liftGates.forEach((b, i) => {
      const q = new Group(); put(q, parts.gate, look); this.rooms.hall.add(q);
      const long = (l.z1 - l.z0) / (l.x1 - l.x0); q.position.set(b.x0 + (i ? 0.05 : -0.04), b.y0, b.z0); q.rotation.y = -Math.PI / 2; q.scale.x = long;
      // 칸의 문. 바닥에 붙어 함께 움직이고, 한쪽으로 접힌다. 층의 문과 함께 열리고, 둘 다 닫혀야 움직인다.
      const car = this.gates[0]?.car ?? new Group(), wide = long * 0.97, hx = (l.x1 - l.x0) / 2 - 0.02, hz = (l.z1 - l.z0) / 2 - 0.02;
      if (!i) { put(car, parts.gate, look); g.add(car); car.scale.x = wide; car.position.set(-hx + 0.14, 0, -hz); car.rotation.y = -Math.PI / 2; }
      this.gates.push({ q, car, wide, y: b.y0, open: 0, x: l.x0, z: LIFT[1] });
    });
    // 층마다 벽에 단 부르는 단추. 아래층은 문 오른쪽 벽, 위층은 내리는 자리 곁의 뒷벽이다. 단추의 가운데가 바닥에서 1 m 안쪽이라 앉아서도 닿는다.
    const mark = (w: number, h: number, draw: Draw, to: Object3D, x: number, y: number, z: number, turn = Math.PI) => { const p = new Panel(w, h); p.draw(draw); const m = new MeshBasicNodeMaterial({ fog: false, transparent: true }); const t = texture(p.tex); m.colorNode = t.rgb; m.opacityNode = t.a; const q = new Mesh(new PlaneGeometry(0.1 * (w / 128), 0.1 * (h / 128)), m); q.position.set(x, y, z); q.rotation.y = turn; q.renderOrder = 1; to.add(q); };
    const arrow = (up: boolean, ink: string): Draw => (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = ink; c.beginPath(); const y = (v: number) => (up ? v : h - v); c.moveTo(w / 2, y(h * 0.3)); c.lineTo(w * 0.72, y(h * 0.66)); c.lineTo(w * 0.28, y(h * 0.66)); c.closePath(); c.fill(); };
    callers.forEach((b) => {
      const q = new Group(); put(q, parts.caller, look); q.position.set(b.x, b.y, b.z); q.rotation.y = b.turn; this.rooms.hall.add(q);
      mark(170, 190, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#1d1b19'; wheelchair(c, 42, 8, 0.95); c.textAlign = 'center'; write(c, b.y > 2 ? '내려가기' : '올라가기', w / 2, 142, w, 36, 1); }, q, 0, 0.075, -0.0185);
      mark(64, 64, arrow(b.y < 2, '#1d1b19'), q, 0, -0.045, -0.0335);
    });
    const face = (l.z1 - l.z0) / 2 - 0.02 - 0.114;
    mark(64, 64, arrow(true, '#1d1b19'), g, 0, 1.04, face - 0.0135); mark(64, 64, arrow(false, '#1d1b19'), g, 0, 0.94, face - 0.0135);
    [[1.04, '올라가기'], [0.94, '내려가기'], [0.82, '멈춤']].forEach(([y, t]) => mark(96, 44, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#fff'; write(c, t as string, 0, 10, w, 23, 1); }, g, -0.085, y as number, face - 0.002));
  }

  /** 비상구 표지와 방 이름. 표지는 불이 꺼져도 켜져 있다. */
  private buildSigns() {
    const exit = new Panel(512, 224);
    exit.draw((c, w, h) => {
      c.fillStyle = '#0a7a45'; c.fillRect(0, 0, w, h); c.strokeStyle = c.fillStyle = '#f4fff8'; c.lineCap = c.lineJoin = 'round';
      c.fillRect(26, 26, 150, 172); c.fillStyle = '#0a7a45'; c.strokeStyle = '#0a7a45'; // 문과 뛰어나가는 사람
      c.beginPath(); c.arc(112, 58, 14, 0, 7); c.fill(); c.lineWidth = 17;
      const line = (...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
      line(104, 86, 92, 126); c.lineWidth = 13; line(92, 128, 118, 148, 112, 182); line(90, 128, 76, 156, 46, 160); line(106, 88, 134, 104, 152, 94); line(100, 88, 72, 92, 62, 116);
      c.fillStyle = '#f4fff8'; write(c, '비상구', 204, 62, 300, 92, 1);
    });
    const lit = new MeshBasicNodeMaterial({ fog: false }); lit.colorNode = texture(exit.tex).rgb.mul(1.15);
    const put = (room: Room, m: MeshBasicNodeMaterial, w: number, h: number, d: { axis: string; at: number; c: number }, dir: number, y: number, off = 0.03) => {
      const q = new Mesh(new PlaneGeometry(w, h), m), t = plan.wall / 2 + off;
      if (d.axis === 'z') { q.position.set(d.c, y, d.at + dir * t); q.rotation.y = dir > 0 ? 0 : Math.PI; } else { q.position.set(d.at + dir * t, y, d.c); q.rotation.y = (dir * Math.PI) / 2; }
      this.rooms[room].add(q);
    };
    const go = new Panel(768, 174); go.draw((c, w, h) => { c.fillStyle = '#fff6e4'; c.fillRect(0, 0, w, h); c.fillStyle = '#26221d'; c.textAlign = 'center'; write(c, '나가는 곳', w / 2, 38, w, 100, 1); });
    const way = new MeshBasicNodeMaterial({ fog: false }); way.colorNode = texture(go.tex).rgb.mul(0.9);
    for (const d of plan.doors) if (d.id !== 'refuge') {
      const from = ([d.from, d.to].find(isHall) ?? [d.from, d.to].find((r) => r !== 'outside')) as Room, r = plan.rooms.find((q) => q.id === from)!;
      const dir = d.at > (d.axis === 'z' ? r.z0 + r.z1 : r.x0 + r.x1) / 2 ? -1 : 1, usual = isHall(from) && d.to === 'after' && !d.emergency; // 평소 나가는 문에는 밝은 '나가는 곳'을 함께 단다
      put(from, lit, 0.62, 0.27, usual ? { ...d, c: d.c + 0.78 * dir } : d, dir, d.h + 0.26, 0.06);
      if (usual) put(from, way, 1.5, 0.34, { ...d, c: d.c - 0.34 * dir }, dir, d.h + 0.26, 0.06);
    }
    const name = (text: string, w: number, h: number, d: { axis: string; at: number; c: number }, dir: number, y: number, off: number, room: Room = 'lobby') => {
      const p = new Panel(512, Math.round((512 * h) / w)), m = new MeshBasicNodeMaterial({ fog: false });
      p.draw((c, a, b) => { c.fillStyle = '#26221d'; c.fillRect(0, 0, a, b); c.fillStyle = '#f6efe2'; c.textAlign = 'center'; const s = Math.min(b * 0.6, (a * 0.84) / text.length); write(c, text, a / 2, (b - s) / 2, a, s, 1); });
      m.colorNode = texture(p.tex).rgb; put(room, m, w, h, d, dir, y, off);
    };
    const [one, two] = HALLS.map((h) => plan.doors.find((d) => d.id === h)!);
    name('1관', 1.5, 0.6, one, 1, 3.05, 0.09); name('2관', 1.5, 0.6, two, -1, 3.2, 0.03);
    name('퇴장 통로', 1.6, 0.42, plan.doors.find((d) => d.id === 'exit')!, 1, 2.92, 0.09);
    // 대피 공간: 상영관 쪽과 안쪽의 불 켜진 표지, 기다리는 법, 인터폰, 승강기의 비상 전원
    const R = plan.refuge, fire = plan.doors.find((d) => d.id === 'refuge')!;
    const chair = wheelchair;
    const glow = (p: Panel, k = 1.15) => { const m = new MeshBasicNodeMaterial({ fog: false }); m.colorNode = texture(p.tex).rgb.mul(k); return m; };
    const safe = new Panel(640, 224); safe.draw((c, w, h) => { c.fillStyle = '#0a7a45'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4fff8'; chair(c, 34, 44, 1.25); write(c, '대피 공간', 190, 62, 440, 92, 1); });
    put('hall', glow(safe), 0.77, 0.27, fire, 1, R.top + fire.h + 0.26, 0.06);
    const how = new Panel(1050, 600); how.draw((c, w, h) => {
      c.fillStyle = '#0a7a45'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4fff8'; chair(c, 50, 46, 1.2); write(c, '대피 공간', 200, 74, 800, 92, 1);
      ['방화문을 닫고 경사로로 나갑니다.', '도움이 필요하면 표시된 자리에서 기다립니다.', '인터폰 단추를 눌러 직원을 부릅니다.'].forEach((t, i) => { c.beginPath(); c.arc(82, 282 + i * 104, 32, 0, 7); c.fill(); c.fillStyle = '#0a7a45'; c.textAlign = 'center'; write(c, `${i + 1}`, 82, 260 + i * 104, 60, 44, 1); c.textAlign = 'left'; c.fillStyle = '#f4fff8'; write(c, t, 140, 260 + i * 104, w - 170, 42, 1); });
    });
    put('refuge', glow(how, 0.95), R.board.w, R.board.w * 600 / 1050, { axis: 'z', at: -12, c: -20.5 }, -1, R.board.y);
    const call = new Panel(512, 200); call.draw((c, w, h) => { c.fillStyle = '#f4f3ef'; c.fillRect(0, 0, w, h); c.fillStyle = '#7c2f28'; c.textAlign = 'center'; write(c, '비상 인터폰', w / 2, 38, w, 66, 1); c.fillStyle = '#26221d'; write(c, '누르고 말하세요', w / 2, 126, w, 44, 1); });
    put('refuge', glow(call, 0.8), 0.41, 0.16, { axis: 'x', at: -19, c: R.phone }, -1, R.top + 1.5);
    const spare = new Panel(512, 128); spare.draw((c, w, h) => { c.fillStyle = '#0a7a45'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4fff8'; c.beginPath(); c.moveTo(62, 14); c.lineTo(34, 70); c.lineTo(56, 70); c.lineTo(46, 114); c.lineTo(82, 52); c.lineTo(58, 52); c.closePath(); c.fill(); write(c, '비상 전원 연결', 108, 36, 390, 54, 1); });
    put('hall', glow(spare), 0.6, 0.15, { axis: 'x', at: plan.lift.x0, c: LIFT[1] }, -1, 2.68, -0.17);
    name('휠체어석 승강기', 1.3, 0.24, { axis: 'x', at: plan.lift.x0, c: LIFT[1] }, -1, 2.42, -0.17, 'hall');
  }

  private windowsInMirror(mirror: Object3D, r: Room) {
    const m = new MeshBasicNodeMaterial({ fog: false, side: 2 });
    m.colorNode = U.sky.mul(0.9);
    for (const w of buildWindows()) {
      if (r === 'after' || w.x0 === -22 || (w.x0 === 24 && w.z1 < 0)) continue;
      const wide = Math.max(w.x1 - w.x0, w.z1 - w.z0), q = new Mesh(new PlaneGeometry(wide, w.y1 - w.y0), m);
      q.position.set((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2);
      if (w.x0 === w.x1) q.rotation.y = Math.PI / 2;
      mirror.add(q);
    }
  }

  private buildDoors() {
    // 바닥에 비치는 문: 닫힌 모습으로 둔다.
    for (const d of plan.doors) for (const r of [d.from, d.to]) {
      const mirror = (this.rooms[r as Room]?.userData.mirror) as Group | undefined;
      if (!mirror) continue;
      const glass = d.id === 'main', m = new MeshBasicNodeMaterial({ fog: false, side: 2 });
      m.colorNode = glass ? U.sky.mul(0.8) : color('#7d5a38');
      const q = new Mesh(new PlaneGeometry(d.w + 0.2, d.h), m);
      if (d.axis === 'z') q.position.set(d.c, d.h / 2, d.at); else { q.position.set(d.at, d.h / 2, d.c); q.rotation.y = Math.PI / 2; }
      mirror.add(q);
    }
    const glass = clearGlass();
    for (const d of plan.doors) {
      const solid = d.id !== 'main', way = d.emergency, skin = (d.to === 'after' || d.to === 'refuge' ? d.to : d.from === 'refuge' ? d.from : 'lobby') as Room, one = d.w < 1.2, y = doorY(d), out = [d.from, d.to].includes('outside'), inner = [d.from, d.to].find(isHall) ?? (out ? d.from : undefined), face = inner && solid ? { room: inner as Room, out, axis: d.axis, at: d.at, dir: -swing(d) } : undefined, leaves: Object3D[] = [], turn = solid ? swing(d) : 0;
      const wide = split(d), pair = wide ? (d.w - POST) / 2 + 0.03 : d.w; // 넓은 문은 가운데 기둥을 두고 두 짝씩 단다
      const lw = one ? d.w : pair / 2, h = solid ? d.h - 0.03 : d.h + 0.03; // 유리문의 위는 벽 속으로 조금 들어가 틈이 보이지 않는다
      for (const shift of wide ? [-1, 1].map((e) => (e * (d.w + POST - 0.06)) / 4) : [0]) for (const s of one ? [1] : [-1, 1]) {
        const box = (x0: number, x1: number, y0: number, y1: number, t = 0.05) => new BoxGeometry(x1 - x0, y1 - y0, t).translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
        const frame = solid
          ? mergeGeometries([box(0.002, lw - 0.03, 0.008, h, 0.07)])
          : mergeGeometries([box(0, 0.07, 0.01, h), box(lw - 0.07, lw + 0.06, 0.01, h), box(0.07, lw - 0.07, 0.01, 0.13), box(0.07, lw - 0.07, h - 0.08, h)]);
        const leaf = new Mesh(frame, solid ? probe(skin, way ? 'zinc' : 'timber', face) : probe('lobby', 'bronze'));
        if (solid) leaf.add(new Mesh(mergeGeometries([0.035 + 0.006, -(0.035 + 0.006)].map((z) => (way ? box(0.1, lw - 0.1, 0.95, 1.07, 0.05) : box(0.12, 0.17, 0.9, 2.1, 0.02)).translate(0, 0, z)).concat([0.037, -0.037].map((z) => box(0.03, lw - 0.06, 0.03, 0.28, 0.004).translate(0, 0, z)))), probe(skin, way ? 'steel' : 'bronze', face)));
        else {
          const g = new Mesh(box(0.07, lw - 0.07, 0.13, h - 0.08, 0.01), glass); g.renderOrder = 6; leaf.add(g);
          // 유리문에 부딪히지 않게 눈높이마다 띠를 둔다.
          leaf.add(new Mesh(mergeGeometries([box(0.07, lw - 0.07, 1.0, 1.03, 0.014), box(0.07, lw - 0.07, 1.5, 1.53, 0.014)]), probe('lobby', 'white')));
        }
        const hold = new Group();
        if (d.axis === 'z') hold.position.set(d.c + shift, y, d.at); else { hold.position.set(d.at, y, d.c + shift); hold.rotation.y = Math.PI / 2; }
        const flip = new Group(); flip.scale.x = s; if (one) flip.position.x = -d.w / 2; // 좁은 문은 외짝이다
        hold.add(flip); this.group.add(hold);
        if (solid) { // 여닫이: 돌쩌귀는 열리는 쪽 벽면 가까이에 있다
          const hinge = new Group(); hinge.position.set(lw - 0.03, 0, turn * (plan.wall / 2 - 0.04)); leaf.position.x = 0.03 - lw; hinge.add(leaf); flip.add(hinge); leaves.push(hinge);
        } else { flip.add(leaf); leaves.push(leaf); }
      }
      if (solid) { // 벽 두께를 감싸는 문틀. 옆방을 그리지 않을 때에도 문틈으로 바깥이 비치지 않게 한다.
        const w = d.w / 2, t = plan.wall / 2 + 0.01, side = (x: number) => new BoxGeometry(0.03, d.h, t * 2).translate(x, d.h / 2, 0);
        const trim = new Mesh(mergeGeometries([side(-w + 0.013), side(w - 0.013), ...(wide ? [new BoxGeometry(POST, d.h, t * 2).translate(0, d.h / 2, 0)] : []), new BoxGeometry(d.w, 0.03, t * 2).translate(0, d.h - 0.013, 0)]), probe(skin, 'bronze', face));
        if (d.axis === 'z') trim.position.set(d.c, y, d.at); else { trim.position.set(d.at, y, d.c); trim.rotation.y = Math.PI / 2; }
        this.group.add(trim);
      }
      this.doors.push({ d, leaves, turn, open: 0 });
    }
  }

  private buildKiosks(parts: Record<string, Part[]>) {
    const face = new MeshBasicNodeMaterial({ fog: false });
    face.colorNode = texture(this.kiosk.tex).rgb;
    const look = (m: string) => (m === 'screen' ? face : probe('lobby', m)) as Material;
    for (const k of plan.kiosks) {
      const pair: Object3D[] = [];
      for (const to of [this.rooms.lobby, this.rooms.lobby.userData.mirror as Group]) {
        const base = new Group(), head = new Group();
        base.position.set(k.x, 0, k.z); base.add(head);
        put(base, parts.kiosk_base, look);
        const made = put(head, parts.kiosk_head, look);
        if (to === this.rooms.lobby) this.kioskScreens.push(...made);
        to.add(base); pair.push(head);
      }
      this.heads.push({ group: pair, x: k.x, z: k.z, up: 0 });
    }
  }

  private board(room: Room, p: Panel, w: number, h: number, x: number, y: number, z: number, turn: number, light: number) {
    const m = new MeshBasicNodeMaterial({ fog: false });
    m.colorNode = texture(p.tex).rgb.mul(color('#fff1de')).mul(light);
    const mesh = new Mesh(new PlaneGeometry(w, h), m);
    mesh.position.set(x, y, z); mesh.rotation.y = turn;
    this.rooms[room].add(mesh);
    const mirror = this.rooms[room].userData.mirror as Group | undefined;
    if (mirror) { const c = mesh.clone(); mirror.add(c); }
  }

  /** 바깥 이름의 세 가지 안 */
  private nameSign(kind: string) {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new Mesh(new BoxGeometry(w, h, d), outside('bronze') as Material); b.position.set(x, y, z); b.castShadow = true; this.group.add(b); };
    const c = plan.canopies[0];
    const small = () => { const e = letters('Cinematheque', 0.19, 0.012, '#f3ede0'); e.position.set(c.x0 + 0.35, c.y0 + 0.075, c.z1 + 0.002); this.group.add(e); };
    if (kind === 'a') { // 정문 처마 위에 세운 글자
      const n = letters('시네마테크', 1.3, 0.14, '#2b2622', 2.2, false, 0.2); n.position.set(-n.userData.width / 2, c.y1 + 0.24, c.z1 - 0.5); this.group.add(n);
      box(n.userData.width + 0.1, 0.06, 0.06, 0, c.y1 + 0.13, c.z1 - 0.43); for (const x of [-3, -1, 1, 3]) box(0.05, 0.12, 0.05, x, c.y1 + 0.05, c.z1 - 0.43); small();
    } else if (kind === 'b') { // 1관의 큰 벽 위쪽
      const n = letters('시네마테크', 4.2, 0.25, '#f3ede0', 1.5, false, 0.5); n.position.set(-17.6, 21.6, 0.5); this.group.add(n); small();
    } else { // 네 면에 이름을 쓴 기둥. 한 변 70 cm, 높이 일곱 칸
      const [x, z] = [-7.95, 20.3], s = 0.7, h = s * 7; box(s, h, s, x, h / 2 + 0.03, z); box(s - 0.08, 0.03, s - 0.08, x, 0.015, z);
      for (let i = 0; i < 4; i++) { const t = new Group(); t.position.set(x, 0, z); t.rotation.y = (i * Math.PI) / 2; const n = letters('시네마테크', 0.58, 0.02, '#f3ede0', 1.9, true); n.position.set(0, h - 0.72, s / 2); t.add(n); const e = letters('Cinematheque', 0.088, 0.008, '#f3ede0'); e.position.set(-e.userData.width / 2, 1.2, s / 2); t.add(e); this.group.add(t); }
    }
  }
  private buildBoards() {
    this.buildSigns();
    if (PROPOSAL && PROPOSAL !== 'old') this.nameSign(PROPOSAL); else {
    // 정문 처마 위의 이름. 밤에는 스스로 빛난다.
    const name = new Panel(1024, 160);
    name.draw((c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; write(c, '시네마테크', w / 2, 14, w, 124, 1); c.textAlign = 'left'; });
    const nm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), letters = texture(name.tex);
    nm.opacityNode = letters.a;
    const sign = new Mesh(new PlaneGeometry(9, 9 * 160 / 1024), nm); sign.position.set(-12, 5.3, 14.22); sign.renderOrder = 3; this.group.add(sign); // 바깥의 이름은 이것 하나만 둔다
    nm.colorNode = mix(color('#3a332c'), color('#ffe4bd').mul(1.7), U.night);
    }
    const { schedule: s, posters: p, echo: e } = plan.boards, t = plan.wall / 2;
    this.board('lobby', this.schedule, s.x1 - s.x0, s.y1 - s.y0, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, t + 0.085, 0, 0.95);
    p.x.forEach((x, i) => this.board('lobby', this.posters[i], p.w, p.y1 - p.y0, x, (p.y0 + p.y1) / 2, t + 0.095, 0, 0.85));
    const L = plan.lobby, M = L.menu;
    this.stills.forEach((panel, i) => this.board('lobby', panel, L.stills.w, L.stills.y1 - L.stills.y0, L.stills.x[i], (L.stills.y0 + L.stills.y1) / 2, 14 - t - 0.03, Math.PI, 0.72)); // 남쪽 창 사이의 작은 포스터
    this.menu.draw((c, w, h) => {
      c.fillStyle = '#171513'; c.fillRect(0, 0, w, h); c.textAlign = 'center';
      [['커피', '진하게, 연하게, 우유와 함께'], ['음료', '차, 과일 음료, 탄산'], ['팝콘', '소금, 버터, 캐러멜'], ['빵과 과자', '오늘 구운 것']].forEach(([a, b], i) => { const x = (w * (i + 0.5)) / 4; if (i) { c.fillStyle = '#4a443c'; c.fillRect((w * i) / 4, 30, 2, h - 60); } c.fillStyle = '#ffcf9a'; write(c, a, x, 38, w / 4 - 30, 52, 1); c.fillStyle = '#d8cfbf'; write(c, b, x, 118, w / 4 - 20, 24, 1, 500); });
      c.textAlign = 'left';
    });
    this.board('lobby', this.menu, M.z1 - M.z0, M.y1 - M.y0, 24 - t - 0.19, (M.y0 + M.y1) / 2, (M.z0 + M.z1) / 2, -Math.PI / 2, 1.05);
    e.z.forEach((z, i) => this.board('after', this.echo[i], e.w, e.y1 - e.y0, 19 + t + 0.065, (e.y0 + e.y1) / 2, z, Math.PI / 2, 0.3 + 0.08 * i));
    // 스크린: 쉴 때는 흰 천, 글이 걸리면 제목이 비치고, 앉아 읽을 때는 어두운 바탕이 된다.
    for (const h of HALLS) {
      const sc = hallOf(h).screen, st = this.stages[h], m = new MeshBasicNodeMaterial({ fog: false });
      m.colorNode = mix(color('#d9d5cb').mul(U.house.mul(0.42).add(0.02)), texture(st.panel.tex).rgb, st.on);
      const mesh = new Mesh(new PlaneGeometry(sc.w, sc.h), m);
      mesh.position.set(hallOf(h).cx, sc.y + sc.h / 2, sc.z); this.rooms[h].add(mesh); st.cloth = mesh;
    }
  }

  /** 키오스크, 상영 시간표, 포스터에 실제 글 제목을 쓴다. */
  setPosts(posts: Post[]) {
    this.kiosk.draw((c, w, h) => {
      c.fillStyle = PAPER; c.fillRect(0, 0, w, h);
      c.fillStyle = INK; write(c, '어떤 글을 읽을까요?', 36, 48, w - 72, 46, 2);
      let y = 190;
      for (const p of posts.slice(0, 4)) {
        if (y > h - 280) break; // 아래 단추와 겹치지 않게
        c.fillStyle = '#c9c4b8'; c.fillRect(36, y, w - 72, 2);
        c.fillStyle = INK; const next = write(c, p.title, 36, y + 22, w - 72, 32, 2);
        c.fillStyle = '#6a665d'; write(c, meta(p), 36, next + 2, w - 72, 24, 1, 400);
        y = next + 52;
      }
      c.fillStyle = '#b8420f'; c.beginPath(); c.roundRect(36, h - 126, w - 72, 86, 10); c.fill();
      c.fillStyle = '#fff'; c.textAlign = 'center'; write(c, posts.length > 4 ? `${posts.length}편에서 고르기` : '눌러서 고르기', w / 2, h - 101, w, 32, 1); c.textAlign = 'left';
    });
    this.schedule.draw((c, w, h) => {
      c.fillStyle = '#171513'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffb27a'; write(c, '오늘의 상영', 44, 36, 600, 40, 1);
      let y = 118;
      for (const p of posts.slice(0, 4)) {
        c.fillStyle = '#4a443c'; c.fillRect(44, y - 12, w - 88, 2);
        c.fillStyle = '#f6f0e4'; write(c, p.title, 44, y, w - 330, 38, 1);
        c.fillStyle = '#b9b0a0'; c.textAlign = 'right'; write(c, meta(p), w - 44, y + 7, 330, 26, 1, 400); c.textAlign = 'left';
        y += 78;
      }
      if (!posts.length) { c.fillStyle = '#b9b0a0'; write(c, '아직 걸린 글이 없어요', 44, y, w, 34, 1, 400); }
    });
    // 포스터는 글 제목으로 새로 그린 것이다. 실제 영화의 포스터를 쓰지 않는다.
    [...this.posters, ...this.stills].forEach((panel, i) => panel.draw((c, w, h) => {
      const p = posts[i];
      if (p) return poster(c, p, 0, 0, w, h, i);
      c.fillStyle = '#26231f'; c.fillRect(0, 0, w, h); c.fillStyle = '#8f8676'; write(c, '다음 글을 기다리는 자리', 32, h - 118, w - 64, 27, 2, 400);
    }));
    this.setEcho(null);
  }

  /** 퇴장 통로의 벽. 방금 읽은 글의 제목과 문장을 남기고, 마지막 벽에는 이어 읽을 글을 건다. */
  setEcho(p: Post | null, next: ReturnType<typeof nextOf> = null) {
    const line = p ? firstLines(p, 1)[0] ?? meta(p) : '', bg = ['#efeadf', '#efeadf', next ? '#24504d' : '#efeadf'];
    this.echo.forEach((panel, i) => panel.draw((c, w, h) => {
      c.fillStyle = bg[i]; c.fillRect(0, 0, w, h);
      if (!p) { c.fillStyle = '#8a8375'; return void write(c, ['퇴장 통로', '글을 읽고 나오면 그 글의 문장이 여기에 걸려요.', '이어 읽을 글이 걸리는 자리예요.'][i], 64, 74, w - 128, i ? 46 : 68, 3, i ? 500 : 700, 1.4); }
      if (i === 2 && !next) return;
      if (i === 2) {
        c.fillStyle = '#bfe0d2'; write(c, `이어 읽을 글 · ${next!.why}`, 64, 74, w - 128, 30, 1, 500);
        c.fillStyle = '#fff'; write(c, next!.post.title, 64, 142, w - 128, 68, 3, 700, 1.3);
        c.fillStyle = '#bfe0d2'; return void write(c, meta(next!.post), 64, h - 92, w - 128, 28, 1, 400);
      }
      c.fillStyle = INK; write(c, i ? line : p.title, 64, 74, w - 128, i ? 46 : 68, i ? 5 : 3, i ? 500 : 700, 1.4);
      if (!i) { c.fillStyle = '#6d675b'; write(c, `방금 읽은 글 · ${meta(p)}`, 64, h - 92, w - 128, 28, 1, 400); }
    }));
  }

  /** null이면 흰 천, 글이면 제목, reading이면 읽기 바탕 */
  setScreen(hall: HallId, p: Post | null, reading = false, note = '') {
    for (const h of HALLS) this.stages[h].on.value = p && h === hall ? 1 : 0;
    this.playing = p ? hall : null;
    this.glow = p ? (reading ? 0.55 : 0.4) : 0;
    if (p) this.stages[hall].panel.draw((c, w, h) => {
      c.fillStyle = reading ? '#0c0c0c' : '#14110f'; c.fillRect(0, 0, w, h);
      if (reading) return;
      c.fillStyle = '#f3ede0'; write(c, p.title, 130, h * 0.36, w - 260, 104, 3);
      c.fillStyle = '#a79e8d'; write(c, note ? `${meta(p)} · ${note}` : meta(p), 130, h * 0.76, w - 260, 40, 1, 400);
    });
  }
  private glow = 0;
  /** 막을 걷거나 친다. 걷히면 영사기가 켜진다. */
  curtain(open: boolean, now = false) { this.openTo = open ? 1 : 0; if (now) this.open = this.openTo; }

  /** 지금 바닥에 그려진 길. 작은 지도에도 그린다. */
  route: number[][] | null = null;
  private arrowFrom = 0;
  /** from은 길이 시작하는 바닥의 높이 */
  showArrows(route: number[][] | null, from = 0) {
    this.route = route;
    this.arrowFrom = from;
    if (this.arrows) { this.arrows.geometry.dispose(); this.arrows.removeFromParent(); this.arrows = null; }
    if (!route) return;
    const s = new Shape();
    s.moveTo(0, 0.3); s.lineTo(0.34, -0.06); s.lineTo(0.34, -0.26); s.lineTo(0, 0.1); s.lineTo(-0.34, -0.26); s.lineTo(-0.34, -0.06);
    const parts: BufferGeometry[] = [];
    let run = 0, since = 0.3, y = floorAt(route[0][0], route[0][1], this.arrowFrom);
    for (let i = 0; i + 1 < route.length; i++) {
      const [ax, az] = route[i], [bx, bz] = route[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.05), g = (len / n);
      for (let k = 1; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, was = y;
        y = floorAt(x, z, y); run += g; since += g;
        if (Math.abs(y - was) > 0.01) since = Math.min(since, 0.75); // 계단에서는 디딤판 가운데에 놓는다
        const left = len - k * g;
        const flat = [-0.3, 0.3].every((d) => { const q = { x: x + ((bx - ax) * d) / len, z: z + ((bz - az) * d) / len }; return Math.abs(floorAt(q.x, q.z, y) - y) < 0.01; });
        if (onLift({ x, z }) || since < 1.2 || k * g < 0.5 || left < 0.3 || !flat) continue;
        const a = new ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.atan2(-(bx - ax), -(bz - az))).translate(x, y + (roomAt({ x, z }) === 'outside' ? 0.045 : 0.014), z);
        a.setAttribute('along', new BufferAttribute(new Float32Array(a.attributes.position.count).fill(run), 1));
        parts.push(a); since = 0;
      }
    }
    this.arrows = new Mesh(mergeGeometries(parts), this.arrowMat);
    this.arrows.renderOrder = 4; this.arrows.frustumCulled = false;
    this.group.add(this.arrows);
  }
  dimArrows(hide: boolean) { if (this.arrows) this.arrows.visible = !hide; }

  showAll() { for (const r of Object.values(this.rooms)) r.visible = true; this.shell.visible = true; }
  /** 움직인 것이 있으면 true */
  update(dt: number, p: Point, room: RoomId, calm: boolean): boolean {
    let moved = false;
    const step = (v: number, to: number, s: number) => (calm ? to : v < to ? Math.min(to, v + dt * s) : Math.max(to, v - dt * s));
    const ease = (k: number) => k * k * (3 - 2 * k);
    const open: Record<string, number> = {};
    for (const door of this.doors) {
      const { d } = door, dx = p.x - (d.axis === 'z' ? d.c : d.at), dz = p.z - (d.axis === 'z' ? d.at : d.c);
      const next = step(door.open, Math.hypot(dx, dz) < (d.id === 'refuge' ? 1.15 : d.emergency ? 1.7 : 5) && Math.abs((p.y ?? 0) - doorY(d)) < 1 ? 1 : 0, door.turn && !d.emergency ? 1.1 : 2.2);
      if (next > 0 && door.open === 0 && !calm) this.onDoor();
      for (const l of door.leaves) if (door.turn) l.rotation.y = door.turn * ease(next) * 1.6; else l.position.x = ease(next) * (d.w / 2 - 0.06);
      if (next !== door.open) moved = true;
      door.open = open[d.id] = next;
    }
    for (const h of this.heads) {
      const next = step(h.up, Math.hypot(p.x - h.x, p.z - h.z - 0.8) < 2.6 ? 1 : 0, 0.8);
      if (next !== h.up) moved = true;
      h.up = next;
      for (const g of h.group) g.position.y = ease(next) * this.rise;
    }
    if (this.liftParts && this.liftParts.position.y !== lift.y) { this.liftParts.position.y = lift.y; moved = true; }
    for (const [i, g] of this.gates.entries()) {
      const near = !lift.going && Math.abs(lift.y - g.y) < 0.02 && Math.abs((p.y ?? 0) - g.y) < 0.4 && Math.hypot(p.x - g.x, p.z - g.z) < 2.6, next = step(g.open, near ? 1 : 0, 2);
      if (next !== g.open) { g.open = lift.open[i] = next; g.car.scale.x = g.wide * (1 - 0.86 * ease(next)); if (g.y) g.q.scale.x = g.wide / 0.97 * (1 - 0.86 * ease(next)); else g.q.position.z = plan.lift.z0 - 1.55 * ease(next); moved = true; }
    }
    // 막: 양쪽으로 접히며 걷힌다. 다 걷힐 즈음 스크린의 빛이 객석에 닿는다.
    this.open = step(this.open, this.openTo, 0.36);
    for (const h of HALLS) {
      const st = this.stages[h], k = h === this.playing || room === h ? ease(this.open) : 0;
      if (k === st.drawn) continue;
      st.drawn = k; moved = true; st.cloth!.visible = k > 0;
      const S = hallOf(h).screen, side = h === 'hall' ? 2.4 : 1.2, full = S.w / 2 + side + 0.05, high = S.y + S.h + (h === 'hall' ? 0.45 : 0.25);
      for (const m of st.drapes) m.scale.set(-m.userData.side * (full + (side - 0.35 - full) * k), high, 1 + 0.35 * k);
    }
    const seen = this.playing ? ease(this.open) : 0;
    U.screen.value = this.glow * seen; U.beam.value = seen;
    for (const h of HALLS) this.stages[h].beam!.visible = h === this.playing && seen > 0.01;
    const inHall = isHall(room), ajar = (r: string, other?: string) => plan.doors.some((d) => open[d.id] > 0 && (d.from === r || d.to === r) && (!other || d.from === other || d.to === other));
    for (const r of ROOMS) this.rooms[r].visible = r === room || (r === 'refuge' ? room === 'outside' || ajar(r, room) : room === 'refuge' ? isHall(r) && ajar(r, room) : isHall(r) ? !inHall && ajar(r) : !inHall || ajar(r, room));
    this.seesOutside = !inHall || ajar(room);
    this.shell.visible = this.seesOutside;
    return moved;
  }
  seesOutside = true;
}
