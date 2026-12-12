import { expect, test } from './support/fixtures';
const sites = [
  {
    site_id: 1,
    site_name: 'Bridge',
    budget: 1000,
    hours_cost: 750,
    fuel_cost: 150,
    equipment_cost: 900,
    maintenance_cost: 350,
    spent: 1250,
    remaining: -250,
    percent_used: 125,
    over_budget: true,
  },
  {
    site_id: 2,
    site_name: 'Depot',
    budget: 0,
    hours_cost: 0,
    fuel_cost: 0,
    equipment_cost: 0,
    maintenance_cost: 0,
    spent: 0,
    remaining: 0,
    percent_used: 0,
    over_budget: false,
  },
];
test('shows budget comparison, filters, and drills into equipment and maintenance', async ({
  page,
}) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Site costs', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Spent', exact: true })).toBeVisible();
  await expect(page.getByText('Over budget ·')).toBeVisible();
  await expect(page.getByRole('cell', { name: '1.250,00 RON', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View costs for Bridge', exact: true }).click();
  const breakdown = page.getByTestId('cost-breakdown');
  await expect(breakdown.getByText('Total spent', { exact: true })).toBeVisible();
  await expect(breakdown.getByTestId('hours-cost')).toHaveText('750,00 RON');
  await expect(breakdown.getByTestId('fuel-cost')).toHaveText('150,00 RON');
  await expect(breakdown.getByTestId('total-cost')).toHaveText('1.250,00 RON');
  await expect(breakdown.getByText('350,00 RON', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Site', exact: true }).click();
  await page.getByRole('option', { name: 'Depot', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Bridge', exact: true })).toHaveCount(0);
  await expect(page.getByText('(no budget allocated)')).toBeVisible();
  await expect(breakdown).toHaveCount(0);
});
test('empty and failed reports have useful states and retry', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Unavailable' } }),
  );
  await page.goto('/dashboard/costs');
  await expect(page.getByText('Site costs could not be loaded.')).toBeVisible();
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites: [] } }));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText('No site costs to display.')).toBeVisible();
});

test('paginates site costs', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) =>
    route.fulfill({
      json: {
        sites: Array.from({ length: 21 }, (_, i) => ({
          ...sites[0],
          site_id: i + 1,
          site_name: `Site ${i + 1}`,
        })),
      },
    }),
  );
  await page.goto('/dashboard/costs');
  await expect(page.getByRole('row')).toHaveCount(21);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'View costs for Site 21', exact: true }),
  ).toBeVisible();
});

test('dashboard cost card links to the selected site breakdown', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
  await expect(widget.getByText(/^1\.250,00 RON of /)).toBeVisible();
  await expect(widget.getByText('Over budget', { exact: false })).toBeVisible();
  await widget.getByRole('link', { name: 'Cost breakdown for Bridge', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/costs\?site_id=1$/);
  await expect(page.getByTestId('site-filter')).toContainText('Bridge');
  await expect(page.getByTestId('cost-breakdown').getByTestId('fuel-cost')).toHaveText(
    '150,00 RON',
  );
  await expect(page.getByRole('cell', { name: 'Depot', exact: true })).toHaveCount(0);
});

test('cost card retries independently and handles an empty report', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Fleet unavailable' } }),
  );
  let requests = 0;
  await page.route('**/api/v1/dashboard/costs', (route) => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 500, json: { detail: 'Costs unavailable' } })
      : route.fulfill({ json: { sites: [] } });
  });
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
  await expect(widget.getByText('Operating costs could not be loaded.')).toBeVisible();
  await widget.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(widget.getByText('No site costs to display.')).toBeVisible();
  await expect(
    page.getByText('Fleet availability could not be loaded.', { exact: true }),
  ).toBeVisible();
});

test('cost card paginates without dropping sites', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) =>
    route.fulfill({
      json: {
        sites: Array.from({ length: 21 }, (_, i) => ({
          ...sites[0],
          site_id: i + 1,
          site_name: `Site ${i + 1}`,
        })),
      },
    }),
  );
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
  const list = widget.getByRole('list', { name: 'Budget used by site' });
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await expect(widget.getByText('1 / 4', { exact: true })).toBeVisible();
  for (let page = 1; page < 4; page++) {
    await widget.getByRole('button', { name: 'Next page', exact: true }).click();
  }
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(widget.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
  await expect(
    widget.getByRole('link', { name: 'Cost breakdown for Site 21', exact: true }),
  ).toBeVisible();
});

test('zero cost breakdown and invalid site parameter remain usable', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard/costs?site_id=invalid');
  await expect(page.getByRole('row')).toHaveCount(3);
  await page.getByRole('button', { name: 'View costs for Depot', exact: true }).click();
  const breakdown = page.getByTestId('cost-breakdown');
  for (const id of ['hours-cost', 'fuel-cost', 'maintenance-cost', 'total-cost']) {
    await expect(breakdown.getByTestId(id)).toHaveText('0,00 RON');
  }
});

test('over-budget rows and the cost card follow the card recipe', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
  await expect(widget.getByText('Over budget', { exact: false })).toBeVisible();
  // STYLE_GUIDE §6 Cards: no description line under the card title.
  await expect(widget.getByText('Hours, fuel and service against budget')).toHaveCount(0);

  await page.goto('/dashboard/costs');
  const overRow = page.getByRole('row').filter({ hasText: 'Over budget' });
  await expect(overRow).toBeVisible();
  // No bar down one side of the row: over budget shows as a tint and an icon.
  const stripe = await overRow
    .getByRole('cell')
    .first()
    .evaluate((cell) => parseFloat(getComputedStyle(cell).borderLeftWidth));
  expect(stripe).toBeLessThanOrEqual(1);
  await expect(overRow.getByTestId('over-budget-icon')).toBeVisible();
});
