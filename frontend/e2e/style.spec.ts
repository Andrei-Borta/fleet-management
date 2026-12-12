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

// STYLE_GUIDE §9: no px font sizes in component styles; sizes come from the --text-* and --icon-* tokens.
test('component styles size text only with tokens', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? files(join(dir, entry.name))
        : /\.(scss|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
          ? [join(dir, entry.name)]
          : [],
    );
  const pxFont = /font-size:\s*[0-9.]+px|font:\s*[0-9]{3}\s+[0-9.]+px/;
  const offenders = [...files('src/app'), 'src/styles.scss'].filter((file) =>
    pxFont.test(readFileSync(file, 'utf8')),
  );
  expect(offenders).toEqual([]);
});

test('headings use the guide weights (h1 and h3 600, h2 500)', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByTestId('page-title')).toBeVisible();
  const weights = await page.evaluate(() =>
    ['h1', 'h2', 'h3'].map((tag) => {
      const el = document.createElement(tag);
      document.querySelector('main')!.append(el);
      const weight = getComputedStyle(el).fontWeight;
      el.remove();
      return weight;
    }),
  );
  expect(weights).toEqual(['600', '500', '600']);
});
