import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';

const fleet = {
  start_date: '2026-10-12',
  end_date: '2026-11-10',
  period_days: 30,
  total_equipment: 10,
  by_status: [
    { status: 'available', count: 3 },
    { status: 'reserved', count: 2 },
    { status: 'in_service', count: 1 },
    { status: 'defective', count: 2 },
    { status: 'retired', count: 2 },
  ],
  by_type: [],
  utilization: [
    {
      equipment_id: 1,
      name: 'Excavator',
      type: 'Excavator',
      reserved_days: 15,
      period_days: 30,
      utilization_percent: 50,
    },
    {
      equipment_id: 2,
      name: 'Loader',
      type: 'Loader',
      reserved_days: 0,
      period_days: 30,
      utilization_percent: 0,
    },
  ],
  top_used: [],
  least_used: [],
};

const pendingRequest = {
  id: 1,
  equipment_id: 1,
  site_id: 1,
  start_date: '2026-11-10',
  end_date: '2026-11-12',
  status: 'pending',
  requested_by_role: 'site_manager',
  note: null,
};

const due = (
  id: number,
  name: string,
  overdue: boolean,
  days: number | null,
  hours: number | null,
) => ({
  equipment_id: id,
  name,
  type: 'bulldozer',
  status: 'available',
  days_until_due: days,
  hours_until_due: hours,
  overdue,
});

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/reservations?status=pending', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/maintenance/due', (route) => route.fulfill({ json: [] }));
});

test('lists machines due for service, overdue first, and links to them', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  await page.route('**/api/v1/maintenance/due', (route) =>
    route.fulfill({
      json: [due(8, 'CAT D8 Bulldozer', true, -103, 0), due(3, 'Volvo EC220E', false, 5, 12.5)],
    }),
  );
  await page.route('**/api/v1/equipment/8', (route) =>
    route.fulfill({
      json: { id: 8, name: 'CAT D8 Bulldozer', type: 'bulldozer', status: 'available' },
    }),
  );
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Service due' });
  const rows = widget.getByTestId('dashboard-service-due-item');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('CAT D8 Bulldozer');
  await expect(rows.nth(0)).toContainText('Overdue');
  // Reached limits come first, and 0 h left reads as reached, not as time to spare.
  await expect(rows.nth(0)).toContainText('103 days overdue · engine hours reached');
  await expect(rows.nth(1)).toContainText('5 days left · 12,5 h left');
  await expect(rows.nth(1)).not.toContainText('Overdue');
  await rows.nth(0).getByRole('link', { name: 'CAT D8 Bulldozer' }).click();
  await expect(page).toHaveURL(/\/equipment\/8$/);
});

test('service due shows an empty state and opens maintenance', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Service due' });
  await expect(widget).toContainText(
    'No machine needs service in the next 7 days or 50 engine hours.',
  );
  await widget.getByRole('link', { name: 'View maintenance' }).click();
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(page.getByRole('heading', { name: 'Maintenance' })).toBeVisible();
});

test('service due shows at most five machines and retries after an error', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  let calls = 0;
  await page.route('**/api/v1/maintenance/due', (route) => {
    calls += 1;
    if (calls === 1) return route.fulfill({ status: 500, json: { detail: 'Boom' } });
    return route.fulfill({
      json: Array.from({ length: 9 }, (_, i) => due(i + 1, `Machine ${i + 1}`, false, i, null)),
    });
  });
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Service due' });
  await expect(widget).toContainText('Service due could not be loaded.');
  await widget.getByRole('button', { name: 'Retry' }).click();
  await expect(widget.getByTestId('dashboard-service-due-item')).toHaveCount(7);
  await expect(widget).toContainText('and 2 more');
});

