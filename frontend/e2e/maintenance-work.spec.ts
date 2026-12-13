import { loginAs } from './support/auth';
import { Page, Route } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { holdToConfirm } from './support/hold';

// Maintenance Work tab: open defects, then a board of Planned, In progress and Done. The API is mocked with an in-memory store.

interface Part {
  id: number;
  intervention_id: number;
  name: string;
  qty: number;
  unit_cost: number;
}

interface Intervention {
  id: number;
  equipment_id: number;
  defect_id: number | null;
  description: string;
  kind: 'repair' | 'revision';
  scheduled_date: string;
  status: 'planned' | 'in_progress' | 'done';
  started_at: string;
  completed_at: string | null;
  labor_hours: number;
  labor_rate: number;
  parts: Part[];
  total_cost: number;
  auto_planned?: boolean;
}

const equipment = [
  { id: 1, name: 'CAT 320', type: 'excavator', status: 'defective' },
  { id: 2, name: 'Liebherr crane', type: 'crane', status: 'available' },
  { id: 3, name: 'Bomag roller', type: 'roller', status: 'available' },
];

function withTotal(item: Intervention): Intervention {
  const parts = item.parts.reduce((sum, part) => sum + part.qty * part.unit_cost, 0);
  return {
    ...item,
    total_cost: Math.round((parts + item.labor_hours * item.labor_rate) * 100) / 100,
  };
}

async function mockApi(page: Page) {
  const state = {
    defects: [
      {
        id: 7,
        equipment_id: 1,
        description: 'Hydraulic leak on boom',
        severity: 'critical',
        status: 'open',
        reported_at: '2026-11-10T08:00:00Z',
        resolved_at: null,
      },
      {
        id: 8,
        equipment_id: 3,
        description: 'Seat belt frayed',
        severity: 'medium',
        status: 'open',
        reported_at: '2026-11-01T08:00:00Z',
        resolved_at: null,
      },
    ],
    interventions: [
      withTotal({
        id: 10,
        equipment_id: 2,
        defect_id: null,
        description: '500 h revision',
        kind: 'revision',
        scheduled_date: '2026-11-10',
        status: 'planned',
        started_at: '2026-11-09T08:00:00Z',
        completed_at: null,
        labor_hours: 0,
        labor_rate: 0,
        parts: [],
        total_cost: 0,
      }),
    ] as Intervention[],
    nextId: 11,
    nextPartId: 1,
    /** What the backend planner does on the next GET /due: plan a revision for CAT 320, or nothing. */
    plannerPlans: false,
  };

  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: equipment }));
  await page.route('**/api/v1/maintenance/due*', (route) => {
    if (
      state.plannerPlans &&
      !state.interventions.some((i) => i.equipment_id === 1 && i.kind === 'revision')
    ) {
      state.interventions.push(
        withTotal({
          id: state.nextId++,
          equipment_id: 1,
          defect_id: null,
          description: 'Scheduled revision (auto)',
          auto_planned: true,
          kind: 'revision',
          scheduled_date: '2026-11-18',
          status: 'planned',
          started_at: '2026-11-11T08:00:00Z',
          completed_at: null,
          labor_hours: 0,
          labor_rate: 0,
          parts: [],
          total_cost: 0,
        }),
      );
    }
    return route.fulfill({
      json: [
        {
          equipment_id: 2,
          name: 'Liebherr crane',
          type: 'crane',
          status: 'available',
          days_until_due: -2,
          hours_until_due: 12.5,
          overdue: true,
        },
        {
          equipment_id: 1,
          name: 'CAT 320',
          type: 'excavator',
          status: 'defective',
          days_until_due: 5,
          hours_until_due: null,
          overdue: false,
        },
      ],
    });
  });
  await page.route('**/api/v1/maintenance/defects*', (route) =>
    route.fulfill({ json: state.defects.filter((d) => d.status === 'open') }),
  );
  await page.route('**/api/v1/maintenance/interventions', async (route: Route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: state.interventions });
    }
    const body = route.request().postDataJSON();
    const created = withTotal({
      id: state.nextId++,
      description: '',
      labor_hours: 0,
      labor_rate: 0,
      defect_id: null,
      ...body,
      status: 'planned',
      started_at: '2026-11-11T08:00:00Z',
      completed_at: null,
      parts: [],
      total_cost: 0,
    });
    state.interventions.push(created);
    return route.fulfill({ status: 201, json: created });
  });
  await page.route('**/api/v1/maintenance/interventions/*/parts', async (route) => {
    const id = Number(route.request().url().split('/').at(-2));
    const item = state.interventions.find((i) => i.id === id)!;
    item.parts.push({
      id: state.nextPartId++,
      intervention_id: id,
      ...route.request().postDataJSON(),
    });
    Object.assign(item, withTotal(item));
    return route.fulfill({ status: 201, json: item });
  });
  await page.route('**/api/v1/maintenance/interventions/*', async (route) => {
    const id = Number(route.request().url().split('/').at(-1));
    const item = state.interventions.find((i) => i.id === id)!;
    const changes = route.request().postDataJSON();
    if (item.status === 'done') {
      return route.fulfill({
        status: 409,
        json: { detail: 'Completed interventions cannot be changed' },
      });
    }
    Object.assign(item, changes);
    if (changes.status === 'done') {
      item.completed_at = '2026-11-11T12:00:00Z';
      const defect = state.defects.find((d) => d.id === item.defect_id);
      if (defect) defect.status = 'resolved';
    }
    Object.assign(item, withTotal(item));
    return route.fulfill({ json: item });
  });
  return state;
}

