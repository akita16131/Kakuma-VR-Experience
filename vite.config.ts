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
        chunkFileNames: 'a/[name]-[hash:8].js',
        assetFileNames: 'a/[name]-[hash:8][extname]',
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
