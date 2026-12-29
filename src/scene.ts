import { Color, DirectionalLight, Fog, HemisphereLight, CustomToneMapping, PerspectiveCamera, Scene, Vector3, WebGPURenderer, type Object3D } from 'three/webgpu';
import { Raycaster, Vector2 } from 'three/webgpu';
import { float, Fn, max, mix, select, vec3 } from 'three/tsl';
import { Cinema } from './cinema';
import { Island } from './island';
import { loading, U } from './look';
import { loadParts } from './models';
import { plan, type Point, type RoomId } from './plan';
import { lightFor, sunAt, type When } from './sky';

const soft = Fn(([c, exposure]: [any, any]) => {
  const x = c.mul(exposure).toVar(), peak = max(x.r, max(x.g, x.b)), from = 0.72, d = 1 - from;
  const top = float(1).sub(float(d * d).div(peak.add(d - from)));
  const k = peak.sub(top).mul(0.18).add(1).reciprocal();
  return select(peak.lessThan(from), x, (mix as any)(vec3(top), x.mul(top.div(peak)), k));
});

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(66, 1, 0.2, 9000);
  readonly cinema = new Cinema();
  readonly island = new Island();
  renderer!: WebGPURenderer;
  backend = '';
  private sun = new DirectionalLight('#ffffff', 3);
  private hemi = new HemisphereLight('#ffffff', '#8b8674', 1.4);
  private shadowAt = new Vector3(1e6, 0, 0);
  private bright = 1;
  private night = 0;

  async init(canvas: HTMLCanvasElement) {
    this.renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: new URLSearchParams(location.search).has('gl') });
    await this.renderer.init();
    this.backend = (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    this.renderer.toneMapping = CustomToneMapping;
    // 밝은 곳만 부드럽게 눌러 재질의 색이 진해지지 않게 한다.
    (this.renderer as any).library.addToneMapping(soft, CustomToneMapping);
    this.renderer.shadowMap.enabled = true;
    const [cinema, town, props] = await Promise.all([loadParts('cinema'), loadParts('town'), loadParts('props')]);
    this.cinema.build(cinema);
    this.island.build(town, props);
    this.scene.add(this.cinema.group, this.island.group, this.sun, this.sun.target, this.hemi);
    this.scene.fog = new Fog('#c3d6e4', 500, 8000);
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.set(2048, 2048); s.autoUpdate = false; s.normalBias = 0.12; s.bias = -0.0004;
    Object.assign(s.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 500 });
    this.cinema.update(0, { x: 0, z: 40 }, 'outside', true);
    await Promise.all(loading);
    this.resize(2);
  }

  setTime(when: When) {
    const { alt, az } = sunAt(when), l = lightFor(alt, az);
    this.sun.color.copy(l.sun); this.sun.intensity = l.sunPower; this.hemi.color.copy(l.hemi); this.hemi.intensity = l.hemiPower;
    this.hemi.groundColor.copy(l.hemi).multiply(new Color('#c9b999')).multiplyScalar(0.8);
    U.sun.value.copy(l.dir); U.sunColor.value.copy(l.sun).multiplyScalar(l.sunPower);
    U.zenith.value.copy(l.zenith); U.horizon.value.copy(l.horizon); U.glow.value.copy(l.glow);
    U.sky.value.copy(l.hemi).multiplyScalar(l.hemiPower / 1.45);
    U.night.value = this.night = l.night;
    (this.scene.fog as Fog).color.copy(l.horizon);
    this.island.atNight(l.night > 0.05);
    this.shadowAt.x = 1e6;
  }

  /** 그림자는 걷는 사람 둘레만, 자리를 옮겼을 때만 다시 그린다. */
  private followShadow(p: Vector3) {
    if (!this.sun.castShadow || Math.hypot(p.x - this.shadowAt.x, p.z - this.shadowAt.z) < 14) return;
    this.shadowAt.set(p.x, 0, p.z);
    this.sun.target.position.copy(this.shadowAt); this.sun.position.copy(U.sun.value).multiplyScalar(240).add(this.shadowAt);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    this.sun.shadow.needsUpdate = true;
  }

  resize(cap: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
  }
  lighten() { this.sun.castShadow = false; this.island.lighten(); }

  /**
   * 자리에 앉으면 고개를 드는 대신, 건축 사진의 시프트 렌즈처럼 화각을 옮겨 스크린이 반듯한 네모로 보이게 한다.
   * 그래서 HTML 읽기 층이 스크린에 정확히 겹친다. k는 0(걷는 눈)에서 1(스크린에 맞춘 눈)까지.
   */
  aim(p: Point, eye: number, yaw: number, pitch: number, k: number) {
    const c = this.camera;
    c.fov = c.aspect < 1 ? 76 : 62;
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

  private ray = new Raycaster();
  /** 누른 자리에 있는 것이 list 안에 있고 가까우면 true */
  hits(x: number, y: number, list: Object3D[], reach: number) {
    this.ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    this.ray.far = reach;
    return this.ray.intersectObjects(list, false).length > 0;
  }

  render(room: RoomId, dt: number) {
    const c = this.camera, out = room === 'outside';
    this.island.group.visible = this.cinema.seesOutside;
    this.island.sky.position.copy(c.position);
    if (this.cinema.seesOutside) this.followShadow(c.position);
    // 안팎을 오갈 때 눈이 밝기에 천천히 적응한다.
    const want = out ? 0.88 + this.night * 0.5 : 1;
    this.bright += (want - this.bright) * Math.min(1, dt * 2.5);
    this.renderer.toneMappingExposure = this.bright;
    this.renderer.render(this.scene, c);
    return Math.abs(want - this.bright) > 0.01;
  }
}
