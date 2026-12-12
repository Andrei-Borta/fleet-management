import { randomUUID } from 'node:crypto';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';
import { loginAs } from './support/auth';

test('equipment filters locations together with name, type and status, and resets pagination', async ({
  page,
}) => {
  const depot = { id: 1, name: 'Main depot', kind: 'depot' };
  const site = { id: 2, name: 'Bridge site', kind: 'site' };
  const items = Array.from({ length: 22 }, (_, index) => ({
    id: index + 1,
    name: 'Machine ' + (index + 1),
    type: index === 21 ? 'crane' : 'excavator',
    status: 'available',
    engine_hours: 10,
    hourly_cost: 100,
    location: (index === 21 ? site : depot) as typeof depot | null,
  }));
  items.push({ ...items[0], id: 23, name: 'Unplaced machine', location: null });
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: items }));
  await page.goto('/equipment');
  const table = page.getByRole('list', { name: 'Equipment', exact: true });
  await expect(table.getByRole('listitem').first()).toContainText('Main depot');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('combobox', { name: 'Location', exact: true }).click();
  await page.getByRole('option', { name: 'Bridge site', exact: true }).click();
  await expect(table.getByRole('listitem')).toHaveCount(1);
  await expect(table).toContainText('Machine 22');
  await page.getByRole('combobox', { name: 'Type', exact: true }).click();
  await page.getByRole('option', { name: 'crane', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).click();
  await page.getByRole('option', { name: 'Available', exact: true }).click();
  await expect(table.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Search by name' }).fill('absent');
  await expect(page.getByText('No equipment matches these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(table.getByRole('listitem')).toHaveCount(20);
  await page.getByRole('combobox', { name: 'Location', exact: true }).click();
  await page.getByRole('option', { name: 'Not assigned', exact: true }).click();
  await expect(table.getByRole('listitem')).toHaveCount(1);
  await expect(table).toContainText('Unplaced machine');
});

test('equipment details display assigned and missing locations', async ({ page }) => {
  const base = {
    id: 42,
    name: 'Location test machine',
    type: 'crane',
    serial_no: 'LOC-42',
    engine_hours: 1,
    hourly_cost: 100,
    status: 'available',
    service_interval_days: null,
    service_interval_hours: null,
    last_service_at: null,
    last_service_hours: null,
  };
  let location: { id: number; name: string; kind: string } | null = {
    id: 1,
    name: 'Main depot',
    kind: 'depot',
  };
  await page.route('**/api/v1/equipment/42', (route) =>
    route.fulfill({ json: { ...base, location } }),
  );
  await page.goto('/equipment/42');
  await expect(page.getByTestId('equipment-location')).toHaveText('Main depot');
  location = null;
  await page.reload();
  await expect(page.getByTestId('equipment-location')).toHaveText('Not assigned');
});

test('fleet manager creates, edits and deletes depots through the real API', async ({
  page,
  request,
}) => {
  const name = 'Depot ' + randomUUID();
  let id: number | undefined;
  try {
    await page.goto('/locations');
    await page.getByRole('button', { name: 'Add depot', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Save depot' }).click();
    await expect(dialog.getByText('Enter a depot name.')).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await dialog.getByRole('textbox', { name: 'Address' }).fill('1 Depot Street');
    await dialog.getByRole('spinbutton', { name: 'Latitude' }).fill('91');
    await dialog.getByRole('spinbutton', { name: 'Longitude' }).fill('0');
    await dialog.getByRole('button', { name: 'Save depot' }).click();
    await expect(dialog.getByText('Enter -90 to 90 with up to 6 decimal places.')).toBeVisible();
    await dialog.getByRole('spinbutton', { name: 'Latitude' }).fill('0');
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/locations') && response.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Save depot' }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    id = (await response.json()).id;
    const row = page
      .getByRole('list', { name: 'Locations', exact: true })
      .getByRole('listitem')
      .filter({ hasText: name });
    await expect(row).toContainText('0, 0');
    await row.getByRole('button', { name: 'Edit depot ' + name, exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Address' }).fill('2 Depot Street');
    await dialog.getByRole('spinbutton', { name: 'Longitude' }).fill('26.123456');
    await dialog.getByRole('button', { name: 'Save depot' }).click();
    await expect(row).toContainText('2 Depot Street');
    // A click doesn't delete; only a full hold does.
    const remove = row.getByRole('button', { name: 'Delete depot ' + name, exact: true });
    await remove.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row).toBeVisible();
    await holdToConfirm(remove);
    await expect(row).toHaveCount(0);
    id = undefined;

    const siteRow = page
      .getByRole('list', { name: 'Locations', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Site' })
      .filter({ has: page.getByRole('link', { name: /^Edit site / }) })
      .first();
    await expect(siteRow).toBeVisible();
    await expect(siteRow.getByRole('button', { name: /Delete depot/ })).toHaveCount(0);
  } finally {
    if (id !== undefined) await request.delete('/api/v1/locations/' + id);
  }
});

test('location list handles failure, empty results and depot deletion conflicts', async ({
  page,
}) => {
  let failing = true;
  let empty = false;
  await page.route('**/api/v1/locations', (route) =>
    failing
      ? route.fulfill({ status: 500, json: { detail: 'Temporary outage' } })
      : route.fulfill({
          json: empty
            ? []
            : [
                {
                  id: 1,
                  name: 'Occupied depot',
                  kind: 'depot',
                  site_id: null,
                  address: 'Depot road',
                  lat: 44,
                  lng: 26,
                },
              ],
        }),
  );
  await page.route('**/api/v1/locations/1', (route) =>
    route.fulfill({ status: 409, json: { detail: 'Depot still holds equipment' } }),
  );
  await page.goto('/locations');
  await expect(page.getByText('Locations could not be loaded.')).toBeVisible();
  failing = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await holdToConfirm(page.getByRole('button', { name: 'Delete depot Occupied depot' }));
  await expect(page.getByRole('alert')).toHaveText('Depot still holds equipment');
  await expect(page.getByRole('listitem').filter({ hasText: 'Occupied depot' })).toBeVisible();
  empty = true;
  await page.reload();
  await expect(page.getByText('No locations have been added yet.')).toBeVisible();
});

test('site coordinates are optional, validated as a pair and patched together', async ({
  page,
  request,
}) => {
  const name = 'Coordinate site ' + randomUUID();
  let id: number | undefined;
  try {
    await page.goto('/sites/new');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.getByRole('textbox', { name: 'Address' }).fill('Coordinate road');
    await page.getByRole('spinbutton', { name: 'Budget (RON)' }).fill('1000');
    await page.getByLabel('Start date').fill('2026-12-10');
    await page.getByLabel('End date').fill('2027-01-10');
    await page.getByRole('spinbutton', { name: 'Latitude' }).fill('0');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Enter both latitude and longitude.').first()).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Latitude' }).fill('');
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/sites') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const site = await response.json();
    id = site.id;
    expect(response.request().postDataJSON()).not.toHaveProperty('lat');

    await page.getByRole('link', { name: 'Edit site' }).click();
    await expect(page.getByRole('spinbutton', { name: 'Longitude' })).toHaveValue('');
    await page.getByRole('spinbutton', { name: 'Longitude' }).fill('0');
    await page.getByRole('spinbutton', { name: 'Latitude' }).fill('44.1234567');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Enter -90 to 90 with up to 6 decimal places.')).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Latitude' }).fill('0');
    await page.getByRole('spinbutton', { name: 'Longitude' }).fill('0');
    const updated = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/sites/' + id) && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const patch = await updated;
    expect(patch.status()).toBe(200);
    expect(patch.request().postDataJSON()).toMatchObject({ lat: 0, lng: 0 });
    const locations = await request.get('/api/v1/locations');
    const location = (await locations.json()).find(
      (location: { site_id: number }) => location.site_id === id,
    );
    expect(location.lat).toBe(0);
    expect(location.lng).toBe(0);
    await page.getByRole('link', { name: 'Edit site' }).click();
    await page.getByRole('spinbutton', { name: 'Longitude' }).fill('26.123456');
    const changed = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/sites/' + id) && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const changedResponse = await changed;
    expect(changedResponse.status()).toBe(200);
    expect(changedResponse.request().postDataJSON()).toMatchObject({ lat: 0, lng: 26.123456 });
    await page.getByRole('link', { name: 'Edit site' }).click();
    await page.getByRole('spinbutton', { name: 'Latitude' }).fill('');
    await page.getByRole('spinbutton', { name: 'Longitude' }).fill('');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Existing coordinates cannot be cleared.').first()).toBeVisible();
  } finally {
    if (id !== undefined) await request.patch('/api/v1/sites/' + id, { data: { archived: true } });
  }
});

for (const role of ['site_manager', 'mechanic', 'operator'] as const) {
  test(role + ' cannot access depot management', async ({ page }) => {
    await loginAs(page, role);
    await expect(
      page.getByTestId('sidenav').getByRole('link', { name: 'Locations', exact: true }),
    ).toHaveCount(0);
    await page.goto('/locations');
    await expect(page).not.toHaveURL(/\/locations$/);
    await expect(page.getByTestId('add-depot')).toHaveCount(0);
  });
}

const depot = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: 'Main depot',
  kind: 'depot',
  site_id: null,
  address: 'Bulevardul Theodor Pallady 50',
  lat: 44.4095,
  lng: 26.2018,
  boundary: [
    [26.2008, 44.409],
    [26.2028, 44.409],
    [26.2028, 44.41],
    [26.2008, 44.41],
    [26.2008, 44.409],
  ],
  ...overrides,
});

