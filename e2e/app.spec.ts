import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { open, shot, demoAttempt, stop } from './helpers';

test.describe('screen mode', () => {
  test('home: honesty note, sources, exercises', async ({ page }, info) => {
    await page.goto('/');
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByText('SIMULATED').first()).toBeVisible();
    await shot(page, info, 'home-first-run');
    await page.getByTestId('intro-close').click();
    for (const s of ['ble', 'websocket', 'emulator', 'cursor']) await expect(page.getByTestId('src-' + s)).toBeVisible();
    // Web Bluetooth is not offered in this headless browser: the button explains why instead
    await expect(page.getByTestId('src-ble')).toBeDisabled();
    for (const e of ['weld-tee', 'weld-plate', 'torque-wheel', 'torque-angle', 'iso-single', 'iso-lighting', 'iso-fault']) await expect(page.getByTestId('ex-' + e)).toBeVisible();
    await shot(page, info, 'home');
  });

  test('welding: simulated good weld, report with causes, scrubbable replay', async ({ page }, info) => {
    const errors = await open(page);
    await page.goto('/#/train/weld-tee');
    await expect(page.getByTestId('weld-setup')).toBeVisible();
    await shot(page, info, 'weld-setup');
    await page.getByTestId('demo-good').click();
    await page.getByTestId('start').click();
    await expect(page.getByTestId('gauge-arcLength')).toBeVisible();
    // wait until the arc is lit and the learner is travelling
    await expect(page.getByTestId('gauge-travelSpeed').locator('.g-value')).not.toHaveText(/–/, { timeout: 30_000 });
    await page.waitForTimeout(6000);
    await shot(page, info, 'weld-live');
    await expect(page.getByTestId('report')).toBeVisible({ timeout: 110_000 });
    const score = Number((await page.getByTestId('score').innerText()).match(/\d+/)![0]);
    expect(score).toBeGreaterThanOrEqual(50);
    await expect(page.getByTestId('topfix')).not.toBeEmpty();
    await expect(page.getByTestId('sim-badge').first()).toBeVisible();
    await shot(page, info, 'weld-report');
    // replay: scrub to the middle, then play
    const scrub = page.getByTestId('scrubber');
    const [min, max] = await scrub.evaluate((e: HTMLInputElement) => [+e.min, +e.max]);
    await scrub.evaluate((e: HTMLInputElement, v) => {
      e.value = String(v);
      e.dispatchEvent(new Event('input', { bubbles: true }));
    }, Math.round((min + max) / 2 / 20) * 20);
    await expect.poll(() => scrub.evaluate((e: HTMLInputElement) => +e.value)).toBeGreaterThan(min);
    await page.getByTestId('play').click();
    await page.waitForTimeout(800);
    await shot(page, info, 'weld-replay');
    await page.getByTestId('scrubber').scrollIntoViewIfNeeded();
    await shot(page, info, 'weld-report-replay');
    expect(errors).toEqual([]);
  });

  test('welding: simulated "arc too long" is diagnosed', async ({ page }) => {
    test.skip(test.info().project.name !== 'laptop', 'one size is enough for a second weld');
    await open(page);
    await demoAttempt(page, 'weld-tee', 'arcLong');
    await expect(page.getByTestId('topfix')).toContainText(/closer|arc/i);
  });

  test('torque: simulated star-pattern tightening', async ({ page }, info) => {
    const errors = await open(page);
    await page.goto('/#/train/torque-wheel');
    await expect(page.getByTestId('torque-setup')).toBeVisible();
    await shot(page, info, 'torque-setup');
    await page.getByTestId('demo-overTorque').click();
    await page.getByTestId('start').click();
    await expect(page.getByTestId('live')).toBeVisible();
    await page.waitForTimeout(9000);
    await shot(page, info, 'torque-live');
    await expect(page.getByTestId('report')).toBeVisible({ timeout: 110_000 });
    await expect(page.getByTestId('topfix')).toContainText(/click|N·m/);
    await shot(page, info, 'torque-report');
    expect(errors).toEqual([]);
  });

  test('isolation: simulated wrong order fails and says why', async ({ page }, info) => {
    const errors = await open(page);
    await page.goto('/#/train/iso-single');
    await expect(page.getByTestId('tester-setup')).toBeVisible();
    await page.getByTestId('demo-wrongOrder').click();
    await page.getByTestId('start').click();
    await expect(page.getByTestId('iso-steps')).toBeVisible();
    await page.waitForTimeout(8000);
    await shot(page, info, 'isolation-live');
    await expect(page.getByTestId('report')).toBeVisible({ timeout: 110_000 });
    await expect(page.getByTestId('topfix')).toContainText(/order/i);
    await shot(page, info, 'isolation-report');
    expect(errors).toEqual([]);
  });

  test('cursor mode: weld with the mouse, scored separately and labelled', async ({ page }, info) => {
    const errors = await open(page);
    await page.getByTestId('src-cursor').click();
    await page.goto('/#/train/weld-plate');
    await expect(page.getByText('CURSOR').first()).toBeVisible();
    await page.getByTestId('start').click();
    const track = page.getByTestId('weld-track');
    await track.scrollIntoViewIfNeeded();
    const box = (await track.boundingBox())!;
    const span = 120 + 30;
    const xAt = (mm: number) => box.x + ((mm + 10) / span) * box.width;
    const y = box.y + box.height / 2;
    await page.mouse.move(xAt(0), y);
    await page.mouse.down();
    // a crude closed loop, as a learner would: read the arc gauge, feed down or lift
    const arc = page.getByTestId('gauge-arcLength').locator('.g-value');
    let mm = 0;
    let key: string | null = null;
    const press = async (k: string | null) => {
      if (k === key) return;
      if (key) await page.keyboard.up(key);
      if (k) await page.keyboard.down(k);
      key = k;
    };
    const t0 = Date.now();
    while (mm < 125 && Date.now() - t0 < 70_000) {
      const v = parseFloat(await arc.innerText());
      await press(!Number.isFinite(v) || v > 3.6 ? 'ArrowDown' : v < 2.4 ? 'ArrowUp' : null);
      if (Number.isFinite(v)) mm += 0.35; // about 3.5 mm/s at 10 Hz
      await page.mouse.move(xAt(mm), y);
      if (Math.abs(mm - 60) < 0.2) await shot(page, info, 'cursor-live');
      await page.waitForTimeout(100);
    }
    await press(null);
    await page.mouse.up();
    await stop(page);
    await expect(page.getByTestId('report')).toBeVisible();
    await expect(page.getByTestId('score')).toBeVisible();
    await expect(page.getByText('CURSOR').first()).toBeVisible();
    await shot(page, info, 'cursor-report');
    expect(errors).toEqual([]);
  });
});

