import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the production builds:
 *   web  : `vite preview` of dist/ (the GitHub Pages build)
 *   esp  : dist-esp packed into firmware/KakumaTrainerCore/data, served by e2e/core-sim.ts
 * Build first: npm run build && npm run build:esp
 * WebGL runs on SwiftShader (software) in headless Chromium, so frame times here are pessimistic.
 */
const gl = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL: 'http://127.0.0.1:4173', launchOptions: { args: gl }, trace: 'off' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'phone', use: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'laptop', use: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 } },
  ],
});
