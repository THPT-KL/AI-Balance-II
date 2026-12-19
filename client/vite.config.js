// Cấu hình Vite: khi chạy "npm run dev", mọi yêu cầu /api được chuyển tiếp sang máy chủ Express (cổng 3000).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
  build: { outDir: 'dist', sourcemap: false },
});
