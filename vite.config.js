import { defineConfig } from 'vite';

// 하위 주소(/island/)에서도 열리도록 모든 경로를 상대 경로로 둔다.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1200 } });
