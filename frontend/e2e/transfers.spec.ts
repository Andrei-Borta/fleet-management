import { loginAs, tokenRole } from './support/auth';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/reservations', (route) => route.fulfill({ json: [] }));
});

test.describe('Transfers tab in the approvals inbox', () => {
  const transfers = [
    {
      id: 1,
      equipment: { id: 1, name: 'CAT 320', type: 'excavator' },
      from_location: { id: 1, name: 'Main depot', kind: 'depot' },
      to_location: { id: 2, name: 'North Ring Road', kind: 'site' },
      transfer_date: '2026-12-15',
      status: 'requested',
      requested_by: { id: 1, full_name: 'Site Manager', role: 'site_manager' },
      requested_by_role: 'site_manager',
      note: null,
      created_at: '2026-12-10T08:00:00Z',
      completed_at: null,
    },
    {
      id: 2,
      equipment: { id: 2, name: 'JCB 220X', type: 'excavator' },
      from_location: { id: 1, name: 'Main depot', kind: 'depot' },
      to_location: { id: 3, name: 'Bridge', kind: 'site' },
      transfer_date: '2026-12-16',
      status: 'approved',
      requested_by: { id: 1, full_name: 'Site Manager', role: 'site_manager' },
      requested_by_role: 'site_manager',
      note: null,
      created_at: '2026-12-10T08:00:00Z',
      completed_at: null,
    },
    {
      id: 3,
      equipment: { id: 3, name: 'Hitachi ZX210', type: 'excavator' },
      from_location: { id: 1, name: 'Main depot', kind: 'depot' },
      to_location: { id: 2, name: 'North Ring Road', kind: 'site' },
      transfer_date: '2026-12-17',
      status: 'requested',
      requested_by: { id: 1, full_name: 'Site Manager', role: 'site_manager' },
      requested_by_role: 'site_manager',
      note: null,
      created_at: '2026-12-10T08:00:00Z',
      completed_at: null,
    },
  ];

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [] }));
    await page.route('**/api/v1/transfers', (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: transfers });
      return route.continue();
    });
  });

  test('fleet manager approves, rejects and marks a transfer arrived', async ({ page }) => {
    await page.route('**/transfers/1/approve', (route) =>
      route.fulfill({ json: { ...transfers[0], status: 'approved' } }),
    );
    await page.goto('/reservations');
    await page.getByRole('tab', { name: 'Transfers', exact: true }).click();
    await expect(
      page.getByTestId('transfer-route').filter({ hasText: 'Main depot → North Ring Road' }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Approve transfer 1', exact: true }).click();
    await expect(page.getByText('Transfer approved')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve transfer 1' })).toHaveCount(0);

    await page.route('**/transfers/2/complete', (route) =>
      route.fulfill({
        json: { ...transfers[1], status: 'completed', completed_at: '2026-12-16T09:00:00Z' },
      }),
    );
    await page.getByRole('tab', { name: 'Approved', exact: true }).click();
    await page.getByRole('button', { name: 'Mark transfer 2 arrived', exact: true }).click();
    await expect(page.getByText('Transfer completed')).toBeVisible();

    let rejected = false;
    await page.route('**/transfers/3/reject', (route) => {
      rejected = true;
      return route.fulfill({ json: { ...transfers[2], status: 'rejected' } });
    });
    await page.getByRole('tab', { name: 'Requested', exact: true }).click();
    const reject = page.getByRole('button', { name: 'Reject transfer 3', exact: true });
    await reject.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(rejected).toBe(false);
    await holdToConfirm(reject);
    await expect(page.getByText('Transfer rejected')).toBeVisible();
    expect(rejected).toBe(true);
  });

  test('approving shows the inline conflict message', async ({ page }) => {
    await page.route('**/transfers/1/approve', (route) =>
      route.fulfill({
        status: 409,
        json: { detail: 'Equipment has moved since the transfer was requested' },
      }),
    );
    await page.goto('/reservations');
    await page.getByRole('tab', { name: 'Transfers', exact: true }).click();
    await page.getByRole('button', { name: 'Approve transfer 1', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Equipment has moved since the transfer was requested',
    );
  });

  test('site manager sees transfers but not the decide actions', async ({ page }) => {
    await page.goto('/');
    await loginAs(page, 'site_manager');
    await page.goto('/reservations');
    await page.getByRole('tab', { name: 'Transfers', exact: true }).click();
    await expect(
      page.getByTestId('transfer-route').filter({ hasText: 'Main depot → North Ring Road' }).first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve transfer 1' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reject transfer 1' })).toHaveCount(0);
  });
});

