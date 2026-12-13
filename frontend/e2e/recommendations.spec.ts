import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';

import type { Equipment } from '../src/app/features/equipment/equipment.models';
import type { MaintenanceForecast } from '../src/app/features/recommendations/recommendations.models';

// Recommendations UI from issue #131: service forecast and the recommended alternative.

const forecast = (
  equipment_id: number,
  equipment_name: string,
  predicted_service_date: string | null,
  basis: MaintenanceForecast['basis'],
  avg_daily_hours = 0,
): MaintenanceForecast => ({
  equipment_id,
  equipment_name,
  avg_daily_hours,
  predicted_by_days: basis === 'days' ? predicted_service_date : null,
  predicted_by_hours: basis === 'hours' ? predicted_service_date : null,
  predicted_service_date,
  basis,
});

test('equipment detail shows the predicted next service and why', async ({ page, request }) => {
  const response = await request.get('/api/v1/equipment');
  expect(response.ok()).toBeTruthy();
  const [machine]: Equipment[] = await response.json();
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    route.fulfill({ json: [forecast(machine.id, machine.name, '2027-01-15', 'hours', 6.54)] }),
  );
  await page.goto(`/equipment/${machine.id}`);

  const predicted = page.getByTestId('predicted-service');
  await expect(predicted).toContainText('15 Jan 2027');
  await expect(predicted).toContainText('by engine hours, about 6,5 h a day');
});

/** Local ISO date `days` from today. */
function isoInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('the hero next service agrees with the engine-hours forecast', async ({ page, request }) => {
  const [machine]: Equipment[] = await (await request.get('/api/v1/equipment')).json();
  // By the calendar the service is months away; heavy use brings it to 5 days.
  await page.route(`**/api/v1/equipment/${machine.id}`, (route) =>
    route.fulfill({
      json: {
        ...machine,
        service_interval_days: 180,
        last_service_at: `${isoInDays(-10)}T08:00:00Z`,
      },
    }),
  );
  let predicted = isoInDays(5);
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    route.fulfill({ json: [forecast(machine.id, machine.name, predicted, 'hours', 9)] }),
  );
  await page.goto(`/equipment/${machine.id}`);
  await expect(page.getByTestId('next-service')).toHaveText(/^\s*5\s*days left\s*$/);

  // Already due by engine hours: the forecast is today.
  predicted = isoInDays(0);
  await page.reload();
  const tile = page.locator('.stat-tile').filter({ has: page.getByTestId('next-service') });
  await expect(tile).toContainText('Service due');
  await expect(page.getByTestId('next-service')).toHaveText('Today');
});

test('equipment detail shows a dash when there is no prediction', async ({ page, request }) => {
  const response = await request.get('/api/v1/equipment');
  const [machine]: Equipment[] = await response.json();
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Server error' } }),
  );
  await page.goto(`/equipment/${machine.id}`);

  await expect(page.getByRole('heading', { name: machine.name })).toBeVisible();
  await expect(page.getByTestId('predicted-service')).toHaveText('—');
  // The forecast is optional, so its failure is not reported as an error.
  await expect(page.getByText('Server error')).toHaveCount(0);
});

test('dashboard lists the next predicted services, soonest first', async ({ page }) => {
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    route.fulfill({
      json: [
        forecast(11, 'CAT 320', '2026-12-14', 'hours', 7.25),
        forecast(12, 'Liebherr crane', '2026-12-20', 'days'),
        forecast(13, 'Idle roller', null, null),
        // No hours logged lately, yet due by hours: the limit is already reached.
        forecast(14, 'Parked excavator', '2026-12-13', 'hours', 0),
      ],
    }),
  );
  await page.goto('/dashboard');

  const card = page.getByRole('region', { name: 'Service forecast' });
  const items = card.getByTestId('forecast-item');
  await expect(items).toHaveCount(3);
  await expect(card.getByText(/and \d+ more/)).toHaveCount(0);
  await expect(items.filter({ hasText: 'Parked excavator' })).toContainText(
    'engine hours limit reached',
  );
  await expect(items.filter({ hasText: 'Parked excavator' })).not.toContainText('0 h a day');
  await expect(items.first()).toContainText('CAT 320');
  await expect(items.first()).toContainText('by engine hours, about 7,3 h a day');
  await expect(items.first()).toContainText('14 Dec 2026');
  await expect(items.nth(1)).toContainText('by the service interval in days');

  await items.first().getByRole('link', { name: 'CAT 320' }).click();
  await expect(page).toHaveURL(/\/equipment\/11$/);
});

