import { loginAs } from './support/auth';
import { expect, test } from './support/fixtures';

const pages = [
  'Dashboard',
  'Equipment',
  'Sites',
  'Reservations',
  'Calendar',
  'Maintenance',
  'Operations',
];

test('app shell loads and redirects to dashboard', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByTestId('sidenav').getByText('Fleet Manager', { exact: true }),
  ).toBeVisible();
});

for (const name of pages) {
  test(`navigates to ${name}`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  });
}

test('signing in as another user changes the visible role', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'mechanic');
  await expect(page.getByTestId('user-menu')).toContainText('Mechanic');
});

test('backend health endpoint is reachable through the proxy', async ({ request }) => {
  const r = await request.get('/api/health');
  expect(r.ok()).toBeTruthy();
});
