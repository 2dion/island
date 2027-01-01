import { marked } from 'marked';
import snapshot from './feed.json';

export interface Post { id: string; title: string; date: string; tags: string[]; readingTime: number; place: string; permalink: string; body: string }

const clean = (list: any[]): Post[] => list.filter((p) => p?.id && p?.title).map((p) => ({
  id: String(p.id), title: String(p.title), date: String(p.date ?? '').slice(0, 10), tags: p.tags ?? [],
  readingTime: Number(p.readingTime) || 1, place: String(p.place || 'library'), permalink: String(p.permalink ?? ''),
  body: String(p.rawContent ?? p.summary ?? ''),
}));

/** 지금 블로그의 글과 예전 블로그에서 옮겨 온 글을 새 글부터 모은다. 지어낸 글은 넣지 않는다. */
export async function loadPosts(): Promise<Post[]> {
  const [now, old] = await Promise.all([blogPosts(), import('./archive.json').then((m) => clean(m.default.posts), () => [])]);
  const ids = new Set(now.map((p) => p.id));
  return [...now, ...old.filter((p) => !ids.has(p.id))].sort((a, b) => b.date.localeCompare(a.date));
}

/** 같은 주소의 블로그에서 글을 읽어 온다. 블로그가 옆에 없으면(미리보기) 담아 둔 사본을 쓴다. */
async function blogPosts(): Promise<Post[]> {
  if (/(^|\.)2dion\.com$/.test(location.hostname)) {
    try {
      const res = await fetch('/index.island.json', { signal: AbortSignal.timeout(5000) });
      if (res.ok) return clean((await res.json()).posts);
    } catch { /* 아래의 사본으로 넘어간다 */ }
  }
  return clean(snapshot.posts);
}

/** 그 건물에 둔 글. 건물을 정하지 않은 글은 도서관에 둔다. */
export const postsAt = (all: Post[], place: string) => all.filter((p) => p.place === place);

/** 제목과 꼬리표(감독, 주제)에서 찾고, 하나도 없으면 본문에서 찾는다. */
export function search(list: Post[], text: string): Post[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const find = (of: (p: Post) => string) => list.filter((p) => { const s = of(p).toLowerCase(); return words.every((w) => s.includes(w)); });
  const near = find((p) => `${p.title} ${p.tags.join(' ')}`);
  return near.length ? near : find((p) => p.body);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const okUrl = (u: string) => /^(https?:|mailto:|\/|#|\.)/i.test(u.trim());

marked.use({
  // 글 안의 제목은 글 제목(h2)보다 한 단계 아래로 맞춘다.
  walkTokens(t) { if (t.type === 'heading') t.depth = Math.min(6, Math.max(3, t.depth + 1)); },
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      return okUrl(href) ? `<a href="${esc(new URL(href, 'https://2dion.com/').href)}" target="_blank" rel="noopener">${label}</a>` : label;
    },
    image: ({ href, text }) => (okUrl(href) ? `<img src="${esc(new URL(href, 'https://2dion.com/').href)}" alt="${esc(text)}" loading="lazy">` : esc(text)),
  },
});

export const meta = (p: Post) => [p.date.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일'), `${p.readingTime}분`].filter(Boolean).join(' · ');

export function renderPost(p: Post): string {
  return `<h2 id="articleTitle">${esc(p.title)}</h2><p class="meta">${esc(meta(p))}</p>${marked.parse(p.body, { async: false })}`;
}

/** 글의 처음 문장 몇 개를 꾸밈 없이 꺼낸다. 퇴장 통로의 벽에 쓴다. */
export function firstLines(p: Post, n: number): string[] {
  const text = p.body.replace(/```[\s\S]*?```/g, ' ').split('\n').filter((l) => l.trim() && !/^\s*(#|\||!\[|<|[-*+]\s|\d+\.\s)/.test(l)).join(' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\\([^\w\s])/g, '$1').replace(/[*_`~]|^> ?/g, '').replace(/\s+/g, ' ').trim();
  return (text.match(/[^.!?。]+[.!?。]+/g) ?? (text ? [text] : [])).map((s) => s.trim()).filter((s) => s.length > 8).slice(0, n);
}

/** 꼬리표 가운데 감독인 것. 영문 이름은 우리말 이름과 같은 사람으로 묶는다. 꼬리표에 없는 감독은 적지 않는다. */
const DIRECTORS = new Set(('크리스 애펄핸즈,매기 강,매들린 샤라피안,도미 시,민규동,정유미,웨스 앤더슨,레오 파비에,라이언 쿠글러,크리스토퍼 맥쿼리,고레에다 히로카즈,와타나베 신이치로,네오 소라,미야자키 하야오,'
  + '황병국,마츠시게 유타카,에드바르트 베르거,봉준호,김동철,브래디 코베,파우 초이닝 도르지,알렉스 가랜드,타셈 싱,코랄리 파르쟈,이와이 슌지,우민호,조선호,토드 필립스,오정민,오시야마 키요타카,김록경,알렉스 프로야스,'
  + '빔 벤더스,조나단 글래이저,켈시 만,조지 밀러,서한솔,캐머런 케언스,콜린 케언스,피터 위어,정다운,허진호,안국진,파블로 베르헤르,김다민,왕가위,하야카와 치에,폴 킹,백재호,권철,김성수,김창훈,김지운,백승빈,권하정,김아현,'
  + '크리스토퍼 놀란,마츠나가 다이시,문승욱,유예진,에르만노 올미,장항준').split(','));
const SAME: Record<string, string> = { 'hirokazu kore-eda': '고레에다 히로카즈', 'ryan kyle coogler': '라이언 쿠글러', 'jeong yumi': '정유미', 'seungyoon lee': 'seungyoon lee' };
export const directorOf = (p: Post): string => { for (const t of p.tags) { if (DIRECTORS.has(t)) return t; if (SAME[t.toLowerCase()]) return SAME[t.toLowerCase()]; } return ''; };

const PLAIN = new Set(['English', '오블완', '티스토리챌린지']);
const english = (p: Post) => p.tags.includes('English');
/** 이어 읽을 글과 그 까닭. 같은 감독, 같은 꼬리표, 가까운 때의 순서로 찾고, 이미 읽은 글과 다른 말로 쓴 같은 글은 뺀다. */
export function nextOf(p: Post, all: Post[], read: Set<string> = new Set()): { post: Post; why: string } | null {
  const left = all.filter((q) => q.id !== p.id && !read.has(q.id) && english(q) === english(p) && q.title !== p.title && q.body.length > 200), by = directorOf(p);
  const same = by && left.find((q) => directorOf(q) === by);
  if (same) return { post: same, why: `같은 감독, ${by}` };
  const mine = p.tags.filter((t) => !PLAIN.has(t));
  const scored = left.map((q) => ({ q, t: mine.filter((t) => q.tags.includes(t)) })).filter((s) => s.t.length).sort((a, b) => b.t.length - a.t.length)[0];
  if (scored) return { post: scored.q, why: `같은 꼬리표, ${scored.t[0]}` };
  const day = (q: Post) => Math.abs(Date.parse(q.date) - Date.parse(p.date)), near = [...left].sort((a, b) => day(a) - day(b))[0];
  return near ? { post: near, why: '비슷한 때에 쓴 글' } : null;
}
/** 1분이면 읽는 글은 작은 2관에 건다. */
export const hallFor = (p: Post) => (p.readingTime <= 1 ? 'hall2' : 'hall') as 'hall' | 'hall2';
