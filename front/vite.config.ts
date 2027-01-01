import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    manifest: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Vitest vacía el CSS importado; src/app/theme.test.ts necesita el texto real de los tokens.
    css: { include: [/\/src\/index\.css\?raw$/] },
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'tests/lint/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/api/schema.gen.ts', 'src/main.tsx', 'src/test/**', '**/*.d.ts', '**/*.test.*'],
      thresholds: { lines: 80, branches: 80, functions: 80, statements: 80 },
    },
  },
});
