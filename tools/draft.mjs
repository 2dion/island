// 휴대폰에서 열어 볼 비공개 링크용으로 dist/를 HTML 한 장(dist/draft.html)으로 묶는다.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../dist/${p}`, import.meta.url), 'utf8');
let script = '';
let html = read('index.html')
  .replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, p) => { script = read(p); return ''; })
  .replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, p) => `<style>${read(p)}</style>`);
if (!script || !html.includes('<style>')) throw new Error('dist/index.html에서 코드나 모양 파일을 찾지 못했다');
html = html.replace('</body>', () => `<script type="module">${script.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
writeFileSync(new URL('../dist/draft.html', import.meta.url), html);
console.log(`dist/draft.html ${(html.length / 1024).toFixed(0)} KB`);
