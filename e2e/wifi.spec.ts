/**
 * The ESP32-served build (dist-esp, gzipped into firmware/KakumaTrainerCore/data) talking to a
 * simulated core over WebSocket, exactly as a phone on the KAKUMA-xxxx network would.
 * Requires `npm run build:esp` first.
 */
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { shot, stop } from './helpers';

type Sim = typeof import('./sim-entry');
type CoreSim = InstanceType<Sim['CoreSim']>;
let S: Sim;

const DATA = 'firmware/KakumaTrainerCore/data';
let sim: CoreSim;
let base = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browserName }, info) => {
  void browserName;
  test.skip(!existsSync(DATA + '/index.html.gz'), 'run npm run build:esp first');
  // bundled by e2e/global-setup.ts
  S = (await import(pathToFileURL(resolve('test-results/sim/sim.mjs')).href)) as Sim;
  sim = new S.CoreSim(DATA);
  const port = 4180 + (info.project.name === 'phone' ? 0 : 1);
  await sim.listen(port);
  base = `http://127.0.0.1:${port}`;
});
test.afterAll(async () => {
  await sim?.close();
});

test('served by the core: gzipped app, connects over WebSocket, live values', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const res = await page.goto(base + '/');
  expect(res!.headers()['content-encoding']).toBe('gzip');
  await page.getByTestId('intro-close').click();
  // the ESP build picks the Wi-Fi source by itself
  await expect(page.getByTestId('src-websocket')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('src-websocket').click();
  await expect(page.getByTestId('conn')).toContainText(/Connected/);
  await page.goto(base + '/#/device');
  await expect(page.getByTestId('raw')).toContainText(/Welding/);
  await shot(page, info, 'wifi-device');
  // a command goes back to the core: buzz
  await page.getByRole('button', { name: /vibration/i }).click();
  await expect.poll(() => sim.commands.includes('H')).toBe(true);
  expect(errors).toEqual([]);
});

test('a full weld over Wi-Fi with the firmware port behind the socket', async ({ page }, info) => {
  test.setTimeout(150_000);
  await page.goto(base + '/');
  await page.getByTestId('intro-close').click();
  await page.getByTestId('src-websocket').click();
  await expect(page.getByTestId('conn')).toContainText(/Connected/);
  await page.goto(base + '/#/train/weld-tee');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('live')).toBeVisible();
  const pilot = new S.WeldPilot(S.weldProfile(S.WELDING_STANDARDS, S.defaultSetup(), { joint: 'fillet', seed: 11, rodStart: S.makeWeldConfig().rodStartMm }));
  sim.start(pilot);
  await expect(page.getByTestId('gauge-travelSpeed').locator('.g-value')).not.toHaveText(/–/, { timeout: 40_000 });
  await page.waitForTimeout(5000);
  await shot(page, info, 'wifi-weld-live');
  // the learner lifts away at the end; the attempt ends by itself or with Stop
  await page.waitForTimeout(pilot.durationMs - 8000);
  await stop(page);
  await expect(page.getByTestId('report')).toBeVisible();
  const score = Number((await page.getByTestId('score').innerText()).match(/\d+/)![0]);
  expect(score).toBeGreaterThanOrEqual(50);
  await shot(page, info, 'wifi-weld-report');
});
