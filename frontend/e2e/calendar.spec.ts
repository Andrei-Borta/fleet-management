import { expect, test } from './support/fixtures';
const events = [
  {
    type: 'reservation',
    id: 1,
    equipment: { id: 1, name: 'Excavator', type: 'Excavator' },
    site: { id: 1, name: 'Bridge' },
    start: '2026-11-09',
    end: '2026-11-11',
    status: 'approved',
  },
  {
    type: 'maintenance',
    id: 2,
    equipment: { id: 2, name: 'Crane', type: 'Crane' },
    site: null,
    start: '2026-11-08',
    end: null,
    status: 'in_progress',
  },
];
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-10T12:00:00Z') });
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [
        { id: 1, name: 'Excavator', type: 'Excavator' },
        { id: 2, name: 'Crane', type: 'Crane' },
      ],
    }),
  );
  await page.route('**/api/v1/sites', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Bridge' }] }),
  );
  await page.route('**/reservations/calendar?**', (route) => {
    const url = new URL(route.request().url());
    const data = events.filter(
      (e) =>
        e.start <= url.searchParams.get('to')! &&
        (!e.end || e.end >= url.searchParams.get('from')!) &&
        (!url.searchParams.has('site_id') ||
          e.site?.id === Number(url.searchParams.get('site_id'))),
    );
    return route.fulfill({ json: data });
  });
});

