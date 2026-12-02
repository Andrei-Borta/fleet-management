import { APIRequestContext, expect, Page } from '@playwright/test';
import type { Role } from '../../src/app/core/role.service';

export const API = process.env['E2E_API_URL'] ?? 'http://localhost:8000/api/v1';
const emails: Record<Role, string> = {
  fleet_manager: 'fleet@demo.ro',
  site_manager: 'site@demo.ro',
  mechanic: 'mechanic@demo.ro',
  operator: 'operator@demo.ro',
};
const homes: Record<Role, string> = {
  fleet_manager: '/dashboard',
  site_manager: '/dashboard',
  mechanic: '/maintenance',
  operator: '/operations',
};

export async function authHeaders(
  request: APIRequestContext,
  role: Role,
): Promise<Record<string, string>> {
  const response = await request.post(`${API}/auth/login`, {
    data: { email: emails[role], password: 'DemoFleet123!' },
  });
  expect(response.ok(), `Login as ${role}: ${response.status()}`).toBeTruthy();
  const data: { access_token: string } = await response.json();
  return { Authorization: `Bearer ${data.access_token}` };
}

/** Sign in through the API and reload the app with that user's real token. */
export async function loginAs(
  page: Page,
  role: Role,
  options: { initialize?: boolean } = {},
): Promise<void> {
  const headers = await authHeaders(page.request, role);
  if (options.initialize) {
    await page.addInitScript((token) => {
      if (!sessionStorage.getItem('e2e-auth-initialized')) {
        localStorage.setItem('fleet.access_token', token);
        sessionStorage.setItem('e2e-auth-initialized', '1');
      }
    }, headers.Authorization.slice(7));
    return;
  }
  if (page.url() === 'about:blank') await page.goto('/login');
  await page.evaluate(
    (token) => localStorage.setItem('fleet.access_token', token),
    headers.Authorization.slice(7),
  );
  await page.goto(homes[role]);
}

/** Inspect the signed token in an intercepted request when testing role-specific behavior. */
export function tokenRole(authorization: string | undefined): string {
  if (!authorization?.startsWith('Bearer ')) return '';
  try {
    return (
      JSON.parse(Buffer.from(authorization.slice(7).split('.')[1], 'base64url').toString()) as {
        role: string;
      }
    ).role;
  } catch {
    return '';
  }
}