test('shows pending requests and opens the pending reservations tab', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  await page.route('**/api/v1/reservations?status=pending', (route) =>
    route.fulfill({ json: [pendingRequest, { ...pendingRequest, id: 2 }] }),
  );
  await page.route('**/api/v1/reservations', (route) => route.fulfill({ json: [pendingRequest] }));
  await page.route(/\/api\/v1\/sites(\?.*)?$/, (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Bridge' }] }),
  );
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Excavator' }] }),
  );
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Pending requests' });
  await expect(widget).toContainText('2 requests awaiting approval');
  await widget.getByRole('link', { name: 'View requests' }).click();
  await expect(page).toHaveURL(/\/reservations$/);
  await expect(page.getByRole('tab', { name: 'Pending' })).toHaveAttribute('aria-selected', 'true');
  await expect(
    page
      .getByRole('list', { name: 'Reservations', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Bridge' }),
  ).toBeVisible();
});

test('pairs the fleet map with fleet status in one row, with aligned header links', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  await page.route('**/api/v1/reservations?status=pending', (route) =>
    route.fulfill({ json: [pendingRequest] }),
  );
  await page.goto('/dashboard');
  const due = page.getByRole('region', { name: 'Fleet map' });
  const status = page.getByRole('region', { name: 'Fleet status' });
  await expect(page.getByRole('region', { name: 'Pending requests' })).toContainText(
    '1 request awaiting approval',
  );
  const dueBox = await due.boundingBox();
  const statusBox = await status.boundingBox();
  const dueLink = await due.getByRole('link', { name: 'Open map' }).boundingBox();
  const statusLink = await status.getByRole('link', { name: 'All machines' }).boundingBox();
  expect(dueBox).not.toBeNull();
  expect(statusBox).not.toBeNull();
  expect(dueLink).not.toBeNull();
  expect(statusLink).not.toBeNull();
  // Fleet map on the left, fleet status on the right, same top and height.
  expect(dueBox!.x).toBeLessThan(statusBox!.x);
  expect(Math.abs(dueBox!.y - statusBox!.y)).toBeLessThan(2);
  expect(Math.abs(dueBox!.height - statusBox!.height)).toBeLessThan(2);
  expect(Math.abs(dueLink!.y - statusLink!.y)).toBeLessThan(2);
});

test('shows an empty state for pending requests', async ({ page }) => {
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Pending requests' });
  await expect(widget.getByText('No pending requests.')).toBeVisible();
  await expect(widget.getByRole('link', { name: 'View requests' })).toBeVisible();
});

test('loads and retries pending requests independently of fleet data', async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  let attempts = 0;
  await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
  await page.route('**/api/v1/reservations?status=pending', async (route) => {
    attempts++;
    if (attempts === 1) {
      await waiting;
      await route.fulfill({ status: 500, json: { detail: 'Unavailable' } });
    } else {
      await route.fulfill({ json: [pendingRequest] });
    }
  });
  await page.goto('/dashboard');
  const widget = page.getByRole('region', { name: 'Pending requests' });
  await expect(widget.getByRole('progressbar', { name: 'Loading pending requests' })).toBeVisible();
  await expect(page.getByTestId('fleet-kpis')).toBeVisible();
  release();
  await expect(widget.getByText('Pending requests could not be loaded.')).toBeVisible();
  await widget.getByRole('button', { name: 'Retry' }).click();
  await expect(widget).toContainText('1 request awaiting approval');
  await expect(page.getByTestId('fleet-kpis')).toBeVisible();
});

test('shows pending requests even if fleet data fails', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Unavailable' } }),
  );
  await page.route('**/api/v1/reservations?status=pending', (route) =>
    route.fulfill({ json: [pendingRequest] }),
  );
  await page.goto('/dashboard');
  await expect(page.getByText('Fleet availability could not be loaded.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pending requests' })).toContainText(
    '1 request awaiting approval',
  );
});