test.describe('headset mode', () => {
  test('side-by-side stereo, tap to start', async ({ page }, info) => {
    await page.setViewportSize({ width: 915, height: 412 });
    const errors = await open(page, '#/headset/weld-tee');
    await expect(page.getByTestId('headset')).toBeVisible();
    await shot(page, info, 'headset-start');
    await page.getByTestId('tap-start').click();
    await expect(page.getByTestId('headset-live')).toBeVisible();
    await page.waitForTimeout(9000);
    // both eyes are drawn: a black half compresses to a few hundred bytes of PNG, a rendered scene does not
    const vp = page.viewportSize()!;
    const eye = async (x: number) => (await page.screenshot({ clip: { x, y: 0, width: vp.width / 2, height: vp.height } })).length;
    const blank = 2000;
    expect(await eye(0)).toBeGreaterThan(blank);
    expect(await eye(vp.width / 2)).toBeGreaterThan(blank);
    await shot(page, info, 'headset-live');
    expect(errors).toEqual([]);
  });
});

test.describe('languages', () => {
  const expectNav: Record<string, RegExp> = { en: /Settings/, sw: /Mipangilio/, fr: /Réglages/, ar: /الإعدادات/, tuv: /Settings/ };
  for (const lang of ['en', 'sw', 'fr', 'ar', 'tuv']) {
    test(`language ${lang}`, async ({ page }, info) => {
      const errors = await open(page, '#/settings');
      await page.getByTestId('lang').selectOption(lang);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByTestId('settings').locator('h2')).toHaveText(expectNav[lang]);
      // the choice survives a reload
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      if (lang !== 'en') {
        await page.goto('/#/');
        await shot(page, info, `home-${lang}`);
      }
      if (lang === 'ar') {
        // RTL: the page head mirrors (back button on the right)
        await page.goto('/#/train/weld-tee');
        const back = (await page.locator('.page-head .icon-btn').first().boundingBox())!;
        const vw = page.viewportSize()!.width;
        expect(back.x).toBeGreaterThan(vw / 2);
        await shot(page, info, 'weld-setup-ar');
      }
      expect(errors).toEqual([]);
    });
  }

  test('translation status page lists every language and marks drafts', async ({ page }, info) => {
    await open(page, '#/translations');
    for (const l of ['en', 'sw', 'fr', 'ar', 'tuv']) await expect(page.getByTestId('tr-' + l)).toBeVisible();
    await expect(page.getByTestId('tr-tuv')).toContainText('DRAFT');
    await expect(page.getByTestId('tr-ar')).toContainText('RTL');
    await shot(page, info, 'translations');
  });
});

