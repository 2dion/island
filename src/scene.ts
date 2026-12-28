import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, DirectionalLight, EdgesGeometry, Fog, Group, HemisphereLight,
  LineBasicNodeMaterial, LineSegments, Mesh, MeshBasicNodeMaterial, MeshLambertNodeMaterial, PerspectiveCamera, PlaneGeometry,
  Scene, Shape, ShapeGeometry, WebGPURenderer,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildKiosks, buildSeating, buildWalls, plan, type Box, type Point } from './plan';

const boxGeo = (b: Box) => new BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0)
  .translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);

const SKY = new Color('#dcdcd8');

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(68, 1, 0.08, 400);
  renderer!: WebGPURenderer;
  backend = '';
  private arrows = new Group();
  private lights = [new HemisphereLight('#ffffff', '#8d8b84', 2.1), new DirectionalLight('#ffffff', 1.5), new AmbientLight('#ffffff', 0.35)];
  private full = this.lights.map((l) => l.intensity);
  private screen!: Mesh;
  private lineMat = new LineBasicNodeMaterial({ color: '#6f6d67' });

  async init(canvas: HTMLCanvasElement) {
    this.renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: new URLSearchParams(location.search).has('gl') });
    await this.renderer.init();
    this.backend = (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    this.scene.background = SKY.clone();
    this.scene.fog = new Fog(SKY.clone(), 60, 220);
    this.lights[1].position.set(-30, 60, 45);
    this.scene.add(...this.lights, this.arrows);
    this.build();
    this.resize(2);
  }

  private solid(boxes: Box[], color: string, edges = true) {
    const geo = mergeGeometries(boxes.map(boxGeo));
    this.scene.add(new Mesh(geo, new MeshLambertNodeMaterial({ color })));
    if (edges) this.scene.add(new LineSegments(mergeGeometries(boxes.map((b) => new EdgesGeometry(boxGeo(b)) as BufferGeometry)), this.lineMat));
  }

  private build() {
    const g = plan.ground, t = plan.wall / 2;
    this.solid([{ ...g, y0: -1.2, y1: -0.02 }], '#b9b7b0', false);
    const sea = new Mesh(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -1.6, 0), new MeshLambertNodeMaterial({ color: '#8e999d' }));
    this.scene.add(sea);

    this.solid(buildWalls(), '#cfcdc7');
    const floors: Record<string, string> = { lobby: '#dedcd6', hall: '#77756f', after: '#c4c1b9' };
    for (const r of plan.rooms) {
      const flat = { x0: r.x0 - t, x1: r.x1 + t, z0: r.z0 - t, z1: r.z1 + t };
      this.solid([{ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y0: -0.2, y1: 0 }], floors[r.id], false);
      this.solid([{ ...flat, y0: r.h, y1: r.h + 0.3 }], '#bebcb5');
    }
    // 문턱: 벽 두께만큼 비는 바닥을 채운다.
    this.solid(plan.doors.map((d) => (d.axis === 'z'
      ? { x0: d.c - d.w / 2, x1: d.c + d.w / 2, y0: -0.2, y1: 0.004, z0: d.at - t, z1: d.at + t }
      : { x0: d.at - t, x1: d.at + t, y0: -0.2, y1: 0.004, z0: d.c - d.w / 2, z1: d.c + d.w / 2 })), '#9b9992', false);

    this.solid(buildSeating().steps, '#8b8982', false);
    this.solid(this.chairs(), '#54524d', false);
    this.solid(buildKiosks(), '#efede7');
    this.solid(plan.kiosks.map((k) => ({
      x0: k.x - 0.17, x1: k.x + 0.17, y0: 0.82, y1: 1.4, z0: k.z + plan.kiosk.d / 2, z1: k.z + plan.kiosk.d / 2 + 0.01,
    })), '#2b2b2a', false);

    const s = plan.screen;
    this.solid([{ x0: -s.w / 2 - 0.3, x1: s.w / 2 + 0.3, y0: s.y - 0.3, y1: s.y + s.h + 0.3, z0: s.z - 0.1, z1: s.z - 0.02 }], '#3b3a37', false);
    this.screen = new Mesh(new PlaneGeometry(s.w, s.h).translate(0, s.y + s.h / 2, s.z), new MeshBasicNodeMaterial({ color: '#e9e7e0', fog: false }));
    this.scene.add(this.screen);

    // 안내받는 자리의 바닥 표시
    this.solid([{ x0: -0.8, x1: 0.8, y0: 0, y1: 0.02, z0: plan.seat.z - 0.8, z1: plan.seat.z + 0.8 }], '#d9480f', false);
  }

  private chairs(): Box[] {
    const { back, front, passage } = plan.seating, out: Box[] = [];
    // 회색 모형에서는 한 줄의 등받이를 네 자리씩 묶은 덩어리로 둔다.
    const row = (z: number, y: number, half: number, gap: number) => {
      for (let x = gap + 0.3; x + 2.4 <= half; x += 2.7) for (const s of [-1, 1])
        out.push({ x0: s > 0 ? x : -x - 2.4, x1: s > 0 ? x + 2.4 : -x, y0: y, y1: y + 0.95, z0: z, z1: z + 0.45 });
    };
    for (let i = 0; i < back.rows; i++) row(back.z0 + i * back.depth + 0.7, (i + 1) * back.rise, back.x, passage);
    for (let i = 0; i < front.rows; i++) row(front.z0 + i * 1.12 + 0.2, 0, front.x, -0.15);
    return out;
  }

  showArrows(route: number[][] | null) {
    for (const m of this.arrows.children as Mesh[]) m.geometry.dispose();
    this.arrows.clear();
    if (!route) return;
    const s = new Shape();
    s.moveTo(0, 0.5); s.lineTo(0.42, -0.1); s.lineTo(0.2, -0.1); s.lineTo(0, 0.18); s.lineTo(-0.2, -0.1); s.lineTo(-0.42, -0.1);
    const parts: BufferGeometry[] = [];
    for (let i = 0; i + 1 < route.length; i++) {
      const [ax, az] = route[i], [bx, bz] = route[i + 1], len = Math.hypot(bx - ax, bz - az);
      for (let d = 1; d < len - 0.4; d += 1.6) parts.push(new ShapeGeometry(s).rotateX(-Math.PI / 2)
        .rotateY(Math.atan2(-(bx - ax), -(bz - az))).translate(ax + ((bx - ax) * d) / len, 0.03, az + ((bz - az) * d) / len));
    }
    this.arrows.add(new Mesh(mergeGeometries(parts), new MeshBasicNodeMaterial({ color: '#d9480f' })));
  }

  /** 1이면 환하고 0이면 스크린만 남는다. */
  setHouse(v: number) {
    this.lights.forEach((l, i) => { l.intensity = this.full[i] * (0.02 + 0.98 * v); });
    this.lineMat.color.set('#6f6d67').multiplyScalar(0.03 + 0.97 * v);
    (this.arrows.children[0] as Mesh | undefined)?.scale.setScalar(v < 0.2 ? 0.0001 : 1);
  }

  setScreen(on: boolean) { (this.screen.material as MeshBasicNodeMaterial).color.set(on ? '#0c0c0c' : '#e9e7e0'); }

  resize(cap: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
  }

  /**
   * 자리에 앉으면 고개를 드는 대신, 건축 사진의 시프트 렌즈처럼 화각을 옮겨 스크린이 반듯한 네모로 보이게 한다.
   * 그래서 HTML 읽기 층이 스크린에 정확히 겹친다. k는 0(걷는 눈)에서 1(스크린에 맞춘 눈)까지.
   */
  aim(p: Point, eye: number, yaw: number, pitch: number, k: number) {
    const c = this.camera;
    c.fov = c.aspect < 1 ? 78 : 64;
    c.position.set(p.x, eye, p.z);
    c.rotation.set(pitch * (1 - k), yaw, 0, 'YXZ');
    c.updateProjectionMatrix();
    if (k > 0) {
      const s = plan.screen, d = p.z - s.z, n = c.near, half = Math.tan((c.fov * Math.PI) / 360) * n;
      const h = Math.max(s.h * 1.1, (s.w * 1.06) / c.aspect), w = h * c.aspect, mid = s.y + s.h / 2 - eye;
      const mix = (a: number, b: number) => a + (b - a) * k;
      c.projectionMatrix.makePerspective(
        mix(-half * c.aspect, ((-w / 2 - p.x) * n) / d), mix(half * c.aspect, ((w / 2 - p.x) * n) / d),
        mix(half, ((mid + h / 2) * n) / d), mix(-half, ((mid - h / 2) * n) / d), n, c.far, c.coordinateSystem,
      );
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
  }

  /** 스크린에 맞춘 눈에서 스크린이 차지하는 네모(CSS px) */
  screenRect() {
    const s = plan.screen, aspect = innerWidth / innerHeight;
    const px = innerHeight / Math.max(s.h * 1.1, (s.w * 1.06) / aspect);
    const w = s.w * px, h = s.h * px;
    return { left: (innerWidth - w) / 2, top: (innerHeight - h) / 2, width: w, height: h };
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