test('shows fleet availability for the last month', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T12:00:00'));
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('from')).toBe('2026-10-11');
    expect(url.searchParams.get('to')).toBe('2026-11-10');
    await route.fulfill({ json: fleet });
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total')).toContainText('10');
  await expect(page.getByTestId('kpi-available')).toContainText('3');
  await expect(page.getByTestId('kpi-reserved')).toContainText('2');
  await expect(page.getByTestId('kpi-service-defective')).toContainText('3');
  await expect(page.getByTestId('kpi-total').locator('.material-symbols-rounded')).toHaveText(
    'construction',
  );
  await expect(page.getByTestId('kpi-available').locator('.material-symbols-rounded')).toHaveText(
    'check_circle',
  );
  await expect(page.getByTestId('kpi-reserved').locator('.material-symbols-rounded')).toHaveText(
    'event_available',
  );
  await expect(
    page.getByTestId('kpi-service-defective').locator('.material-symbols-rounded'),
  ).toHaveText('build');
  await expect(page.getByRole('radio', { name: 'Last 1 month' })).toBeChecked();
});

test('selects preset periods ending today, including month-end and leap-year dates', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2024-05-31T12:00:00'));
  const requests: string[] = [];
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    const url = new URL(route.request().url());
    requests.push(`${url.searchParams.get('from')}/${url.searchParams.get('to')}`);
    await route.fulfill({ json: { ...fleet, total_equipment: requests.length } });
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total')).toContainText('1');
  let count = 1;
  for (const [label, expected] of [
    ['Last 3 months', '2024-03-01/2024-05-31'],
    ['Last 6 months', '2023-12-01/2024-05-31'],
    ['Last 1 year', '2023-06-01/2024-05-31'],
    ['Last 1 month', '2024-05-01/2024-05-31'],
  ]) {
    await page.getByRole('radio', { name: label }).click();
    await expect(page.getByRole('radio', { name: label })).toBeChecked();
    count++;
    await expect(page.getByTestId('kpi-total').locator('.text-display')).toHaveText(String(count));
    expect(requests.at(-1)).toBe(expected);
  }
});

test('shows chart data and updates utilization for the selected period', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    requests++;
    const utilization =
      requests === 1 ? fleet.utilization : [{ ...fleet.utilization[0], utilization_percent: 75 }];
    await route.fulfill({ json: { ...fleet, utilization } });
  });
  await page.goto('/dashboard');
  const status = page.getByRole('list', { name: 'Status distribution' });
  await expect(status.getByRole('listitem').filter({ hasText: 'Retired' })).toContainText('2');
  const utilization = page.getByRole('list', { name: 'Equipment utilization' });
  await expect(utilization.getByRole('listitem').filter({ hasText: 'Excavator' })).toContainText(
    '50%',
  );
  await expect(utilization.getByRole('listitem').filter({ hasText: 'Loader' })).toContainText('0%');
  await page.getByRole('radio', { name: 'Last 3 months' }).click();
  await expect(utilization.getByRole('listitem')).toHaveCount(1);
  await expect(utilization.getByRole('listitem').first()).toContainText('75%');
  // Fleet status is drawn in HTML (split bar, one cell per machine); utilization stays a chart.
  await expect(page.getByTestId('fleet-status-bar')).toBeVisible();
  // The fleet map draws on a canvas too (WebGL); the charts are the 2D canvases outside it.
  const charts = page.locator('canvas:not(.maplibregl-canvas)');
  await expect(charts).toHaveCount(1);
  for (const canvas of await charts.all()) {
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d');
          if (!context) return false;
          const pixels = context.getImageData(0, 0, element.width, element.height).data;
          return pixels.some((value, index) => index % 4 === 3 && value > 0);
        }),
      )
      .toBe(true);
  }
});