/**
 * Opens the editable dialog and waits until it has focused its first field: the dialog moves focus
 * there when it finishes opening, which would otherwise pull typing out of another field.
 */
async function openPartsAndLabour(page: Page, id: number) {
  await page.getByRole('button', { name: `Parts and labour for intervention ${id}` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Part name')).toBeFocused();
  return dialog;
}

const section = (page: Page, name: string) => page.getByRole('region', { name });
const card = (page: Page, sectionName: string, text: string) =>
  section(page, sectionName).getByRole('listitem').filter({ hasText: text });

const boardHeadings = [/Open defects/, /Planned/, /In progress/, /Done/];

test('puts open defects first, then a board of Planned, In progress and Done', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');

  const headings = page.getByRole('tabpanel').getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(boardHeadings);
  await expect(section(page, 'In progress')).toContainText('Nothing in progress.');
  await expect(section(page, 'Done')).toContainText('Nothing done yet.');
  // Critical before medium, even though the medium one is older.
  const defects = section(page, 'Open defects').getByRole('listitem');
  await expect(defects).toHaveCount(2);
  await expect(defects.first()).toContainText('CAT 320');
  await expect(defects.first()).toContainText('Hydraulic leak on boom');
  await expect(defects.first()).toContainText('Critical');
  await expect(defects.nth(1)).toContainText('Medium');
  await expect(defects.first()).toContainText('Reported 10 Nov 2026');

  await defects.first().getByRole('link', { name: 'CAT 320' }).click();
  await expect(page).toHaveURL(/\/equipment\/1$/);
});

test('shows service due on the planned revision and offers Plan now when there is none', async ({
  page,
}) => {
  const state = await mockApi(page);
  await page.goto('/maintenance');

  const planned = section(page, 'Planned').getByRole('listitem');
  await expect(planned).toHaveCount(2);
  // The revision first, the due machine without a plan at the end.
  await expect(planned.first()).toContainText('Liebherr crane');
  await expect(planned.first().getByTestId('service-fact')).toHaveText(
    'Service overdue: 2 days overdue · 12,5 h left',
  );
  await expect(planned.nth(1)).toContainText('CAT 320');
  await expect(planned.nth(1).getByTestId('service-fact')).toHaveText('Service due: 5 days left');
  await expect(planned.nth(1)).toContainText('No revision planned');

  // The planner skips the machine: the card says so and keeps Plan now.
  await planned.nth(1).getByRole('button', { name: 'Plan now for CAT 320' }).click();
  await expect(planned.nth(1)).toContainText('A revision could not be planned yet. Try again.');

  state.plannerPlans = true;
  await page.getByRole('button', { name: 'Plan now for CAT 320' }).click();
  await expect(page.getByRole('button', { name: 'Plan now for CAT 320' })).toHaveCount(0);
  const revision = card(page, 'Planned', 'CAT 320');
  await expect(revision).toContainText('Revision · 18 Nov 2026');
  await expect(revision).toContainText('Auto');
  await expect(revision.getByTestId('service-fact')).toHaveText('Service due: 5 days left');
});

test('plans a repair from an open defect and takes it through to done', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/maintenance');

  await page.getByRole('button', { name: 'Plan repair for defect 7' }).click();
  await expect(page.getByText('Repair planned', { exact: true })).toBeVisible();
  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toHaveCount(0);
  const repair = card(page, 'Planned', 'Hydraulic leak on boom');
  await expect(repair).toContainText('Repair');
  expect(state.interventions.at(-1)).toMatchObject({
    equipment_id: 1,
    defect_id: 7,
    kind: 'repair',
  });

  await page.getByRole('button', { name: 'Start intervention 11' }).click();
  await expect(card(page, 'In progress', 'CAT 320')).toBeVisible();

  const complete = page.getByRole('button', { name: 'Complete intervention 11' });
  await expect(complete).toHaveAccessibleDescription(
    /Parts and labour cannot be changed afterwards/,
  );
  await holdToConfirm(complete);
  await expect(page.getByText('Intervention completed', { exact: true })).toBeVisible();
  // The click that ends a completed hold is not a plain click: no "hold" hint.
  await expect(page.getByText(/^Hold to complete/)).toHaveCount(0);
  await expect(section(page, 'In progress').getByRole('listitem')).toHaveCount(0);
  await expect(card(page, 'Done', 'CAT 320')).toContainText('Completed 11 Nov 2026');
  expect(state.defects[0].status).toBe('resolved');
});

