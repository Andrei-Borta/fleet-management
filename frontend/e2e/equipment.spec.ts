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

  const table = page.getByRole('table', { name: 'Equipment' });
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().getByText('Available')).toBeVisible();
  await expect(rows.first()).toContainText(/1\.250,00\s+RON/);

  await table.getByRole('columnheader', { name: 'Engine hours' }).click();
  await expect(rows.first()).toContainText('Tower crane');
  await table.getByRole('columnheader', { name: 'Engine hours' }).click();
  await expect(rows.first()).toContainText('Crawler excavator');

  await page.getByRole('combobox', { name: 'Type' }).click();
  await page.getByRole('option', { name: 'Excavator' }).click();
  await expect(rows).toHaveCount(2);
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
  const rows = page.getByRole('table', { name: 'Equipment' }).locator('tbody tr');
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
