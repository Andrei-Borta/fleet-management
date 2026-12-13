import { randomUUID } from 'node:crypto';
import { type Page } from '@playwright/test';
import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';

import type { Equipment } from '../src/app/features/equipment/equipment.models';
import type { Reservation } from '../src/app/features/reservations/reservations.models';
import type { Site } from '../src/app/features/sites/sites.models';

async function mockSiteWithReservation(page: Page): Promise<void> {
  await page.route('**/api/v1/sites/987654', (route) =>
    route.fulfill({
      json: {
        id: 987654,
        name: 'Test site',
        address: 'Road',
        budget: 100,
        start_date: '2026-01-01',
        end_date: '2026-12-31',
      },
    }),
  );
  await page.route('**/api/v1/reservations?*', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          equipment_id: 42,
          site_id: 987654,
          start_date: '2026-01-02',
          end_date: '2026-01-03',
          status: 'approved',
          requested_by_role: 'site_manager',
          note: null,
        },
      ],
    }),
  );
}

test('validates dates and creates and edits a site using the API', async ({ page, request }) => {
  const name = `Test site ${randomUUID()}`;
  let id: number | undefined;
  try {
    await page.goto('/sites');
    await page.getByRole('link', { name: 'Add site' }).click();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.getByRole('textbox', { name: 'Address' }).fill('1 Example Street');
    await page.getByRole('spinbutton', { name: 'Budget (RON)' }).fill('1250');
    await page.getByLabel('Start date').fill('2026-11-15');
    await page.getByLabel('End date').fill('2026-11-14');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('End date must be on or after the start date.')).toBeVisible();

    await page.getByLabel('End date').fill('2026-12-01');
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/sites') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save' }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const site: Site = await response.json();
    id = site.id;
    await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText('No reservations for this site.')).toBeVisible();

    await page.getByRole('link', { name: 'Edit site' }).click();
    await expect(page.getByRole('textbox', { name: 'Address' })).toHaveValue('1 Example Street');
    await page.getByRole('spinbutton', { name: 'Budget (RON)' }).fill('1500');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/1\.500,00\s+RON/)).toBeVisible();

    await page.getByRole('link', { name: 'Back to sites' }).click();
    // The list pages at 20 and the shared database holds other tests' rows: find this site by name.
    await page.getByTestId('list-search').fill(name);
    const row = page
      .getByRole('list', { name: 'Sites' })
      .getByRole('listitem')
      .filter({ hasText: name });
    await expect(row.getByRole('link', { name })).toBeVisible();
    await expect(row).toContainText(/1\.500,00\s+RON/);
    await expect(row).toContainText('15 Nov – 01 Dec 2026');
  } finally {
    if (id !== undefined) await request.delete(`/api/v1/sites/${id}`);
  }
});

test('opens a site and shows its reserved equipment', async ({ page, request }) => {
  const response = await request.get('/api/v1/reservations');
  expect(response.ok()).toBeTruthy();
  const reservations: Reservation[] = await response.json();
  expect(reservations.length).toBeGreaterThan(0);
  const reservation = reservations[0];
  const equipmentResponse = await request.get('/api/v1/equipment');
  expect(equipmentResponse.ok()).toBeTruthy();
  const machines: Equipment[] = await equipmentResponse.json();
  const machine = machines.find((item) => item.id === reservation.equipment_id);
  expect(machine).toBeDefined();
  if (!machine) throw new Error('Reservation equipment was not returned by the API');
  await page.goto(`/sites/${reservation.site_id}`);
  const list = page.getByRole('list', { name: 'Site reservations' });
  await expect(list.getByText(machine.name, { exact: true }).first()).toBeVisible();
  await expect(
    list.locator(`app-status-badge[data-status="${reservation.status}"]`).first(),
  ).toBeVisible();
});

test('shows a fallback when a reservation has no matching equipment', async ({ page }) => {
  await mockSiteWithReservation(page);
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [] }));

  await page.goto('/sites/987654');
  await expect(
    page.getByRole('list', { name: 'Site reservations' }).getByText('Equipment #42'),
  ).toBeVisible();
});