test.describe('Request transfer from equipment detail', () => {
  const equipment = {
    id: 5,
    name: 'CAT 320',
    type: 'excavator',
    serial_no: 'SN-5',
    status: 'available',
    engine_hours: 100,
    hourly_cost: 90,
    service_interval_days: null,
    service_interval_hours: null,
    last_service_at: null,
    last_service_hours: null,
    location_id: 1,
    location: { id: 1, name: 'Main depot', kind: 'depot' },
  };
  const locations = [
    {
      id: 1,
      name: 'Main depot',
      kind: 'depot',
      site_id: null,
      address: 'Depot road',
      lat: null,
      lng: null,
    },
    {
      id: 2,
      name: 'North Ring Road',
      kind: 'site',
      site_id: 42,
      address: 'Ring road',
      lat: null,
      lng: null,
    },
  ];

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/equipment/5', (route) => route.fulfill({ json: equipment }));
    await page.route('**/api/v1/locations', (route) => route.fulfill({ json: locations }));
    await page.route('**/api/v1/transfers?*', (route) => route.fulfill({ json: [] }));
  });

  test('requests a transfer and shows it on the history tab', async ({ page }) => {
    let body: unknown;
    let role = '';
    await page.route('**/api/v1/transfers', async (route) => {
      if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
      body = route.request().postDataJSON();
      role = tokenRole(route.request().headers()['authorization']);
      return route.fulfill({
        status: 201,
        json: {
          id: 10,
          equipment: { id: 5, name: 'CAT 320', type: 'excavator' },
          from_location: { id: 1, name: 'Main depot', kind: 'depot' },
          to_location: { id: 2, name: 'North Ring Road', kind: 'site' },
          transfer_date: '2026-12-20',
          status: 'requested',
          requested_by: { id: 1, full_name: 'Fleet manager', role },
          requested_by_role: role,
          note: null,
          created_at: '2026-12-11T08:00:00Z',
          completed_at: null,
        },
      });
    });
    await page.goto('/equipment/5');
    await page.getByRole('button', { name: 'Request transfer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Request transfer' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('app-edit-frame')).toBeVisible();
    await expect(dialog.locator('app-equipment-image')).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Destination' }).click();
    await page.getByRole('option', { name: 'North Ring Road' }).click();
    await dialog.getByLabel('Transfer date').fill('2026-12-20');
    await page.route('**/api/v1/transfers?*', (route) =>
      route.fulfill({
        json: [
          {
            id: 10,
            equipment: { id: 5, name: 'CAT 320', type: 'excavator' },
            from_location: { id: 1, name: 'Main depot', kind: 'depot' },
            to_location: { id: 2, name: 'North Ring Road', kind: 'site' },
            transfer_date: '2026-12-20',
            status: 'requested',
            requested_by: { id: 1, full_name: 'Fleet manager', role },
            requested_by_role: role,
            note: null,
            created_at: '2026-12-11T08:00:00Z',
            completed_at: null,
          },
        ],
      }),
    );
    await dialog.getByRole('button', { name: 'Request transfer', exact: true }).click();
    await expect(page.getByText('Transfer requested')).toBeVisible();
    expect(body).toEqual({
      equipment_id: 5,
      to_location_id: 2,
      transfer_date: '2026-12-20',
      note: null,
    });

    await page.getByRole('tab', { name: 'Transfers', exact: true }).click();
    await expect(page.getByText('Main depot → North Ring Road')).toBeVisible();
  });

  test('shows the conflict inline and keeps the dialog open', async ({ page }) => {
    await page.route('**/api/v1/transfers', async (route) => {
      if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
      return route.fulfill({
        status: 409,
        json: { detail: 'Equipment is already at this location' },
      });
    });
    await page.goto('/equipment/5');
    await page.getByRole('button', { name: 'Request transfer' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Destination' }).click();
    await page.getByRole('option', { name: 'North Ring Road' }).click();
    await dialog.getByLabel('Transfer date').fill('2026-12-20');
    await dialog.getByRole('button', { name: 'Request transfer', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Equipment is already at this location');
    await expect(dialog).toBeVisible();
  });
});

test('searching on a later page of transfers starts again from the first page', async ({ page }) => {
  const many = Array.from({ length: 25 }, (_, index) => ({
    id: index + 1,
    equipment: { id: index + 1, name: index === 24 ? 'Liebherr crane' : `Excavator ${index + 1}`, type: 'excavator' },
    from_location: { id: 1, name: 'Main depot', kind: 'depot' },
    to_location: { id: 2, name: 'North Ring Road', kind: 'site' },
    transfer_date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    status: 'requested',
    requested_by: { id: 1, full_name: 'Site Manager', role: 'site_manager' },
    requested_by_role: 'site_manager',
    note: null,
    created_at: '2026-12-01T08:00:00Z',
    completed_at: null,
  }));
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/transfers', (route) => route.fulfill({ json: many }));
  await page.goto('/reservations');
  await page.getByRole('tab', { name: 'Transfers', exact: true }).click();
  const cards = page.getByRole('list', { name: 'Transfers', exact: true }).getByRole('listitem');
  await expect(cards).toHaveCount(20);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(cards).toHaveCount(5);
  await page.getByTestId('list-search').last().fill('Excavator 1');
  await expect(cards.first()).toContainText('Excavator 1');
  await expect(cards).toHaveCount(11);
  // The toolbar counts the tab's transfers and how many the search leaves.
  const count = page.getByTestId('list-count').last();
  await expect(count).toHaveText('11 of 25 transfers');
  await page.getByTestId('list-search').last().fill('');
  await expect(count).toHaveText('25 transfers');
});