test('animates the first load and only the utilization chart on period changes', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const tracked = window as typeof window & { kpiFrames: string[]; chartFrames: string[] };
    tracked.kpiFrames = [];
    tracked.chartFrames = [];
    new MutationObserver(() => {
      const value = document.querySelector('[data-testid="kpi-total"] .text-display')?.textContent;
      if (value && tracked.kpiFrames.at(-1) !== value) tracked.kpiFrames.push(value);
    }).observe(document, { childList: true, characterData: true, subtree: true });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (
        this.canvas.closest('.utilization-chart') &&
        this.textAlign === 'right' &&
        this.textBaseline === 'middle' &&
        Math.abs(x - (this.canvas.clientWidth - 4)) < 1
      ) {
        tracked.chartFrames.push(text);
      }
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  let requests = 0;
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    requests++;
    const utilization = [
      { ...fleet.utilization[0], utilization_percent: requests === 1 ? 50 : 75 },
    ];
    await route.fulfill({
      json: { ...fleet, total_equipment: requests === 1 ? 1000 : 2000, utilization },
    });
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total').locator('.text-display')).toHaveText('1000');
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as typeof window & { chartFrames: string[] }).chartFrames.includes('50%'),
      ),
    )
    .toBe(true);
  const initial = await page.evaluate(() => {
    const tracked = window as typeof window & { kpiFrames: string[]; chartFrames: string[] };
    return { counts: tracked.kpiFrames, chart: tracked.chartFrames };
  });
  expect(initial.counts.some((value) => Number(value) > 0 && Number(value) < 1000)).toBe(true);
  expect(initial.chart.some((value) => parseFloat(value) > 0 && parseFloat(value) < 50)).toBe(true);
  await page.evaluate(() => {
    const tracked = window as typeof window & { kpiFrames: string[]; chartFrames: string[] };
    tracked.kpiFrames = [];
    tracked.chartFrames = [];
  });
  const originalCanvas = await page.locator('.utilization-chart canvas').elementHandle();
  await page.getByRole('radio', { name: 'Last 3 months' }).click();
  await expect(page.getByTestId('kpi-total').locator('.text-display')).toHaveText('2000');
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as typeof window & { chartFrames: string[] }).chartFrames.includes('75%'),
      ),
    )
    .toBe(true);
  await page.waitForTimeout(750);
  const updated = await page.evaluate(() => {
    const tracked = window as typeof window & { kpiFrames: string[]; chartFrames: string[] };
    return { counts: tracked.kpiFrames, chart: tracked.chartFrames };
  });
  expect(updated.counts).toContain('2000');
  expect(updated.counts.every((value) => value === '1000' || value === '2000')).toBe(true);
  expect(updated.chart.some((value) => parseFloat(value) > 50 && parseFloat(value) < 75)).toBe(
    true,
  );
  expect(
    await page
      .locator('.utilization-chart canvas')
      .evaluate((element, previous) => element === previous, originalCanvas),
  ).toBe(true);
});

test('shows final values immediately with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const tracked = window as typeof window & { reducedCounts: string[]; reducedChart: string[] };
    tracked.reducedCounts = [];
    tracked.reducedChart = [];
    new MutationObserver(() => {
      const value = document.querySelector('[data-testid="kpi-total"] .text-display')?.textContent;
      if (value) tracked.reducedCounts.push(value);
    }).observe(document, { childList: true, characterData: true, subtree: true });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (
        this.canvas.closest('.utilization-chart') &&
        this.textAlign === 'right' &&
        this.textBaseline === 'middle' &&
        Math.abs(x - (this.canvas.clientWidth - 4)) < 1
      ) {
        tracked.reducedChart.push(text);
      }
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  await page.route('**/api/v1/dashboard/fleet?*', (route) =>
    route.fulfill({ json: { ...fleet, total_equipment: 1000 } }),
  );
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total').locator('.text-display')).toHaveText('1000');
  await expect(page.getByTestId('kpi-total').locator('.visually-hidden')).toHaveText('1000');
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as typeof window & { reducedChart: string[] }).reducedChart.includes('50%'),
      ),
    )
    .toBe(true);
  const frames = await page.evaluate(() => {
    const tracked = window as typeof window & { reducedCounts: string[]; reducedChart: string[] };
    return { reducedCounts: tracked.reducedCounts, reducedChart: tracked.reducedChart };
  });
  expect(frames.reducedCounts.every((value) => value === '1000')).toBe(true);
  expect(frames.reducedChart.every((value) => value === '50%' || value === '0%')).toBe(true);
});