test('resolves a false-alarm defect without planning a repair', async ({ page }) => {
  const state = await mockApi(page);
  const resolved: number[] = [];
  await page.route('**/api/v1/maintenance/defects/*/resolve', (route) => {
    const id = Number(route.request().url().split('/').at(-2));
    resolved.push(id);
    const defect = state.defects.find((d) => d.id === id)!;
    defect.status = 'resolved';
    return route.fulfill({ json: { ...defect, resolved_at: '2026-11-11T09:00:00Z' } });
  });
  await page.goto('/maintenance');

  // A click alone doesn't resolve and opens no dialog.
  const resolve = page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' });
  await resolve.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(resolved).toEqual([]);

  const reload = page.waitForRequest('**/api/v1/maintenance/due*', { timeout: 3000 });
  await holdToConfirm(resolve);
  await expect(page.getByText('Defect resolved', { exact: true })).toBeVisible();
  await reload;
  expect(resolved).toEqual([7]);
  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toHaveCount(0);
  await expect(section(page, 'Planned').getByRole('listitem')).toHaveCount(2);
});

test('keeps the defect listed when resolving fails', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/v1/maintenance/defects/*/resolve', (route) =>
    route.fulfill({ status: 404, json: { detail: 'Defect not found' } }),
  );
  await page.goto('/maintenance');

  await holdToConfirm(page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' }));
  await expect(page.getByText('Defect not found')).toBeVisible();
  await expect(page.getByText('Defect resolved', { exact: true })).toHaveCount(0);
  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' }),
  ).toBeEnabled();
});

test('adds parts and labour and shows the total cost on the card', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');

  const dialog = await openPartsAndLabour(page, 10);
  await expect(dialog.getByRole('heading', { name: 'Parts and labour' })).toBeVisible();
  await dialog.getByLabel('Part name').fill('Hydraulic hose');
  await dialog.getByLabel('Qty').fill('2');
  await dialog.getByLabel('Unit cost (RON)').fill('150');
  await dialog.getByRole('button', { name: 'Add part' }).click();
  await expect(dialog.getByTestId('parts-table')).toContainText('Hydraulic hose');
  await dialog.getByLabel('Hours').fill('3');
  await dialog.getByLabel('Rate (RON/h)').fill('100');
  await dialog.getByRole('button', { name: 'Save labour' }).click();
  await expect(dialog.getByTestId('dialog-total')).toContainText('600,00');
  await dialog.getByRole('button', { name: 'Close' }).click();

  const revision = card(page, 'Planned', 'Liebherr crane');
  await expect(revision).toContainText('1 part · 3 h labour');
  await expect(revision).toContainText('600,00 RON');
});

test('shows a conflict from the API and puts the card back', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/v1/maintenance/interventions/10', (route) =>
    route.fulfill({
      status: 409,
      json: { detail: 'Cannot start a revision before its scheduled date' },
    }),
  );
  await page.goto('/maintenance');

  await page.getByRole('button', { name: 'Start intervention 10' }).click();
  await expect(page.getByText('Cannot start a revision before its scheduled date')).toBeVisible();
  await expect(card(page, 'Planned', 'Liebherr crane')).toBeVisible();
  await expect(section(page, 'In progress').getByRole('listitem')).toHaveCount(0);
});

test('filters by kind and searches by machine', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  await expect(page.getByText('4 to do')).toBeVisible();

  await page.getByTestId('work-kind-filter').click();
  await page.getByRole('option', { name: 'Revisions' }).click();
  await expect(section(page, 'Open defects')).toHaveCount(0);
  await expect(section(page, 'Planned').getByRole('listitem')).toHaveCount(2);

  await page.getByTestId('work-kind-filter').click();
  await page.getByRole('option', { name: 'Repairs' }).click();
  await expect(section(page, 'Open defects').getByRole('listitem')).toHaveCount(2);
  await expect(section(page, 'Planned').getByRole('listitem')).toHaveCount(0);

  await page.getByTestId('list-search').fill('bomag');
  await expect(section(page, 'Open defects').getByRole('listitem')).toHaveCount(1);
  await page.getByTestId('list-search').fill('nothing like this');
  await expect(page.getByText('No work matches')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('4 to do')).toBeVisible();
});

test('shows the empty state and retries a failed load', async ({ page }) => {
  let fail = true;
  await page.route('**/api/v1/equipment', (route) => route.fulfill({ json: equipment }));
  await page.route('**/api/v1/maintenance/due*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/maintenance/defects*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/maintenance/interventions', (route) =>
    fail
      ? route.fulfill({ status: 500, json: { detail: 'Server error' } })
      : route.fulfill({ json: [] }),
  );
  await page.goto('/maintenance');

  await expect(page.getByText('Maintenance could not be loaded.')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(section(page, 'Open defects')).toContainText('No open defects.');
  await expect(section(page, 'Planned')).toContainText('Nothing planned.');
});

