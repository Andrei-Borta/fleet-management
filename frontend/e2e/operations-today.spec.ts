import type { Locator, Page } from '@playwright/test';

import { authHeaders } from './support/auth';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';

const ITEMS = [
  { name: 'Brakes', critical: true },
  { name: 'Lights and indicators', critical: true },
  { name: 'Fluid or hydraulic leaks', critical: true },
  { name: 'Tires or tracks', critical: true },
  { name: 'Horn and warning signals', critical: false },
  { name: 'Mirrors and visibility', critical: false },
];

const SITES = [
  { id: 7, name: 'North Ring Road', address: 'Ring road km 4', budget: 1000, start_date: '2026-01-01', end_date: '2027-01-01', archived: false, location_id: 70, lat: null, lng: null },
  { id: 8, name: 'Dambovita Bridge', address: 'Splaiul 1', budget: 1000, start_date: '2026-01-01', end_date: '2027-01-01', archived: false, location_id: 80, lat: null, lng: null },
];

function machine(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Machine ${id}`,
    type: 'Excavator',
    serial_no: `SER-${id}`,
    status: 'available',
    engine_hours: 100,
    hourly_cost: 150,
    service_interval_days: null,
    service_interval_hours: null,
    last_service_at: null,
    last_service_hours: null,
    location_id: 70,
    location: { id: 70, name: 'North Ring Road', kind: 'site' },
    ...overrides,
  };
}

function checklist(id: number, equipmentId: number, failed: string[] = []) {
  return {
    id,
    equipment_id: equipmentId,
    date: '2026-12-13',
    items: ITEMS.map((item, index) => ({ id: id * 10 + index, ...item, ok: !failed.includes(item.name) })),
  };
}

interface Mocks {
  equipment?: unknown[];
  checklists?: unknown[];
  usage?: unknown[];
  sites?: unknown[];
}

async function mockOps(page: Page, mocks: Mocks = {}): Promise<void> {
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: mocks.equipment ?? [] }));
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: mocks.sites ?? SITES }));
  await page.route('**/api/v1/operations/checklists?*', (route) => route.fulfill({ json: mocks.checklists ?? [] }));
  await page.route('**/api/v1/operations/usage', (route) => {
    const items = (mocks.usage ?? []) as { hours: number; fuel_liters: number }[];
    return route.fulfill({
      json: {
        items,
        total_hours: items.reduce((sum, item) => sum + item.hours, 0),
        total_fuel_liters: items.reduce((sum, item) => sum + item.fuel_liters, 0),
      },
    });
  });
}

const cards = (page: Page) => page.getByRole('list', { name: 'Machines' }).getByRole('listitem');
const card = (page: Page, name: string) => cards(page).filter({ hasText: name });

test.beforeEach(async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-12-13T08:00:00'));
});

test('each machine card shows today’s safety status', async ({ page }) => {
  await mockOps(page, {
    equipment: [
      machine(1),
      machine(2),
      machine(3, { status: 'defective' }),
      machine(4, { status: 'retired' }),
      machine(5, { status: 'defective' }),
      machine(6),
    ],
    checklists: [checklist(8, 6), checklist(7, 6, ['Brakes']), checklist(5, 5), checklist(3, 3, ['Brakes']), checklist(2, 2)],
  });
  await page.goto('/operations');
  await expect(cards(page)).toHaveCount(5);
  await expect(card(page, 'Machine 1')).toContainText('Not checked');
  await expect(card(page, 'Machine 1').getByRole('button', { name: 'Start check' })).toBeVisible();
  await expect(card(page, 'Machine 2')).toContainText('Checked today');
  await expect(card(page, 'Machine 2').getByRole('button', { name: 'View check' })).toBeVisible();
  await expect(card(page, 'Machine 3')).toContainText('Blocked');
  await expect(card(page, 'Machine 3')).toContainText('Brakes');
  await expect(card(page, 'Machine 3').getByRole('link', { name: 'View machine' })).toHaveAttribute('href', '/equipment/3');
  await expect(card(page, 'Machine 5')).toContainText('Blocked');
  await expect(card(page, 'Machine 5')).toContainText('Open critical defect');
  await expect(card(page, 'Machine 6')).toContainText('Checked today');
  await expect(card(page, 'Machine 4')).toHaveCount(0);
});

test('a repaired machine whose latest check failed needs a new check', async ({ page }) => {
  await mockOps(page, { equipment: [machine(1)], checklists: [checklist(1, 1, ['Brakes'])] });
  await page.goto('/operations');
  await expect(card(page, 'Machine 1')).toContainText('Not checked');
});

test('filters the board by status and site, searches and sorts', async ({ page }) => {
  await mockOps(page, {
    equipment: [
      machine(1, { name: 'Zeta loader' }),
      machine(2, { name: 'Alpha crane', location_id: 80, location: { id: 80, name: 'Dambovita Bridge', kind: 'site' } }),
      machine(3, { name: 'Mid roller', status: 'defective' }),
    ],
    checklists: [checklist(1, 1)],
  });
  await page.goto('/operations');
  await expect(page.getByText('3 machines')).toBeVisible();
  // Status order: not checked, blocked, checked.
  await expect(cards(page).nth(0)).toContainText('Alpha crane');
  await expect(cards(page).nth(1)).toContainText('Mid roller');
  await expect(cards(page).nth(2)).toContainText('Zeta loader');

  await page.getByTestId('today-state-filter').click();
  await page.getByRole('option', { name: 'Not checked' }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('Alpha crane');
  await page.getByTestId('today-state-filter').click();
  await page.getByRole('option', { name: 'All statuses' }).click();

  await page.getByTestId('today-site-filter').click();
  await page.getByRole('option', { name: 'North Ring Road' }).click();
  await expect(cards(page)).toHaveCount(2);
  await page.getByTestId('today-site-filter').click();
  await page.getByRole('option', { name: 'All sites' }).click();

  await page.getByTestId('list-search').fill('SER-3');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('Mid roller');
  await page.getByTestId('list-search').fill('');

  await page.getByTestId('list-sort').click();
  await page.getByRole('option', { name: 'Name' }).click();
  await expect(cards(page).nth(0)).toContainText('Alpha crane');
  await expect(cards(page).nth(2)).toContainText('Zeta loader');
});

test('the board shows loading, error, empty and no-match states', async ({ page }) => {
  let fail = true;
  await mockOps(page);
  await page.route('**/api/v1/equipment', (route) =>
    fail ? route.fulfill({ status: 500, json: { detail: 'down' } }) : route.fulfill({ json: [] }),
  );
  await page.goto('/operations');
  // Flip the mock only once the failure is on screen: the first request can land after goto returns.
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(page.getByText('The machines could not be loaded.')).toBeVisible();
  fail = false;
  await retry.click();
  await expect(page.getByText('There is no active equipment to check.')).toBeVisible();
});

test('the board says when no machine matches and clears the filters', async ({ page }) => {
  await mockOps(page, { equipment: [machine(1)] });
  await page.goto('/operations');
  await page.getByTestId('list-search').fill('nothing like this');
  await expect(page.getByText('No machines match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(cards(page)).toHaveCount(1);
});

test('the board reloads for a new day when the tab comes back', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-12-13T23:59:00'));
  await mockOps(page, { equipment: [machine(1)] });
  await page.goto('/operations');
  await expect(cards(page)).toHaveCount(1);
  await page.clock.setSystemTime(new Date('2026-12-14T07:00:00'));
  const next = page.waitForRequest((request) => request.url().includes('checklists?date=2026-12-14'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await next;
});

// --- The checklist dialog -------------------------------------------------------------------

async function openCheck(page: Page, extra: Mocks = {}) {
  await mockOps(page, { equipment: [machine(1)], ...extra });
  await page.goto('/operations');
  await card(page, 'Machine 1').getByRole('button', { name: 'Start check' }).click();
  const dialog = page.getByRole('dialog', { name: 'Machine 1' });
  // The dialog opens on its first answer once its open animation ends.
  await expect(answer(dialog, 'Brakes', 'OK')).toBeFocused();
  return dialog;
}

const row = (dialog: Locator, name: string) => dialog.getByRole('group', { name, exact: true });
const answer = (dialog: Locator, name: string, label: 'OK' | 'Not OK') =>
  row(dialog, name).getByRole('button', { name: label, exact: true });

async function answerAll(dialog: Locator, failed: string[] = []) {
  for (const item of ITEMS) {
    const button = answer(dialog, item.name, failed.includes(item.name) ? 'Not OK' : 'OK');
    if (item.critical) await holdToConfirm(button);
    else await button.click();
  }
}

test('a plain click on a critical answer records nothing and shows the hint', async ({ page }) => {
  const dialog = await openCheck(page);
  await answer(dialog, 'Brakes', 'OK').click();
  await expect(row(dialog, 'Brakes')).not.toHaveAttribute('data-answer', /.+/);
  await expect(dialog.getByTestId('check-progress')).toHaveText('0 of 6 checked');
  await expect(answer(dialog, 'Brakes', 'OK')).toHaveAccessibleDescription('Hold to confirm Brakes are OK');
  await expect(answer(dialog, 'Brakes', 'Not OK')).toHaveAccessibleDescription('Hold to report Brakes as faulty');
});

test('holding a critical answer records it; changing it needs another hold', async ({ page }) => {
  const dialog = await openCheck(page);
  await holdToConfirm(answer(dialog, 'Brakes', 'OK'));
  await expect(row(dialog, 'Brakes')).toHaveAttribute('data-answer', 'ok');
  await expect(row(dialog, 'Brakes').getByTestId('answer-state')).toHaveText(/OK/);
  await expect(dialog.getByTestId('check-progress')).toHaveText('1 of 6 checked');
  await answer(dialog, 'Brakes', 'Not OK').click();
  await expect(row(dialog, 'Brakes')).toHaveAttribute('data-answer', 'ok');
  await holdToConfirm(answer(dialog, 'Brakes', 'Not OK'));
  await expect(row(dialog, 'Brakes')).toHaveAttribute('data-answer', 'bad');
  await expect(row(dialog, 'Brakes').getByTestId('answer-state')).toHaveText(/Not OK/);
});

test('a critical answer can be held with the keyboard', async ({ page }) => {
  const dialog = await openCheck(page);
  await answer(dialog, 'Lights and indicators', 'OK').focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(1200);
  await page.keyboard.up('Enter');
  await expect(row(dialog, 'Lights and indicators')).toHaveAttribute('data-answer', 'ok');
});

test('two bare activations confirm a critical answer for assistive technology', async ({ page }) => {
  const dialog = await openCheck(page);
  const ok = answer(dialog, 'Fluid or hydraulic leaks', 'OK');
  await ok.dispatchEvent('click');
  await expect(row(dialog, 'Fluid or hydraulic leaks')).not.toHaveAttribute('data-answer', /.+/);
  await ok.dispatchEvent('click');
  await expect(row(dialog, 'Fluid or hydraulic leaks')).toHaveAttribute('data-answer', 'ok');
  await expect(dialog.getByTestId('check-progress')).toHaveText('1 of 6 checked');
});

test('other items take a single click', async ({ page }) => {
  const dialog = await openCheck(page);
  await answer(dialog, 'Horn and warning signals', 'OK').click();
  await expect(row(dialog, 'Horn and warning signals')).toHaveAttribute('data-answer', 'ok');
  await expect(answer(dialog, 'Horn and warning signals', 'OK')).toHaveAttribute('aria-pressed', 'true');
});

test('submit appears only once every item is answered', async ({ page }) => {
  const dialog = await openCheck(page);
  await expect(dialog.getByRole('button', { name: /^Submit/ })).toHaveCount(0);
  await answerAll(dialog);
  await expect(dialog.getByRole('button', { name: 'Submit checklist' })).toBeVisible();
});

test('a passing checklist submits with a plain button and the card turns Checked', async ({ page }) => {
  const saved: unknown[] = [];
  const dialog = await openCheck(page, { checklists: saved });
  let body: unknown = null;
  await page.route('**/api/v1/operations/checklists', async (route) => {
    body = route.request().postDataJSON();
    saved.push(checklist(50, 1));
    await route.fulfill({ status: 201, json: checklist(50, 1) });
  });
  await answerAll(dialog);
  await dialog.getByRole('button', { name: 'Submit checklist' }).click();
  await expect(dialog).toBeHidden();
  expect(body).toEqual({
    equipment_id: 1,
    date: '2026-12-13',
    items: ITEMS.map((item) => ({ ...item, ok: true })),
  });
  await expect(page.getByText('Safety check saved')).toBeVisible();
  await expect(card(page, 'Machine 1')).toContainText('Checked today');
});

test('a critical failure warns and needs a hold to block the machine', async ({ page }) => {
  const saved: unknown[] = [];
  const dialog = await openCheck(page, { checklists: saved });
  let posts = 0;
  await page.route('**/api/v1/operations/checklists', async (route) => {
    posts++;
    saved.push(checklist(51, 1, ['Brakes']));
    await route.fulfill({ status: 201, json: checklist(51, 1, ['Brakes']) });
  });
  await answerAll(dialog, ['Brakes']);
  await expect(dialog.getByTestId('block-warning')).toHaveText(
    'Do not operate this machine. Submitting blocks it because Brakes failed.',
  );
  const block = dialog.getByRole('button', { name: 'Submit and block machine' });
  await expect(block).toHaveAccessibleDescription('Hold to block Machine 1');
  await block.click();
  expect(posts).toBe(0);
  // After the save the board reloads the machine, which the backend now reports as defective.
  await page.unroute('**/api/v1/equipment');
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [machine(1, { status: 'defective' })] }));
  await holdToConfirm(block);
  await expect(dialog).toBeHidden();
  expect(posts).toBe(1);
  await expect(page.getByText('Machine blocked and reported to maintenance')).toBeVisible();
  await expect(card(page, 'Machine 1')).toContainText('Blocked');
  await expect(card(page, 'Machine 1')).toContainText('Brakes');
});

test('a failed submit keeps every answer and the card', async ({ page }) => {
  const dialog = await openCheck(page);
  await page.route('**/api/v1/operations/checklists', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Database unavailable' } }),
  );
  await answerAll(dialog, ['Brakes']);
  await holdToConfirm(dialog.getByRole('button', { name: 'Submit and block machine' }));
  await expect(page.getByText('Database unavailable')).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('check-progress')).toHaveText('6 of 6 checked');
  await expect(row(dialog, 'Brakes')).toHaveAttribute('data-answer', 'bad');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(card(page, 'Machine 1')).toContainText('Not checked');
});

// --- View check and Check again ---------------------------------------------------------------

async function openView(page: Page, saved: unknown[]) {
  await mockOps(page, { equipment: [machine(1)], checklists: saved });
  await page.goto('/operations');
  await card(page, 'Machine 1').getByRole('button', { name: 'View check' }).click();
  const dialog = page.getByRole('dialog', { name: 'Machine 1' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('view check shows the answers read-only', async ({ page }) => {
  const dialog = await openView(page, [checklist(9, 1)]);
  for (const item of ITEMS) {
    await expect(row(dialog, item.name)).toHaveAttribute('data-answer', 'ok');
    await expect(row(dialog, item.name).getByRole('button')).toHaveCount(0);
  }
  await expect(dialog.getByRole('button', { name: /^Submit/ })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Check again' })).toBeVisible();
});

test('check again starts a blank checklist for the same machine', async ({ page }) => {
  const saved: unknown[] = [checklist(9, 1)];
  const dialog = await openView(page, saved);
  await dialog.getByRole('button', { name: 'Check again' }).click();
  await expect(dialog.getByTestId('check-progress')).toHaveText('0 of 6 checked');
  await expect(answer(dialog, 'Brakes', 'OK')).toBeFocused();
  let body: { equipment_id?: number } = {};
  await page.route('**/api/v1/operations/checklists', async (route) => {
    body = route.request().postDataJSON() as { equipment_id: number };
    saved.push(checklist(10, 1));
    await route.fulfill({ status: 201, json: checklist(10, 1) });
  });
  await answerAll(dialog);
  await dialog.getByRole('button', { name: 'Submit checklist' }).click();
  await expect(dialog).toBeHidden();
  expect(body.equipment_id).toBe(1);
});

// --- Log hours and fuel -----------------------------------------------------------------------

async function openLog(page: Page, usage: unknown[] = []) {
  await mockOps(page, { equipment: [machine(1)], usage });
  await page.goto('/operations');
  await card(page, 'Machine 1').getByRole('button', { name: 'Log hours' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log hours and fuel' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('logs hours and fuel from a card and the card shows today’s hours', async ({ page }) => {
  const usage: { id: number; equipment_id: number; site_id: number; date: string; hours: number; fuel_liters: number }[] = [];
  const dialog = await openLog(page, usage);
  await expect(dialog).toContainText('Machine 1');
  await expect(dialog.getByRole('combobox', { name: 'Site' })).toContainText('North Ring Road');
  await expect(dialog.getByLabel('Date')).toHaveValue('2026-12-13');
  let body: unknown = null;
  await page.route('**/api/v1/operations/usage', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    body = route.request().postDataJSON();
    const saved = { id: 1, equipment_id: 1, site_id: 7, date: '2026-12-13', hours: 6.5, fuel_liters: 40 };
    usage.push(saved);
    await route.fulfill({ status: 201, json: saved });
  });
  await dialog.getByLabel('Hours worked').fill('6.5');
  await dialog.getByLabel('Fuel (liters)').fill('40');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  expect(body).toEqual({ equipment_id: 1, site_id: 7, date: '2026-12-13', hours: 6.5, fuel_liters: 40 });
  await expect(card(page, 'Machine 1')).toContainText('6.5 h today');
});

test('a failed log shows no success check and keeps the dialog', async ({ page }) => {
  const dialog = await openLog(page);
  await page.route('**/api/v1/operations/usage', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, json: { detail: 'Database unavailable' } })
      : route.fallback(),
  );
  await dialog.getByLabel('Hours worked').fill('3');
  await dialog.getByLabel('Fuel (liters)').fill('10');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Database unavailable')).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save' })).not.toHaveClass(/async-done/);
});

test('logging validates hours and fuel', async ({ page }) => {
  const dialog = await openLog(page);
  await dialog.getByLabel('Hours worked').fill('30');
  await dialog.getByLabel('Fuel (liters)').fill('-1');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Enter 0–24 hours with up to two decimal places.')).toBeVisible();
  await expect(dialog.getByText('Enter non-negative liters with up to two decimal places.')).toBeVisible();
});

// --- Phones and roles -------------------------------------------------------------------------

for (const theme of ['light', 'dark']) {
  test(`the today board and checklist fit a 375px screen in ${theme} mode`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('fleet.theme', value), theme);
    await page.setViewportSize({ width: 375, height: 812 });
    await mockOps(page, { equipment: [machine(1), machine(2, { status: 'defective' })], checklists: [checklist(1, 2, ['Brakes'])] });
    await page.goto('/operations');
    await expect(cards(page)).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card(page, 'Machine 1').getByRole('button', { name: 'Start check' }).click();
    const dialog = page.getByRole('dialog', { name: 'Machine 1' });
    await expect(answer(dialog, 'Brakes', 'OK')).toBeFocused();
    const surface = await page.locator('.edit-dialog-panel').boundingBox();
    expect(surface).toMatchObject({ x: 0, y: 0, width: 375, height: 812 });
    for (const button of await dialog.locator('.answer').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 640 }, isMobile: true, hasTouch: true });

  test('a touch scroll that starts on a hold button scrolls instead of answering', async ({ page }) => {
    const dialog = await openCheck(page);
    const body = dialog.locator('.edit-body');
    // A button near the top, so the finger lands on screen with room to scroll.
    const ok = answer(dialog, 'Lights and indicators', 'OK');
    const box = (await ok.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(640);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 10; step++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - step * 25 }] });
    }
    // The finger stays down past the hold time: only the scroll cancelling the hold keeps it from answering.
    await page.waitForTimeout(1300);
    await expect(ok).not.toHaveClass(/holding/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(row(dialog, 'Lights and indicators')).not.toHaveAttribute('data-answer', /.+/);
  });
});

// --- Review fixes ------------------------------------------------------------------------------

test('a board left on screen past midnight turns over to the new day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-13T23:59:00') });
  await mockOps(page, { equipment: [machine(1)] });
  // Yesterday's check exists only for its own date.
  await page.route('**/api/v1/operations/checklists?*', (route) =>
    route.fulfill({ json: route.request().url().includes('date=2026-12-13') ? [checklist(1, 1)] : [] }),
  );
  await page.goto('/operations');
  await expect(card(page, 'Machine 1')).toContainText('Checked today');
  await page.clock.runFor(2 * 60_000);
  await expect(card(page, 'Machine 1')).toContainText('Not checked');
});

test('a checklist open across midnight is saved for the new day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-13T23:58:00') });
  await mockOps(page, { equipment: [machine(1)] });
  await page.goto('/operations');
  await card(page, 'Machine 1').getByRole('button', { name: 'Start check' }).click();
  const dialog = page.getByRole('dialog', { name: 'Machine 1' });
  await expect(dialog).toBeVisible();
  let date = '';
  await page.route('**/api/v1/operations/checklists', async (route) => {
    date = (route.request().postDataJSON() as { date: string }).date;
    await route.fulfill({ status: 201, json: checklist(60, 1) });
  });
  for (const item of ITEMS) {
    const button = answer(dialog, item.name, 'OK');
    if (!item.critical) {
      await button.click();
      continue;
    }
    await button.hover();
    await page.mouse.down();
    await page.clock.runFor(1200);
    await page.mouse.up();
  }
  await page.clock.setSystemTime(new Date('2026-12-14T00:01:00'));
  await dialog.getByRole('button', { name: 'Submit checklist' }).click();
  await expect.poll(() => date).toBe('2026-12-14');
});

test('the block warning shows as soon as a critical item fails', async ({ page }) => {
  const dialog = await openCheck(page);
  await holdToConfirm(answer(dialog, 'Brakes', 'Not OK'));
  await expect(dialog.getByTestId('block-warning')).toContainText('Brakes');
  await expect(dialog.getByRole('button', { name: /^Submit/ })).toHaveCount(0);
});

test('blocking shows progress and the dialog cannot be closed while it saves', async ({ page }) => {
  const dialog = await openCheck(page);
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v1/operations/checklists', async (route) => {
    await released;
    await route.fulfill({ status: 201, json: checklist(61, 1, ['Brakes']) });
  });
  await answerAll(dialog, ['Brakes']);
  const block = dialog.getByRole('button', { name: 'Submit and block machine' });
  await holdToConfirm(block);
  await expect(block).toHaveClass(/async-busy/);
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeDisabled();
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toBeHidden();
});

// --- Follow-ups ------------------------------------------------------------------------------

test('a machine in the workshop says so, even after a failed check, and offers no check', async ({ page }) => {
  await mockOps(page, {
    equipment: [machine(1, { status: 'in_service' }), machine(2, { status: 'in_service' })],
    checklists: [checklist(4, 1, ['Brakes'])],
  });
  await page.goto('/operations');
  for (const name of ['Machine 1', 'Machine 2']) {
    await expect(card(page, name)).toContainText('In workshop');
    await expect(card(page, name).getByRole('button', { name: 'Start check' })).toHaveCount(0);
    await expect(card(page, name).getByRole('link', { name: 'View machine' })).toBeVisible();
  }
  await page.getByTestId('today-state-filter').click();
  await page.getByRole('option', { name: 'In workshop' }).click();
  await expect(cards(page)).toHaveCount(2);
});

test('a slow reload that lands last never overwrites a newer one', async ({ page }) => {
  let reads = 0;
  const held: import('@playwright/test').Route[] = [];
  await mockOps(page, { equipment: [machine(1)] });
  await page.route('**/api/v1/equipment', (route) => {
    reads++;
    // Read 2 is slow and stale; read 3 brings the machine's new name.
    if (reads === 2) {
      held.push(route);
      return;
    }
    return route.fulfill({ json: [machine(1, reads >= 3 ? { name: 'Machine 1 renamed' } : {})] });
  });
  await page.route('**/api/v1/operations/usage', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 201, json: { id: reads, equipment_id: 1, site_id: 7, date: '2026-12-13', hours: 1, fuel_liters: 1 } })
      : route.fulfill({ json: { items: [], total_hours: 0, total_fuel_liters: 0 } }),
  );
  await page.goto('/operations');
  for (let i = 0; i < 2; i++) {
    await cards(page).first().getByRole('button', { name: 'Log hours' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log hours and fuel' });
    await dialog.getByLabel('Hours worked').fill('1');
    await dialog.getByLabel('Fuel (liters)').fill('1');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(card(page, 'Machine 1 renamed')).toHaveCount(1);
  await held[0].fulfill({ json: [machine(1)] });
  await page.waitForTimeout(300);
  await expect(card(page, 'Machine 1 renamed')).toHaveCount(1);
});

test('the board shows a loading state while the machines load', async ({ page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await mockOps(page, { equipment: [machine(1)] });
  await page.route('**/api/v1/equipment', async (route) => {
    await gate;
    await route.fulfill({ json: [machine(1)] });
  });
  await page.goto('/operations');
  await expect(page.getByRole('status', { name: 'Loading machines' }).or(page.getByLabel('Loading machines'))).toBeVisible();
  release();
  await expect(cards(page)).toHaveCount(1);
});

test('an operator who opens the app lands on the Today board', async ({ page }) => {
  await mockOps(page, { equipment: [machine(1)] });
  // Sign in as the operator, then open the app's root: the redirect, not the test, picks the page.
  const headers = await authHeaders(page.request, 'operator');
  await page.goto('/login');
  await page.evaluate((token) => localStorage.setItem('fleet.access_token', token), headers.Authorization.slice(7));
  await page.goto('/');
  await expect(page).toHaveURL(/\/operations$/);
  await expect(cards(page)).toHaveCount(1);
});

test('a recorded answer stands apart from its row and is announced once', async ({ page }) => {
  const dialog = await openCheck(page);
  await holdToConfirm(answer(dialog, 'Brakes', 'Not OK'));
  const brakes = row(dialog, 'Brakes');
  await expect(brakes).toHaveAttribute('data-answer', 'bad');
  // What a screen reader gets (the icon is hidden): said once, not twice like the button.
  await expect(brakes.getByTestId('answer-state')).toMatchAriaSnapshot('- text: "Recorded: Not OK"');
  const backgrounds = await brakes.evaluate((element) => {
    const pressed = element.querySelector('[aria-pressed="true"]')!;
    return [getComputedStyle(element).backgroundColor, getComputedStyle(pressed).backgroundColor];
  });
  expect(backgrounds[1]).not.toBe(backgrounds[0]);
});