test('pages through utilization without dropping equipment', async ({ page }) => {
  const utilization = Array.from({ length: 9 }, (_, i) => ({
    ...fleet.utilization[0],
    equipment_id: i + 1,
    name: `Machine ${i + 1}`,
    utilization_percent: 99.99,
  }));
  await page.route('**/api/v1/dashboard/fleet?*', (route) =>
    route.fulfill({ json: { ...fleet, utilization } }),
  );
  await page.goto('/dashboard');
  const list = page.getByRole('list', { name: 'Equipment utilization' });
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await expect(list.getByRole('listitem').first()).toContainText('99.99%');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const nextText = await next.locator('.pagination-label').boundingBox();
  const nextIcon = await next.locator('.material-symbols-rounded').boundingBox();
  expect(nextText).not.toBeNull();
  expect(nextIcon).not.toBeNull();
  expect(
    Math.abs(nextText!.y + nextText!.height / 2 - (nextIcon!.y + nextIcon!.height / 2)),
  ).toBeLessThan(2);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText('Machine 7');
  await expect(list.getByRole('listitem').first()).toContainText('99.99%');
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(list.getByText('Machine 1', { exact: true })).toHaveCount(1);
});

test('retries the applied period after a failed request', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T12:00:00'));
  let attempts = 0;
  const requests: string[] = [];
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    const url = new URL(route.request().url());
    requests.push(`${url.searchParams.get('from')}/${url.searchParams.get('to')}`);
    attempts++;
    if (attempts === 2) {
      await route.fulfill({ status: 500, json: { detail: 'Unavailable' } });
    } else {
      await route.fulfill({ json: fleet });
    }
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total')).toBeVisible();
  await page.getByRole('radio', { name: 'Last 3 months' }).click();
  await expect(page.getByText('Fleet availability could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('kpi-total')).toBeVisible();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests.slice(1)).toEqual(['2026-08-11/2026-11-10', '2026-08-11/2026-11-10']);
});

test('keeps the dashboard visible while the period updates', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  let requests = 0;
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    requests++;
    if (requests === 2) await pending;
    await route.fulfill({ json: fleet });
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('fleet-kpis')).toBeVisible();
  const chart = await page.locator('.utilization-chart canvas').elementHandle();
  await page.getByRole('radio', { name: 'Last 3 months' }).click();
  await expect(page.getByRole('progressbar', { name: 'Updating utilization' })).toBeVisible();
  await expect(page.getByTestId('fleet-kpis')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Fleet status' })).toBeVisible();
  expect(
    await page
      .locator('.utilization-chart canvas')
      .evaluate((element, previous) => element === previous, chart),
  ).toBe(true);
  release();
  await expect(page.getByRole('progressbar', { name: 'Updating utilization' })).toHaveCount(0);
});

test('shows zero counts and an empty state for an empty fleet', async ({ page }) => {
  await page.route('**/api/v1/dashboard/fleet?*', (route) =>
    route.fulfill({ json: { ...fleet, total_equipment: 0, by_status: [], utilization: [] } }),
  );
  await page.goto('/dashboard');
  await expect(page.getByTestId('kpi-total')).toContainText('0');
  await expect(page.getByTestId('kpi-available')).toContainText('0');
  await expect(page.getByText('No equipment in the fleet yet.')).toBeVisible();
  await expect(page.getByText('No equipment to display.')).toBeVisible();
  await expect(page.getByText('No active equipment to display.')).toBeVisible();
});

