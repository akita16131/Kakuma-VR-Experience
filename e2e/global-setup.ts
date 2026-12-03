import { build } from 'esbuild';

/** Bundle the core simulator (and the app modules it drives) to plain ESM for the Wi-Fi tests. */
export default async function globalSetup() {
  await build({
    entryPoints: ['e2e/sim-entry.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: 'test-results/sim/sim.mjs',
    define: { __BUILD_TARGET__: '"web"', __APP_VERSION__: '"e2e"' },
    logLevel: 'warning',
  });
}