test('retries loading reservations and equipment after an equipment request fails', async ({
  page,
}) => {
  await mockSiteWithReservation(page);
  let attempts = 0;
  await page.route('**/api/v1/equipment', (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { detail: 'Equipment unavailable' } })
      : route.fulfill({ json: [{ id: 42, name: 'Test excavator' }] });
  });

  await page.goto('/sites/987654');
  await expect(page.getByText('Reservations could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(
    page.getByRole('list', { name: 'Site reservations' }).getByText('Test excavator'),
  ).toBeVisible();
});

for (const width of [375, 1440]) {
  test(`site reservations fit at ${width}px in light and dark mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockSiteWithReservation(page);
    await page.route('**/api/v1/equipment', (route) =>
      route.fulfill({ json: [{ id: 42, name: 'Tadano ATF 60 Crane' }] }),
    );
    await page.goto('/sites/987654');
    await expect(
      page.getByRole('list', { name: 'Site reservations' }).getByText('Tadano ATF 60 Crane'),
    ).toBeVisible();
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByTestId('theme-toggle').click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({
        path: `test-results/site-detail-${width}-${theme}.png`,
        fullPage: true,
      });
    }
  });
}

function finishedSite(): Site {
  return {
    id: 987655,
    name: 'Finished site',
    address: 'Old Road 1',
    budget: 100,
    start_date: '2026-01-01',
    end_date: '2026-06-30',
    location_id: null,
    lat: null,
    lng: null,
    archived: false,
  };
}

test('archives a finished site, shows it with "Include archived" and restores it', async ({ page }) => {
  const site = finishedSite();
  const patches: Partial<Site>[] = [];
  await page.route('**/api/v1/sites/987655', (route) => {
    if (route.request().method() === 'PATCH') {
      const body: Partial<Site> = route.request().postDataJSON();
      patches.push(body);
      Object.assign(site, body);
    }
    return route.fulfill({ json: site });
  });
  await page.route('**/api/v1/reservations?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: site.archived ? [] : [site] }));
  await page.route('**/api/v1/sites?include_archived=true', (route) => route.fulfill({ json: [site] }));

  await page.goto('/sites/987655');
  const archive = page.getByRole('button', { name: 'Archive site' });
  await expect(archive).toHaveAccessibleDescription(/its history is kept/);
  await archive.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await holdToConfirm(archive);
  await expect(page.getByText('Site archived', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/sites$/);
  expect(patches).toEqual([{ archived: true }]);

  // Hidden by default.
  await expect(page.getByRole('link', { name: 'Finished site' })).toHaveCount(0);
  await expect(page.getByText('No active sites.', { exact: false })).toBeVisible();

  const shown = page.getByRole('radiogroup', { name: 'Sites shown' });
  await shown.getByRole('radio', { name: 'Include archived' }).click();
  await expect(page).toHaveURL(/\/sites\?archived=1$/);
  const row = page.getByRole('list', { name: 'Sites' }).getByRole('listitem').filter({ hasText: 'Finished site' });
  await expect(row.locator('app-status-badge[data-status="archived"]')).toHaveText('Archived');

  await row.getByRole('link', { name: 'Finished site' }).click();
  await expect(page.getByTestId('site-archived')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Archive site' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Reserve equipment' })).toHaveCount(0);

  // Back to the list keeps the archived sites shown.
  await page.getByRole('link', { name: 'Back to sites' }).click();
  await expect(page).toHaveURL(/\/sites\?archived=1$/);
  await expect(shown.getByRole('radio', { name: 'Include archived' })).toBeChecked();
  await expect(row).toBeVisible();

  // An archive can be undone, without a confirmation.
  await row.getByRole('link', { name: 'Finished site' }).click();
  await page.getByRole('button', { name: 'Restore site' }).click();
  await expect(page.getByText('Site restored', { exact: true })).toBeVisible();
  expect(patches).toEqual([{ archived: true }, { archived: false }]);
  await expect(page.getByTestId('site-archived')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archive site' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore site' })).toHaveCount(0);
});

test('archives and restores a site using the API', async ({ page, request }) => {
  const created = await request.post('/api/v1/sites', {
    data: { name: `Archive test ${randomUUID()}`, address: 'Old Road 2', budget: 500, start_date: '2026-01-01', end_date: '2026-06-30' },
  });
  expect(created.status()).toBe(201);
  const site: Site = await created.json();
  try {
    await page.goto(`/sites/${site.id}`);
    await holdToConfirm(page.getByRole('button', { name: 'Archive site' }));
    await expect(page).toHaveURL(/\/sites$/);
    await expect(page.getByRole('link', { name: site.name })).toHaveCount(0);

    // Earlier runs leave archived sites behind, so the row may be on a later page: check the list itself.
    const listed = page.waitForResponse((response) => response.url().endsWith('/api/v1/sites?include_archived=true'));
    await page.getByRole('radiogroup', { name: 'Sites shown' }).getByRole('radio', { name: 'Include archived' }).click();
    const all: Site[] = await (await listed).json();
    expect(all.find((item) => item.id === site.id)?.archived).toBe(true);

    await page.goto(`/sites/${site.id}`);
    await expect(page.getByTestId('site-archived')).toBeVisible();
    await page.getByRole('button', { name: 'Restore site' }).click();
    await expect(page.getByRole('button', { name: 'Archive site' })).toBeVisible();

    const active: Site[] = await (await request.get('/api/v1/sites')).json();
    expect(active.find((item) => item.id === site.id)?.archived).toBe(false);
  } finally {
    await request.delete(`/api/v1/sites/${site.id}`);
  }
});

test('explains why a site in use cannot be archived', async ({ page }) => {
  const site = finishedSite();
  await page.route('**/api/v1/sites/987655', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 409,
          json: { detail: 'Cannot archive a site where machines are located; move them first' },
        })
      : route.fulfill({ json: site }),
  );
  await page.route('**/api/v1/reservations?*', (route) => route.fulfill({ json: [] }));

  await page.goto('/sites/987655');
  await holdToConfirm(page.getByRole('button', { name: 'Archive site' }));
  await expect(
    page.getByText('Cannot archive a site where machines are located; move them first'),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/sites\/987655$/);
  await expect(page.getByRole('button', { name: 'Archive site' })).toBeEnabled();
});

test('site managers cannot archive sites', async ({ page }) => {
  await page.route('**/api/v1/sites/987655', (route) => route.fulfill({ json: finishedSite() }));
  await page.route('**/api/v1/reservations?*', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await loginAs(page, 'site_manager');
  await page.goto('/sites/987655');
  await expect(page.getByRole('heading', { name: 'Finished site' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Archive site' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Restore site' })).toHaveCount(0);
});

function listSite(id: number, overrides: Partial<Site> = {}): Site {
  const lng = 26.08 + id * 0.01;
  const lat = 44.43;
  return {
    id,
    name: `Site ${String(id).padStart(2, '0')}`,
    address: `Street ${id}`,
    budget: 10_000 * id,
    start_date: '2026-11-01',
    end_date: '2027-10-31',
    location_id: 100 + id,
    lat,
    lng,
    archived: false,
    boundary: [
      [lng - 0.001, lat - 0.0005],
      [lng + 0.001, lat - 0.0005],
      [lng + 0.001, lat + 0.0005],
      [lng - 0.001, lat + 0.0005],
      [lng - 0.001, lat - 0.0005],
    ],
    ...overrides,
  };
}

function position(equipmentId: number, site: Site, offline = false) {
  return {
    equipment_id: equipmentId,
    equipment_name: `Machine ${equipmentId}`,
    equipment_status: 'reserved',
    equipment_type: 'excavator',
    location: { id: site.location_id, name: site.name, kind: 'site' },
    location_id: site.location_id,
    is_offline: offline,
    lat: site.lat! + 0.0001 * equipmentId,
    lng: site.lng!,
    recorded_at: new Date().toISOString(),
  };
}

async function mockSites(page: Page, sites: Site[], positions: unknown[] = []): Promise<void> {
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: sites }));
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: positions }));
}

const siteCards = (page: Page) => page.getByRole('list', { name: 'Sites' }).getByRole('listitem');

test('each site card shows its area and machines as a map picture', async ({ page }) => {
  const first = listSite(1, { name: 'Dambovita Bridge', budget: 29_000 });
  const second = listSite(2, { name: 'North Ring Road', budget: 84_000 });
  await mockSites(page, [first, second], [position(1, first), position(2, first), position(3, first, true)]);
  await page.goto('/sites');
  const card = siteCards(page).filter({ hasText: 'Dambovita Bridge' });
  await expect(card.getByTestId('mini-map-image')).toHaveAttribute('src', /^data:image\/png/, { timeout: 15_000 });
  await expect(card.getByRole('img', { name: /3 machines/ })).toBeVisible();
  await expect(card).toContainText('Street 1');
  await expect(card).toContainText('3 machines on site');
  await expect(card).toContainText('01 Nov 2026 – 31 Oct 2027');
  await expect(card).toContainText(/29\.000,00\s+RON/);
  await expect(card.getByRole('link', { name: 'Dambovita Bridge' })).toHaveAttribute('href', '/sites/1');
  await expect(page.getByTestId('map-attribution')).toBeVisible();
});

test('twenty site cards all get a map picture', async ({ page }) => {
  const sites = Array.from({ length: 20 }, (_, index) => listSite(index + 1));
  await mockSites(page, sites);
  await page.goto('/sites');
  await expect(siteCards(page)).toHaveCount(20);
  const images = page.getByTestId('mini-map-image');
  await expect(images).toHaveCount(20, { timeout: 60_000 });
  for (const src of await images.evaluateAll((els) => els.map((el) => el.getAttribute('src') ?? ''))) {
    expect(src).toMatch(/^data:image\/png/);
  }
});

test('a site without coordinates shows a placeholder', async ({ page }) => {
  await mockSites(page, [listSite(1, { name: 'Unplaced site', lat: null, lng: null, boundary: null })]);
  await page.goto('/sites');
  const card = siteCards(page).first();
  await expect(card.getByTestId('mini-map-empty')).toBeVisible();
  await expect(card.getByTestId('mini-map-image')).toHaveCount(0);
});

test('falls back to an outline when the map style cannot load', async ({ page }) => {
  await page.unroute('**/tiles.openfreemap.org/**');
  await page.route('**/tiles.openfreemap.org/**', (route) => route.abort());
  await mockSites(page, [listSite(1)], [position(1, listSite(1))]);
  await page.goto('/sites');
  await expect(siteCards(page).first().getByTestId('mini-map-fallback')).toBeVisible({ timeout: 15_000 });
});

test('redraws the map pictures in dark mode', async ({ page }) => {
  await mockSites(page, [listSite(1)]);
  await page.goto('/sites');
  const image = page.getByTestId('mini-map-image').first();
  await expect(image).toHaveAttribute('src', /^data:image\/png/, { timeout: 15_000 });
  const light = await image.getAttribute('src');
  await page.getByTestId('theme-toggle').click();
  await expect(image).not.toHaveAttribute('src', light!, { timeout: 15_000 });
});

test('on a phone the "Start date" sort chip keeps room between its label and arrow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockSites(page, [listSite(1), listSite(2)]);
  await page.goto('/sites');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Start date' }).click();
  const chip = page.locator('.sort-field');
  await expect(chip.locator('.mat-mdc-select-value-text')).toHaveText('Start date');
  const text = (await chip.locator('.mat-mdc-select-value-text').boundingBox())!;
  const arrow = (await chip.locator('.mat-mdc-select-arrow').boundingBox())!;
  expect(arrow.x - (text.x + text.width)).toBeGreaterThanOrEqual(6);
  const label = await chip.locator('.mat-mdc-floating-label').evaluate((element) => getComputedStyle(element).fontSize);
  const caption = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text-caption').trim());
  expect(label).toBe(caption);
});

test('sorts sites by budget', async ({ page }) => {
  await mockSites(page, [listSite(1, { name: 'Alpha site', budget: 1_000 }), listSite(2, { name: 'Zulu site', budget: 90_000 })]);
  await page.goto('/sites');
  await expect(siteCards(page).first()).toContainText('Alpha site');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Budget' }).click();
  await expect(siteCards(page).first()).toContainText('Zulu site');
  await expect(siteCards(page).last()).toContainText('Alpha site');
});

test('the site form places its coordinates with the map picker', async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route('**/api/v1/sites', (route) => {
    if (route.request().method() === 'POST') {
      sent = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { id: 77, ...sent, status: 'active', budget_used: 0 } });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/api/v1/sites/77**', (route) =>
    route.fulfill({ json: { id: 77, ...sent, status: 'active', budget_used: 0 } }),
  );
  await page.goto('/sites/new');
  await expect(page.getByRole('heading', { name: 'Add site' })).toBeVisible();
  const frame = page.locator('app-edit-frame.page');
  await expect(frame).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Picker site');
  await page.getByRole('textbox', { name: 'Address' }).fill('Map road 1');
  await page.getByRole('spinbutton', { name: 'Budget (RON)' }).fill('1000');
  await page.getByLabel('Start date').fill('2026-12-10');
  await page.getByLabel('End date').fill('2027-01-10');
  await frame.getByTestId('location-picker').click();
  await expect(page.getByRole('spinbutton', { name: 'Latitude' })).toHaveValue(/^44\.\d{1,6}$/);
  await expect(page.getByRole('spinbutton', { name: 'Longitude' })).toHaveValue(/^26\.\d{1,6}$/);
  await frame.locator('.edit-actions').getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => sent).not.toBeNull();
  expect(typeof sent!['lat']).toBe('number');
  expect(typeof sent!['lng']).toBe('number');
});

test('the mini map style starts loading while the site list is still on its way', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v1/sites', async (route) => {
    await held;
    await route.fulfill({ json: [listSite(1)] });
  });
  await page.route('**/api/v1/logistics/positions/latest', (route) => route.fulfill({ json: [] }));
  const style = page.waitForRequest(/tiles\.openfreemap\.org\/styles\//, { timeout: 5000 });
  await page.goto('/sites');
  await style;
  release();
  await expect(siteCards(page).first().getByTestId('mini-map-image')).toHaveAttribute('src', /^data:image\/png/, {
    timeout: 15_000,
  });
});

test('mini map dots take their colour from the status tokens', async ({ page }) => {
  // Repaint the "reserved" token magenta: the dots in the picture must follow it.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = ':root, :root.dark, html { --status-reserved-dot: #ff00ff !important; }';
      document.head.append(style);
    });
  });
  const site = listSite(1);
  await mockSites(page, [site], [position(1, site), position(2, site)]);
  await page.goto('/sites');
  const image = siteCards(page).first().getByTestId('mini-map-image');
  await expect(image).toHaveAttribute('src', /^data:image\/png/, { timeout: 15_000 });
  const magenta = await image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const canvas = document.createElement('canvas');
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(element, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > 230 && pixels[index + 1] < 40 && pixels[index + 2] > 230) return true;
    }
    return false;
  });
  expect(magenta).toBe(true);
});

test('a site coordinate with a 7th decimal does not move the picker pin', async ({ page }) => {
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: [] }));
  await page.goto('/sites/new');
  const picker = page.locator('app-edit-frame.page').getByTestId('location-picker');
  await page.getByRole('spinbutton', { name: 'Latitude' }).fill('44.5');
  await page.getByRole('spinbutton', { name: 'Longitude' }).fill('26.1');
  await expect(picker).toHaveAttribute('data-pin', '44.5,26.1');
  await page.getByRole('spinbutton', { name: 'Latitude' }).fill('44.6000001');
  await page.getByRole('spinbutton', { name: 'Latitude' }).blur();
  await expect(page.getByText('Enter -90 to 90 with up to 6 decimal places.')).toBeVisible();
  await expect(picker).toHaveAttribute('data-pin', '44.5,26.1');
});

test('a hanging map style drops every card to its outline within one timeout', async ({ page }) => {
  // The style request never answers: after the first card times out, the rest fall back at once.
  await page.route('**/tiles.openfreemap.org/**', () => undefined);
  await mockSites(page, [1, 2, 3, 4].map((id) => listSite(id, { name: `Site ${id}` })));
  await page.goto('/sites');
  await expect(siteCards(page)).toHaveCount(4);
  await expect(siteCards(page).getByTestId('mini-map-fallback')).toHaveCount(4, { timeout: 12_000 });
});

test('a style that answers after the timeout leaves no hidden map behind', async ({ page }) => {
  await page.route('**/tiles.openfreemap.org/styles/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 9_500));
    await route.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'background', type: 'background' }] } }).catch(() => undefined);
  });
  await mockSites(page, [listSite(1, { name: 'Late site' })]);
  await page.goto('/sites');
  await expect(siteCards(page).getByTestId('mini-map-fallback')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(2_500);
  // The renderer's hidden container sits off screen at -10000px; a stale one must not appear.
  expect(await page.locator('body > div[aria-hidden="true"] canvas').count()).toBe(0);
});
