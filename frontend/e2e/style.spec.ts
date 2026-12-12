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
  // Measure once the period arrows have rendered (slow machines draw the bar after goto returns).
  await expect(page.getByRole('button', { name: 'Next period' })).toBeVisible();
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

test('interaction rules: press scale, translucent borders, icon weight and an instant theme switch', async ({ page }) => {
  await page.goto('/dashboard');
  const styles = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement('button');
    probe.className = 'mat-mdc-button-base';
    probe.innerHTML = '<span class="material-symbols-rounded">add</span>';
    document.body.append(probe);
    const icon = getComputedStyle(probe.querySelector('span')!).fontVariationSettings;
    const transition = getComputedStyle(probe).transitionProperty;
    probe.remove();
    return {
      border: root.getPropertyValue('--color-border').trim(),
      press: root.getPropertyValue('--press-scale').trim(),
      icon,
      transition,
    };
  });
  expect(styles.border).toMatch(/^rgb\(.+\/ .+\)$/);
  expect(styles.press).toBe('0.97');
  expect(styles.icon).toContain('"wght" 500');
  expect(styles.transition).toContain('scale');
  // During the switch no transition runs; the class is gone on the next frame.
  const during = await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('[aria-label*="theme" i]')!.click();
    const switching = document.documentElement.classList.contains('theme-switching');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { switching, after: document.documentElement.classList.contains('theme-switching') };
  });
  expect(during).toEqual({ switching: true, after: false });
});

test('safe controls act on pointerdown and fire once per press', async ({ page }) => {
  await page.goto('/calendar');
  const range = page.locator('.period-nav h2');
  const before = await range.textContent();
  const next = page.getByRole('button', { name: 'Next period' });
  const box = (await next.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // The period moves on press, before the button is released.
  await expect(range).not.toHaveText(before!);
  const afterPress = await range.textContent();
  await page.mouse.up();
  await expect(range).toHaveText(afterPress!);
  // Keyboard still works.
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(range).not.toHaveText(afterPress!);
});

// STYLE_GUIDE §6.7: a rounded element tucked inside a rounded parent uses radius = outer − padding.
for (const r of ['dashboard', 'maintenance', 'calendar', 'equipment']) {
  test(`${r} nests rounded corners with radius = outer minus padding`, async ({ page }) => {
    await page.goto(`/${r}`);
    await expect(page.getByTestId('page-title')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const wrong = await page.evaluate(() => {
      const px = (v: string) => parseFloat(v) || 0;
      const hits: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('main *')) {
        const inner = px(getComputedStyle(el).borderTopLeftRadius);
        if (inner < 2 || inner > 40) continue;
        let parent = el.parentElement;
        for (let i = 0; i < 3 && parent; i++, parent = parent.parentElement) {
          const outer = px(getComputedStyle(parent).borderTopLeftRadius);
          if (outer < 2 || outer > 40) continue;
          const a = el.getBoundingClientRect();
          const b = parent.getBoundingClientRect();
          const gap = Math.min(a.left - b.left, a.top - b.top);
          // Only tight nesting counts: padding smaller than the outer radius, child in the corner.
          if (gap < 0 || gap >= outer || Math.abs(a.left - b.left - (a.top - b.top)) > 4) break;
          if (Math.abs(inner - (outer - gap)) > 1.5) hits.push(`${el.className} r${inner} in r${outer} gap ${gap}`);
          break;
        }
      }
      return hits;
    });
    expect(wrong).toEqual([]);
  });
}
