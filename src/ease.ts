// 사람마다 다른 쓰는 법: 눈높이와 휠체어, 글자 크기, 또렷한 화면, 걷는 빠르기, 화면 단추, 동작 줄이기. 고른 값은 이 기기에 남는다.
const KEY = 'island-ease';
interface Ease { height: 'stand' | 'child' | 'wheel'; text: number; speed: number; sharp: boolean; pad: boolean; calm: boolean }
const kept = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Ease>; } catch { return {}; } })();
/** 고른 적이 없으면 기기의 설정을 따른다. */
const first: Ease = { height: 'stand', text: 1, speed: 1, pad: false, sharp: matchMedia('(prefers-contrast: more)').matches, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };

export const ease = {
  ...first, ...kept,
  set<K extends keyof Ease>(k: K, v: Ease[K]) {
    (this as Ease)[k] = v; (kept as Ease)[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* 저장할 수 없으면 이번만 */ }
    dress();
  },
};
function dress() {
  const c = document.documentElement;
  c.style.fontSize = ease.text === 1 ? '' : `${ease.text * 100}%`;
  c.classList.toggle('big', ease.text >= 1.5); c.classList.toggle('sharp', ease.sharp);
}
dress();
