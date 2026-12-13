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
  {
    site_id: 3,
    site_name: 'Ring',
    budget: 1000,
    hours_cost: 600,
    fuel_cost: 300,
    equipment_cost: 900,
    maintenance_cost: 0,
    spent: 900,
    remaining: 100,
    percent_used: 90,
    over_budget: false,
  },
];
const rows = (page: import('@playwright/test').Page) => page.getByTestId('site-cost-row');

test('shows totals, bars worst first and the breakdown under a row', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Site costs', exact: true }).click();
  const totals = page.getByTestId('cost-totals');
  await expect(totals.getByTestId('total-spent')).toContainText('2.150,00 RON');
  await expect(totals.getByTestId('sites-over')).toContainText('1');
  await expect(totals.getByTestId('sites-near')).toContainText('1');
  const list = page.getByRole('list', { name: 'Budget used by site' });
  await expect(list.getByTestId('site-cost-row')).toHaveCount(3);
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge', 'Ring', 'Depot']);
  const bridge = rows(page).filter({ hasText: 'Bridge' });
  await expect(bridge.getByTestId('over-budget-icon')).toBeVisible();
  const toggle = bridge.getByRole('button', { name: /^View costs for Bridge / });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const breakdown = bridge.getByTestId('cost-breakdown');
  await expect(breakdown.getByTestId('hours-cost')).toHaveText('750,00 RON');
  await expect(breakdown.getByTestId('fuel-cost')).toHaveText('150,00 RON');
  await expect(breakdown.getByTestId('maintenance-cost')).toHaveText('350,00 RON');
  await expect(breakdown.getByTestId('total-cost')).toHaveText('1.250,00 RON');
  await toggle.click();
  await expect(page.getByTestId('cost-breakdown')).toHaveCount(0);
});

test('status filter and search narrow the list', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard/costs');
  const status = page.getByRole('radiogroup', { name: 'Budget status' });
  await status.getByRole('radio', { name: /Over budget 1/ }).click();
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge']);
  await status.getByRole('radio', { name: /On track 1/ }).click();
  await expect(rows(page).locator('.site-name')).toHaveText(['Depot']);
  await expect(rows(page).getByText('No budget allocated')).toBeVisible();
  await expect(rows(page).getByTestId('budget-bar')).toHaveCount(0);
  await status.getByRole('radio', { name: /Above 80% 1/ }).click();
  await expect(rows(page).locator('.site-name')).toHaveText(['Ring']);
  await status.getByRole('radio', { name: /All 3/ }).click();
  await page.getByTestId('list-search').fill('ring');
  await expect(rows(page).locator('.site-name')).toHaveText(['Ring']);
});

test('bars are sized against the budget with a 100% marker', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard/costs');
  const measure = (name: string) =>
    rows(page)
      .filter({ hasText: name })
      .getByTestId('budget-bar')
      .evaluate((bar) => {
        const track = bar.getBoundingClientRect();
        const width = (sel: string) =>
          [...bar.querySelectorAll<HTMLElement>(sel)].reduce(
            (sum, el) => sum + el.getBoundingClientRect().width,
            0,
          );
        const marker = bar.querySelector('.marker')!.getBoundingClientRect();
        return {
          track: track.width,
          used: width('.seg'),
          marker: marker.left - track.left,
          overflow: bar.scrollWidth > bar.clientWidth,
        };
      });
  await expect(rows(page).first().getByTestId('budget-bar')).toBeVisible();
  // Wait for the grow-in to finish before measuring.
  await expect
    .poll(async () => {
      const ring = await measure('Ring');
      return Math.abs(ring.used - ring.track * 0.72) <= 1;
    })
    .toBe(true);
  const ring = await measure('Ring');
  expect(Math.abs(ring.marker - ring.track * 0.8)).toBeLessThanOrEqual(2);
  const bridge = await measure('Bridge');
  expect(bridge.used).toBeLessThanOrEqual(bridge.track + 1);
  expect(bridge.overflow).toBe(false);
  await expect(rows(page).filter({ hasText: 'Bridge' })).toHaveClass(/\bover\b/);
  await expect(rows(page).filter({ hasText: 'Bridge' }).locator('.seg.hours')).toHaveAttribute(
    'title',
    'Hours 750,00 RON',
  );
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
  await expect(rows(page)).toHaveCount(20);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^View costs for Site 21 / })).toBeVisible();
});

