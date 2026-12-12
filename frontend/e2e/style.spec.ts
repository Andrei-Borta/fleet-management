import { expect, test } from './support/fixtures';

// Guards the shared look & feel from docs/STYLE_GUIDE.md.
const routes = [
  'dashboard',
  'equipment',
  'sites',
  'reservations',
  'calendar',
  'maintenance',
  'operations',
];

test('design tokens are loaded', async ({ page }) => {
  await page.goto('/');
  const primary = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim(),
  );
  expect(primary.toLowerCase()).toBe('#e0a100');
});

for (const r of routes) {
  test(`${r} uses the page header template`, async ({ page }) => {
    await page.goto(`/${r}`);
    await expect(page.getByTestId('page-title')).toHaveCount(1);
  });
}

test('dark theme toggle switches tokens', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

// STYLE_GUIDE §4 Touch: every control a site role uses is at least 44px tall on a phone.
for (const r of ['dashboard', 'sites', 'reservations', 'calendar', 'maintenance', 'users']) {
  test(`${r} controls are at least 44px tall on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/${r}`);
    await expect(page.getByTestId('page-title')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('main button, main [role=button], main a.header-link')]
        .map((el) => ({ el, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && box.height > 0 && box.height < 43.5)
        .map(({ el, box }) => `${el.textContent?.trim().slice(0, 30)} (${Math.round(box.height)}px)`),
    );
    expect(small).toEqual([]);
  });
}
