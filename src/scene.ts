import { CustomToneMapping, DirectionalLight, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Raycaster, RenderPipeline, Scene, SphereGeometry, Vector2, Vector3, WebGPURenderer, type CubeRenderTarget, type Object3D } from 'three/webgpu';
import { agxToneMapping, exp, float, fog, mix, pass, positionView, saturation, screenUV, textureSize, vec2, vec3, vec4 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Cinema } from './cinema';
import { Island } from './island';
import { haze, loading, loadRest, mirrorOf, probeAt, ROOMS, setSky, surroundMaterial, U, type Room } from './look';
import { readParts } from './models';
import { download, each, phase } from './progress';
import { hallOf, type HallId, type Point, type RoomId } from './plan';
import { ios, level, small } from './quality';
import { lightFor, sunAt, type When } from './sky';
import { fontFor } from './type';

/** AgX가 눌러 놓은 대비와 색을 조금 되살린다. */
const punch = (c: any) => { const g = 0.2; return saturation((c.max(0).div(g).pow(vec3(1.22)) as any).mul(g), 1.14) as any; };

/** 아이폰과 아이패드의 Safari는 이 섬을 WebGPU로 여는 도중 장치가 끊긴다(iOS 27.3에서 확인). WebGL로 연다. ?gpu를 붙이면 WebGPU로 시험할 수 있다. */
const plainGL = () => { const q = new URLSearchParams(location.search); return q.has('gl') || (ios && !q.has('gpu')); };