test('operator sees the work read-only', async ({ page }) => {
  await loginAs(page, 'operator');
  await mockApi(page);
  await page.goto('/maintenance');

  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Report defect' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan repair for defect 7' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Start intervention 10' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Plan now for CAT 320' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Parts and labour for intervention 10' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('No parts yet.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add part' })).toHaveCount(0);
});

test('reloads service due after an intervention changes status', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  await expect(card(page, 'Planned', 'Liebherr crane')).toBeVisible();

  const reload = page.waitForRequest('**/api/v1/maintenance/due*', { timeout: 3000 });
  await page.getByRole('button', { name: 'Start intervention 10' }).click();
  await reload;
  await expect(
    card(page, 'In progress', 'Liebherr crane').getByTestId('service-fact'),
  ).toBeVisible();
  // The machine's revision is in progress, so it is not offered for planning again.
  await expect(page.getByRole('button', { name: 'Plan now for Liebherr crane' })).toHaveCount(0);
});

test('sorts open defects by severity, then the oldest report first', async ({ page }) => {
  const state = await mockApi(page);
  // The API order is medium, critical (new), critical (old): the page must reorder it.
  state.defects.reverse();
  state.defects.push({
    id: 9,
    equipment_id: 2,
    description: 'Brake line chafed',
    severity: 'critical',
    status: 'open',
    reported_at: '2026-10-01T08:00:00Z',
    resolved_at: null,
  });
  await page.goto('/maintenance');

  const defects = section(page, 'Open defects').getByRole('listitem');
  await expect(defects).toHaveCount(3);
  await expect(defects.nth(0)).toContainText('Brake line chafed');
  await expect(defects.nth(1)).toContainText('Hydraulic leak on boom');
  await expect(defects.nth(2)).toContainText('Seat belt frayed');
});

test('a failed service-due request still shows the work', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/v1/maintenance/due*', (route) =>
    route.fulfill({ status: 409, json: { detail: 'Equipment is being updated. Try again.' } }),
  );
  await page.goto('/maintenance');

  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toBeVisible();
  await expect(card(page, 'Planned', 'Liebherr crane')).toBeVisible();
  await expect(page.getByText('Service due could not be loaded.')).toBeVisible();
  await expect(page.getByText('Maintenance could not be loaded.')).toHaveCount(0);
});

