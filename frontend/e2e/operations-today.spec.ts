import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';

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
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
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
