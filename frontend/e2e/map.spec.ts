import { expect, test } from './support/fixtures';
import { stubMapTiles } from './support/map-stub';

const depot = { id: 1, name: 'Main depot', kind: 'depot' };
const site = { id: 2, name: 'Bridge site', kind: 'site' };

const positions = [
  {
    equipment_id: 1,
    equipment_name: 'Excavator 1',
    equipment_status: 'available',
    equipment_type: 'excavator',
    location: depot,
    location_id: 1,
    is_offline: false,
    lat: 44.4268,
    lng: 26.1025,
    recorded_at: '2026-12-10T08:00:00Z',
  },
  {
    equipment_id: 2,
    equipment_name: 'Crane 2',
    equipment_status: 'defective',
    equipment_type: 'crane',
    location: site,
    location_id: 2,
    is_offline: false,
    lat: 44.5,
    lng: 26.2,
    recorded_at: '2026-12-10T08:05:00Z',
  },
];

const equipment = [
  { id: 1, name: 'Excavator 1', type: 'excavator', location: depot },
  { id: 2, name: 'Crane 2', type: 'crane', location: site },
];

async function mockMap(
  page: import('@playwright/test').Page,
  overrides: { positions?: unknown[] } = {},
) {
  let positionCalls = 0;
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: equipment }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => {
    positionCalls++;
    return route.fulfill({ json: overrides.positions ?? positions });
  });
  return () => positionCalls;
}

test('map shows a coloured marker per machine and filters by site, type and status', async ({
  page,
}) => {
  await mockMap(page);
  await page.goto('/map');
  const map = page.getByTestId('fleet-map');
  await expect(map).toBeVisible();
  // The filters form one named landmark, so a screen reader can jump to them.
  await expect(page.getByRole('search', { name: 'Map filters' })).toBeVisible();
  await expect(page.getByTestId('map-marker-1')).toBeVisible();
  await expect(page.getByTestId('map-marker-2')).toBeVisible();

  await page.getByRole('combobox', { name: 'Location' }).click();
  await page.getByRole('option', { name: 'Bridge site', exact: true }).click();
  await expect(page.getByTestId('map-marker-1')).toBeHidden();
  await expect(page.getByTestId('map-marker-2')).toBeVisible();

  await page.getByRole('combobox', { name: 'Location' }).click();
  await page.getByRole('option', { name: 'All locations', exact: true }).click();
  await page.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: 'crane', exact: true }).click();
  await expect(page.getByTestId('map-marker-1')).toBeHidden();
  await expect(page.getByTestId('map-marker-2')).toBeVisible();

  await page.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: 'All types', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Defective', exact: true }).click();
  await expect(page.getByTestId('map-marker-1')).toBeHidden();
  await expect(page.getByTestId('map-marker-2')).toBeVisible();
});

test('clicking a marker opens a popup that navigates to the equipment detail page', async ({
  page,
}) => {
  await mockMap(page);
  await page.goto('/map');
  await page.getByTestId('map-marker-1').click();
  await page.getByTestId('map-popup-view-details').click();
  await expect(page).toHaveURL('/equipment/1');
});

test('shows an empty state when no machine has a recorded position', async ({ page }) => {
  await mockMap(page, { positions: [] });
  await page.goto('/map');
  await expect(page.getByText('No machines have a recorded position yet.')).toBeVisible();
});

test('shows an error state with retry when the positions request fails', async ({ page }) => {
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: equipment }));
  let failFirst = true;
  await page.route('**/api/v1/logistics/positions/latest', (route) => {
    if (failFirst) {
      failFirst = false;
      return route.fulfill({ status: 500, json: { detail: 'boom' } });
    }
    return route.fulfill({ json: positions });
  });
  await page.goto('/map');
  await expect(page.getByText('The fleet map could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('map-marker-1')).toBeVisible();
});

test('refreshes positions every five seconds and moves the markers', async ({ page }) => {
  let calls = 0;
  await mockMap(page);
  await page.route('**/api/v1/logistics/positions/latest', (route) => {
    calls++;
    // The second fix has the excavator 3 km further east.
    const moved = calls > 1 ? [{ ...positions[0], lng: 26.14 }, positions[1]] : positions;
    return route.fulfill({ json: moved });
  });
  await page.clock.install();
  await page.goto('/map');
  const marker = page.getByTestId('map-marker-1');
  await expect(marker).toBeVisible();
  const before = (await marker.boundingBox())!;
  expect(calls).toBe(1);
  await page.clock.fastForward(5_000);
  await expect.poll(() => calls).toBe(2);
  await page.clock.runFor(1_500);
  await expect.poll(async () => (await marker.boundingBox())!.x).toBeGreaterThan(before.x + 5);
});

