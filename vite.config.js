import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';

// 불러오는 막대가 쓰는 모형 파일의 크기
const sizes = Object.fromEntries(readdirSync('public/model').map((f) => [`model/${f}`, statSync(`public/model/${f}`).size]));

// 모형과 그림의 주소에 내용의 해시를 붙인다. 새 판의 코드가 브라우저에 남은 옛 모형을 읽어 멈추는 일을 막는다.
const hashes = Object.fromEntries(readdirSync('public', { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.(webp|glb|mp3)$/.test(f))
  .map((f) => [f, createHash('sha256').update(readFileSync(`public/${f}`)).digest('hex').slice(0, 8)]));

// 하위 주소(/island/)에서도 열리도록 모든 경로를 상대 경로로 둔다.
export default defineConfig({ base: './', define: { __SIZES__: JSON.stringify(sizes), __HASHES__: JSON.stringify(hashes) }, build: { chunkSizeWarningLimit: 1200 } });
