// 소리. 처음에는 꺼져 있고, 켤 때만 소리 파일을 받는다. 음악과 현장 소리는 public/sound(tools/sound.py), 발소리와 문은 그 자리에서 만든다.
import { asset } from './asset';

const KEY = 'island-sound', LEVELS = 'island-sound-levels';
/** 되풀이하는 소리의 앞뒤에 덧붙어 있는 길이(초). tools/sound.py의 EDGE와 같다. */
const EDGE = 0.1;
export type Bed = 'sea' | 'wind' | 'room' | 'tram' | 'cabin';
type Shot = 'opening' | 'gull' | 'stop' | 'ticket' | 'begin';
type Bus = 'music' | 'place';

const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 이번만 */ } };
let on = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
const levels: Record<Bus, number> = { music: 1, place: 1, ...(() => { try { return JSON.parse(localStorage.getItem(LEVELS) ?? '{}'); } catch { return {}; } })() };

let ctx: AudioContext | null = null, all: GainNode, hiss: AudioBuffer;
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
async function play(name: Shot, loud: number) {
  if (!able()) return;
  const asked = performance.now(), buffer = await file(name);
  if (!buffer || !able() || performance.now() - asked > 1500) return; // 늦게 온 알림음은 내지 않는다
  const c = open(), s = c.createBufferSource(), g = c.createGain();
  s.buffer = buffer; g.gain.value = loud; s.connect(g).connect(bus.place); s.start();
}

// ---- 자리마다 깔리는 소리 ----
const beds = new Map<Bed, { gain: GainNode; source: AudioBufferSourceNode | null; quiet: number }>();
/** 깔리는 소리를 저마다의 크기로 천천히 옮긴다. 20초 넘게 들리지 않는 것은 치워 메모리를 비운다. */
function mix(to: Partial<Record<Bed, number>>, sec: number) {
  const c = open();
  for (const name of ['sea', 'wind', 'room', 'tram', 'cabin'] as const) {
    const loud = to[name] ?? 0, b = beds.get(name);
    if (b) {
      glide(b.gain, loud, sec);
      if (loud > 0) b.quiet = c.currentTime;
      else if (c.currentTime - b.quiet > 20) { b.source?.stop(); b.gain.disconnect(); beds.delete(name); files.delete(name); }
    } else if (loud > 0) {
      const gain = c.createGain(), made = { gain, source: null as AudioBufferSourceNode | null, quiet: c.currentTime };
      gain.gain.value = 0; gain.connect(bus.place); beds.set(name, made);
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
  s.connect(f).connect(g).connect(bus.place); s.start(t, Math.random()); s.stop(t + rise + fall + 0.05);
}
function tone(freq: number, loud: number, fall: number) {
  const c = open(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud / 2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + fall);
  o.connect(g).connect(bus.place); o.start(t); o.stop(t + fall + 0.05);
}

const dB = (v: number) => 10 ** (v / 20);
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
export interface Ear {
  film: () => number;                          // 오프닝의 시각(초), 오프닝이 아니면 -1
  riding: number;                              // 트램을 타고 있으면 그 빠르기(m/s), 아니면 -1
  room: string; reading: boolean;
  shore: number;                               // 물가까지의 거리(m)
  tram: { d: number; v: number } | null;       // 가장 가까운 트램까지의 거리와 그 빠르기
}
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
    if (t >= 0) { startSong(e.film); return mix(Object.fromEntries(Object.entries(FILM).map(([k, p]) => [k, along(t, p!)])), 0.5); }
    if (e.riding >= 0) return mix({ cabin: dB(-4) * (0.35 + 0.65 * between(e.riding, 0, 12)) }, 1.2);
    if (e.reading) return mix({}, 2.5); // 글을 읽는 동안에는 고요하다
    if (e.room !== 'outside') return mix({ room: dB(e.room === 'lobby' ? -8 : e.room.startsWith('hall') ? -17 : -13) }, 1.5);
    const near = 1 - between(e.shore, 15, 190);
    if (near > 0.3 && now > gullAt) { if (gullAt) void play('gull', dB(-14) * near); gullAt = now + 25000 + Math.random() * 40000; }
    mix({ sea: dB(-22 + 16.5 * near), wind: dB(-10 - 3 * near), tram: e.tram ? dB(-3) * between(e.tram.v, 0, 8) * Math.min(1, 9 / Math.max(1, e.tram.d)) * (1 - between(e.tram.d, 60, 110)) : 0 }, 1.2);
  },
  /** 오프닝을 건너뛰면 음악도 서서히 그친다 */
  skip() { stopSong(0.8); },
  /** 바닥에 따라 발소리가 다르다: 카펫, 돌, 바깥 */
  step(room: string) { if (!able()) return; if (room.startsWith('hall')) puff(180, 0.8, 0.10, 0.01, 0.11); else { puff(room === 'outside' ? 900 : 1500, 1.2, room === 'outside' ? 0.05 : 0.07, 0.003, 0.05); puff(220, 1, 0.12, 0.004, 0.08); } },
  door() { if (able()) puff(420, 0.9, 0.07, 0.25, 0.8, 180); },
  ticket() { void play('ticket', dB(-6)); },
  /** 트램이 들어오기 전에 먼저 알리는 두 음 */
  stop() { void play('stop', dB(-7)); },
  /** 상영이 시작될 때의 세 음과 막이 걷히는 소리 */
  begin() { void play('begin', dB(-5)); },
  lift() { if (able()) { tone(96, 0.09, 5); tone(143, 0.03, 5); } },
};
