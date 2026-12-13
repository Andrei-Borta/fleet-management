import { authHeaders } from './support/auth';
import { expect, test } from './support/fixtures';

test('real API: shows logged usage costs against the site budget', async ({ page, request }) => {
  const api = 'http://localhost:8000/api/v1';
  const unique = `UI-${Date.now()}`;
  const equipmentResponse = await request.post(`${api}/equipment`, {
    data: { name: unique, type: unique, serial_no: unique, hourly_cost: 100 },
  });
  expect(equipmentResponse.ok()).toBeTruthy();
  const equipment = await equipmentResponse.json();
  const siteResponse = await request.post(`${api}/sites`, {
    data: {
      name: unique,
      address: 'Integration test site',
      budget: 1000,
      start_date: '2026-11-01',
      end_date: '2026-12-31',
    },
  });
  expect(siteResponse.ok()).toBeTruthy();
  const site = await siteResponse.json();
  const bookingResponse = await request.post(`${api}/reservations`, {
    headers: await authHeaders(request, 'site_manager'),
    data: {
      equipment_id: equipment.id,
      site_id: site.id,
      start_date: '2026-11-10',
      end_date: '2026-11-11',
    },
  });
  expect(bookingResponse.ok()).toBeTruthy();
  const booking = await bookingResponse.json();
  const approval = await request.post(`${api}/reservations/${booking.id}/approve`);
  expect(approval.ok()).toBeTruthy();
  // Only the first booked day is worked: 10 h × 100 + 20 L × 10,50 = 1.210 RON.
  // The second booked day has no usage log, so it costs nothing.
  const usage = await request.post(`${api}/operations/usage`, {
    data: {
      equipment_id: equipment.id,
      site_id: site.id,
      date: '2026-11-10',
      hours: 10,
      fuel_liters: 20,
    },
  });
  expect(usage.ok()).toBeTruthy();
  try {
    await page.goto('/dashboard');
    const widget = page.getByRole('region', { name: 'Operating costs', exact: true });
    await expect(widget.getByRole('list', { name: 'Budget used by site' })).toBeVisible();
    const siteLink = widget.getByRole('link', {
      name: `Cost breakdown for ${unique}`,
      exact: true,
    });
    // Wait for each page to render before looking again, so the loop never reads a stale page.
    const pageCounter = widget.getByText(/^\d+ \/ \d+$/);
    while ((await siteLink.count()) === 0) {
      const before = await pageCounter.textContent();
      await widget.getByRole('button', { name: 'Next page', exact: true }).click();
      await expect(pageCounter).not.toHaveText(before ?? '');
    }
    await siteLink.click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/costs\\?site_id=${site.id}$`));
    // The link narrows the list to the site and opens its breakdown.
    await expect(page.getByTestId('site-cost-row')).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: new RegExp(`^View costs for ${unique} `) }),
    ).toHaveAttribute('aria-expanded', 'true');
    const breakdown = page.getByTestId('cost-breakdown');
    await expect(breakdown.getByTestId('hours-cost')).toHaveText('1.000,00 RON');
    await expect(breakdown.getByTestId('fuel-cost')).toHaveText('210,00 RON');
    await expect(breakdown.getByTestId('maintenance-cost')).toHaveText('0,00 RON');
    await expect(breakdown.getByTestId('total-cost')).toHaveText('1.210,00 RON');
  } finally {
    await request.post(`${api}/reservations/${booking.id}/cancel`);
    // The API keeps reservation history, so test records remain traceable by their unique name.
  }
});

for (const width of [375, 1440]) {
  test(`feature layouts fit ${width}px in light and dark mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['dashboard/costs']) {
      await page.goto(`/${path}`);
      await expect(page.getByTestId('page-title')).toBeVisible();
      await expect(page.locator('mat-progress-bar')).toHaveCount(0);
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.getByTestId('theme-toggle').click();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        await page.screenshot({
          path: `test-results/layout-${path.replace('/', '-')}-${width}-${theme}.png`,
          fullPage: true,
        });
      }
      // Reset before the next route, since the theme survives navigation.
      await page.getByTestId('theme-toggle').click();
    }
  });
}