test('explains invalid parts and labour inline', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  const dialog = await openPartsAndLabour(page, 10);

  await dialog.getByLabel('Qty').fill('0');
  await dialog.getByRole('button', { name: 'Add part' }).click();
  await expect(dialog.getByText('Enter a part name.')).toBeVisible();
  await expect(dialog.getByText('Enter a quantity of 1 or more.')).toBeVisible();

  await dialog.getByLabel('Hours').fill('-1');
  await dialog.getByRole('button', { name: 'Save labour' }).click();
  await expect(dialog.getByText('Enter 0 or more hours.')).toBeVisible();
});

test('Enter in the part name moves to the quantity instead of adding the part', async ({
  page,
}) => {
  await mockApi(page);
  let posts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/parts')) posts += 1;
  });
  await page.goto('/maintenance');
  const dialog = await openPartsAndLabour(page, 10);

  await dialog.getByLabel('Part name').fill('Brake pad set');
  await dialog.getByLabel('Part name').press('Enter');

  await expect(dialog.getByLabel('Qty')).toBeFocused();
  await expect(dialog.getByLabel('Part name')).toHaveValue('Brake pad set');
  await expect(dialog.getByText('Enter a part name.')).toHaveCount(0);
  expect(posts).toBe(0);

  // Enter on the quantity without a unit cost asks for the cost instead of saving 0 RON.
  await dialog.getByLabel('Qty').fill('2');
  await dialog.getByLabel('Qty').press('Enter');
  await expect(dialog.getByText('Enter a unit cost of 0 or more.')).toBeVisible();
  expect(posts).toBe(0);

  await dialog.getByLabel('Unit cost (RON)').fill('350');
  await dialog.getByLabel('Unit cost (RON)').press('Enter');
  await expect(dialog.getByTestId('parts-table')).toContainText('Brake pad set');
  expect(posts).toBe(1);
  await expect(dialog.getByText('Enter a part name.')).toHaveCount(0);
});

// --- History tab --------------------------------------------------------------------------------

function done(
  id: number,
  equipmentId: number,
  kind: 'repair' | 'revision',
  completed: string,
  cost: number,
): Intervention {
  return {
    id,
    equipment_id: equipmentId,
    defect_id: null,
    description: kind === 'repair' ? 'Replaced the boom hose' : '500 h revision',
    kind,
    scheduled_date: completed.slice(0, 10),
    status: 'done',
    started_at: completed,
    completed_at: completed,
    labor_hours: 2,
    labor_rate: 100,
    parts: [],
    total_cost: cost,
  };
}

async function openHistory(page: Page) {
  await page.goto('/maintenance');
  await page.getByRole('tab', { name: 'History' }).click();
}

test('history lists finished work newest first with its cost', async ({ page }) => {
  const state = await mockApi(page);
  state.interventions.push(
    done(20, 1, 'repair', '2026-11-02T10:00:00Z', 750),
    done(21, 2, 'revision', '2026-11-20T10:00:00Z', 200.5),
  );
  await openHistory(page);

  const items = page.getByRole('list', { name: 'Finished work' }).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('Liebherr crane');
  await expect(items.first()).toContainText('Completed 20 Nov 2026');
  await expect(items.first()).toContainText('200,50 RON');
  await expect(items.nth(1)).toContainText('CAT 320');
  await expect(page.getByText('2 done · 950,50 RON')).toBeVisible();
  // The Work tab shows the same finished work in its Done column.
  await page.getByRole('tab', { name: 'Work' }).click();
  await expect(card(page, 'Done', 'CAT 320')).toContainText('Completed 02 Nov 2026');
});

test('history filters by kind and machine and opens costs read-only', async ({ page }) => {
  const state = await mockApi(page);
  state.interventions.push(
    done(20, 1, 'repair', '2026-11-02T10:00:00Z', 750),
    done(21, 2, 'revision', '2026-11-20T10:00:00Z', 200),
  );
  await openHistory(page);
  const items = page.getByRole('list', { name: 'Finished work' }).getByRole('listitem');

  await page.getByTestId('history-kind-filter').click();
  await page.getByRole('option', { name: 'Repairs' }).click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('CAT 320');

  await page.getByTestId('history-kind-filter').click();
  await page.getByRole('option', { name: 'All work' }).click();
  await page.getByRole('tabpanel').getByTestId('list-search').fill('liebherr');
  await expect(items).toHaveCount(1);

  await items.first().getByRole('button', { name: 'View costs for intervention 21' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Parts and labour' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add part' })).toHaveCount(0);
});