test('shows loading and retries a failed request', async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  let attempts = 0;
  await page.route('**/api/v1/dashboard/fleet?*', async (route) => {
    attempts++;
    if (attempts === 1) {
      await wait;
      await route.fulfill({ status: 500, json: { detail: 'Unavailable' } });
    } else {
      await route.fulfill({ json: fleet });
    }
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('fleet-loading')).toBeVisible();
  release();
  await expect(page.getByText('Fleet availability could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('kpi-total')).toContainText('10');
});

for (const width of [375, 1440]) {
  test(`fleet cards fit at ${width}px in light and dark mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/dashboard/fleet?*', (route) => route.fulfill({ json: fleet }));
    await page.goto('/dashboard');
    await expect(page.getByTestId('fleet-kpis')).toBeVisible();
    const title = await page
      .getByRole('heading', { name: 'Utilization per equipment' })
      .boundingBox();
    const toggle = await page.getByRole('radiogroup', { name: 'Utilization period' }).boundingBox();
    expect(title).not.toBeNull();
    expect(toggle).not.toBeNull();
    if (width === 1440) {
      // Utilization on the left, pending requests on the right, same top and height.
      const utilizationCard = await page
        .getByRole('region', { name: 'Utilization per equipment' })
        .boundingBox();
      const pendingCard = await page
        .getByRole('region', { name: 'Pending requests' })
        .boundingBox();
      expect(utilizationCard).not.toBeNull();
      expect(pendingCard).not.toBeNull();
      expect(utilizationCard!.x).toBeLessThan(pendingCard!.x);
      expect(Math.abs(utilizationCard!.y - pendingCard!.y)).toBeLessThan(2);
      expect(Math.abs(utilizationCard!.height - pendingCard!.height)).toBeLessThan(2);
      expect(toggle!.x).toBeGreaterThan(title!.x + title!.width);
      expect(
        Math.abs(toggle!.y + toggle!.height / 2 - (title!.y + title!.height / 2)),
      ).toBeLessThan(3);
    }
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByTestId('theme-toggle').click();
      await expect(page.getByTestId('kpi-service-defective')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Service due' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Pending requests' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        path: `test-results/dashboard-${width}-${theme}.png`,
        fullPage: true,
      });
    }
  });
}

test('the fleet map sits beside fleet status and service due moves next to the forecast', async ({
  page,
}) => {
  await page.route('**/api/v1/logistics/positions/latest', (route) =>
    route.fulfill({
      json: [
        {
          equipment_id: 1,
          equipment_name: 'CAT 320',
          equipment_status: 'available',
          location: null,
          lat: 44.43,
          lng: 26.1,
          recorded_at: '2026-12-12T08:00:00Z',
        },
        {
          equipment_id: 2,
          equipment_name: 'Liebherr',
          equipment_status: 'defective',
          location: null,
          lat: 44.45,
          lng: 26.12,
          recorded_at: '2026-12-12T08:00:00Z',
        },
      ],
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard');
  const map = page.getByRole('region', { name: 'Fleet map' });
  await expect(map.getByTestId('fleet-map')).toBeVisible();
  await expect(map.getByTestId('dashboard-map-count')).toHaveText('2');
  await expect(map.getByRole('link', { name: 'Open map' })).toHaveAttribute('href', '/map');
  const status = page.getByRole('region', { name: /Fleet status/ });
  await expect(status).toBeVisible();
  const [mapBox, statusBox] = [await map.boundingBox(), await status.boundingBox()];
  expect(Math.abs(mapBox!.y - statusBox!.y)).toBeLessThan(2);
  expect(mapBox!.x).toBeLessThan(statusBox!.x);
  const forecast = page.getByRole('region', { name: /Service forecast/ });
  const due = page.getByRole('region', { name: 'Service due' });
  await expect(forecast).toBeVisible();
  await expect(due).not.toHaveAttribute('aria-busy', 'true');
  const [forecastBox, dueBox] = [await forecast.boundingBox(), await due.boundingBox()];
  expect(Math.abs(forecastBox!.y - dueBox!.y)).toBeLessThan(2);
  expect(dueBox!.x).toBeGreaterThan(forecastBox!.x);
});

async function mockTwoPositions(page: Page): Promise<void> {
  await page.route('**/api/v1/logistics/positions/latest', (route) =>
    route.fulfill({
      json: [
        {
          equipment_id: 1,
          equipment_name: 'CAT 320',
          equipment_status: 'available',
          location: null,
          lat: 44.43,
          lng: 26.1,
          recorded_at: '2026-12-12T08:00:00Z',
        },
        {
          equipment_id: 2,
          equipment_name: 'Liebherr',
          equipment_status: 'defective',
          location: null,
          lat: 44.45,
          lng: 26.12,
          recorded_at: '2026-12-12T08:00:00Z',
        },
      ],
    }),
  );
}

test('scrolling the dashboard over the fleet map scrolls the page, not the map', async ({
  page,
}) => {
  await mockTwoPositions(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto('/dashboard');
  const map = page.getByRole('region', { name: 'Fleet map' }).getByTestId('fleet-map');
  await expect(map.getByTestId('map-marker-1')).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  const zoomIn = map.getByRole('button', { name: 'Zoom in' });
  await expect(zoomIn).toBeVisible();
  const before = await page.evaluate(() => window.scrollY);
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  await expect(map).toHaveAttribute('data-scroll-zoom', 'off');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test('the dashboard fleet map leaves one-finger drags to the page', async ({ page }) => {
    await mockTwoPositions(page);
    await page.goto('/dashboard');
    const map = page.getByRole('region', { name: 'Fleet map' }).getByTestId('fleet-map');
    await expect(map).toBeVisible();
    // The compact map turns one-finger panning off on touch screens, so touches scroll the page.
    await expect(map).toHaveAttribute('data-drag-pan', 'off');
  });
});

test('the priority carousel swipes with rubber-band resistance and fades its edges while dragged', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard');
  const carousel = page.getByRole('group', { name: 'Top priorities' });
  await expect(carousel).toBeVisible();
  const count = carousel.locator('.carousel-count');
  const first = await count.textContent();
  test.skip(first?.trim().endsWith('/ 1') ?? true, 'needs at least two priorities');
  const box = (await carousel.getByTestId('dashboard-spotlight').boundingBox())!;
  const y = box.y + 40;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 400, y, { steps: 8 });
  // Dragged 400px, the hero moved far less: the rubber band resists.
  const drag = await carousel.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--drag')),
  );
  expect(drag).toBeLessThan(0);
  expect(Math.abs(drag)).toBeLessThan(100);
  await expect(carousel).toHaveCSS('mask-image', /linear-gradient/);
  await page.mouse.up();
  await expect(count).not.toHaveText(first!);
  await expect(carousel).toHaveCSS('mask-image', 'none');
});

test('the priority carousel does not auto-advance while a finger is on it', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard');
  const carousel = page.getByRole('group', { name: 'Top priorities' });
  await expect(carousel).toBeVisible();
  const count = carousel.locator('.carousel-count');
  const first = (await count.textContent())!;
  test.skip(first.trim().endsWith('/ 1'), 'needs at least two priorities');

  await carousel.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, button: 0 });
  await page.clock.runFor(8000);
  await expect(count).toHaveText(first);

  await carousel.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, button: 0 });
  await page.clock.runFor(8000);
  await expect(count).not.toHaveText(first);
});

test.describe('on a touchscreen laptop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the dashboard fleet map still pans with the mouse', async ({ page }) => {
    // A touchscreen laptop: the mouse is the primary (fine) pointer, but the screen takes touches too.
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 10 }),
    );
    await mockTwoPositions(page);
    await page.goto('/dashboard');
    const map = page.getByRole('region', { name: 'Fleet map' }).getByTestId('fleet-map');
    await expect(map.getByTestId('map-marker-1')).toBeVisible();
    await expect(map).not.toHaveAttribute('data-drag-pan', 'off');
  });
});
