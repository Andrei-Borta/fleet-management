import type { User } from '../src/app/features/users/users.models';
import { expect, test } from './support/fixtures';

const usersEndpoint = '**/api/v1/users';
const operator: User = {
  id: 10001,
  full_name: 'Alex Operator',
  email: 'alex@example.test',
  role: 'operator',
  is_active: true,
  created_at: '2026-12-01T10:00:00Z',
};
const accounts = Array.from({ length: 21 }, (_, index): User => ({
  ...operator,
  id: operator.id + index,
  full_name: `Operator ${index + 1}`,
  email: `operator-${index + 1}@example.test`,
  is_active: index < 20,
}));

test('lists accounts from the API and marks the signed-in user', async ({ page, request }) => {
  const response = await request.get('/api/v1/auth/me');
  expect(response.ok()).toBeTruthy();
  const me: User = await response.json();

  await page.goto('/users');
  const table = page.getByRole('table', { name: 'Users' });
  await expect(table.getByRole('columnheader')).toHaveText(['Name', 'Email', 'Role', 'Status']);
  const row = table.getByRole('row').filter({ hasText: me.email });
  await expect(row).toContainText(me.full_name);
  await expect(row.getByText('You', { exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Fleet manager', exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
});

test('shows loading and retries a failed request that returns an empty list', async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  await page.route(usersEndpoint, async (route) => {
    await waiting;
    await route.fulfill({ status: 503, json: { detail: 'Users unavailable' } });
  });

  try {
    await page.goto('/users');
    await expect(page.getByRole('progressbar', { name: 'Loading users' })).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText('Users could not be loaded.')).toBeVisible();
  await page.route(usersEndpoint, (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('status')).toContainText('No users have been added yet.');
});

test('paginates the table and keeps inactive accounts visible', async ({ page }) => {
  await page.route(usersEndpoint, (route) => route.fulfill({ json: accounts }));
  await page.goto('/users');

  const table = page.getByRole('table', { name: 'Users' });
  await expect(table.getByRole('row')).toHaveCount(21);
  await expect(table.getByRole('cell', { name: 'operator-21@example.test' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(table.getByRole('row')).toHaveCount(2);
  const inactiveRow = table.getByRole('row').filter({ hasText: 'operator-21@example.test' });
  await expect(inactiveRow.getByRole('cell', { name: 'Inactive', exact: true })).toBeVisible();
});

for (const width of [375, 1440]) {
  test(`users table fits at ${width}px in light and dark mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(usersEndpoint, (route) =>
      route.fulfill({ json: [{ ...operator, email: `${'long-email-'.repeat(12)}@example.test` }] }),
    );
    await page.goto('/users');

    const table = page.getByRole('table', { name: 'Users' });
    await expect(table).toBeVisible();
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByTestId('theme-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const active = table.getByRole('cell', { name: 'Active', exact: true });
      await active.scrollIntoViewIfNeeded();
      await expect(active).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
  });
}