test.describe('offline trackers', () => {
  test.use({ timezoneId: 'UTC' });

  test('offline machines show as rings with last seen and can be filtered', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
    const broken = {
      ...positions[0],
      equipment_id: 3,
      equipment_name: 'JCB 3CX',
      equipment_type: 'backhoe',
      is_offline: true,
      lat: 44.43,
      lng: 26.11,
      recorded_at: '2026-12-10T09:42:00Z',
    };
    await mockMap(page, { positions: [...positions, broken] });
    await page.goto('/map');
    const marker = page.getByTestId('map-marker-3');
    await expect(marker).toHaveClass(/offline/);
    await expect(marker).toHaveAccessibleName('JCB 3CX, offline, last seen 09:42');
    await expect(page.getByTestId('map-marker-1')).not.toHaveClass(/offline/);
    await expect(page.getByTestId('map-legend-offline')).toContainText('1');

    await marker.click();
    await expect(page.getByTestId('map-popup-last-seen')).toContainText('last seen 09:42');

    await page.getByRole('switch', { name: 'Offline only' }).click();
    await expect(page.getByTestId('map-count')).toHaveText('1');
    await expect(page.getByTestId('map-marker-1')).toBeHidden();
    await expect(page.getByTestId('map-marker-2')).toBeHidden();
    await expect(marker).toBeVisible();
  });
});