/** 2분 안에 이미 한 번 끊겼는지. 적어 둘 수 없으면 되풀이하지 않도록 끊긴 적이 있다고 본다. */
function lostBefore() {
  try { const at = Number(sessionStorage.getItem('island-lost')); sessionStorage.setItem('island-lost', String(Date.now())); return Date.now() - at < 120_000; } catch { return true; }
}

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(66, 1, 0.2, 9000);
  readonly cinema = new Cinema();
  readonly island = new Island();
  renderer!: WebGPURenderer;
  backend = '';
  private sun = new DirectionalLight('#ffffff', 3);
  private env = new Scene();         // 바깥 재질에 비칠 하늘과 땅
  private pmrem!: PMREMGenerator;
  private envMap: CubeRenderTarget | null = null;
  private roomMaps: Partial<Record<Room, CubeRenderTarget>> = {};
  private pipe: RenderPipeline | null = null;
  private rich = false;
  private reach = 0;                 // 그림자를 그리는 넓이
  private shadowAt = new Vector3(1e6, 0, 0);
  private bright = 1;
  private expose = 1;

  /**
   * 그래픽 장치가 끊기면 화면이 멈추거나 빈 채로 남으므로 다시 연다. WebGPU였으면 WebGL로, WebGL이었으면 같은 화질로 한 번, 그다음은 가벼운 화질로, 그래도 끊기면 글만 보기로.
   * three.js는 WebGPU가 destroyed로 끊기면 알리지 않아 직접 지켜본다.
   */
  private watchDevice(canvas: HTMLCanvasElement) {
    const device = (this.renderer.backend as { device?: { lost?: Promise<{ reason: string }> } }).device;
    let leaving = false;
    // 아이폰 14 Pro에서 섬이 열린 창에 이어 열면 장치가 가끔 끊긴다. 앞 페이지의 메모리가 덜 빈 탓으로 보여, 떠날 때 바로 놓아준다.
    addEventListener('pagehide', () => { leaving = true; if (small && !device) canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); });
    addEventListener('pageshow', (e) => { leaving = false; if (e.persisted && small && !device) location.reload(); });
    const again = (why: string) => {
      if (leaving) return;
      // 다른 앱을 보는 사이에 끊긴 것은 화질 탓이 아니다. 돌아왔을 때 그대로 다시 연다.
      if (document.hidden) { addEventListener('visibilitychange', () => location.reload(), { once: true }); return; }
      console.warn('그래픽 장치가 끊겨 다시 연다', why);
      const u = new URL(location.href), q = u.searchParams;
      if (device) q.set('gl', ''); else if (!lostBefore()) { /* 처음이면 같은 화질로 */ } else if (level !== 'low') q.set('q', 'low'); else q.set('text', '');
      q.set('skip', '');
      setTimeout(() => { if (u.href === location.href) location.reload(); else location.replace(u.href); }, 500); // 끊긴 장치의 메모리가 비기를 잠깐 기다린다
    };
    device?.lost?.then((i) => again(i.reason));
    canvas.addEventListener('webglcontextlost', () => again('WebGL'));
  }

  async init(canvas: HTMLCanvasElement) {
    await phase('wake');
    this.renderer = new WebGPURenderer({ canvas, antialias: true, alpha: false, forceWebGL: plainGL() });
    await this.renderer.init();
    this.watchDevice(canvas);
    this.backend = (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    this.renderer.toneMapping = CustomToneMapping;
    (this.renderer as any).library.addToneMapping((c: any, exposure: any) => agxToneMapping(punch(c), exposure), CustomToneMapping);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap;
    this.pmrem = new PMREMGenerator(this.renderer);
    const dome = new Mesh(new SphereGeometry(50, 32, 24), surroundMaterial()); dome.frustumCulled = false; this.env.add(dome);
    await phase('models');
    const [files] = await Promise.all([download(['cinema', 'town', 'props', 'tram', 'bridge', 'rest', 'iron'].map((n) => `./model/${n}.glb`)), fontFor('섬')]);
    await phase('build');
    const [cinema, town, props, tram, bridge, rest, iron] = await Promise.all(files.map(readParts));
    this.cinema.build(cinema);
    this.island.build(town, { ...props, ...rest, ...iron }, tram, bridge);
    this.scene.add(this.cinema.group, this.island.group, this.sun, this.sun.target);
    const d = positionView.length();
    (this.scene as any).fogNode = fog(haze() as any, float(1).sub(exp(d.div(4300).pow(1.25).negate())).mul(0.92));
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.setScalar(level === 'high' ? 4096 : 2048); s.autoUpdate = false; s.normalBias = 0.06; s.bias = -0.0003;
    Object.assign(s.camera, { near: 1, far: 500 });
    this.cinema.update(0, { x: 0, z: 40 }, 'outside', true);
    await phase('dress');
    await each(loading);
    this.compose(level === 'high');
    this.resize(2);
  }

  private grown: Promise<void> | null = null;
  /** 나무와 셔틀. 오프닝은 하늘에서 내려다보므로 먼저 부른다. */
  grow() { return (this.grown ??= this.island.grow()); }

  /** 첫 장면이 열린 뒤에 큰 그림과 나무를 마저 받는다. */
  async rest(redraw: () => void, calm: Promise<void> = Promise.resolve()) { // calm: 트램에서 내릴 때. 방을 둘러 찍는 일은 무거워 그 뒤로 미룬다
    await this.grow();
    await loadRest(redraw); await calm;
    this.shadowAt.x = 1e6; this.captureRooms(); redraw();
  }

  async setTime(when: When) {
    const { alt, az } = sunAt(when), l = lightFor(alt, az);
    await setSky(l.sky);
    this.sun.color.copy(l.sun); this.sun.intensity = 1; this.sun.shadow.intensity = 1 - 0.45 * l.night; // 달그림자는 옅다
    U.sun.value.copy(l.dir); U.sunColor.value.copy(l.sun); U.sky.value.copy(l.amb);
    U.az.value = l.az; U.lift.value.set(...l.lift); U.gain.value = l.gain;
    U.night.value = l.night; this.expose = l.expose;
    this.envMap = this.pmrem.fromScene(this.env, 0, 0.1, 100, { size: 256, renderTarget: this.envMap } as any) as CubeRenderTarget;
    this.scene.environment = this.envMap.texture;
    this.captureRooms();
    this.shadowAt.x = 1e6;
  }

  /** 방 한가운데에서 둘러본 그림을 찍어, 반짝이는 재질에 비치게 한다. */
  private captureRooms() {
    if (level === 'low') return;
    const house = U.house.value; U.house.value = 1;
    this.cinema.showAll();
    for (const r of ROOMS) {
      const t = this.roomMaps[r] = this.pmrem.fromScene(this.scene, 0, 0.1, 300, { size: 256, position: probeAt(r), renderTarget: this.roomMaps[r] ?? null } as any) as CubeRenderTarget;
      for (const n of mirrorOf[r] ?? []) n.value = t.texture;
    }
    U.house.value = house;
  }

  /** 그림자는 걷는 사람 둘레만, 자리를 옮겼을 때만 다시 그린다. */
  private followShadow(p: Vector3, inside: boolean) {
    const reach = inside ? 34 : 72;
    if (!this.sun.castShadow || (reach === this.reach && Math.hypot(p.x - this.shadowAt.x, p.z - this.shadowAt.z) < reach / 6)) return;
    const c = this.sun.shadow.camera;
    if (reach !== this.reach) { this.reach = reach; Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach }); c.updateProjectionMatrix(); }
    this.shadowAt.set(p.x, 0, p.z);
    this.sun.target.position.copy(this.shadowAt); this.sun.position.copy(U.sun.value).multiplyScalar(240).add(this.shadowAt);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    this.sun.shadow.needsUpdate = true;
  }

  resize(cap: number) {
    if (!this.renderer) return; // 그릴 준비가 되기 전에 창 크기가 바뀔 수 있다
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
  }
  /** 느린 기기에서 한 단계씩 덜어 낸다. 먼저 후처리, 다음에 그림자와 풀과 가까운 나무. */
  lighten() { if (this.rich) return this.compose(false); this.sun.castShadow = false; this.island.lighten(); }

  /** 장면을 한 번 받아 두었다가 화면에 옮긴다. 높은 화질이면 틈의 그늘과 밝은 곳의 번짐을 더한다. */
  private compose(rich: boolean) {
    const view = pass(this.scene, this.camera, { samples: 4 }), c = view.getTextureNode();
    let out: any = c.rgb;
    if (rich) {
      const shade = ao(view.getTextureNode('depth'), null as any, this.camera);
      shade.resolutionScale = 0.5; shade.radius.value = 0.7; shade.thickness.value = 1.2; shade.distanceExponent.value = 1.4;
      // 그늘은 반 크기로 다섯 칸마다 되풀이되는 점을 찍어 잰다. 그대로 쓰면 봉이나 벽 모서리에 얼룩이 점점이 보여, 깊이가 비슷한 이웃끼리 다섯 칸을 고르게 섞는다.
      const dim = shade.getTextureNode() as any, deep = view.getTextureNode('depth') as any, step = vec2(1).div(vec2(textureSize(dim, 0) as any)).mul(5 / 3), here = float(1).sub(deep.sample(screenUV).r).max(1e-7);
      let sum: any = float(0), all: any = float(0);
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { const at = screenUV.add(step.mul(vec2(x, y))), w = exp(here.div(float(1).sub(deep.sample(at).r).max(1e-7)).sub(1).abs().mul(-30)); sum = sum.add(dim.sample(at).r.mul(w)); all = all.add(w); }
      const lit = c.rgb.mul(mix(float(1), sum.div(all), 0.85));
      out = lit.add(bloom(vec4(lit, 1) as any, 0.16, 0.6, 1.1).rgb);
    }
    this.pipe?.dispose();
    this.pipe = new RenderPipeline(this.renderer, vec4(out, 1) as any);
    this.rich = rich;
  }

  /**
   * 자리에 앉으면 고개를 드는 대신, 건축 사진의 시프트 렌즈처럼 화각을 옮겨 스크린이 반듯한 네모로 보이게 한다.
   * 그래서 HTML 읽기 층이 스크린에 정확히 겹친다. k는 0(걷는 눈)에서 1(스크린에 맞춘 눈)까지.
   */
  aim(p: Point, eye: number, yaw: number, pitch: number, k: number, hall: HallId = 'hall') { // eye는 땅에서 잰 눈높이
    const c = this.camera;
    c.fov = c.aspect < 1 ? 76 : 62;
    c.position.set(p.x, eye, p.z);
    c.rotation.set(pitch * (1 - k), yaw * (1 - k), 0, 'YXZ');
    c.updateProjectionMatrix();
    if (k > 0) {
      const s = hallOf(hall).screen, x = p.x - hallOf(hall).cx, d = p.z - s.z, n = c.near, half = Math.tan((c.fov * Math.PI) / 360) * n;
      const h = Math.max(s.h * 1.1, (s.w * 1.06) / c.aspect), w = h * c.aspect, mid = s.y + s.h / 2 - eye;
      const mix = (a: number, b: number) => a + (b - a) * k;
      c.projectionMatrix.makePerspective(
        mix(-half * c.aspect, ((-w / 2 - x) * n) / d), mix(half * c.aspect, ((w / 2 - x) * n) / d),
        mix(half, ((mid + h / 2) * n) / d), mix(-half, ((mid - h / 2) * n) / d), n, c.far, c.coordinateSystem,
      );
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
  }

  /** 오프닝: 카메라를 (x, y, z)에 두고 (a, b, c)를 본다. 멀리까지 보므로 가까운 쪽을 잘라 깊이를 또렷하게 한다. */
  fly(x: number, y: number, z: number, a: number, b: number, c: number, fov: number) {
    const k = this.camera; k.near = 1.5; k.fov = fov; k.position.set(x, y, z); k.rotation.set(Math.atan2(b - y, Math.hypot(a - x, c - z)), Math.atan2(x - a, z - c), 0, 'YXZ'); k.updateProjectionMatrix();
  }
  land() { this.camera.near = 0.2; }

  /** 스크린에 맞춘 눈에서 스크린이 차지하는 네모(CSS px) */
  screenRect(hall: HallId = 'hall') {
    const s = hallOf(hall).screen, aspect = innerWidth / innerHeight;
    const px = innerHeight / Math.max(s.h * 1.1, (s.w * 1.06) / aspect);
    const w = s.w * px, h = s.h * px;
    return { left: (innerWidth - w) / 2, top: (innerHeight - h) / 2, width: w, height: h };
  }

  private ray = new Raycaster();
  /** 누른 자리에 있는 것. list 안에 없거나 멀면 null */
  hits(x: number, y: number, list: Object3D[], reach: number) {
    this.ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    this.ray.far = reach;
    return this.ray.intersectObjects(list, false)[0] ?? null;
  }

  render(room: RoomId, dt: number, focus: Vector3 = this.camera.position) { // focus: 그림자와 가까운 나무를 챙길 자리
    const c = this.camera, out = room === 'outside';
    this.island.group.visible = this.cinema.seesOutside;
    this.island.sky.position.copy(c.position);
    if (this.cinema.seesOutside) { this.followShadow(focus, !out); this.island.around(focus); }
    // 안팎을 오갈 때 눈이 밝기에 천천히 적응한다.
    const want = out ? this.expose : 1.05;
    this.bright += (want - this.bright) * Math.min(1, dt * 2.5);
    this.renderer.toneMappingExposure = this.bright;
    this.pipe!.render();
    return Math.abs(want - this.bright) > 0.01;
  }
}