test('week shows bookings, ongoing maintenance and independent event details', async ({ page }) => {
  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: '09 Nov 2026 – 15 Nov 2026' })).toBeVisible();
  await page
    .getByRole('button', { name: 'reservation 1 for Excavator on 2026-11-09', exact: true })
    .click();
  await expect(page.getByRole('dialog').getByText('Bridge', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').locator('app-edit-frame')).toBeVisible();
  await expect(page.getByRole('dialog').locator('app-equipment-image')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page
    .getByRole('button', { name: 'maintenance 2 for Crane on 2026-11-10', exact: true })
    .click();
  await expect(page.getByRole('dialog').getByText('Ongoing — no end date')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('In progress', { exact: true })).toBeVisible();
});

test('month navigation and filters request the correct period', async ({ page }) => {
  await page.goto('/calendar');
  await page.getByRole('combobox', { name: 'View', exact: true }).click();
  await page.getByRole('option', { name: 'Month', exact: true }).click();
  await expect(page.getByRole('heading', { name: '01 Nov 2026 – 30 Nov 2026' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Equipment type', exact: true }).click();
  await page.getByRole('option', { name: 'Excavator', exact: true }).click();
  await expect(page.getByRole('button', { name: /maintenance 2/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Site', exact: true }).click();
  await page.getByRole('option', { name: 'Bridge', exact: true }).click();
  await expect(
    page.getByText('Maintenance belongs to equipment and is excluded when filtering by site.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next period', exact: true }).click();
  await expect(page.getByRole('heading', { name: '01 Dec 2026 – 31 Dec 2026' })).toBeVisible();
  await expect(
    page.getByText('No bookings or maintenance match this period and filters.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: '01 Nov 2026 – 30 Nov 2026' })).toBeVisible();
});

test('failed calendar can retry', async ({ page }) => {
  await page.route('**/reservations/calendar?**', (route) =>
    route.fulfill({ status: 500, json: { detail: 'Unavailable' } }),
  );
  await page.goto('/calendar');
  await expect(page.getByText('Calendar could not be loaded.')).toBeVisible();
  await page.route('**/reservations/calendar?**', (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(
    page.getByText('No bookings or maintenance match this period and filters.'),
  ).toBeVisible();
});

test('paginates more than twenty machines and resets on type filter', async ({ page }) => {
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: Array.from({ length: 21 }, (_, i) => ({
        id: i + 1,
        name: `Machine ${i + 1}`,
        type: 'Excavator',
      })),
    }),
  );
  await page.goto('/calendar');
  await expect(page.getByRole('row')).toHaveCount(21);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(
    page.getByRole('rowheader', { name: 'Machine 21 Excavator', exact: true }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Equipment type', exact: true }).click();
  await page.getByRole('option', { name: 'Excavator', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(21);
});

test('event details support keyboard access and return focus', async ({ page }) => {
  await page.goto('/calendar');
  const event = page.getByRole('button', {
    name: 'reservation 1 for Excavator on 2026-11-09',
    exact: true,
  });
  await event.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  // Focus returning to the event may open its tooltip, so check the dialog itself is gone.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(event).toBeFocused();
});

test('approved transfers are labelled as transfers', async ({ page }) => {
  const transfer = {
    type: 'transfer',
    equipment: { id: 1, name: 'Excavator', type: 'Excavator' },
    start: '2026-11-12',
    end: '2026-11-12',
    status: 'approved',
  };
  await page.route('**/reservations/calendar?**', (route) =>
    route.fulfill({
      json: [
        { ...transfer, id: 7, site: { id: 1, name: 'Bridge' } },
        { ...transfer, id: 8, equipment: { id: 2, name: 'Crane', type: 'Crane' }, site: null },
      ],
    }),
  );
  await page.goto('/calendar');

  const toSite = page.getByRole('button', { name: 'transfer 7 for Excavator on 2026-11-12' });
  await expect(toSite).toContainText('Transfer');
  await toSite.click();
  const dialog = page.getByRole('dialog');
  // The title names the event and the machine, never an internal id.
  await expect(dialog.getByRole('heading', { name: 'Transfer · Excavator' })).toBeVisible();
  await expect(dialog).not.toContainText('#7');
  await expect(dialog.getByText('Bridge', { exact: true })).toBeVisible();
  // A one-day event shows one date, not identical start and end rows.
  await expect(dialog.getByText('Date', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Starts', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'transfer 8 for Crane on 2026-11-12' }).click();
  await expect(dialog.getByText('Between depots')).toBeVisible();
});

test('event details capitalise the type and the legend lists finished maintenance', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-10T12:00:00Z') });
  await page.route('**/reservations/calendar?**', (route) =>
    route.fulfill({
      json: [
        {
          id: 3,
          type: 'maintenance',
          equipment: { id: 2, name: 'Crane', type: 'mobile crane' },
          site: null,
          start: '2026-11-09',
          end: '2026-11-11',
          status: 'done',
        },
      ],
    }),
  );
  await page.goto('/calendar');
  await expect(page.getByTestId('calendar-legend')).toContainText('Maintenance done');
  await page.getByRole('button', { name: /maintenance 3 for Crane/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Mobile crane', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Starts', { exact: true })).toBeVisible();
});

test('a focused event bar passes under the machine column when the timeline scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/calendar');
  await page.getByRole('combobox', { name: 'View', exact: true }).click();
  await page.getByRole('option', { name: 'Month', exact: true }).click();
  await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0);
  const timeline = page.getByRole('region', { name: /Fleet timeline/ });
  const bar = timeline.locator('button.event').first();
  // Closing the event dialog leaves keyboard focus (and its ring) on the bar.
  await bar.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.locator('.cdk-overlay-pane')).toHaveCount(0);
  await expect(bar).toBeFocused();
  const hit = await timeline.evaluate((el) => {
    const event = el.querySelector<HTMLElement>('button.event:focus')!;
    const machine = event.closest('tr')!.querySelector('th.machine-head')!;
    // Scroll until the bar's start sits well inside the machine column.
    el.scrollLeft += event.getBoundingClientRect().left - machine.getBoundingClientRect().right + 120;
    const box = event.getBoundingClientRect();
    const target = document.elementFromPoint(box.left + 15, box.top + box.height / 2);
    return target?.closest('.machine-head') ? 'machine' : (target?.className.toString() ?? 'none');
  });
  expect(hit).toBe('machine');
});

test('the Machine header cell stays above the day headers when the timeline scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/calendar');
  await page.getByRole('combobox', { name: 'View', exact: true }).click();
  await page.getByRole('option', { name: 'Month', exact: true }).click();
  await expect(page.locator('.cdk-overlay-backdrop')).toHaveCount(0);
  const timeline = page.getByRole('region', { name: /Fleet timeline/ });
  const hit = await timeline.evaluate((el) => {
    el.scrollLeft = 400;
    const corner = el.querySelector('th.mat-mdc-header-cell.machine-head')!.getBoundingClientRect();
    const target = document.elementFromPoint(corner.right - 10, corner.top + corner.height / 2);
    return target?.closest('.machine-head') ? 'machine' : (target?.textContent?.trim() ?? 'none');
  });
  expect(hit).toBe('machine');
});

test('the period and filter controls stay usable above the loading overlay on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/reservations/calendar?**', async (route) => {
    await waiting;
    await route.fulfill({ json: [] });
  });
  try {
    await page.goto('/calendar');
    await expect(page.getByTestId('page-loading')).toBeVisible();
    const controls = page.locator('.cal-bar').locator('button, mat-select');
    expect(await controls.count()).toBeGreaterThan(3);
    // The overlay must not sit on top of any control: each control is what a tap at its centre hits.
    const covered = await controls.evaluateAll((elements) =>
      elements
        .filter((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return !hit || !(element.contains(hit) || hit.contains(element) || element.closest('mat-form-field')?.contains(hit));
        })
        .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim()),
    );
    expect(covered).toEqual([]);
  } finally {
    release();
  }
});

test('the period and filters sit in the list toolbar above the timeline', async ({ page }) => {
  await page.goto('/calendar');
  const toolbar = page.locator('app-list-toolbar');
  await expect(toolbar.getByRole('combobox', { name: 'View', exact: true })).toBeVisible();
  await expect(toolbar.getByRole('combobox', { name: 'Equipment type', exact: true })).toBeVisible();
  await expect(toolbar.getByRole('combobox', { name: 'Site', exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Next period' })).toBeVisible();
  await expect(page.locator('.timeline app-equipment-image').first()).toBeVisible();
});