test('history says so when nothing is finished yet', async ({ page }) => {
  await mockApi(page);
  await openHistory(page);
  await expect(page.getByText('No finished work yet.')).toBeVisible();
});

test('Done shows the latest 10 finished jobs and opens History for the rest', async ({ page }) => {
  const state = await mockApi(page);
  for (let day = 1; day <= 12; day++) {
    state.interventions.push(
      done(30 + day, 2, 'revision', `2026-11-${String(day).padStart(2, '0')}T10:00:00Z`, day * 10),
    );
  }
  await page.goto('/maintenance');

  const finished = section(page, 'Done').getByRole('listitem');
  await expect(finished).toHaveCount(10);
  await expect(finished.first()).toContainText('Completed 12 Nov 2026');
  await expect(finished.first()).toContainText('120,00 RON');
  await expect(finished.last()).toContainText('Completed 03 Nov 2026');
  await expect(section(page, 'Done').getByRole('heading')).toContainText('12');
  // Finished work has no actions but its costs.
  await expect(
    finished.first().getByRole('button', { name: 'View costs for intervention 42' }),
  ).toBeVisible();
  await expect(page.getByText('4 to do')).toBeVisible();

  await section(page, 'Done').getByRole('button', { name: 'All finished work' }).click();
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('list', { name: 'Finished work' }).getByRole('listitem')).toHaveCount(
    12,
  );
});

test('a plain click on Complete or Resolve says to hold it', async ({ page }) => {
  const state = await mockApi(page);
  state.interventions[0].status = 'in_progress';
  let changes = 0;
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/maintenance/')) changes += 1;
  });
  await page.goto('/maintenance');

  await page.getByRole('button', { name: 'Complete intervention 10' }).click();
  await expect(
    page.getByText('Hold to complete. Parts and labour cannot be changed afterwards.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' }).click();
  await expect(page.getByText('Hold to resolve as a false alarm')).toBeVisible();
  expect(changes).toBe(0);
  await expect(card(page, 'In progress', 'Liebherr crane')).toBeVisible();
});

test('the part form keeps its labels whole and lines up its fields', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  await openPartsAndLabour(page, 10);
  const form = page.getByTestId('part-form');
  await form.getByRole('button', { name: 'Add part' }).click();
  await expect(form.getByText('Enter a unit cost of 0 or more.')).toBeVisible();

  // No label is cut off.
  const cut = await form
    .locator('mat-label')
    .evaluateAll((labels) =>
      labels
        .filter((label) => label.parentElement!.scrollWidth > label.parentElement!.clientWidth + 1)
        .map((l) => l.textContent),
    );
  expect(cut).toEqual([]);
  // The name has a row of its own; quantity, unit cost and the button share the next one.
  const box = async (name: string) => (await form.getByLabel(name).boundingBox())!;
  const name = await box('Part name');
  const qty = await box('Qty');
  const cost = await box('Unit cost (RON)');
  const add = (await form.getByRole('button', { name: 'Add part' }).boundingBox())!;
  expect(qty.y).toBeGreaterThan(name.y + name.height);
  expect(Math.abs(qty.y - cost.y)).toBeLessThan(2);
  expect(add.y).toBeLessThan(qty.y + qty.height);
  expect(add.y + add.height).toBeGreaterThan(qty.y);
});

// --- Follow-ups --------------------------------------------------------------------------------

