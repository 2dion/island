// 소리. 처음에는 꺼져 있고, 켤 때만 소리 파일을 받는다. 음악과 현장 소리는 public/sound(tools/sound.py), 문은 그 자리에서 만든다. 어느 자리에서 무엇이 얼마나 들리는지는 place.ts가 정한다.
import { asset } from './asset';
import { BEDS, dB, ECHO, FLOORS, scene, TAKES, TAKE, type Bed, type Floor, type Place } from './place.ts';

const KEY = 'island-sound', LEVELS = 'island-sound-levels';
/** 되풀이하는 소리의 앞뒤에 덧붙어 있는 길이(초). tools/sound.py의 EDGE와 같다. */
const EDGE = 0.1;
type Shot = 'opening' | 'gull' | 'stop' | 'ticket' | 'begin' | 'lift' | 'steps';
type Bus = 'music' | 'place';

const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 이번만 */ } };
let on = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
const levels: Record<Bus, number> = { music: 1, place: 1, ...(() => { try { return JSON.parse(localStorage.getItem(LEVELS) ?? '{}'); } catch { return {}; } })() };

let ctx: AudioContext | null = null, all: GainNode, hiss: AudioBuffer;
/** 바깥 소리가 지나는 벽(안에 들어가면 작고 둔하게 들린다)과, 방의 울림 */
let outer: GainNode, wall: BiquadFilterNode, echo: ConvolverNode, wet: GainNode, space = '';
const bus = {} as Record<Bus, GainNode>;
// 브라우저는 누르기 전에는 소리를 막는다. 켜 둔 채 다시 온 사람에게는 처음 누를 때부터 들린다.
let touched = false;
const wake = () => { touched = true; if (on && !document.hidden) open(); };
for (const e of ['pointerup', 'keydown', 'click']) addEventListener(e, wake, true);
document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden || !on ? ctx.suspend() : ctx.resume()); });

const glide = (g: GainNode, to: number, sec: number) => g.gain.setTargetAtTime(to, ctx!.currentTime, sec / 3);
function open() {
  if (!ctx) {
    ctx = new AudioContext(); all = ctx.createGain(); all.gain.value = 0; all.connect(ctx.destination);
    for (const b of ['music', 'place'] as const) { bus[b] = ctx.createGain(); bus[b].gain.value = levels[b]; bus[b].connect(all); }
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    wall = ctx.createBiquadFilter(); wall.type = 'lowpass'; wall.Q.value = 0.5; wall.frequency.value = 18000; outer = ctx.createGain(); wall.connect(outer).connect(bus.place);
    echo = ctx.createConvolver(); wet = ctx.createGain(); wet.gain.value = 0; wet.connect(echo).connect(bus.place);
    glide(all, 1, 0.9);
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => { /* 다음에 누를 때 다시 */ });
  return ctx;
}
/** 지금 소리를 낼 수 있는지 */
const able = () => on && touched && !document.hidden;

const files = new Map<string, Promise<AudioBuffer | null>>();
function file(name: Bed | Shot) {
  let f = files.get(name);
  if (!f) {
    f = fetch(asset(`./sound/${name}.mp3`)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => open().decodeAudioData(b)).catch(() => { setTimeout(() => files.delete(name), 10000); return null; }); // 못 받으면 조용히 두고 나중에 다시
    files.set(name, f);
  }
  return f;
}
/** 방에 맞는 울림으로 바꾼다. 울림은 점점 잦아드는 잡음으로 만든다. */
function enter(room: string) {
  if (room === space) return;
  space = room; const e = ECHO[room], c = open(); glide(wet, 0, 0.05); if (!e) return;
  const n = Math.round(c.sampleRate * e.sec), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let soft = 0; for (let i = 0; i < n; i++) { soft += (Math.random() * 2 - 1 - soft) * e.bright; d[i] = soft * Math.exp((-6.9 * i) / n); } }
  echo.buffer = b; glide(wet, e.wet, 0.1); // 크기는 브라우저가 맞춰 준다
}
/** 방의 울림을 함께 타는 소리. at초부터 long초만 낼 수 있다. */
async function play(name: Shot, loud: number, { rate = 1, at = 0, long = 0, ring = false } = {}) {
  if (!able()) return;
  const asked = performance.now(), buffer = await file(name);
  if (!buffer || !able() || performance.now() - asked > (name === 'steps' ? 120 : 1500)) return; // 늦게 온 알림음은 내지 않는다
  const c = open(), s = c.createBufferSource(), g = c.createGain();
  s.buffer = buffer; g.gain.value = loud; s.playbackRate.value = rate; s.connect(g).connect(bus.place); if (ring) g.connect(wet); if (long) s.start(0, at, long); else s.start();
}