test('dashboard marks overdue services as due now and counts the rest', async ({ page }) => {
  const today = isoInDays(0);
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    route.fulfill({
      json: [
        forecast(11, 'CAT 320', today, 'hours', 7),
        ...[1, 2, 3, 4, 5, 6].map((n) => forecast(20 + n, `Roller ${n}`, isoInDays(n * 3), 'days')),
      ],
    }),
  );
  await page.goto('/dashboard');

  const card = page.getByRole('region', { name: 'Service forecast' });
  await expect(card.getByTestId('forecast-item')).toHaveCount(5);
  await expect(card.getByTestId('forecast-item').first()).toContainText('Due now');
  await expect(card.getByText('and 2 more')).toBeVisible();
});

test('dashboard forecast shows an empty state and retries after an error', async ({ page }) => {
  let fail = true;
  await page.route('**/api/v1/recommendations/maintenance', (route) =>
    fail
      ? route.fulfill({ status: 500, json: { detail: 'Server error' } })
      : route.fulfill({ json: [forecast(13, 'Idle roller', null, null)] }),
  );
  await page.goto('/dashboard');

  const card = page.getByRole('region', { name: 'Service forecast' });
  await expect(card.getByText('Service forecast could not be loaded.')).toBeVisible();
  fail = false;
  await card.getByRole('button', { name: 'Retry' }).click();
  await expect(card.getByText('No service can be predicted yet.')).toBeVisible();
});

test('site managers do not see the service forecast', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'site_manager');
  await page.goto('/dashboard');
  await expect(page.getByRole('region', { name: 'Pending requests' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Service forecast' })).toHaveCount(0);
});

test('marks the best alternative as recommended with its reason', async ({ page }) => {
  await page.route('**/api/v1/sites', (route) =>
    route.fulfill({
      json: [
        {
          id: 42,
          name: 'North Ring Road',
          address: 'Road',
          budget: 1000,
          start_date: '2026-11-01',
          end_date: '2026-11-30',
          archived: false,
        },
      ],
    }),
  );
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'CAT 320', type: 'excavator', status: 'available' }] }),
  );
  await page.route('**/api/v1/equipment?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({
      status: 409,
      json: {
        detail: 'Equipment is already booked or in maintenance for this period',
        conflicts: [
          {
            kind: 'reservation',
            id: 1,
            start_date: '2026-11-10',
            end_date: '2026-11-20',
            status: 'approved',
          },
        ],
        alternatives: [
          {
            id: 3,
            name: 'Komatsu PC210',
            type: 'excavator',
            status: 'available',
            hourly_cost: 90,
            score: 85,
            reason: 'Free for the whole period, 12% used in the last 30 days, closest (4 km)',
          },
          {
            id: 4,
            name: 'Volvo EC220',
            type: 'excavator',
            status: 'available',
            hourly_cost: 80,
            score: 40,
            reason: 'Free for the whole period, lowest cost',
          },
        ],
      },
    }),
  );
  await page.goto('/reservations/new?site_id=42');
  await page.getByLabel('Start date').fill('2026-11-12');
  await page.getByLabel('End date').fill('2026-11-14');
  await page.getByRole('combobox', { name: 'Equipment', exact: true }).click();
  await page.getByRole('button', { name: /CAT 320/ }).click();
  await page.getByRole('button', { name: 'Submit request' }).click();

  const alternatives = page
    .getByRole('list', { name: 'Alternative equipment' })
    .getByRole('listitem');
  await expect(alternatives).toHaveCount(2);
  const best = page.getByTestId('recommended-alternative');
  await expect(best).toHaveCount(1);
  await expect(best).toContainText('Komatsu PC210');
  await expect(best).toContainText('Recommended');
  await expect(best.getByTestId('recommendation-reason')).toHaveText(
    'Free for the whole period, 12% used in the last 30 days, closest (4 km)',
  );
  await expect(alternatives.nth(1)).not.toContainText('Recommended');
  await expect(alternatives.nth(1)).not.toContainText('lowest cost');
  // The recommended machine carries the one primary action.
  await expect(best.getByRole('button', { name: 'Request Komatsu PC210' })).toHaveClass(
    /mat-mdc-unelevated-button/,
  );
  await expect(
    alternatives.nth(1).getByRole('button', { name: 'Request Volvo EC220' }),
  ).toHaveClass(/mat-mdc-outlined-button/);

  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});
