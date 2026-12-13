import { randomUUID } from 'node:crypto';
import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { loginAs } from './support/auth';

async function mockPlanning(page: Page) {
  // The mocked planner plans the revision on the first due call after `planAfter`.
  const state = {
    dueCalls: 0,
    planAfter: 1,
    revisions: [] as Record<string, unknown>[],
    posts: 0,
  };
  const machine = {
    id: 501,
    name: 'Revision test excavator',
    type: 'excavator',
    status: 'available',
  };
  const due = {
    equipment_id: 501,
    name: machine.name,
    type: machine.type,
    status: machine.status,
    days_until_due: 2,
    hours_until_due: 20,
    overdue: false,
  };
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [machine] }));
  await page.route('**/api/v1/maintenance/defects?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/maintenance/due*', async (route) => {
    state.dueCalls++;
    if (state.dueCalls > state.planAfter && !state.revisions.length) {
      state.revisions.push({
        id: 90,
        equipment_id: 501,
        kind: 'revision',
        status: 'planned',
        auto_planned: true,
        description: 'Scheduled revision (auto)',
        scheduled_date: '2026-12-12',
        defect_id: null,
        started_at: null,
        completed_at: null,
        labor_hours: 0,
        labor_rate: 0,
        total_cost: 0,
        parts: [],
      });
    }
    await route.fulfill({ json: [due] });
  });
  await page.route('**/api/v1/maintenance/interventions', async (route) => {
    if (route.request().method() === 'POST') state.posts++;
    await route.fulfill({ json: state.revisions });
  });
  return state;
}

const planned = (page: Page) => page.getByRole('region', { name: /Planned/ }).getByRole('listitem');
const machineCard = (page: Page, name = 'Revision test excavator') => planned(page).filter({ hasText: name });

for (const role of ['fleet_manager', 'mechanic'] as const) {
  test(role + ' can plan a due revision that the planner skipped', async ({ page }) => {
    const state = await mockPlanning(page);
    state.planAfter = Infinity;
    if (role === 'mechanic') await loginAs(page, role);
    await page.goto('/maintenance');
    await expect(machineCard(page)).toContainText('No revision planned');
    const initialCalls = state.dueCalls;
    state.planAfter = initialCalls;
    await page.getByRole('button', { name: 'Plan now for Revision test excavator' }).click();
    // Once a revision is planned the card shows it instead of offering to plan another.
    await expect(machineCard(page)).toContainText('Revision · 12 Dec 2026');
    await expect(machineCard(page).getByTestId('auto-planned')).toHaveText('Auto');
    await expect(page.getByRole('button', { name: /Plan now/ })).toHaveCount(0);
    expect(state.dueCalls).toBe(initialCalls + 1);
    expect(state.posts).toBe(0);
  });
}

test('a due machine with a planned revision shows it without a Plan now button', async ({ page }) => {
  const state = await mockPlanning(page);
  state.dueCalls = 1;
  await page.goto('/maintenance');
  await expect(planned(page)).toHaveCount(1);
  await expect(machineCard(page)).toContainText('Revision · 12 Dec 2026');
  await expect(machineCard(page).getByTestId('service-fact')).toHaveText('Service due: 2 days left · 20 h left');
  await expect(page.getByRole('button', { name: /Plan now/ })).toHaveCount(0);
});

test('operator can read auto revisions but cannot plan', async ({ page }) => {
  const state = await mockPlanning(page);
  state.dueCalls = 1;
  await loginAs(page, 'operator');
  await page.goto('/maintenance');
  await expect(page.getByTestId('auto-planned')).toHaveText('Auto');
  await expect(page.getByRole('button', { name: /Plan now/ })).toHaveCount(0);
});

test('manual revisions and repairs do not receive the Auto badge', async ({ page }) => {
  const state = await mockPlanning(page);
  const base = {
    equipment_id: 501,
    status: 'planned',
    scheduled_date: '2026-12-12',
    defect_id: null,
    started_at: null,
    completed_at: null,
    labor_hours: 0,
    labor_rate: 0,
    total_cost: 0,
    parts: [],
  };
  state.revisions.push(
    { ...base, id: 91, kind: 'revision', auto_planned: false, description: 'Manual revision' },
    { ...base, id: 92, kind: 'repair', auto_planned: false, description: 'Manual repair' },
  );
  await page.goto('/maintenance');
  await expect(planned(page)).toHaveCount(2);
  await expect(page.getByTestId('auto-planned')).toHaveCount(0);
});

test('plan failure is shown inline and a retry reuses the planner', async ({ page }) => {
  await mockPlanning(page);
  await page.goto('/maintenance');
  const button = page.getByRole('button', { name: 'Plan now for Revision test excavator' });
  await expect(button).toBeVisible();
  await page.route(
    '**/api/v1/maintenance/due*',
    (route) => route.fulfill({ status: 409, json: { detail: 'Equipment is being updated. Try again.' } }),
    { times: 1 },
  );
  await button.click();
  await expect(machineCard(page).getByRole('status')).toHaveText('Equipment is being updated. Try again.');
  await button.click();
  await expect(page.getByTestId('auto-planned')).toBeVisible();
});

test('planned maintenance is displayed in week and month calendar views', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  const machine = { id: 501, name: 'Revision test excavator', type: 'excavator' };
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: [machine] }));
  await page.route('**/api/v1/sites', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/reservations/calendar?*', (route) =>
    route.fulfill({
      json: [
        {
          type: 'maintenance',
          id: 90,
          equipment: machine,
          site: null,
          start: '2026-12-10',
          end: '2026-12-10',
          status: 'planned',
        },
      ],
    }),
  );
  await page.goto('/calendar');
  const event = page.getByTestId('calendar-event');
  await expect(event).toContainText('Service');
  await expect(event).toHaveAttribute('aria-label', /^maintenance 90 /);
  await event.click();
  await expect(page.getByRole('dialog')).toContainText('Maintenance');
  await expect(page.getByRole('dialog')).toContainText('10 Dec 2026');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('combobox', { name: 'View', exact: true }).click();
  await page.getByRole('option', { name: 'Month', exact: true }).click();
  await expect(event).toContainText('Service');
});

test('real planner creates one revision and makes it visible on the board and calendar', async ({
  page,
  request,
}) => {
  const name = 'Auto revision ' + randomUUID();
  const response = await request.post('/api/v1/equipment', {
    data: {
      name,
      serial_no: name,
      type: name,
      hourly_cost: 100,
      engine_hours: 100,
      service_interval_hours: 100,
      last_service_hours: 0,
    },
  });
  expect(response.status()).toBe(201);
  const machine = await response.json();
  // Opening the page runs the planner, so the machine already shows the revision it planned.
  await page.goto('/maintenance');
  await page.getByTestId('list-search').fill(name);
  const card = machineCard(page, name);
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('auto-planned')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan now for ' + name })).toHaveCount(0);
  await page.reload();
  await page.getByTestId('list-search').fill(name);
  await expect(machineCard(page, name).getByTestId('auto-planned')).toBeVisible();
  const history = await request.get('/api/v1/maintenance/interventions?equipment_id=' + machine.id);
  const revisions = (await history.json()).filter(
    (item: { kind: string; status: string }) => item.kind === 'revision' && item.status !== 'done',
  );
  expect(revisions).toHaveLength(1);
  expect(revisions[0].auto_planned).toBe(true);
  await page.goto('/calendar');
  await page.getByRole('combobox', { name: 'Equipment type' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(page.getByTestId('calendar-event').first()).toContainText('Service');
});