test('dashboard cost card links to the selected site breakdown', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
  await expect(widget.getByText(/^1\.250,00 RON of /)).toBeVisible();
  await expect(widget.getByText('Over budget', { exact: false })).toBeVisible();
  await widget.getByRole('link', { name: 'Cost breakdown for Bridge', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/costs\?site_id=1$/);
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge']);
  await expect(page.getByTestId('cost-breakdown').getByTestId('fuel-cost')).toHaveText(
    '150,00 RON',
  );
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
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByTestId('cost-breakdown')).toHaveCount(0);
  await page.getByRole('button', { name: /^View costs for Depot / }).click();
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
  const overRow = rows(page).filter({ hasText: 'Bridge' });
  await expect(overRow).toBeVisible();
  // No bar down one side of the row: over budget shows as a tint, an icon and the bar past the marker.
  const stripe = await overRow.evaluate((row) => parseFloat(getComputedStyle(row).borderLeftWidth));
  expect(stripe).toBeLessThanOrEqual(1);
  await expect(overRow.getByTestId('over-budget-icon')).toBeVisible();
});

test('overspending is hatched past the budget marker', async ({ page }) => {
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard/costs');
  // Bridge spends 125% of its budget: the hatching runs from the marker (80%) to the track end.
  const bar = rows(page).filter({ hasText: 'Bridge' }).getByTestId('budget-bar');
  await expect(bar.getByTestId('overrun')).toBeVisible();
  const geometry = await bar.evaluate((el) => {
    const track = el.getBoundingClientRect();
    const over = el.querySelector('[data-testid="overrun"]')!.getBoundingClientRect();
    return {
      start: (over.left - track.left) / track.width,
      end: (over.right - track.left) / track.width,
    };
  });
  expect(geometry.start).toBeCloseTo(0.8, 1);
  expect(geometry.end).toBeCloseTo(1, 1);
  await expect(rows(page).filter({ hasText: 'Ring' }).getByTestId('overrun')).toHaveCount(0);
});

test('the page fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.route('**/api/v1/dashboard/costs', (route) => route.fulfill({ json: { sites } }));
  await page.goto('/dashboard/costs');
  await expect(rows(page)).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  // Every status option is still reachable.
  const status = page.getByRole('radiogroup', { name: 'Budget status' });
  await status.getByRole('radio', { name: /On track/ }).click();
  await expect(rows(page).locator('.site-name')).toHaveText(['Depot']);
});

test('rows read out their amounts and status, and over budget follows the backend', async ({
  page,
}) => {
  const extra = [
    // A few lei over a big budget rounds to 100% but is still over budget.
    {
      ...sites[2],
      site_id: 4,
      site_name: 'Highway',
      budget: 2_000_000,
      spent: 2_000_050,
      hours_cost: 2_000_050,
      fuel_cost: 0,
      remaining: -50,
      percent_used: 100,
      over_budget: true,
    },
    // Spending with no budget counts as over budget, like the dashboard card says.
    {
      ...sites[1],
      site_id: 5,
      site_name: 'Yard',
      spent: 300,
      hours_cost: 300,
      percent_used: 100,
      over_budget: true,
    },
  ];
  await page.route('**/api/v1/dashboard/costs', (route) =>
    route.fulfill({ json: { sites: [...sites, ...extra] } }),
  );
  await page.goto('/dashboard/costs');
  await expect(
    page.getByRole('button', { name: /Bridge.*1\.250,00 RON.*Over budget.*125%/ }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Ring.*Close to the limit.*90%/ })).toBeVisible();
  await expect(page.getByTestId('sites-over')).toContainText('3');
  await page
    .getByRole('radiogroup', { name: 'Budget status' })
    .getByRole('radio', { name: /Over budget 3/ })
    .click();
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge', 'Highway', 'Yard']);
  const toggle = page.getByRole('button', { name: /^View costs for Bridge/ });
  await expect(toggle).not.toHaveAttribute('aria-controls');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-controls', 'breakdown-1');
  const controls = await toggle.getAttribute('aria-controls');
  await expect(page.locator(`#${controls}`)).toBeVisible();
});

test('a site link shows only that site, even when others share its name', async ({ page }) => {
  const twin = { ...sites[0], site_id: 9, site_name: 'Bridge North' };
  await page.route('**/api/v1/dashboard/costs', (route) =>
    route.fulfill({ json: { sites: [...sites, twin] } }),
  );
  await page.goto('/dashboard/costs?site_id=1');
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge']);
  // Editing the search goes back to ordinary filtering.
  await page.getByTestId('list-search').fill('Bridge ');
  await page.getByTestId('list-search').fill('Bridge');
  await expect(rows(page).locator('.site-name')).toHaveText(['Bridge', 'Bridge North']);
});
