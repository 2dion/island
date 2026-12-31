import { readdirSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';

// 불러오는 막대가 쓰는 모형 파일의 크기
const sizes = Object.fromEntries(readdirSync('public/model').map((f) => [`model/${f}`, statSync(`public/model/${f}`).size]));

// 하위 주소(/island/)에서도 열리도록 모든 경로를 상대 경로로 둔다.
export default defineConfig({ base: './', define: { __SIZES__: JSON.stringify(sizes) }, build: { chunkSizeWarningLimit: 1200 } });
