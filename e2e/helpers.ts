import { expect, type Page, type TestInfo } from '@playwright/test';

/** Screenshots that go into the documentation: docs/screenshots/<project>-<name>.png */
export async function shot(page: Page, info: TestInfo, name: string, fullPage = false) {
  await page.screenshot({ path: `docs/screenshots/${info.project.name}-${name}.png`, fullPage, animations: 'disabled' });
}

/** Open the app fresh (each test has its own empty IndexedDB) and dismiss the first-run note. */
export async function open(page: Page, hash = '#/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('intro-close')).toBeVisible();
  await page.getByTestId('intro-close').click();
  if (hash !== '#/') await page.goto('/' + hash);
  return errors;
}

/** The live view re-renders at frame rate, so Playwright's "stable element" wait never settles. */
export async function stop(page: Page) {
  const b = page.getByTestId('stop');
  if (await b.isVisible()) await b.dispatchEvent('click');
}

/** Run an exercise with the emulator's simulated learner and wait for the report. */
export async function demoAttempt(page: Page, exercise: string, profile: string, timeout = 110_000) {
  await page.goto('/#/train/' + exercise);
  await page.getByTestId('demo-' + profile).click();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('live').or(page.getByTestId('prompt')).first()).toBeVisible();
  await expect(page.getByTestId('report')).toBeVisible({ timeout });
}
