import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { swPlugin } from './scripts/vite-sw-plugin';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TARGET__: JSON.stringify(mode === 'esp' ? 'esp' : 'web'),
  },
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: {
    outDir: mode === 'esp' ? 'dist-esp' : 'dist',
    target: 'es2020',
    sourcemap: false,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // short, flat names: LittleFS paths are limited to 31 characters
        entryFileNames: 'a/[name]-[hash:8].js',
        // LittleFS on the core allows 31-character file names (with .gz): keep chunk names short
        chunkFileNames: (c) => `a/${c.name.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14)}-[hash:8].js`,
        assetFileNames: 'a/[name]-[hash:8][extname]',
        // lessons: one chunk per unit on the web (a phone downloads a unit when it is opened), and
        // one chunk for all of them on the core, whose LittleFS rounds every file up to 4 KiB blocks
        manualChunks: (id) => {
          const m = /\/src\/content\/([^/]+)\/[^/]+\.md/.exec(id);
          if (!m) return undefined;
          return mode === 'esp' ? 'lessons' : 'u-' + m[1];
        },
      },
    },
  },
  plugins: [swPlugin(mode)],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['src/**/*.tsx', 'src/scene/**', 'src/main.tsx', 'src/platform/**', 'src/input/ble.ts', 'src/input/websocket.ts'], reporter: ['text-summary', 'json-summary', 'html'] },
    testTimeout: 60000,
  },
}));
