import { expect, test } from './support/fixtures';

import type { Equipment } from '../src/app/features/equipment/equipment.models';

test('lists, sorts and filters the fleet', async ({ page }) => {
  const defaults = {
    serial_no: 'TEST',
    hourly_cost: 1250,
    service_interval_days: null,
    service_interval_hours: null,
    last_service_at: null,
    last_service_hours: null,
  };
  const items: Equipment[] = [
    {
      ...defaults,
      id: 1,
      name: 'Crawler excavator',
      type: 'Excavator',
      status: 'available',
      engine_hours: 120,
    },
    {
      ...defaults,
      id: 2,
      name: 'Tower crane',
      type: 'Crane',
      status: 'reserved',
      engine_hours: 25,
    },
    {
      ...defaults,
      id: 3,
      name: 'Mini excavator',
      type: 'Excavator',
      status: 'defective',
      engine_hours: 70,
    },
  ];
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: items }));
  await page.goto('/equipment');

  const list = page.getByRole('list', { name: 'Equipment' });
  const rows = list.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().getByText('Available')).toBeVisible();
  await expect(rows.first()).toContainText(/1\.250,00\s+RON/);
  await expect(rows.first().getByRole('link', { name: 'Crawler excavator' })).toBeVisible();
  await expect(page.getByTestId('list-count')).toHaveText('3 machines');

  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Engine hours' }).click();
  await expect(rows.first()).toContainText('Crawler excavator');
  await expect(rows.last()).toContainText('Tower crane');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Name' }).click();
  await expect(rows.first()).toContainText('Crawler excavator');
  await expect(rows.nth(1)).toContainText('Mini excavator');

  await page.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: 'Excavator' }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('list-count')).toHaveText('2 of 3 machines');
  await page.getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Defective' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Mini excavator');

  await page.getByRole('textbox', { name: 'Search by name' }).fill('CRAWLER');
  await expect(page.getByText('No equipment matches these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('textbox', { name: 'Search by name' }).fill('CRAWLER');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Crawler excavator');
});

test('search waits for typing to pause before filtering', async ({ page }) => {
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [
        { id: 1, name: 'Crawler excavator', type: 'excavator', status: 'available', engine_hours: 10, hourly_cost: 100 },
        { id: 2, name: 'Tower crane', type: 'crane', status: 'available', engine_hours: 20, hourly_cost: 100 },
      ],
    }),
  );
  await page.goto('/equipment');
  const rows = page.getByRole('list', { name: 'Equipment' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await page.getByRole('textbox', { name: 'Search by name' }).pressSequentially('crane', { delay: 40 });
  // Right after the last key the list has not filtered yet.
  expect(await rows.count()).toBe(2);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Tower crane');
});

test('equipment photos show a blurred placeholder until they load', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/equipment/*.webp', async (route) => {
    await held;
    await route.continue();
  });
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [{ id: 1, name: 'Crawler excavator', type: 'excavator', status: 'available', engine_hours: 10, hourly_cost: 100 }],
    }),
  );
  await page.goto('/equipment');
  const image = page.locator('app-equipment-image').first();
  await expect(image).toBeVisible();
  const placeholder = image.locator('.placeholder');
  await expect(placeholder).toHaveCSS('background-image', /data:image\/webp/);
  await expect(placeholder).toHaveCSS('filter', /blur/);
  await expect(image.locator('img')).toHaveCSS('opacity', '0');
  release();
  await expect(image).toHaveClass(/loaded/);
  await expect(image.locator('img')).toHaveCSS('opacity', '1');
});

test('a photo that fails to load shows a plain machine icon, not a blur forever', async ({ page }) => {
  await page.route('**/equipment/*.webp', (route) => route.fulfill({ status: 404, body: '' }));
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [{ id: 1, name: 'Crawler excavator', type: 'excavator', status: 'available', engine_hours: 10, hourly_cost: 100 }],
    }),
  );
  await page.goto('/equipment');
  const image = page.locator('app-equipment-image').first();
  await expect(image).toHaveClass(/failed/);
  await expect(image.locator('.fallback')).toBeVisible();
  await expect(image.locator('.placeholder')).toHaveCount(0);
  await expect(image.locator('img')).toHaveCount(0);
});

test('a machine card has a heading title, the guide radius and a focus ring around the whole card', async ({
  page,
}) => {
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [{ id: 1, name: 'Crawler excavator', type: 'excavator', status: 'available', engine_hours: 10, hourly_cost: 100 }],
    }),
  );
  await page.goto('/equipment');
  await expect(page.getByRole('heading', { level: 2, name: 'Crawler excavator' })).toBeVisible();
  const card = page.locator('app-row-card').first();
  const radius = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--radius-md').trim(),
  );
  await expect(card).toHaveCSS('border-top-left-radius', radius);
  const link = card.getByRole('link', { name: 'Crawler excavator', exact: true });
  await link.focus();
  await expect(card).toHaveCSS('outline-style', 'solid');
  await expect(link).toHaveCSS('outline-style', 'none');
});

test('searches by serial number', async ({ page }) => {
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [
        { id: 1, name: 'Crawler excavator', type: 'excavator', serial_no: 'EXC-1', status: 'available', engine_hours: 10, hourly_cost: 100 },
        { id: 2, name: 'Tower crane', type: 'crane', serial_no: 'CRA-2', status: 'available', engine_hours: 20, hourly_cost: 100 },
      ],
    }),
  );
  await page.goto('/equipment');
  const rows = page.getByRole('list', { name: 'Equipment' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('EXC-1');
  await page.getByRole('textbox', { name: /Search by name/ }).fill('cra-');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Tower crane');
});

test('shows the next service on the card', async ({ page }) => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const base = { type: 'excavator', status: 'available', engine_hours: 10, hourly_cost: 100, service_interval_hours: null, last_service_hours: null };
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [
        { ...base, id: 1, name: 'Late loader', serial_no: 'L-1', service_interval_days: 30, last_service_at: daysAgo(34) },
        { ...base, id: 2, name: 'Fresh roller', serial_no: 'R-2', service_interval_days: 30, last_service_at: daysAgo(12) },
      ],
    }),
  );
  await page.goto('/equipment');
  const rows = page.getByRole('list', { name: 'Equipment' }).getByRole('listitem');
  await expect(rows.filter({ hasText: 'Late loader' })).toContainText('Service overdue 4 days');
  await expect(rows.filter({ hasText: 'Fresh roller' })).toContainText('Service in 18 days');
});

test('the equipment form sits in an edit frame with a live thumbnail', async ({ page }) => {
  await page.goto('/equipment/new');
  await expect(page.getByRole('heading', { name: 'Add equipment' })).toBeVisible();
  const frame = page.locator('app-edit-frame.page');
  await expect(frame).toBeVisible();
  const thumb = frame.locator('.edit-head app-equipment-image img');
  await page.getByRole('textbox', { name: 'Type' }).fill('crane');
  await expect(thumb).toHaveAttribute('src', /crane/);
  await page.getByRole('textbox', { name: 'Type' }).fill('excavator');
  await expect(thumb).toHaveAttribute('src', /excavator/);
  await expect(frame.locator('.edit-actions').getByTestId('save-equipment')).toBeVisible();
});
