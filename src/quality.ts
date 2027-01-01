// 화질. 기기에 맞춰 고르고, 설정에서 바꿀 수 있다.
//  low  가벼움: 작은 재질 사진, 먼 나무 그림만, 후처리 없음
//  mid  보통: 실사 재질과 요철, 가까운 나무와 풀
//  high 높음: 여기에 틈의 그늘(GTAO)과 빛 번짐
export type Level = 'low' | 'mid' | 'high';
const KEY = 'island-quality', levels = ['low', 'mid', 'high'];
const kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

function guess(): Level {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (n.connection?.saveData || (n.deviceMemory ?? 8) < 4 || n.hardwareConcurrency < 4) return 'low';
  return matchMedia('(pointer: coarse)').matches || n.hardwareConcurrency < 8 ? 'mid' : 'high';
}
/** 아이폰, 아이패드의 Safari (아이패드는 Mac이라고 밝힌다) */
export const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** 휴대폰은 한 페이지가 쓸 수 있는 메모리가 적어, 화질이 같아도 그림을 작게 줄여 올린다. */
export const small = ios || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);
const asked = new URLSearchParams(location.search).get('q') ?? kept();
export const chosen: Level | 'auto' = levels.includes(asked!) ? (asked as Level) : 'auto';
export const level: Level = chosen === 'auto' ? guess() : chosen;
/** 고른 화질을 기억하고 다시 연다. */
export function choose(v: string) {
  try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* 저장할 수 없으면 이번만 */ }
  const u = new URL(location.href);
  if (v === 'auto') u.searchParams.delete('q'); else u.searchParams.set('q', v);
  if (u.href === location.href) location.reload(); else location.href = u.href;
}