test('an overdue machine without a revision leads Planned; one merely due comes last', async ({
  page,
}) => {
  const state = await mockApi(page);
  await page.route('**/api/v1/maintenance/due*', (route) =>
    route.fulfill({
      json: [
        {
          equipment_id: 1,
          name: 'CAT 320',
          type: 'excavator',
          status: 'defective',
          days_until_due: -3,
          hours_until_due: null,
          overdue: true,
        },
        {
          equipment_id: 3,
          name: 'Bomag roller',
          type: 'roller',
          status: 'available',
          days_until_due: 4,
          hours_until_due: null,
          overdue: false,
        },
      ],
    }),
  );
  state.interventions.push(
    withTotal({
      ...state.interventions[0],
      id: 12,
      equipment_id: 2,
      scheduled_date: '2026-11-05',
      description: 'Earlier revision',
    }),
  );
  await page.goto('/maintenance');
  const planned = section(page, 'Planned').getByRole('listitem');
  await expect(planned).toHaveCount(4);
  await expect(planned.nth(0)).toContainText('CAT 320');
  await expect(planned.nth(0)).toContainText('No revision planned');
  // Planned work by date: 05 Nov before 10 Nov.
  await expect(planned.nth(1)).toContainText('Earlier revision');
  await expect(planned.nth(2)).toContainText('500 h revision');
  await expect(planned.nth(3)).toContainText('Bomag roller');
});

test('a repair card leaves out the service-due line', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  await page.getByRole('button', { name: 'Plan repair for defect 7' }).click();
  const repair = card(page, 'Planned', 'Hydraulic leak on boom');
  await expect(repair).toContainText('Repair');
  // CAT 320 is due for service, but that belongs on its revision, not on a repair.
  await expect(repair.getByTestId('service-fact')).toHaveCount(0);
});

test('a resolve the API refuses keeps the defect and says why', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/v1/maintenance/defects/*/resolve', (route) =>
    route.fulfill({ status: 409, json: { detail: 'A repair is already planned for this defect' } }),
  );
  await page.goto('/maintenance');
  await holdToConfirm(page.getByRole('button', { name: 'Resolve defect 7 as a false alarm' }));
  await expect(page.getByText('A repair is already planned for this defect')).toBeVisible();
  await expect(card(page, 'Open defects', 'Hydraulic leak on boom')).toHaveCount(1);
});

test('a Complete the API refuses puts the card back in progress', async ({ page }) => {
  const state = await mockApi(page);
  state.interventions[0].status = 'in_progress';
  await page.route('**/api/v1/maintenance/interventions/10', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 409, json: { detail: 'Add the labour before completing' } })
      : route.fallback(),
  );
  await page.goto('/maintenance');
  await holdToConfirm(page.getByRole('button', { name: 'Complete intervention 10' }));
  await expect(page.getByText('Add the labour before completing')).toBeVisible();
  await expect(card(page, 'In progress', 'Liebherr crane')).toBeVisible();
  await expect(section(page, 'Done').getByRole('listitem')).toHaveCount(0);
});

test('operator sees work in progress without Complete', async ({ page }) => {
  await loginAs(page, 'operator');
  const state = await mockApi(page);
  state.interventions[0].status = 'in_progress';
  await page.goto('/maintenance');
  const job = card(page, 'In progress', 'Liebherr crane');
  await expect(
    job.getByRole('button', { name: 'Parts and labour for intervention 10' }),
  ).toHaveText(/View costs/);
  await expect(job.getByRole('button', { name: 'Complete intervention 10' })).toHaveCount(0);
});

test('each column names its list, and its count is not read into the heading', async ({ page }) => {
  await mockApi(page);
  await page.goto('/maintenance');
  for (const name of ['Open defects', 'Planned', 'In progress', 'Done']) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('list', { name: 'Planned' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Open defects' })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`work and history fit a 375px screen in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: scheme });
    const state = await mockApi(page);
    state.interventions.push(done(20, 1, 'repair', '2026-11-02T10:00:00Z', 750));
    await page.goto('/maintenance');
    await expect(page.getByRole('region', { name: /Open defects/ })).toBeVisible();
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByRole('list', { name: 'Finished work' })).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
}

test('a revision due by engine hours says so, without calling the spare days overdue', async ({
  page,
}) => {
  await mockApi(page);
  // Registered last, so it wins over mockApi's list: due by hours (0 h left) with 5 days to spare.
  await page.route('**/api/v1/maintenance/due*', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          name: 'CAT 320',
          type: 'excavator',
          status: 'available',
          days_until_due: 5,
          hours_until_due: 0,
          overdue: true,
        },
      ],
    }),
  );
  await page.goto('/maintenance');
  const fact = section(page, 'Planned')
    .getByRole('listitem')
    .filter({ hasText: 'CAT 320' })
    .getByTestId('service-fact');
  await expect(fact).toHaveText('Service due: engine hours reached · 5 days left');
});
