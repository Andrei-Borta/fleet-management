import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';

test.beforeEach(async ({ page }) => {
  await page.route(/\/api\/v1\/sites(\?.*)?$/, (route) =>
    route.fulfill({
      json: [
        { id: 1, name: 'Bridge' },
        { id: 2, name: 'Depot' },
      ],
    }),
  );
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Excavator' }] }),
  );
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          equipment_id: 1,
          site_id: 1,
          start_date: '2026-11-10',
          end_date: '2026-11-12',
          status: 'pending',
          requested_by_role: 'site_manager',
          note: 'Morning delivery',
        },
        {
          id: 2,
          equipment_id: 1,
          site_id: 2,
          start_date: '2026-11-15',
          end_date: '2026-11-16',
          status: 'approved',
          requested_by_role: 'fleet_manager',
          note: null,
        },
      ],
    }),
  );
});

test('filters bookings and approves a pending request', async ({ page }) => {
  await page.route('**/reservations/1/approve', (route) =>
    route.fulfill({
      json: {
        id: 1,
        equipment_id: 1,
        site_id: 1,
        start_date: '2026-11-10',
        end_date: '2026-11-12',
        status: 'approved',
        requested_by_role: 'site_manager',
      },
    }),
  );
  await page.goto('/reservations');
  await expect(page.getByRole('cell', { name: 'Bridge', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Depot', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Approve reservation 1', exact: true }).click();
  await expect(page.getByText('No reservations match these filters.')).toBeVisible();
  await page.getByRole('tab', { name: 'Approved', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
  await page.getByRole('combobox', { name: 'Site', exact: true }).click();
  await page.getByRole('option', { name: 'Depot', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
});

test('role changes hide approvals and cancellation requires confirmation', async ({ page }) => {
  let cancelled = false;
  await page.route('**/reservations/1/cancel', (route) => {
    cancelled = true;
    return route.fulfill({ json: { id: 1, status: 'cancelled' } });
  });
  await page.goto('/');
  await loginAs(page, 'site_manager');
  await page.goto('/reservations');
  await expect(page.getByRole('button', { name: 'Approve reservation 1' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel reservation 1', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(cancelled).toBe(false);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel reservation', exact: true })
    .click();
  await expect(page.getByText('No reservations match these filters.')).toBeVisible();
  expect(cancelled).toBe(true);
  await loginAs(page, 'operator');
  await page.getByRole('link', { name: 'Reservations', exact: true }).click();
  await page.getByRole('tab', { name: 'All', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /Approve reservation|Reject reservation|Cancel reservation/ }),
  ).toHaveCount(0);
});

test('conflict preserves request and rejection uses confirmation', async ({ page }) => {
  await page.route('**/reservations/1/approve', (route) =>
    route.fulfill({ status: 409, json: { detail: 'Equipment is already booked', conflicts: [] } }),
  );
  await page.route('**/reservations/1/reject', (route) =>
    route.fulfill({ json: { id: 1, status: 'rejected' } }),
  );
  await page.goto('/reservations');
  await page.getByRole('button', { name: 'Approve reservation 1', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Equipment is already booked');
  await page.getByRole('button', { name: 'Reject reservation 1', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.getByText('No reservations match these filters.')).toBeVisible();
});

test('failed load can be retried', async ({ page }) => {
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Unavailable' } }),
  );
  await page.goto('/reservations');
  await expect(page.getByText('Reservations could not be loaded.')).toBeVisible();
  await page.route('**/api/v1/reservations', (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText('No reservations match these filters.')).toBeVisible();
});

test('paginates requests and exposes tooltip-labelled row actions', async ({ page }) => {
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({
      json: Array.from({ length: 21 }, (_, i) => ({
        id: i + 1,
        equipment_id: 1,
        site_id: 1,
        start_date: '2026-11-10',
        end_date: '2026-11-11',
        status: 'pending',
        requested_by_role: 'site_manager',
        note: null,
      })),
    }),
  );
  await page.goto('/reservations');
  await expect(page.getByRole('row')).toHaveCount(21);
  await page.getByRole('button', { name: 'Approve reservation 1', exact: true }).hover();
  await expect(
    page.getByRole('button', { name: 'Approve reservation 1', exact: true }),
  ).toHaveAccessibleDescription('Approve reservation');
  await expect(page.getByText('Approve reservation', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'Approve reservation 21', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'All', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(21);
});

test('a failed approval lists the conflicting booking and maintenance', async ({ page }) => {
  await page.route('**/reservations/1/approve', (route) =>
    route.fulfill({
      status: 409,
      json: {
        detail: 'Equipment is already booked or in maintenance for this period',
        conflicts: [
          { kind: 'reservation', id: 2, start_date: '2026-11-15', end_date: '2026-11-16', status: 'approved' },
          { kind: 'maintenance', id: 9, start_date: '2026-11-11', end_date: null, status: 'in_progress' },
        ],
        alternatives: [],
      },
    }),
  );
  await page.goto('/reservations');
  await page.getByRole('button', { name: 'Approve reservation 1', exact: true }).click();

  const alert = page.getByTestId('approval-conflict');
  await expect(alert).toHaveAttribute('role', 'alert');
  await expect(alert).toContainText('Equipment is already booked or in maintenance for this period');
  const items = alert.getByRole('list', { name: 'Conflicting bookings' }).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toHaveText('Booking #2 at Depot, 15–16 Nov 2026 (approved)');
  await expect(items.nth(1)).toHaveText('In maintenance since 11 Nov 2026, no end date yet');
  // The request stays pending so it can be rejected instead.
  await expect(page.getByRole('button', { name: 'Reject reservation 1', exact: true })).toBeVisible();
});

test('site managers can cancel approved bookings only before they start', async ({ page }) => {
  const booking = (id: number, start_date: string, end_date: string) => ({
    id,
    equipment_id: 1,
    site_id: 1,
    start_date,
    end_date,
    status: 'approved',
    requested_by_role: 'site_manager',
    note: null,
  });
  const cancelled: number[] = [];
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({
      json: [booking(3, '2099-01-10', '2099-01-12'), booking(4, '2020-01-10', '2099-12-31')],
    }),
  );
  await page.route('**/reservations/3/cancel', (route) => {
    cancelled.push(3);
    return route.fulfill({ json: { ...booking(3, '2099-01-10', '2099-01-12'), status: 'cancelled' } });
  });
  await page.goto('/');
  await loginAs(page, 'site_manager');
  await page.goto('/reservations');
  await page.getByRole('tab', { name: 'Approved' }).click();

  await expect(page.getByRole('button', { name: 'Cancel reservation 4', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel reservation 3', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel reservation', exact: true }).click();
  await expect(page.getByText('Reservation cancelled', { exact: true })).toBeVisible();
  expect(cancelled).toEqual([3]);
  await expect(page.getByRole('row')).toHaveCount(2);
});
