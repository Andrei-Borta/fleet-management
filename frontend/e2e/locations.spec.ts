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
    // The list pages at 20 and the shared database holds other tests' rows: find this depot by name.
    await page.getByTestId('list-search').fill(name);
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

    await page.getByTestId('list-search').fill('');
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

test('placing the depot pin fills the coordinates', async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route('**/api/v1/locations', (route) => {
    if (route.request().method() === 'POST') {
      sent = route.request().postDataJSON();
      return route.fulfill({ json: depot({ ...sent, id: 9, boundary: null }) });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.goto('/locations');
  await page.getByRole('button', { name: 'Add depot', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Click the map to move the pin')).toBeVisible();
  await dialog.getByTestId('location-picker').click();
  const lat = dialog.getByRole('spinbutton', { name: 'Latitude' });
  const lng = dialog.getByRole('spinbutton', { name: 'Longitude' });
  await expect(lat).toHaveValue(/^44\.\d{1,6}$/);
  await expect(lng).toHaveValue(/^26\.\d{1,6}$/);
  await dialog.getByRole('textbox', { name: 'Name' }).fill('North depot');
  await dialog.getByRole('textbox', { name: 'Address' }).fill('Ring road 1');
  await dialog.getByRole('button', { name: 'Save depot' }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toMatchObject({ name: 'North depot', address: 'Ring road 1' });
  expect(typeof sent!['lat']).toBe('number');
  expect(typeof sent!['lng']).toBe('number');
});

test('typed coordinates move the pin and invalid ones do not', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot()] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.goto('/locations');
  await page.getByRole('button', { name: 'Edit depot Main depot' }).click();
  const dialog = page.getByRole('dialog');
  const picker = dialog.getByTestId('location-picker');
  await expect(picker).toHaveAttribute('data-pin', '44.4095,26.2018');
  // The pin is drawn inside the map, at its centre (measured once the dialog has grown in).
  await expect(async () => {
    const area = (await picker.boundingBox())!;
    const pin = (await picker.locator('.picker-pin').boundingBox())!;
    expect(Math.abs(pin.x + pin.width / 2 - (area.x + area.width / 2))).toBeLessThan(4);
    expect(Math.abs(pin.y + pin.height - (area.y + area.height / 2))).toBeLessThan(4);
  }).toPass({ timeout: 5000 });
  await dialog.getByRole('spinbutton', { name: 'Latitude' }).fill('44.5');
  await expect(picker).toHaveAttribute('data-pin', '44.5,26.2018');
  await dialog.getByRole('spinbutton', { name: 'Latitude' }).fill('95');
  await dialog.getByRole('spinbutton', { name: 'Latitude' }).blur();
  await expect(dialog.getByText('Enter -90 to 90 with up to 6 decimal places.')).toBeVisible();
  await expect(picker).toHaveAttribute('data-pin', '44.5,26.2018');
  // A 7th decimal fails the form's rule, so it doesn't move the pin either.
  await dialog.getByRole('spinbutton', { name: 'Latitude' }).fill('44.6000001');
  await dialog.getByRole('spinbutton', { name: 'Latitude' }).blur();
  await expect(dialog.getByText('Enter -90 to 90 with up to 6 decimal places.')).toBeVisible();
  await expect(picker).toHaveAttribute('data-pin', '44.5,26.2018');
  expect(errors).toEqual([]);
});

test('on a phone the picker zoom buttons in the depot dialog are touch-sized', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot()] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.goto('/locations');
  await page.getByRole('button', { name: 'Edit depot Main depot' }).click();
  const zoomIn = page.getByRole('dialog').getByRole('button', { name: 'Zoom in' });
  await expect(zoomIn).toBeVisible();
  // Measured once the dialog has grown in.
  await expect(async () => {
    const box = (await zoomIn.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }).toPass({ timeout: 5000 });
});

test('the depot dialog uses the side-by-side layout', async ({ page }) => {
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [depot()] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/locations');
  await page.getByRole('button', { name: 'Edit depot Main depot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit depot' });
  await expect(dialog.getByRole('heading', { name: 'Edit depot' })).toBeVisible();
  const name = dialog.getByRole('textbox', { name: 'Name' });
  const picker = dialog.getByTestId('location-picker');
  expect((await picker.boundingBox())!.x).toBeGreaterThan((await name.boundingBox())!.x);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(async () => (await picker.boundingBox())!.y < (await name.boundingBox())!.y)
    .toBe(true);
});

test('the edit link inside a linked site card opens the form, not the site', async ({ page }) => {
  const site = { id: 2, name: 'Bridge site', kind: 'site', site_id: 7, address: 'River road', lat: 44.43, lng: 26.08, boundary: null };
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: [site] }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/sites/7', (route) =>
    route.fulfill({ json: { id: 7, name: 'Bridge site', address: 'River road', budget: 1000, start_date: '2026-01-01', end_date: '2026-12-31', archived: false, lat: 44.43, lng: 26.08 } }),
  );
  await page.goto('/locations');
  const card = page.getByRole('list', { name: 'Locations' }).getByRole('listitem').filter({ hasText: 'Bridge site' });
  await expect(card.getByRole('link', { name: 'Bridge site', exact: true })).toBeVisible();
  await card.getByRole('link', { name: 'Edit site Bridge site' }).click();
  await expect(page).toHaveURL(/\/sites\/7\/edit$/);
});

test('deleting a depot on page 2 stays on page 2, and the last row of a page falls back a page', async ({
  page,
}) => {
  const depots = Array.from({ length: 22 }, (_, index) => ({
    id: index + 1,
    name: 'Depot ' + String(index + 1).padStart(2, '0'),
    kind: 'depot',
    site_id: null,
    address: 'Depot road',
    lat: null,
    lng: null,
  }));
  await page.route('**/api/v1/locations', (route) => route.fulfill({ json: depots }));
  await page.route(/\/api\/v1\/locations\/\d+$/, (route) => route.fulfill({ status: 204 }));
  await page.goto('/locations');
  const list = page.getByRole('list', { name: 'Locations' });
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await holdToConfirm(page.getByRole('button', { name: 'Delete depot Depot 21' }));
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByText('Depot 22')).toBeVisible();

  await holdToConfirm(page.getByRole('button', { name: 'Delete depot Depot 22' }));
  // Page 2 is gone: the list shows the last page there is, not an empty one.
  await expect(list.getByRole('listitem')).toHaveCount(20);
  await expect(list.getByText('Depot 20')).toBeVisible();
});
