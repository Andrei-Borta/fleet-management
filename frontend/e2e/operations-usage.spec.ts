import type { Page } from '@playwright/test';

import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';

interface Entry {
  id: number;
  equipment_id: number;
  site_id: number;
  date: string;
  hours: number;
  fuel_liters: number;
}

function machine(id: number, name: string, locationId = 70) {
  return {
    id,
    name,
    type: 'Excavator',
    serial_no: `SER-${id}`,
    status: 'available',
    engine_hours: 50,
    hourly_cost: 75,
    service_interval_days: null,
    service_interval_hours: null,
    last_service_at: null,
    last_service_hours: null,
    location_id: locationId,
    location: { id: locationId, name: locationId === 70 ? 'North Ring Road' : 'Dambovita Bridge', kind: 'site' },
  };
}

const SITES = [
  { id: 7, name: 'North Ring Road', address: 'Ring road', budget: 1, start_date: '2026-01-01', end_date: '2027-01-01', archived: false, location_id: 70, lat: null, lng: null },
  { id: 8, name: 'Dambovita Bridge', address: 'Splaiul', budget: 1, start_date: '2026-01-01', end_date: '2027-01-01', archived: false, location_id: 80, lat: null, lng: null },
];

async function mockUsage(page: Page, usage: Entry[], equipment = [machine(1, 'Alpha crane'), machine(2, 'Zeta loader', 80)]) {
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: equipment }));
  await page.route(/\/api\/v1\/sites(\?.*)?$/, (route) => route.fulfill({ json: SITES }));
  await page.route('**/api/v1/operations/checklists?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/operations/usage', async (route) => {
    if (route.request().method() === 'POST') {
      const entry = { ...(route.request().postDataJSON() as Omit<Entry, 'id'>), id: usage.length + 1 };
      usage.unshift(entry);
      await route.fulfill({ status: 201, json: entry });
      return;
    }
    await route.fulfill({
      json: {
        items: usage,
        total_hours: usage.reduce((total, item) => total + item.hours, 0),
        total_fuel_liters: usage.reduce((total, item) => total + item.fuel_liters, 0),
      },
    });
  });
}

const totals = (page: Page) => page.getByRole('list', { name: 'Totals by machine and site' }).getByRole('listitem');
const history = (page: Page) => page.getByRole('list', { name: 'Usage history' }).getByRole('listitem');

const ENTRIES: Entry[] = [
  { id: 3, equipment_id: 2, site_id: 8, date: '2026-12-12', hours: 4, fuel_liters: 20 },
  { id: 2, equipment_id: 1, site_id: 7, date: '2026-12-11', hours: 6, fuel_liters: 30 },
  { id: 1, equipment_id: 1, site_id: 7, date: '2026-12-10', hours: 2, fuel_liters: 10 },
];

test.beforeEach(async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-12-13T08:00:00'));
});

test('the hours and fuel tab lists totals per machine and site and the history', async ({ page }) => {
  await mockUsage(page, [...ENTRIES]);
  await page.goto('/operations');
  await page.getByRole('tab', { name: 'Hours and fuel' }).click();
  await expect(totals(page)).toHaveCount(2);
  const alpha = totals(page).filter({ hasText: 'Alpha crane' });
  await expect(alpha).toContainText('North Ring Road');
  await expect(alpha).toContainText('2 entries');
  await expect(alpha).toContainText('8 h');
  await expect(alpha).toContainText('40 L');
  await expect(history(page)).toHaveCount(3);
  await expect(history(page).first()).toContainText('Zeta loader');
  await expect(history(page).first()).toContainText('12 Dec 2026');
  await expect(page.getByTestId('list-count')).toHaveText('12 h · 60 L');
});

test('filters the hours and fuel tab by machine and site', async ({ page }) => {
  await mockUsage(page, [...ENTRIES]);
  await page.goto('/operations');
  await page.getByRole('tab', { name: 'Hours and fuel' }).click();
  await page.getByTestId('usage-machine-filter').click();
  await page.getByRole('option', { name: 'Alpha crane' }).click();
  await expect(totals(page)).toHaveCount(1);
  await expect(history(page)).toHaveCount(2);
  await expect(page.getByTestId('list-count')).toHaveText('8 h · 40 L');
  await page.getByTestId('usage-machine-filter').click();
  await page.getByRole('option', { name: 'All machines' }).click();
  await page.getByTestId('usage-site-filter').click();
  await page.getByRole('option', { name: 'Dambovita Bridge' }).click();
  await expect(history(page)).toHaveCount(1);
  await expect(history(page).first()).toContainText('Zeta loader');
});

test('operator logs hours from the Today board and sees them in history', async ({ page }) => {
  const usage: Entry[] = [];
  await mockUsage(page, usage, [machine(1, 'Alpha crane')]);
  await page.goto('/operations');
  await loginAs(page, 'operator');
  const board = page.getByRole('list', { name: 'Machines' }).getByRole('listitem');
  await board.filter({ hasText: 'Alpha crane' }).getByRole('button', { name: 'Log hours' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log hours and fuel' });
  await dialog.getByLabel('Date').fill('2026-12-08');
  await dialog.getByLabel('Hours worked').fill('7.5');
  await dialog.getByLabel('Fuel (liters)').fill('23.25');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  expect(usage[0]).toMatchObject({ equipment_id: 1, site_id: 7, date: '2026-12-08', hours: 7.5, fuel_liters: 23.25 });
  await page.getByRole('tab', { name: 'Hours and fuel' }).click();
  await expect(history(page)).toHaveCount(1);
  await expect(history(page).first()).toContainText('08 Dec 2026');
  await expect(history(page).first()).toContainText('7.5 h');
});