// ---- 자리마다 깔리는 소리 ----
const beds = new Map<Bed, { gain: GainNode; source: AudioBufferSourceNode | null; quiet: number }>();
/** 깔리는 소리를 저마다의 크기로 천천히 옮긴다. 20초 넘게 들리지 않는 것은 치워 메모리를 비운다. */
function mix(to: Partial<Record<Bed, number>>, sec: number) {
  const c = open();
  for (const name of Object.keys(BEDS) as Bed[]) {
    const v = to[name] ?? 0, loud = v < 0.004 ? 0 : v, b = beds.get(name);
    if (b) {
      glide(b.gain, loud, sec);
      if (loud > 0) b.quiet = c.currentTime;
      else if (c.currentTime - b.quiet > 20) { b.source?.stop(); b.gain.disconnect(); beds.delete(name); files.delete(name); }
    } else if (loud > 0) {
      const gain = c.createGain(), made = { gain, source: null as AudioBufferSourceNode | null, quiet: c.currentTime };
      gain.gain.value = 0; gain.connect(BEDS[name] === 'out' ? wall : bus[BEDS[name] === 'music' ? 'music' : 'place']); beds.set(name, made);
      void file(name).then((buffer) => {
        if (beds.get(name) !== made) return;
        if (!buffer) { beds.delete(name); return; }
        const s = c.createBufferSource(), long = buffer.duration - 2 * EDGE;
        s.buffer = buffer; s.loop = true; s.loopStart = EDGE; s.loopEnd = EDGE + long; s.connect(gain); s.start(0, EDGE + Math.random() * long); made.source = s;
      });
    }
  }
}

// ---- 오프닝의 음악 ----
let song: { source: AudioBufferSourceNode; gain: GainNode } | null = null, asking = false;
function stopSong(sec: number) { if (!song || !ctx) return; const { source, gain } = song; song = null; glide(gain, 0, sec); source.stop(ctx.currentTime + sec * 2); }
/** 오프닝의 t초에 맞춰 음악을 튼다. 도중에 소리를 켜면 그 대목부터 나온다. */
function startSong(now: () => number) {
  if (song || asking) return;
  asking = true;
  void file('opening').then((buffer) => {
    asking = false; const t = now();
    if (!buffer || !able() || t < 0 || ctx!.state !== 'running') return; // 아직이면 다음 장면에서 다시 해 본다
    const source = ctx!.createBufferSource(), gain = ctx!.createGain(), mine = { source, gain };
    source.buffer = buffer; gain.gain.value = 0; source.connect(gain).connect(bus.music); source.start(0, t); glide(gain, 1, t < 0.3 ? 0.05 : 1); song = mine;
    source.onended = () => { if (song === mine) song = null; files.delete('opening'); };
  });
}

// ---- 그 자리에서 만드는 소리 ----
/** 걸러 낸 잡음 한 번 */
function puff(freq: number, q: number, loud: number, rise: number, fall: number, to = freq) {
  const c = open(), t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = hiss; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.linearRampToValueAtTime(to, t + rise + fall);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud / 2, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
  s.connect(f).connect(g).connect(bus.place); g.connect(wet); s.start(t, Math.random()); s.stop(t + rise + fall + 0.05);
}

const between = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
/** [초, 크기] 사이를 잇는다 */
const along = (t: number, pts: number[][]) => { let i = 0; while (i < pts.length - 2 && pts[i + 1][0] < t) i++; const [a, b] = [pts[i], pts[i + 1]]; return a[1] + (b[1] - a[1]) * between(t, a[0], b[0]); };
/** 오프닝의 장면에 맞춘 현장 소리. flight.ts의 카메라 길과 짝이다. */
const FILM: Partial<Record<Bed, number[][]>> = {
  wind: [[0, 0], [1.6, 0.35], [5, 0.28], [7, 0.16], [13, 0.18], [18, 0.26], [22, 0.18], [23.4, 0]],
  sea: [[2, 0], [4, 0.15], [7, 0.75], [10, 0.7], [13, 0.55], [17, 0.25], [22, 0.18], [23, 0]],
  tram: [[7, 0], [9.6, 0.75], [12.6, 0.6], [15.8, 0.15], [17.2, 0]],
};

