import { randomUUID } from 'node:crypto';
import { expect, test } from './support/fixtures';

import type { Equipment } from '../src/app/features/equipment/equipment.models';
import type { Reservation } from '../src/app/features/reservations/reservations.models';

test('validates, creates and edits equipment using the API', async ({ page, request }) => {
  const key = randomUUID();
  const name = `Test excavator ${key}`;
  let id: number | undefined;
  try {
    await page.goto('/equipment');
    await page.getByRole('link', { name: 'Add equipment' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Enter a serial number.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.getByRole('textbox', { name: 'Type', exact: true }).fill('Excavator');
    await page.getByRole('textbox', { name: 'Serial number' }).fill(key);
    await page.getByRole('spinbutton', { name: 'Hourly cost (RON)' }).fill('105.50');

    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/equipment') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save' }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const equipment: Equipment = await response.json();
    id = equipment.id;
    await expect(page).toHaveURL(new RegExp(`/equipment/${id}$`));
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText(key, { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true');

    await page.getByRole('link', { name: 'Edit equipment' }).click();
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(name);
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name + ' updated');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: name + ' updated' })).toBeVisible();
    await page.getByRole('tab', { name: 'Reservations' }).click();
    await expect(page.getByText('No reservations for this equipment.')).toBeVisible();
  } finally {
    if (id !== undefined) await request.delete(`/api/v1/equipment/${id}`);
  }
});

test('shows reservation history and retries unavailable maintenance history', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/v1/reservations');
  expect(response.ok()).toBeTruthy();
  const reservations: Reservation[] = await response.json();
  expect(reservations.length).toBeGreaterThan(0);
  const reservation = reservations[0];
  const id = reservation.equipment_id;
  let attempts = 0;
  await page.route('**/api/v1/maintenance/interventions?*', async (route) => {
    expect(new URL(route.request().url()).searchParams.get('equipment_id')).toBe(String(id));
    attempts++;
    if (attempts === 1) {
      await route.fulfill({ status: 404, json: { detail: 'Not Found' } });
      return;
    }
    await route.fulfill({
      json: [
        {
          id: 1,
          equipment_id: id,
          defect_id: null,
          description: 'Replace hydraulic hose',
          kind: 'repair',
          scheduled_date: '2026-11-10',
          status: 'done',
          started_at: '2026-11-10T08:00:00Z',
          completed_at: '2026-11-10T09:00:00Z',
          labor_hours: 1,
          labor_rate: 150,
          parts: [],
          total_cost: 150,
        },
      ],
    });
  });
  await page.goto(`/equipment/${id}`);
  await page.getByRole('tab', { name: 'Reservations' }).click();
  await expect(
    page
      .getByRole('list', { name: 'Equipment reservations' })
      .getByText(`Site #${reservation.site_id}`, { exact: true })
      .first(),
  ).toBeVisible();

  await page.getByRole('tab', { name: 'Maintenance' }).click();
  await expect(page.getByText('Maintenance history is unavailable on this server.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  const history = page.getByRole('list', { name: 'Maintenance interventions' });
  await expect(history.getByText('Replace hydraulic hose')).toBeVisible();
  await expect(history.getByText('Done')).toBeVisible();
});

test.describe('GPS tracker', () => {
  test.use({ timezoneId: 'UTC' });

  const machine = {
    id: 90001,
    name: 'JCB 3CX Backhoe Loader',
    type: 'backhoe',
    serial_no: 'DEMO-BHL-01',
    status: 'available',
    engine_hours: 380,
    hourly_cost: 95,
    service_interval_days: 180,
    service_interval_hours: 500,
    last_service_at: null,
    last_service_hours: null,
    location_id: null,
    location: null,
  };
  const fix = {
    equipment_id: 90001,
    equipment_name: machine.name,
    equipment_status: 'available',
    equipment_type: 'backhoe',
    location: null,
    location_id: null,
    lat: 44.43,
    lng: 26.08,
    recorded_at: '2026-12-12T09:42:00Z',
  };

  for (const [name, positions, text] of [
    ['live', [{ ...fix, is_offline: false }], 'Live'],
    ['offline', [{ ...fix, is_offline: true }], 'Offline · last seen 12 Dec, 09:42'],
    ['without a fix', [], 'No position yet'],
  ] as const) {
    test(`equipment detail shows whether its tracker is live: ${name}`, async ({ page }) => {
      await page.route('**/api/v1/equipment/90001', (route) => route.fulfill({ json: machine }));
      // Only this machine's fix is asked for, not the whole fleet's.
      await page.route('**/api/v1/logistics/positions/latest?equipment_id=90001', (route) =>
        route.fulfill({ json: positions }),
      );
      await page.goto('/equipment/90001');
      await expect(page.getByTestId('equipment-gps')).toHaveText(text);
    });
  }

  test('a retired machine has no tracker', async ({ page }) => {
    await page.route('**/api/v1/equipment/90001', (route) => route.fulfill({ json: { ...machine, status: 'retired' } }));
    await page.route('**/api/v1/logistics/positions/latest?equipment_id=90001', (route) => route.fulfill({ json: [] }));
    await page.goto('/equipment/90001');
    await expect(page.getByTestId('equipment-gps')).toHaveText('No tracker');
  });

  test('the tracker row follows new fixes', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/v1/equipment/90001', (route) => route.fulfill({ json: machine }));
    await page.route('**/api/v1/logistics/positions/latest?equipment_id=90001', (route) => {
      calls++;
      return route.fulfill({ json: calls === 1 ? [] : [{ ...fix, is_offline: false }] });
    });
    await page.clock.install();
    await page.goto('/equipment/90001');
    await expect(page.getByTestId('equipment-gps')).toHaveText('No position yet');
    await page.clock.fastForward(5_000);
    await expect(page.getByTestId('equipment-gps')).toHaveText('Live');
  });
});
