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

/** 글의 처음 문장 몇 개를 꾸밈 없이 꺼낸다. 여운 길의 벽에 쓴다. */
export function firstLines(p: Post, n: number): string[] {
  const text = p.body.replace(/```[\s\S]*?```/g, ' ').split('\n').filter((l) => l.trim() && !/^\s*(#|\||!\[|<|[-*+]\s|\d+\.\s)/.test(l)).join(' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\\([^\w\s])/g, '$1').replace(/[*_`~]|^> ?/g, '').replace(/\s+/g, ' ').trim();
  return (text.match(/[^.!?。]+[.!?。]+/g) ?? (text ? [text] : [])).map((s) => s.trim()).filter((s) => s.length > 8).slice(0, n);
}
