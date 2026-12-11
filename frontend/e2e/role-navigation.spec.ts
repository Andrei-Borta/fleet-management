import { loginAs } from './support/auth';
import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

// Navigation and actions follow the user returned by /auth/me.

const navLinks = (page: Page) => page.getByTestId('sidenav').getByRole('link');

/** Nav link names in order. Accessible names skip the aria-hidden icon text. */
async function expectNav(page: Page, names: string[]): Promise<void> {
  await expect(navLinks(page)).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(navLinks(page).nth(index)).toHaveAccessibleName(name);
  }
}

test.use({ viewport: { width: 1440, height: 900 } });

test('fleet manager lands on the dashboard and sees every section', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expectNav(page, [
    'Dashboard',
    'Equipment',
    'Sites',
    'Locations',
    'Map',
    'Reservations',
    'Calendar',
    'Maintenance',
    'Operations',
    'Users',
  ]);

  await page.getByTestId('sidenav').getByRole('link', { name: 'Users', exact: true }).click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
});

test('mechanic lands on maintenance with a reduced nav', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'mechanic');

  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible();
  await expectNav(page, ['Equipment', 'Calendar', 'Maintenance']);
});

test('operator lands on operations with a reduced nav', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'operator');

  await expect(page).toHaveURL(/\/operations$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Operations' })).toBeVisible();
  await expectNav(page, ['Equipment', 'Reservations', 'Calendar', 'Maintenance', 'Operations']);
});

test('site manager stays on the dashboard and only sees request actions', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'site_manager');

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('link', { name: 'New reservation' })).toBeVisible();
  await expectNav(page, ['Dashboard', 'Equipment', 'Sites', 'Map', 'Reservations', 'Calendar']);

  await navLinks(page).filter({ hasText: 'Reservations' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reservations' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New reservation' })).toBeVisible();

  await navLinks(page).filter({ hasText: 'Sites' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sites' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add site' })).toHaveCount(0);

  await navLinks(page).filter({ hasText: 'Equipment' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Equipment' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add equipment' })).toHaveCount(0);
});