test.describe('instructor', () => {
  test('PIN, learners, backup export and re-import', async ({ page }, info) => {
    const errors = await open(page, '#/instructor');
    await page.getByTestId('pin').fill('2468');
    await page.getByTestId('pin2').fill('2468');
    await page.getByTestId('pin-ok').click();
    await expect(page.getByTestId('instructor')).toBeVisible();
    for (const n of ['Amani', 'Nyakong']) {
      await page.getByTestId('learner-name').fill(n);
      await page.getByTestId('add-learner').click();
      await expect(page.getByText(n).first()).toBeVisible();
    }
    await shot(page, info, 'instructor-learners');
    // one attempt for Amani so the backup carries attempt data
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Amani' }).click();
    await demoAttempt(page, 'iso-single', 'good');
    // export
    await page.goto('/#/instructor/export');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-backup').click()]);
    const path = await dl.path();
    const backup = JSON.parse(readFileSync(path, 'utf8'));
    expect(backup.learners.length).toBe(2);
    expect(backup.attempts.length).toBe(1);
    expect(backup.attempts[0].simulated).toBe(true);
    // CSV marks simulated attempts
    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
    const csvText = readFileSync(await csv.path(), 'utf8');
    expect(csvText.split('\n')[0]).toMatch(/simulated/);
    await shot(page, info, 'instructor-export');
    // wipe the browser storage, then restore from the file
    await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      for (const d of dbs) if (d.name) indexedDB.deleteDatabase(d.name);
    });
    await page.reload();
    await page.goto('/#/instructor');
    await page.getByTestId('pin').fill('1357');
    await page.getByTestId('pin2').fill('1357');
    await page.getByTestId('pin-ok').click();
    await page.goto('/#/instructor/export');
    mkdirSync('test-results', { recursive: true });
    const file = 'test-results/backup-' + info.project.name + '.json';
    writeFileSync(file, JSON.stringify(backup));
    await page.getByTestId('restore-file').setInputFiles(file);
    await expect(page.getByTestId('restore-msg')).toContainText('2');
    await page.goto('/#/instructor/learners');
    await expect(page.getByText('Nyakong').first()).toBeVisible();
    await page.goto('/#/instructor/class');
    await expect(page.getByTestId('class-table')).toBeVisible();
    await shot(page, info, 'instructor-class');
    expect(errors).toEqual([]);
  });

  test('demo class and printable evidence report', async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'slow: once is enough');
    test.setTimeout(240_000);
    await open(page, '#/instructor');
    await page.getByTestId('pin').fill('2468');
    await page.getByTestId('pin2').fill('2468');
    await page.getByTestId('pin-ok').click();
    await page.getByTestId('make-demo').click();
    const evidence = page.getByRole('link', { name: 'Evidence report' }).first();
    await expect(evidence).toBeVisible({ timeout: 200_000 });
    await shot(page, info, 'instructor-demo-class');
    await page.goto('/#/instructor/class');
    await shot(page, info, 'instructor-class-compare', true);
    await page.goto('/#/instructor');
    await evidence.click();
    await expect(page.getByTestId('evidence')).toContainText('SIMULATED');
    await shot(page, info, 'evidence-report', true);
    const learner = page.url().split('/').pop();
    await page.goto('/#/progress/' + learner);
    await expect(page.getByTestId('competencies')).toBeVisible();
    await shot(page, info, 'progress', true);
  });
});

test.describe('device', () => {
  test('raw values, OLED mirror and gyro calibration sends Z', async ({ page }, info) => {
    const errors = await open(page);
    await page.getByTestId('src-emulator').click();
    await page.goto('/#/device');
    await expect(page.getByTestId('raw')).toBeVisible();
    await expect(page.getByTestId('oled')).toContainText(/KAKUMA|WELD|BLE/i);
    const gyro = page.locator('.wizard').first();
    await gyro.getByRole('button', { name: /Next/ }).click();
    await gyro.getByRole('button', { name: /Finish/ }).click();
    await expect(gyro).toContainText('Calibration done', { timeout: 10_000 });
    // the emulated firmware received the real command and ran its calibration
    await expect(page.getByTestId('corelog')).toContainText('cmd Z');
    await expect(page.getByTestId('corelog')).toContainText('gyro calibrated');
    await shot(page, info, 'device');
    expect(errors).toEqual([]);
  });
});

