import { type Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

const AREA = [
  [26.084, 44.431],
  [26.089, 44.431],
  [26.089, 44.4325],
  [26.084, 44.4325],
  [26.084, 44.431],
];

const site = {
  id: 7,
  name: 'Dambovita Bridge',
  address: 'Splaiul Independentei',
  budget: 100,
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  location_id: 70,
  lat: 44.4316,
  lng: 26.0869,
  archived: false,
  boundary: AREA,
};

const here = { id: 70, name: 'Dambovita Bridge', kind: 'site' };

function fix(id: number, name: string, status: string, extra: object = {}) {
  return {
    equipment_id: id,
    equipment_name: name,
    equipment_status: status,
    equipment_type: 'excavator',
    location: here,
    location_id: 70,
    is_offline: false,
    lat: 44.4318,
    lng: 26.086 + id * 0.0004,
    recorded_at: '2026-12-12T09:40:00Z',
    ...extra,
  };
}

const positions = [
  fix(1, 'CAT 336 Excavator', 'available'),
  fix(2, 'Liebherr LTM 1090 Crane', 'reserved'),
  fix(3, 'JCB 3CX Backhoe Loader', 'available', { is_offline: true, recorded_at: '2026-12-12T09:42:00Z' }),
];

const machines = [
  ...positions.map((p) => ({ id: p.equipment_id, name: p.equipment_name, type: 'excavator', status: p.equipment_status, location: here })),
  { id: 4, name: 'Bomag BW 177 Compactor', type: 'compactor', status: 'available', location: here },
];

async function mockSite(page: Page, overrides: { site?: object } = {}): Promise<{ calls: () => number }> {
  let calls = 0;
  await page.route('**/api/v1/sites/7', (route) => route.fulfill({ json: { ...site, ...overrides.site } }));
  await page.route('**/api/v1/reservations?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: machines }));
  await page.route('**/api/v1/equipment?location_id=70', (route) => route.fulfill({ json: machines }));
  await page.route('**/api/v1/logistics/positions/latest?location_id=70', (route) => {
    calls++;
    return route.fulfill({ json: positions });
  });
  return { calls: () => calls };
}

test.describe('site map', () => {
  test.use({ timezoneId: 'UTC' });

  test('site page shows its machines on a map with a summary', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockSite(page);
    await page.goto('/sites/7');
    const card = page.getByTestId('site-map');
    await expect(card.getByRole('heading', { name: 'On site now' })).toBeVisible();
    await expect(card.getByTestId('site-map-summary')).toHaveText(
      '3 machines · 2 live · 1 offline · 1 no position yet',
    );
    for (const id of [1, 2, 3]) await expect(card.getByTestId(`map-marker-${id}`)).toBeVisible();
    await expect(card.getByTestId('site-map-machine-3')).toContainText('last seen 09:42');
    await expect(card.getByTestId('site-map-machine-1')).not.toContainText('last seen');
    await expect(card.getByTestId('site-map-machine-4')).toContainText('No position yet');
    await expect(card.getByTestId('fleet-map')).toHaveAttribute('data-scroll-zoom', 'off');
  });

  test('re-reads the site machines every minute, so one that left drops off the list', async ({ page }) => {
    await mockSite(page);
    let lists = 0;
    await page.route('**/api/v1/equipment?location_id=70', (route) => {
      lists++;
      // After the first read, the machine without a position has left the site.
      return route.fulfill({ json: lists === 1 ? machines : machines.filter((machine) => machine.id !== 4) });
    });
    await page.clock.install();
    await page.goto('/sites/7');
    await expect(page.getByTestId('site-map-machine-4')).toBeVisible();
    await page.clock.fastForward(60_000);
    await expect(page.getByTestId('site-map-machine-4')).toHaveCount(0);
  });

  test('refreshes the site machines every five seconds', async ({ page }) => {
    const { calls } = await mockSite(page);
    await page.clock.install();
    await page.goto('/sites/7');
    await expect(page.getByTestId('site-map-summary')).toBeVisible();
    expect(calls()).toBe(1);
    await page.clock.fastForward(5_000);
    await expect.poll(calls).toBe(2);
  });

  test('site without a work area centres on the site point', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await mockSite(page, { site: { boundary: null } });
    await page.goto('/sites/7');
    await expect(page.getByTestId('site-map').getByTestId('map-marker-1')).toBeVisible();
    await expect(page.getByTestId('site-map').getByTestId('fleet-map')).toHaveAttribute('data-map-theme', 'light');
    expect(errors).toEqual([]);
  });

  test('shows an error with retry when the site machines cannot be loaded', async ({ page }) => {
    await mockSite(page);
    let fail = true;
    await page.route('**/api/v1/logistics/positions/latest?location_id=70', (route) => {
      if (fail) {
        fail = false;
        return route.fulfill({ status: 500, json: { detail: 'boom' } });
      }
      return route.fulfill({ json: positions });
    });
    await page.goto('/sites/7');
    const card = page.getByTestId('site-map');
    await expect(card.getByText('Machines on this site could not be loaded.')).toBeVisible();
    await card.getByRole('button', { name: 'Retry' }).click();
    await expect(card.getByTestId('site-map-summary')).toBeVisible();
  });

  for (const theme of ['light', 'dark']) {
    test(`site map fits a 375px screen in ${theme} mode`, async ({ page }) => {
      await mockSite(page);
      await page.addInitScript((value) => localStorage.setItem('fleet.theme', value), theme);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto('/sites/7');
      await expect(page.getByTestId('site-map-summary')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});