/** 지금 듣는 사람이 있는 곳 */
export interface Ear extends Place {
  film: () => number;                          // 오프닝의 시각(초), 오프닝이 아니면 -1
}
const WHEEL: Record<Floor, number> = { carpet: 200, stone: 620, paving: 760, grass: 420, deck: 300 };
let last = -1;
let heard = -1, gullAt = 0;
export const sound = {
  get on() { return on; },
  /** 켜 두었고 브라우저도 막지 않아 정말 들리는지 */
  get audible() { return able() && ctx?.state === 'running'; },
  /** 오프닝 다시 보기처럼 방금 누르고 들어온 때. 브라우저가 허락하면 바로 들리고, 아니면 한 번 누를 때까지 기다린다. */
  async tryNow() { if (!on) return; const c = open(); if (c.state !== 'running') await new Promise((r) => c.addEventListener('statechange', r, { once: true })); if (c.state === 'running') touched = true; },
  level: (b: Bus) => levels[b],
  set(v: boolean) {
    if (v === on) return;
    on = v; keep(KEY, v ? '1' : '0');
    if (v) { touched = true; open(); all.gain.cancelScheduledValues(ctx!.currentTime); glide(all, 1, 0.9); heard = -1; }
    else if (ctx) { glide(all, 0, 0.25); stopSong(0.25); setTimeout(() => { if (!on) void ctx!.suspend(); }, 600); }
  },
  setLevel(b: Bus, v: number) { levels[b] = v; keep(LEVELS, JSON.stringify(levels)); if (ctx) glide(bus[b], v, 0.3); },
  /** 매 장면 부른다. 깔리는 소리는 0.2초마다 고친다. */
  hear(now: number, ear: () => Ear) {
    if (!able() || (heard >= 0 && now - heard < 200)) return;
    heard = now;
    const e = ear(), t = e.film(); if (open().state !== 'running') return;
    const muffle = (gain: number, cut: number) => { glide(outer, gain, 1); wall.frequency.setTargetAtTime(cut, ctx!.currentTime, 0.3); };
    if (t >= 0) { muffle(1, 18000); startSong(e.film); return mix(Object.fromEntries(Object.entries(FILM).map(([k, p]) => [k, along(t, p!)])), 0.5); }
    void file('steps'); enter(e.riding >= 0 ? '' : e.room);
    const s = scene(e); muffle(s.outer, s.cut); mix(s.beds, e.reading ? 2.5 : 1.3);
    if (s.gulls > 0 && now > gullAt) { if (gullAt) void play('gull', dB(-14) * s.gulls); gullAt = now + 25000 + Math.random() * 40000; }
  },
  /** 오프닝을 건너뛰면 음악도 서서히 그친다 */
  skip() { stopSong(0.8); },
  /** 바닥에 따라 발소리가 다르다. 휠체어는 바퀴 구르는 소리가 난다. */
  step(floor: Floor, wheels: boolean) {
    if (!able()) return;
    if (wheels) return puff(WHEEL[floor], 0.8, 0.12, 0.12, 0.3);
    let k = Math.floor(Math.random() * (TAKES - 1)); if (k >= last) k++; last = k; // 같은 소리가 거푸 나지 않는다
    const loud = { carpet: -10, stone: -13, paving: -17, grass: -12, deck: -12 }[floor];
    void play('steps', dB(loud + Math.random() * 3 - 1.5), { rate: 0.95 + Math.random() * 0.1, at: (FLOORS.indexOf(floor) * TAKES + k) * TAKE, long: TAKE - 0.02, ring: true });
  },
  door() { if (able()) puff(420, 0.9, 0.07, 0.25, 0.8, 180); },
  ticket() { void play('ticket', dB(-6)); },
  /** 트램이 들어오기 전에 먼저 알리는 두 음 */
  stop() { void play('stop', dB(-7)); },
  /** 상영이 시작될 때의 세 음과 막이 걷히는 소리 */
  begin() { void play('begin', dB(-5)); },
  lift() { void play('lift', dB(-7), { ring: true }); },
};
