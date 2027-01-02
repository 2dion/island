// 정한 자리에서 사진을 찍어 눈으로 확인한다. 먼저 npm run build.
// 오프닝의 한 장면은 이름:day:t초 (보기: o9:dusk:t9)
// 쓰는 법: NODE_PATH=$(npm root -g) node tools/look.mjs 이름:day|dusk|night|now:x,z,방향(도),고개,눈높이[,스크린,조명,시프트] ...
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
mkdirSync('shots', { recursive: true });
const port = 4300 + (process.pid % 500), server = await preview({ preview: { port, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 600) } });
page.on('pageerror', (e) => console.log('오류', e.message));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall')) console.log(m.type(), m.text().slice(0, 600)); });
await page.goto(`${process.env.SITE ?? `http://127.0.0.1:${port}/`}?gl&skip&photo&q=${process.env.Q ?? 'high'}${process.env.ADD ?? ''}`);
await page.waitForSelector('body[data-photo]', { timeout: 100000 });
for (const shot of process.argv.slice(2)) {
  const [name, when, at] = shot.split(':');
  const info = at.startsWith('t') ? await page.evaluate(([w, t]) => window.opening(w, t), [when, Number(at.slice(1))]) : await page.evaluate(([w, a]) => window.photo(w, a), [when, at.split(',').map(Number)]);
  await page.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 82 });
  console.log(name, info);
}
if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
await browser.close(); await server.close(); process.exit(0);
