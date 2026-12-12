import { expect, test } from '@playwright/test';

import { loginAs } from './support/auth';

test('signed-out users can sign in, reload and log out', async ({ page }) => {
  await page.goto('/equipment');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dev/ui-kit');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill('fleet@demo.ro');
  await page.getByLabel('Password').fill('DemoFleet123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId('user-menu')).toContainText('Fleet Manager');
  await page.reload();
  await expect(page.getByTestId('user-menu')).toContainText('Fleet Manager');
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/equipment');
  await expect(page).toHaveURL(/\/login$/);
});

test('wrong credentials show an inline error without creating a session', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('fleet@demo.ro');
  await page.getByLabel('Password').fill('incorrect');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('fleet.access_token'))).toBeNull();
});

test('demo sign-in and expired session redirect', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await expect(page).toHaveURL(/\/operations$/);
  await expect(page.getByTestId('user-menu')).toContainText('Operator');
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Expired' } }),
  );
  await page.goto('/equipment');
  await expect(page).toHaveURL(/\/login$/);
});

test('invalid saved token is cleared on startup', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fleet.access_token', 'invalid'));
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});

for (const width of [375, 1440]) {
  test(`login fits ${width}px in light and dark mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.evaluate(() => localStorage.setItem('fleet.theme', 'dark'));
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test('user menu shows name and role, and signed-in users skip the login page', async ({ page }) => {
  await loginAs(page, 'site_manager');
  await expect(page.getByTestId('user-menu')).toHaveText('Site Manager · Site manager');
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard$/);
});

for (const width of [375, 1440]) {
  test(`top bar fits ${width}px while web fonts are still loading`, async ({ page }) => {
    // CI can render before the icon font arrives; icon names must not widen the page.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    await page.setViewportSize({ width, height: 900 });
    await loginAs(page, 'fleet_manager');
    await expect(page.getByTestId('user-menu')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test('login shows the product and the demo roles in one island', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByTestId('login-brand')).toHaveText('Fleet Manager');
  await expect(page.getByRole('heading', { name: 'Demo accounts' })).toBeVisible();
  for (const role of ['Fleet manager', 'Site manager', 'Mechanic', 'Operator']) {
    await expect(page.getByRole('button', { name: role, exact: true })).toBeVisible();
  }
  // One card holds the form and the demo roles.
  await expect(page.locator('.card')).toHaveCount(1);
});

test('login mark matches the sidebar logo size', async ({ page }) => {
  await page.goto('/login');
  const box = await page.locator('.login-mark').boundingBox();
  expect(box).toMatchObject({ width: 32, height: 32 });
});