const parked = (equipmentId: number, locationId: number) => ({
  equipment_id: equipmentId,
  equipment_name: `Machine ${equipmentId}`,
  equipment_status: 'available',
  equipment_type: 'loader',
  location: { id: locationId, name: 'Main depot', kind: 'depot' },
  location_id: locationId,
  is_offline: false,
  lat: 44.4093,
  lng: 26.201 + equipmentId * 0.0002,
  recorded_at: new Date().toISOString(),
});

test('a depot card shows its parked machines', async ({ page }) => {
  const site = { id: 2, name: 'Bridge site', kind: 'site', site_id: 7, address: 'River road', lat: 44.43, lng: 26.08, boundary: null };
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot(), site] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) =>
    route.fulfill({ json: [1, 2, 3, 4].map((id) => parked(id, 1)) }),
  );
  await page.goto('/locations');
  const cards = page.getByRole('list', { name: 'Locations' }).getByRole('listitem');
  const depotCard = cards.filter({ hasText: 'Main depot' });
  await expect(depotCard).toContainText('4 machines parked');
  await expect(depotCard.getByRole('img', { name: /4 machines/ })).toHaveAttribute('src', /^data:image\/png/, {
    timeout: 15_000,
  });
  await expect(depotCard.getByRole('button', { name: 'Edit depot Main depot' })).toBeVisible();
  const siteCard = cards.filter({ hasText: 'Bridge site' });
  await expect(siteCard.getByRole('link', { name: 'Edit site Bridge site' })).toBeVisible();
  await expect(siteCard.getByRole('button', { name: /Edit depot/ })).toHaveCount(0);
  await expect(page.getByTestId('map-attribution')).toBeVisible();
});

test('a depot without a boundary is centred on its coordinates', async ({ page }) => {
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot({ boundary: null })] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.goto('/locations');
  await expect(page.getByTestId('mini-map-image')).toHaveAttribute('src', /^data:image\/png/, { timeout: 15_000 });
});

test('locations can be filtered by kind and searched', async ({ page }) => {
  const site = { id: 2, name: 'Bridge site', kind: 'site', site_id: 7, address: 'River road', lat: 44.43, lng: 26.08, boundary: null };
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot(), site] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.goto('/locations');
  const cards = page.getByRole('list', { name: 'Locations' }).getByRole('listitem');
  await expect(cards).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'Sites' }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Bridge site');
  await page.getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'All kinds' }).click();
  await page.getByRole('textbox', { name: /Search by name/ }).fill('pallady');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Main depot');
});
