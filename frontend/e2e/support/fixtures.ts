import { test as base, expect } from '@playwright/test';
import { authHeaders, loginAs } from './auth';

/** Existing feature specs start as a signed-in fleet manager. */
export const test = base.extend({
  request: async ({ playwright, baseURL }, use) => {
    const auth = await playwright.request.newContext({ baseURL });
    const headers = await authHeaders(auth, 'fleet_manager');
    await auth.dispose();
    const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: headers });
    await use(request);
    await request.dispose();
  },
  page: async ({ page }, use) => {
    await loginAs(page, 'fleet_manager', { initialize: true });
    await use(page);
  },
});
export { expect };