test.describe('performance', () => {
  test('frame time while welding, CPU throttled 4×', async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium' || info.project.name !== 'phone', 'CDP throttling, phone profile only');
    await open(page, '#/settings');
    await page.getByTestId('lang').selectOption('en');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const out: Record<string, unknown> = {};
    for (const q of ['low', 'medium']) {
      await page.goto('/#/settings');
      await page.getByRole('button', { name: new RegExp('^' + (q === 'low' ? 'Low' : 'Medium')) }).click();
      await page.goto('/#/train/weld-tee');
      await page.getByTestId('demo-good').click();
      await page.getByTestId('start').click();
      await expect(page.getByTestId('gauge-travelSpeed').locator('.g-value')).not.toHaveText(/–/, { timeout: 40_000 });
      const frames = await page.evaluate(
        () =>
          new Promise<number[]>((ok) => {
            const d: number[] = [];
            let last = performance.now();
            const f = (t: number) => {
              d.push(t - last);
              last = t;
              if (d.length < 300) requestAnimationFrame(f);
              else ok(d.slice(5));
            };
            requestAnimationFrame(f);
          }),
      );
      frames.sort((a, b) => a - b);
      const pct = (p: number) => +frames[Math.floor(p * (frames.length - 1))].toFixed(1);
      out[q] = { frames: frames.length, medianMs: pct(0.5), p95Ms: pct(0.95), fps: +(1000 / pct(0.5)).toFixed(1) };
      await stop(page);
      await expect(page.getByTestId('report')).toBeVisible();
    }
    mkdirSync('docs/data', { recursive: true });
    writeFileSync('docs/data/perf-e2e.json', JSON.stringify({ cpuThrottle: 4, renderer: 'SwiftShader (software WebGL)', ...out }, null, 2));
    console.info('perf', JSON.stringify(out));
  });
});

test.describe('accessibility basics', () => {
  test('every control has a name; touch targets are big; gauges say their status in words', async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'touch sizes matter on the phone');
    await open(page);
    const pages = ['#/', '#/settings', '#/train/weld-tee', '#/device', '#/translations', '#/about'];
    for (const h of pages) {
      await page.goto('/' + h);
      await page.waitForTimeout(400);
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select'))) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue; // hidden
          const name = (el.getAttribute('aria-label') ?? '') + (el.textContent ?? '').trim() + (el.getAttribute('title') ?? '') + ((el as HTMLInputElement).labels?.[0]?.textContent ?? '');
          if (!name.trim() && (el as HTMLInputElement).type !== 'file') out.push('no name: ' + el.outerHTML.slice(0, 80));
          // inline text links are exempt; buttons and form controls must be at least 40 px tall
          if (el.tagName !== 'A' && (el as HTMLInputElement).type !== 'range' && r.height < 40) out.push(`small (${Math.round(r.height)} px): ` + el.outerHTML.slice(0, 80));
        }
        return out;
      });
      expect(bad, h).toEqual([]);
    }
    // gauges: the status is in words and an icon, not only colour
    await page.goto('/#/train/weld-tee');
    await page.getByTestId('start').click();
    await expect(page.getByTestId('gauge-arcLength').locator('.status-word')).toBeVisible({ timeout: 20_000 });
    await stop(page);
  });
});

test.describe('offline PWA', () => {
  test('after one visit the app opens with no network', async ({ page, context }) => {
    test.skip(test.info().project.name !== 'laptop', 'once is enough');
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // the service worker has precached the build: reload once so it controls the page
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('home')).toBeVisible();
    // a language chunk loads from the cache too
    await page.getByTestId('lang').selectOption('fr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await context.setOffline(false);
  });
});

test.describe('layout', () => {
  test('no page scrolls sideways, in any language (a narrow phone too)', async ({ page }, info) => {
    if (info.project.name !== 'phone') test.skip();
    const pages = ['#/', '#/learn', '#/learn/p/wel-4', '#/learn/l/smaw-4/6-defects', '#/class', '#/progress', '#/instructor', '#/settings', '#/device'];
    const errors = await open(page, '#/');
    for (const width of [412, 360]) {
      await page.setViewportSize({ width, height: 800 });
      for (const lang of ['en', 'sw', 'fr', 'ar']) {
        await page.goto('/#/');
        await page.getByTestId('lang').selectOption(lang);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        for (const h of pages) {
          await page.goto('/' + h);
          await page.waitForTimeout(300);
          const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(extra, `${h} in ${lang} at ${width} px is ${extra} px too wide`).toBeLessThanOrEqual(0);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