test('switching role opens the new role home, even from a page it can see', async ({ page }) => {
  await page.goto('/equipment');
  await expect(page.getByRole('link', { name: 'Add equipment' })).toBeVisible();

  await loginAs(page, 'site_manager');
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole('link', { name: 'Equipment', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Add equipment' })).toHaveCount(0);

  await loginAs(page, 'mechanic');
  await expect(page).toHaveURL(/\/maintenance$/);

  await loginAs(page, 'fleet_manager');
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('switching role leaves a page the new role cannot see', async ({ page }) => {
  await page.goto('/sites');
  await expect(page.getByRole('link', { name: 'Add site' })).toBeVisible();

  await loginAs(page, 'operator');
  await expect(page).toHaveURL(/\/operations$/);
});

test('the role survives a reload', async ({ page }) => {
  await page.goto('/');
  await loginAs(page, 'mechanic');
  await expect(page).toHaveURL(/\/maintenance$/);

  await page.goto('/');
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(page.getByTestId('user-menu')).toContainText('Mechanic');
  await expectNav(page, ['Equipment', 'Calendar', 'Maintenance']);
});

test('a page outside the role nav redirects to the role home', async ({ page }) => {
  await loginAs(page, 'mechanic');

  await page.goto('/sites');
  await expect(page).toHaveURL(/\/maintenance$/);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/maintenance$/);
});

for (const { role, home } of [
  { role: 'site_manager', home: '/dashboard' },
  { role: 'mechanic', home: '/maintenance' },
  { role: 'operator', home: '/operations' },
] as const) {
  test(`the Users page is restricted for the ${role} role`, async ({ page }) => {
    await loginAs(page, role);
    await expect(page.getByTestId('sidenav').getByRole('link', { name: 'Users' })).toHaveCount(0);

    await page.goto('/users');
    await expect(page).toHaveURL(home);
  });
}

test('a form the role may not use redirects to the role home', async ({ page }) => {
  await page.goto('/sites/new');
  await expect(page.getByRole('heading', { level: 1, name: 'Add site' })).toBeVisible();

  await loginAs(page, 'site_manager');
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/sites/new');
  await expect(page).toHaveURL(/\/dashboard$/);
});

for (const profile of [
  {
    role: 'fleet_manager',
    label: 'Fleet manager',
    home: '/dashboard',
    manage: true,
    request: true,
    nav: [
      'Dashboard',
      'Equipment',
      'Sites',
      'Locations',
      'Map',
      'Reservations',
      'Calendar',
      'Maintenance',
      'Operations',
      'Users',
    ],
  },
  {
    role: 'site_manager',
    label: 'Site manager',
    home: '/dashboard',
    manage: false,
    request: true,
    nav: ['Dashboard', 'Equipment', 'Sites', 'Map', 'Reservations', 'Calendar'],
  },
  {
    role: 'mechanic',
    label: 'Mechanic',
    home: '/maintenance',
    manage: false,
    request: false,
    nav: ['Equipment', 'Calendar', 'Maintenance'],
  },
  {
    role: 'operator',
    label: 'Operator',
    home: '/operations',
    manage: false,
    request: false,
    nav: ['Equipment', 'Reservations', 'Calendar', 'Maintenance', 'Operations'],
  },
] as const) {
  test(`${profile.role} navigation and actions follow auth/me despite stale browser role settings`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fleet.role', 'fleet_manager');
      localStorage.setItem('role', 'fleet_manager');
    });
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        json: {
          id: 9000,
          email: 'session@example.test',
          full_name: 'Current user',
          role: profile.role,
          is_active: true,
          created_at: '2026-12-01T10:00:00Z',
        },
      }),
    );
    await page.goto('/');
    await expect(page).toHaveURL(profile.home);
    await expectNav(page, [...profile.nav]);
    await expect(page.getByTestId('user-menu')).toContainText(
      `Current user \u00b7 ${profile.label}`,
    );
    await expect(page.getByTestId('role-switcher')).toHaveCount(0);
    await page.goto('/equipment');
    await expect(page.getByRole('link', { name: 'Add equipment', exact: true })).toHaveCount(
      profile.manage ? 1 : 0,
    );
    await page.goto('/reservations/new');
    if (profile.request) {
      await expect(page).toHaveURL(/\/reservations\/new$/);
      await expect(page.getByRole('button', { name: 'Submit request', exact: true })).toBeVisible();
    } else {
      await expect(page).toHaveURL(profile.home);
    }
    await page.reload();
    await expectNav(page, [...profile.nav]);
  });
}

test('logout removes navigation and prevents a stored role from opening a management form', async ({
  page,
}) => {
  await page.goto('/equipment');
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByTestId('sidenav')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('fleet.role', 'fleet_manager'));
  await page.goto('/equipment/new');
  await expect(page).toHaveURL('/login');
  await expect(page.getByTestId('sidenav')).toHaveCount(0);
});

test('a forbidden action displays the backend message once and preserves the session', async ({
  page,
}) => {
  await page.route('**/api/v1/equipment', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          name: 'Crane',
          type: 'crane',
          serial_no: 'ROLE-TEST',
          status: 'available',
          engine_hours: 0,
          hourly_cost: 100,
          service_interval_days: null,
          service_interval_hours: null,
          last_service_at: null,
          last_service_hours: null,
        },
      ],
    }),
  );
  await page.route('**/api/v1/sites', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          name: 'Bridge',
          address: 'Test site',
          budget: 1000,
          start_date: '2026-12-01',
          end_date: '2026-12-31',
        },
      ],
    }),
  );
  await page.route('**/api/v1/reservations', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          equipment_id: 1,
          site_id: 1,
          start_date: '2026-12-20',
          end_date: '2026-12-21',
          status: 'pending',
          requested_by_role: 'site_manager',
          note: null,
        },
      ],
    }),
  );
  const detail = 'Only fleet managers may approve reservations.';
  await page.route('**/api/v1/reservations/1/approve', (route) =>
    route.fulfill({ status: 403, json: { detail } }),
  );
  await page.goto('/reservations');
  await page.getByRole('button', { name: 'Approve reservation 1', exact: true }).click();
  await expect(page.getByText(detail, { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible();
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await expect(page).toHaveURL(/\/reservations$/);
  await expect(
    page.getByRole('button', { name: 'Approve reservation 1', exact: true }),
  ).toBeEnabled();
});
