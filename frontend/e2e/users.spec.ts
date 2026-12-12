import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';

import type { User } from '../src/app/features/users/users.models';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';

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

async function selectRole(page: Page, dialog: Locator, label: string): Promise<void> {
  await dialog.getByRole('combobox', { name: 'Role' }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

async function openAction(page: Page, row: Locator, action: string): Promise<void> {
  await row.getByRole('button', { name: /^Actions for / }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

test('lists accounts from the API and marks the signed-in user', async ({ page, request }) => {
  const response = await request.get('/api/v1/auth/me');
  expect(response.ok()).toBeTruthy();
  const me: User = await response.json();

  await page.goto('/users');
  const table = page.getByRole('table', { name: 'Users' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Name',
    'Email',
    'Role',
    'Status',
    'Actions',
  ]);
  const row = table.getByRole('row').filter({ hasText: me.email });
  await expect(row).toContainText(me.full_name);
  await expect(row.getByText('You', { exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Fleet manager', exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: /^Actions for / })).toHaveCount(0);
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

test('creates a user after correcting a duplicate email', async ({ page, request }) => {
  const response = await request.get('/api/v1/auth/me');
  expect(response.ok()).toBeTruthy();
  const me: User = await response.json();
  const email = `account-${randomUUID()}@example.test`;

  await page.goto('/users');
  await page.getByRole('button', { name: 'Add user', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add user' });
  await expect(dialog.locator('app-edit-frame')).toBeVisible();
  const submit = dialog.getByRole('button', { name: 'Create user' });
  await dialog.getByRole('textbox', { name: 'Full name' }).fill('New fleet account');
  await dialog.getByRole('textbox', { name: 'Email' }).fill(me.email);
  await dialog.getByLabel('Initial password').fill('initial-demo-password');
  await expect(submit).toBeDisabled();
  await selectRole(page, dialog, 'Operator');
  await submit.click();

  await expect(dialog.getByText('Email is already in use')).toBeVisible();
  // A failed save never shows the success check.
  // The check would show for 1200ms, so read the classes once instead of waiting for them to change.
  expect(await submit.getAttribute('class')).not.toContain('async-done');
  await expect(dialog.getByRole('textbox', { name: 'Full name' })).toHaveValue('New fleet account');
  await expect(dialog.getByRole('combobox', { name: 'Role' })).toHaveText('Operator');
  await expect(submit).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Email' }).fill(email);
  await submit.click();

  await expect(dialog).toBeHidden();
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('New fleet account');
  await expect(row.getByRole('cell', { name: 'Operator', exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
});

test('changes another user’s role, deactivates them with a hold and reactivates them', async ({
  page,
  request,
}) => {
  const email = `account-${randomUUID()}@example.test`;
  const response = await request.post('/api/v1/users', {
    data: {
      email,
      full_name: 'Account to manage',
      role: 'operator',
      password: 'initial-demo-password',
    },
  });
  expect(response.status()).toBe(201);

  await page.goto('/users');
  const row = page.getByRole('row').filter({ hasText: email });
  await openAction(page, row, 'Change role');
  const roleDialog = page.getByRole('dialog', { name: 'Change role' });
  await expect(roleDialog.locator('app-edit-frame')).toBeVisible();
  const save = roleDialog.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await selectRole(page, roleDialog, 'Mechanic');
  await save.click();
  await expect(roleDialog).toBeHidden();
  await expect(row.getByRole('cell', { name: 'Mechanic', exact: true })).toBeVisible();

  // A plain click only explains the hold; it never deactivates and opens no dialog.
  await openAction(page, row, 'Deactivate');
  const deactivate = page.getByRole('menuitem', { name: 'Deactivate', exact: true });
  await expect(deactivate).toHaveAccessibleDescription('Hold to deactivate Account to manage');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();

  await holdToConfirm(deactivate);
  await expect(row.getByRole('cell', { name: 'Inactive', exact: true })).toBeVisible();
  await expect(page.getByText('User deactivated')).toBeVisible();
  await row.getByRole('button', { name: 'Actions for Account to manage' }).click();
  await expect(page.getByRole('menuitem', { name: 'Deactivate', exact: true })).toHaveCount(0);

  // A deactivation can be undone: Activate needs no confirmation.
  await page.getByRole('menuitem', { name: 'Activate', exact: true }).click();
  await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
  await expect(page.getByText('User activated')).toBeVisible();
  await row.getByRole('button', { name: 'Actions for Account to manage' }).click();
  await expect(page.getByRole('menuitem', { name: 'Activate', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Deactivate', exact: true })).toBeVisible();
});

async function mockOneOperator(page: Page): Promise<string[]> {
  const patches: string[] = [];
  await page.route(usersEndpoint, (route) => route.fulfill({ json: [operator] }));
  await page.route(`${usersEndpoint}/${operator.id}`, async (route) => {
    patches.push(route.request().postData() ?? '');
    await route.fulfill({ json: { ...operator, is_active: false } });
  });
  return patches;
}

test('screen readers and voice control confirm a hold button with a second activation', async ({
  page,
}) => {
  const patches = await mockOneOperator(page);
  await page.goto('/users');
  const row = page.getByRole('row').filter({ hasText: operator.email });
  await openAction(page, row, 'Deactivate');
  const deactivate = page.getByRole('menuitem', { name: 'Deactivate', exact: true });

  // Assistive technology sends a bare click (no pointer press): the first one arms and explains.
  await deactivate.dispatchEvent('click');
  await expect(deactivate).toHaveAccessibleDescription(
    'Activate again to confirm: hold to deactivate Alex Operator',
  );
  expect(patches).toHaveLength(0);

  await deactivate.dispatchEvent('click');
  await expect(row.getByRole('cell', { name: 'Inactive', exact: true })).toBeVisible();
  expect(patches).toEqual([JSON.stringify({ is_active: false })]);
});

test('holding Enter on a hold menu item confirms once and opens nothing else', async ({ page }) => {
  const patches = await mockOneOperator(page);
  await page.goto('/users');
  const row = page.getByRole('row').filter({ hasText: operator.email });
  // Open the menu and reach Deactivate from the keyboard, the way a keyboard user would.
  await row.getByRole('button', { name: /^Actions for / }).focus();
  await page.keyboard.press('Enter');
  const changeRole = page.getByRole('menuitem', { name: 'Change role', exact: true });
  const deactivate = page.getByRole('menuitem', { name: 'Deactivate', exact: true });
  await expect(changeRole).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(deactivate).toBeFocused();

  // The keyboard repeats Enter for as long as it is held, past the moment the menu closes.
  for (let elapsed = 0; elapsed < 1800; elapsed += 50) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(50);
  }
  await page.keyboard.up('Enter');

  await expect(row.getByRole('cell', { name: 'Inactive', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(patches).toHaveLength(1);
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

      await page.getByRole('button', { name: 'Add user', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Add user' });
      const fullName = dialog.getByRole('textbox', { name: 'Full name' });
      const role = dialog.getByRole('combobox', { name: 'Role' });
      await expect(role).toBeInViewport();
      await fullName.focus();
      await expect(dialog.getByText('Full name', { exact: true })).toBeInViewport({ ratio: 1 });
      const fields = [
        fullName,
        dialog.getByRole('textbox', { name: 'Email' }),
        role,
        dialog.getByLabel('Initial password'),
      ];
      await expect(async () => {
        const positions = await Promise.all(
          fields.map((field) =>
            field.evaluate((element) => {
              const { top, bottom } = element.closest('mat-form-field')!.getBoundingClientRect();
              return { top, bottom };
            }),
          ),
        );
        const titleBottom = await dialog
          .getByRole('heading', { name: 'Add user' })
          .evaluate((element) => element.getBoundingClientRect().bottom);
        expect(positions[0].top - titleBottom).toBeGreaterThanOrEqual(16);
        for (let index = 1; index < positions.length; index++) {
          expect(positions[index].top - positions[index - 1].bottom).toBeGreaterThanOrEqual(12);
        }
      }).toPass({ timeout: 2000 });
      await expect(dialog.getByRole('button', { name: 'Create user' })).toBeInViewport();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
    }
  });
}

for (const width of [375, 1440]) {
  test(`users table fills its card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/users');
    const table = page.getByRole('table', { name: 'Users' });
    await expect(table).toBeVisible();
    const card = page.locator('section.card').filter({ has: table });
    const [cardBox, tableBox] = [await card.boundingBox(), await table.boundingBox()];
    // Edge to edge like the other table cards: only the 1px card border sits beside the table.
    expect(Math.abs(tableBox!.x - cardBox!.x)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
