import { test, expect } from '@playwright/test';
import { open, shot } from './helpers';

// a 2×2 PNG, as a learner's "photo"
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVQI12P4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

test.describe('courses', () => {
  test('programmes → unit → lesson with checks → unit test → result recorded', async ({ page }, info) => {
    const errors = await open(page, '#/learn');
    await expect(page.getByTestId('learn')).toBeVisible();
    await shot(page, info, 'learn-home');
    await page.getByTestId('prog-wel-4').click();
    await expect(page.getByTestId('programme-wel-4')).toBeVisible();
    await shot(page, info, 'learn-programme');
    await page.getByTestId('unit-smaw-4').click();
    await expect(page.getByTestId('unitview-smaw-4')).toBeVisible();
    await expect(page.getByTestId('lesson-1-safety')).toBeVisible();
    await shot(page, info, 'learn-unit');
    await page.getByTestId('lesson-1-safety').click();
    await expect(page.getByTestId('lesson')).toBeVisible();
    // answer the first in-lesson check: feedback appears with an explanation
    const q = page.getByTestId('check-q').first();
    await q.locator('.q-opt').nth(1).click();
    await expect(q.getByTestId('q-feedback')).toBeVisible();
    await shot(page, info, 'learn-lesson');
    await page.getByTestId('lesson-done').click();
    await expect(page).toHaveURL(/#\/learn\/l\/smaw-4\/2-machine/);
    // the unit page shows the lesson as read
    await page.goto('/#/learn/u/smaw-4');
    await expect(page.getByTestId('lesson-1-safety')).toHaveClass(/done/);
    // unit test: answer every question with option A and finish
    await page.getByTestId('start-unit-test').click();
    await expect(page.getByTestId('unit-test')).toBeVisible();
    for (let i = 0; i < 40; i++) {
      await page.getByTestId('ut-opt-0').click();
      const next = page.getByTestId('ut-next');
      if (await next.isVisible()) await next.click();
      else break;
    }
    await page.getByTestId('ut-submit').click();
    await expect(page.getByTestId('test-result')).toContainText('%');
    await shot(page, info, 'learn-unit-test-result');
    await page.goto('/#/learn/u/smaw-4');
    await expect(page.getByTestId('start-unit-test')).toContainText(/best/);
    expect(errors).toEqual([]);
  });

  test('Red Seal-style practice exam: blueprint coverage and a short exam', async ({ page }, info) => {
    const errors = await open(page, '#/learn/exam/welder?n=10');
    await expect(page.getByTestId('exam-coverage')).toContainText('%');
    await shot(page, info, 'learn-exam');
    await page.getByTestId('start-exam').click();
    for (let i = 0; i < 12; i++) {
      await page.getByTestId('ex-opt-1').click();
      const next = page.getByTestId('ex-next');
      if (await next.isVisible()) await next.click();
      else break;
    }
    await page.getByTestId('ex-submit').click();
    await expect(page.getByTestId('test-result')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('practical evidence: learner submits a photo, instructor signs off, portfolio shows it', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'once is enough');
    const errors = await open(page, '#/instructor');
    // a learner to work as
    await page.getByTestId('pin').fill('2468');
    await page.getByTestId('pin2').fill('2468');
    await page.getByTestId('pin-ok').click();
    await page.getByTestId('learner-name').fill('Amani');
    await page.getByTestId('add-learner').click();
    await expect(page.getByText('Amani').first()).toBeVisible();
    // submit evidence for the real fillet task
    await page.goto('/#/learn/log/smaw-4/real-fillet');
    await expect(page.getByTestId('logbook')).toBeVisible();
    await page.getByTestId('photo-input').setInputFiles({ name: 'fillet.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.locator('.thumbs img').first()).toBeVisible();
    await page.getByTestId('evidence-note').fill('6 mm fillet, E7018 at 120 A, leg measured 6 and 6.5 mm');
    await page.getByTestId('submit-evidence').click();
    await expect(page.getByTestId('log-entry')).toContainText('waiting for sign-off');
    await shot(page, info, 'learn-logbook');
    // the instructor signs it off
    await page.goto('/#/instructor/logbook');
    await page.getByTestId('signer').fill('J. Ekal');
    await expect(page.getByTestId('review-entry')).toContainText('Amani');
    await shot(page, info, 'instructor-evidence');
    await page.getByTestId('sign-off').click();
    await expect(page.getByTestId('review-entry')).toHaveCount(0);
    // back to the learner: signed, and in the portfolio
    await page.goto('/#/learn/log/smaw-4/real-fillet');
    await expect(page.getByTestId('log-entry')).toContainText('signed off');
    await page.goto('/#/learn/portfolio/wel-4');
    await expect(page.getByTestId('portfolio')).toContainText('signed off');
    await expect(page.getByTestId('portfolio')).toContainText('J. Ekal');
    await shot(page, info, 'learn-portfolio', true);
    expect(errors).toEqual([]);
  });
});

test.describe('academy', () => {
  test('a new learner starts at level 1; finishing it opens level 2', async ({ page }, info) => {
    const errors = await open(page, '#/');
    const level = (id: string) => page.getByTestId('level-' + id);
    await expect(level('welcome')).toHaveAttribute('data-state', 'next');
    await expect(level('safety')).toHaveAttribute('data-state', 'locked');
    await expect(level('path')).toHaveAttribute('data-state', 'locked');
    await shot(page, info, 'home-academy');
    await page.getByTestId('academy-continue').click();
    await expect(page.getByTestId('lesson')).toContainText('Welcome to the academy');
    await shot(page, info, 'academy-lesson');
    await page.getByTestId('lesson-done').click();
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(level('welcome')).toHaveAttribute('data-state', 'done');
    await expect(level('safety')).toHaveAttribute('data-state', 'next');
    await expect(level('trainer')).toHaveAttribute('data-state', 'locked');
    // the continue button now leads to level 2
    await page.getByTestId('academy-continue').click();
    await expect(page.getByTestId('lesson')).toContainText('Safety first');
    expect(errors).toEqual([]);
  });
});

test.describe('online class (server stubbed)', () => {
  test('a learner joins with a code; their earlier work moves with them; sync runs', async ({ page }, info) => {
    const calls: string[] = [];
    await page.route('https://hjqyrzpnkupmqhbptvpq.supabase.co/**', async (route) => {
      const url = route.request().url();
      calls.push(route.request().method() + ' ' + url.replace('https://hjqyrzpnkupmqhbptvpq.supabase.co', ''));
      const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (url.includes('/auth/v1/signup')) return json({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u-1', is_anonymous: true } });
      if (url.includes('/rpc/join_class')) return json([{ class_id: 'c-1', class_name: 'Welding A', programme_id: 'wel-4', instructor_id: 't-1', instructor_name: 'Mr Ekal' }]);
      if (url.includes('/rest/v1/assignments')) return json([{ id: 'a1', class_id: 'c-1', kind: 'unit', ref: 'smaw-4', note: 'Lessons 1–3 by Friday', due: '2026-12-11', created_at: '2026-12-04T08:00:00Z' }]);
      if (url.includes('/rest/v1/messages')) return json([{ id: 'm1', class_id: 'c-1', author_id: 't-1', to_user: null, body: 'Welcome to Welding A', created_at: '2026-12-04T08:00:00Z' }]);
      if (route.request().method() === 'POST') return route.fulfill({ status: 201, body: '' });
      return json([]);
    });
    const errors = await open(page, '#/learn/l/smaw-4/1-safety');
    await page.getByTestId('lesson-done').click(); // some work before joining, as "guest"
    await expect(page).toHaveURL(/2-machine/);
    await page.goto('/#/class');
    await expect(page.getByTestId('class-page')).toBeVisible();
    await shot(page, info, 'class-join');
    await page.getByTestId('join-code').fill('kak123');
    await page.getByTestId('join-name').fill('Amani');
    await page.getByTestId('join').click();
    await expect(page.getByTestId('class-page')).toContainText('Welding A');
    await expect(page.getByTestId('assignments')).toContainText('Perform Manual Arc (Stick) Welding');
    await expect(page.getByTestId('messages')).toContainText('Welcome to Welding A');
    await expect(page.getByTestId('sync-status')).toContainText('Synced');
    await shot(page, info, 'class-learner');
    expect(calls.some((c) => c.startsWith('POST /rest/v1/rpc/join_class'))).toBe(true);
    // the lesson read before joining was pushed under the new account
    expect(calls.some((c) => c.startsWith('POST /rest/v1/learning_records'))).toBe(true);
    // the assignment shows on the courses page too
    await page.goto('/#/learn');
    await expect(page.getByTestId('assignments')).toContainText('Lessons 1–3 by Friday');
    expect(errors).toEqual([]);
  });
  test('the owner approves and refuses instructor accounts', async ({ page }, info) => {
    const accounts = [
      { id: 'i-1', display_name: 'J. Ekal', email: 'ekal@example.org', role: 'instructor_pending', created_at: '2026-12-04T08:00:00Z' },
      { id: 'i-2', display_name: 'Unknown', email: 'someone@example.org', role: 'instructor_pending', created_at: '2026-12-04T07:00:00Z' },
    ];
    const decisions: unknown[] = [];
    await page.route('https://hjqyrzpnkupmqhbptvpq.supabase.co/**', async (route) => {
      const url = route.request().url();
      const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (url.includes('/auth/v1/token')) return json({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'o-1', email: 'owner@example.org' } });
      if (url.includes('/rest/v1/profiles')) return json([{ role: 'owner', display_name: 'Owner' }]);
      if (url.includes('/rpc/instructor_accounts')) return json(accounts);
      if (url.includes('/rpc/set_instructor')) {
        const b = route.request().postDataJSON() as { p_user: string; p_approve: boolean };
        decisions.push(b);
        const a = accounts.find((x) => x.id === b.p_user)!;
        a.role = b.p_approve ? 'instructor' : 'refused';
        return route.fulfill({ status: 204, body: '' });
      }
      return json([]);
    });
    const errors = await open(page, '#/class');
    await page.locator('input[type=email]').fill('owner@example.org');
    await page.locator('input[type=password]').fill('a-long-password');
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    const list = page.getByTestId('instructor-accounts');
    await expect(list).toContainText('ekal@example.org');
    await expect(list).toContainText('waiting for approval');
    await shot(page, info, 'class-owner');
    await page.getByTestId('approve-i-1').click();
    await expect(list.locator('li').filter({ hasText: 'J. Ekal' })).toContainText('approved');
    await page.getByTestId('refuse-i-2').click();
    await expect(list.locator('li').filter({ hasText: 'Unknown' })).toContainText('not approved');
    await expect(page.getByTestId('no-pending')).toBeVisible();
    expect(decisions).toEqual([
      { p_user: 'i-1', p_approve: true },
      { p_user: 'i-2', p_approve: false },
    ]);
    // the owner also teaches: the class tools are there
    await expect(page.getByText('Your classes')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
