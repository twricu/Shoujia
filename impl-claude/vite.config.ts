import { defineConfig } from 'vitest/config';

// 配置表和模型在上一级的 docs/、assets/，所以要放开读取范围
export default defineConfig({
  server: { port: 5175, strictPort: true, fs: { allow: ['..'] } },
  build: { chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', reporters: ['verbose'] },
});