for (const [width, height] of [
  [375, 812],
  [1440, 900],
]) {
  test(`map card has a status legend and fits a ${width}px screen`, async ({ page }) => {
    await mockMap(page);
    await page.setViewportSize({ width, height });
    await page.goto('/map');
    const legend = page.getByTestId('map-legend');
    await expect(legend).toContainText('Available');
    await expect(legend).toContainText('Defective');
    await expect(page.getByTestId('map-count')).toHaveText('2');
    const map = await page.getByTestId('fleet-map').boundingBox();
    // Tall enough to read, never taller than the screen, so the filters stay one scroll away.
    expect(map!.height).toBeGreaterThanOrEqual(320);
    expect(map!.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test.describe('last seen on another day', () => {
  test.use({ timezoneId: 'UTC' });

  test('says the day as well as the time', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
    const broken = { ...positions[0], equipment_name: 'JCB 3CX', is_offline: true, recorded_at: '2026-12-10T09:42:00Z' };
    await mockMap(page, { positions: [broken] });
    await page.goto('/map');
    const marker = page.getByTestId('map-marker-1');
    await expect(marker).toHaveAccessibleName('JCB 3CX, offline, last seen 10 Dec, 09:42');
    await marker.click();
    await expect(page.getByTestId('map-popup-last-seen')).toContainText('last seen 10 Dec, 09:42');
  });
});

test('markers keep moving between fixes instead of stopping', async ({ page }) => {
  let calls = 0;
  await mockMap(page);
  await page.route('**/api/v1/logistics/positions/latest', (route) => {
    calls++;
    // Each fix is 5 s after the last, 3 km further east.
    const fix = { ...positions[0], lng: 26.1 + 0.04 * (calls - 1), recorded_at: new Date(Date.UTC(2026, 11, 10, 8, 0, 5 * (calls - 1))).toISOString() };
    return route.fulfill({ json: [fix, positions[1]] });
  });
  await page.clock.install();
  await page.goto('/map');
  const marker = page.getByTestId('map-marker-1');
  await expect(marker).toBeVisible();
  const x = async () => (await marker.boundingBox())!.x;
  const start = await x();
  await page.clock.fastForward(5_000);
  await expect.poll(() => calls).toBe(2);
  // Halfway between the fixes the machine is still on its way, not parked at the new fix.
  await page.clock.runFor(2_500);
  const halfway = await x();
  await page.clock.runFor(2_600);
  const arrived = await x();
  expect(halfway).toBeGreaterThan(start + 5);
  expect(arrived).toBeGreaterThan(halfway + 5);
});

test('skips a refresh while the last one is still loading', async ({ page }) => {
  let calls = 0;
  const held: import('@playwright/test').Route[] = [];
  await mockMap(page);
  await page.route('**/api/v1/logistics/positions/latest', (route) => {
    calls++;
    if (calls === 2) {
      held.push(route);
      return;
    }
    return route.fulfill({ json: positions });
  });
  await page.clock.install();
  await page.goto('/map');
  await expect(page.getByTestId('map-marker-1')).toBeVisible();
  await page.clock.fastForward(5_000);
  await expect.poll(() => calls).toBe(2);
  await page.clock.fastForward(10_000);
  expect(calls).toBe(2);
  await held[0].fulfill({ json: positions });
  await page.clock.fastForward(5_000);
  await expect.poll(() => calls).toBe(3);
});

test('the status filter leaves out Retired (retired machines have no tracker)', async ({ page }) => {
  await mockMap(page);
  await page.goto('/map');
  await page.getByRole('combobox', { name: 'Status' }).click();
  await expect(page.getByRole('option', { name: 'Defective', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Retired', exact: true })).toHaveCount(0);
});

test('dark theme applies when switched before the style loads', async ({ page }) => {
  await mockMap(page);
  await page.unroute('**/tiles.openfreemap.org/**');
  await stubMapTiles(page, { delayMs: 1500 });
  await page.goto('/map');
  const map = page.getByTestId('fleet-map');
  await expect(map).toBeVisible();
  await expect(map).not.toHaveAttribute('data-map-theme', /.+/);
  await page.getByTestId('theme-toggle').click();
  // Applied to the style once it arrives: the land (background layer) is the dark Quiet colour.
  await expect(map).toHaveAttribute('data-map-theme', 'dark');
  await expect(map).toHaveAttribute('data-map-land', '#14171b');
  await page.getByTestId('theme-toggle').click();
  await expect(map).toHaveAttribute('data-map-land', '#f2f3f5');
});

test('markers carry an accessible name', async ({ page }) => {
  await mockMap(page);
  await page.goto('/map');
  await expect(page.getByRole('button', { name: 'Excavator 1, Available' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crane 2, Defective' })).toBeVisible();
});

test('the map credits OpenFreeMap, OpenMapTiles and OpenStreetMap', async ({ page }) => {
  await mockMap(page);
  await page.goto('/map');
  const credits = page.getByTestId('fleet-map').locator('.maplibregl-ctrl-attrib');
  await expect(credits).toContainText('OpenFreeMap');
  await expect(credits).toContainText('OpenMapTiles');
  await expect(credits).toContainText('OpenStreetMap');
});

test('markers sit where their machines are', async ({ page }) => {
  // A third machine parked exactly where Excavator 1 is: the two dots must share one spot.
  const twin = { ...positions[0], equipment_id: 3, equipment_name: 'Excavator 3' };
  await mockMap(page, { positions: [...positions, twin] });
  await page.goto('/map');
  const excavator = (await page.getByTestId('map-marker-1').boundingBox())!;
  const parked = (await page.getByTestId('map-marker-3').boundingBox())!;
  const crane = (await page.getByTestId('map-marker-2').boundingBox())!;
  expect(Math.abs(parked.x - excavator.x)).toBeLessThan(1);
  expect(Math.abs(parked.y - excavator.y)).toBeLessThan(1);
  // Crane 2 (44.5, 26.2) is north-east of Excavator 1 (44.4268, 26.1025).
  expect(crane.x).toBeGreaterThan(excavator.x + 20);
  expect(crane.y).toBeLessThan(excavator.y - 20);
});

test('refreshing an open popup never moves keyboard focus', async ({ page }) => {
  const calls = await mockMap(page);
  await page.clock.install();
  await page.goto('/map');
  await page.getByTestId('map-marker-1').click();
  await expect(page.getByTestId('map-popup-view-details')).toBeVisible();
  // The user moves on to the filters while the popup stays open.
  const location = page.getByRole('combobox', { name: 'Location' });
  await location.focus();
  await expect(location).toBeFocused();
  await page.clock.fastForward(5_000);
  await expect.poll(calls).toBe(2);
  await page.clock.runFor(1_500);
  await expect(location).toBeFocused();
});

test('map filters sit in the list toolbar', async ({ page }) => {
  await mockMap(page);
  await page.goto('/map');
  const toolbar = page.locator('app-list-toolbar');
  for (const name of ['Type', 'Status', 'Location']) {
    await expect(toolbar.getByRole('combobox', { name })).toBeVisible();
  }
  await expect(toolbar.getByRole('switch', { name: 'Offline only' })).toBeVisible();
  await expect(page.getByTestId('map-count')).toBeVisible();
});
