// 소리. 파일을 받지 않고 그 자리에서 만든다. 설정에서 켤 때만 난다.
const KEY = 'island-sound';
let ctx: AudioContext | null = null, out: GainNode, hiss: AudioBuffer, hum: GainNode | null = null;
let on = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();

function open() {
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
/** 걸러 낸 잡음 한 번 */
function puff(freq: number, q: number, loud: number, rise: number, fall: number, to = freq) {
  const c = open(), t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = hiss; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.linearRampToValueAtTime(to, t + rise + fall);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + rise + fall + 0.05);
}
function tone(freq: number, at: number, loud: number, fall: number) {
  const c = open(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + fall);
  o.connect(g).connect(out); o.start(t); o.stop(t + fall + 0.05);
}
export const sound = {
  get on() { return on; },
  set(v: boolean) { on = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 이번만 */ } if (v) this.ticket(); else this.projector(false); },
  /** 바닥에 따라 발소리가 다르다: 카펫, 돌, 바깥 */
  step(room: string) { if (!on) return; if (room.startsWith('hall')) puff(180, 0.8, 0.10, 0.01, 0.11); else { puff(room === 'outside' ? 900 : 1500, 1.2, room === 'outside' ? 0.05 : 0.07, 0.003, 0.05); puff(220, 1, 0.12, 0.004, 0.08); } },
  door() { if (on) puff(420, 0.9, 0.07, 0.25, 0.8, 180); },
  ticket() { if (on) { tone(880, 0, 0.06, 0.25); tone(1320, 0.09, 0.05, 0.35); } },
  book() { if (on) puff(2400, 0.7, 0.05, 0.05, 0.16, 1200); },
  /** 상영이 시작될 때의 세 음과 막이 걷히는 소리 */
  begin() { if (on) { [392, 494, 587].forEach((f, i) => tone(f, i * 0.42, 0.08, 1.6)); puff(700, 0.5, 0.05, 1.2, 2.2, 400); } },
  lift() { if (on) { tone(96, 0, 0.09, 5); tone(143, 0, 0.03, 5); } },
  projector(run: boolean) {
    if (!run || !on) { if (hum && ctx) hum.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6); return; }
    const c = open();
    if (!hum) { const s = c.createBufferSource(), f = c.createBiquadFilter(); hum = c.createGain(); hum.gain.value = 0; s.buffer = hiss; s.loop = true; f.type = 'lowpass'; f.frequency.value = 260; s.connect(f).connect(hum).connect(out); s.start(); }
    hum.gain.cancelScheduledValues(c.currentTime); hum.gain.setValueAtTime(hum.gain.value, c.currentTime); hum.gain.linearRampToValueAtTime(0.05, c.currentTime + 2);
  },
};
