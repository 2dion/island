// 섬이 열릴 때까지 얼마나 남았는지 보여 준다. 받는 것은 받은 양으로, 그리는 준비는 단계로 잰다.
import { asset } from './asset';
declare const __SIZES__: Record<string, number>;
const el = (id: string) => document.getElementById(id)!;

const PHASES = {
  wake: ['섬을 그릴 준비를 하고 있어요', 0.04],
  models: ['건물과 트램을 받고 있어요', 0.08],
  build: ['섬을 세우고 있어요', 0.62],
  dress: ['재질을 입히고 있어요', 0.7],
  sky: ['하늘을 띄우고 있어요', 0.88],
  last: ['거의 다 됐어요', 0.95],
} as const;
type Phase = keyof typeof PHASES;
const order = Object.keys(PHASES) as Phase[];
let now: Phase = 'wake', shown = 0;

function show(v: number) {
  shown = Math.max(shown, Math.min(1, v)); // 뒤로 가지 않는다
  const n = Math.round(shown * 100), bar = el('bar');
  bar.style.setProperty('--done', String(shown)); bar.setAttribute('aria-valuenow', String(n)); el('percent').textContent = `${n}%`;
}
/** 다음 단계로 넘어간다. 이어지는 무거운 셈이 화면을 멈추기 전에 글자가 한 번 그려지게 기다린다. */
export async function phase(p: Phase) {
  now = p; el('loadingText').textContent = PHASES[p][0]; show(PHASES[p][1]);
  await new Promise<void>((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); });
}
/** 지금 단계 안에서의 진행(0에서 1) */
function part(k: number) { const a = PHASES[now][1], b = PHASES[order[order.indexOf(now) + 1]]?.[1] ?? 1; show(a + (b - a) * k); }

/** 여러 파일을 받으면서 받은 양을 막대에 옮긴다. 크기는 빌드할 때 적어 둔다. */
export async function download(urls: string[]): Promise<ArrayBuffer[]> {
  const size = urls.map((u) => __SIZES__[u.replace('./', '')] ?? 500_000), got = urls.map(() => 0), all = size.reduce((a, b) => a + b, 0);
  return Promise.all(urls.map(async (u, i) => {
    const r = await fetch(asset(u));
    if (!r.ok || !r.body) throw new Error(u);
    const parts: Uint8Array[] = [], reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got[i] += value.length;
      part(got.reduce((a, b, k) => a + Math.min(b, size[k]), 0) / all);
    }
    return new Blob(parts as BlobPart[]).arrayBuffer();
  }));
}
/** 약속 묶음이 하나씩 끝날 때마다 막대를 채운다. */
export async function each(jobs: Promise<unknown>[]) {
  let n = 0;
  await Promise.all(jobs.map((j) => j.then(() => part(++n / jobs.length))));
}
export function ready() { show(1); el('loading').classList.add('off'); }
