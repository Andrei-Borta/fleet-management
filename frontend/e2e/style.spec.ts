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

test('square top bar buttons keep square hover and focus layers, and the count stays above the ring', async ({
  page,
}) => {
  await page.goto('/dashboard');
  const shapes = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.icon-box')].map((button) => {
      const radius = getComputedStyle(button).borderTopLeftRadius;
      const layers = [...button.querySelectorAll('.mat-mdc-button-persistent-ripple, .mat-focus-indicator')];
      return layers.every((layer) => getComputedStyle(layer).borderTopLeftRadius === radius);
    }),
  );
  expect(shapes.length).toBeGreaterThan(1);
  expect(shapes).toEqual(shapes.map(() => true));
  const bell = page.getByRole('button', { name: /Notifications/ });
  await bell.focus();
  const count = page.locator('.unread-count');
  if (await count.count()) {
    const onTop = await count.evaluate((badge) => {
      const box = badge.getBoundingClientRect();
      return document.elementFromPoint(box.left + box.width / 2, box.bottom - 2)?.closest('.unread-count') !== null;
    });
    expect(onTop).toBe(true);
    expect(await count.evaluate((el) => Number(getComputedStyle(el).zIndex))).toBeGreaterThan(0);
  }
});

test('icon-only arrow buttons centre their icon', async ({ page }) => {
  await page.goto('/calendar');
  const offsets = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.mat-mdc-outlined-button')]
      .filter((b) => b.querySelector('.mdc-button__label > .material-symbols-rounded:only-child'))
      .map((b) => {
        const box = b.getBoundingClientRect();
        const icon = b.querySelector('.material-symbols-rounded')!.getBoundingClientRect();
        const dx = Math.abs(icon.left + icon.width / 2 - (box.left + box.width / 2));
        const dy = Math.abs(icon.top + icon.height / 2 - (box.top + box.height / 2));
        return { square: Math.abs(box.width - box.height) < 0.5, centred: dx < 0.5 && dy < 0.5 };
      }),
  );
  expect(offsets.length).toBeGreaterThan(1);
  expect(offsets).toEqual(offsets.map(() => ({ square: true, centred: true })));
});
