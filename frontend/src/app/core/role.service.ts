import { Injectable, computed, inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

/** Roles returned by the authentication API. */
export type Role = 'site_manager' | 'fleet_manager' | 'mechanic' | 'operator';

export const ROLES: { value: Role; label: string }[] = [
  { value: 'site_manager', label: 'Site manager' },
  { value: 'fleet_manager', label: 'Fleet manager' },
  { value: 'mechanic', label: 'Mechanic' },
  { value: 'operator', label: 'Operator' },
];

/** Actions that only some roles see. */
export type Permission =
  | 'equipment.manage'
  | 'sites.manage'
  | 'locations.manage'
  | 'reservations.request'
  | 'reservations.decide'
  | 'transfers.request'
  | 'transfers.decide'
  | 'maintenance.manage';

export interface NavItem {
  path: string;
  label: string;
  icon: string;
  /** Side-nav section heading. Items keep NAV_ITEMS order; a new heading starts where the group changes. */
  group?: 'Fleet' | 'Operations' | 'Admin';
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: 'space_dashboard' },
  { path: '/equipment', label: 'Equipment', icon: 'construction', group: 'Fleet' },
  { path: '/sites', label: 'Sites', icon: 'location_city', group: 'Fleet' },
  { path: '/locations', label: 'Locations', icon: 'location_on', group: 'Fleet' },
  { path: '/map', label: 'Map', icon: 'map', group: 'Fleet' },
  { path: '/reservations', label: 'Reservations', icon: 'event_available', group: 'Operations' },
  { path: '/calendar', label: 'Calendar', icon: 'calendar_month', group: 'Operations' },
  { path: '/maintenance', label: 'Maintenance', icon: 'build', group: 'Operations' },
  { path: '/operations', label: 'Operations', icon: 'fact_check', group: 'Operations' },
  { path: '/users', label: 'Users', icon: 'manage_accounts', group: 'Admin' },
];

interface RoleProfile {
  /** Landing page for the signed-in user. Always one of `nav`. */
  home: string;
  /** Top-level pages shown in the side nav, in NAV_ITEMS order. */
  nav: string[];
  permissions: Permission[];
}

const PROFILES: Record<Role, RoleProfile> = {
  fleet_manager: {
    home: '/dashboard',
    nav: NAV_ITEMS.map((item) => item.path),
    permissions: [
      'equipment.manage',
      'sites.manage',
      'locations.manage',
      'reservations.request',
      'reservations.decide',
      'transfers.request',
      'transfers.decide',
      'maintenance.manage',
    ],
  },
  site_manager: {
    home: '/dashboard',
    nav: ['/dashboard', '/equipment', '/sites', '/map', '/reservations', '/calendar'],
    permissions: ['reservations.request', 'transfers.request'],
  },
  mechanic: {
    home: '/maintenance',
    nav: ['/equipment', '/calendar', '/maintenance'],
    permissions: ['maintenance.manage'],
  },
  operator: {
    home: '/operations',
    nav: ['/equipment', '/reservations', '/calendar', '/maintenance', '/operations'],
    permissions: [],
  },
};

/** Create and edit forms need the permission behind their page-header action. */
const FORM_PERMISSIONS: [RegExp, Permission][] = [
  [/^\/equipment\/(new|[^/]+\/edit)$/, 'equipment.manage'],
  [/^\/sites\/(new|[^/]+\/edit)$/, 'sites.manage'],
  [/^\/reservations\/new$/, 'reservations.request'],
];

/** Navigation and permissions for the signed-in user. */
@Injectable({ providedIn: 'root' })
export class RoleService {
  private readonly auth = inject(AuthService);
  readonly role = computed<Role | null>(() => this.auth.currentUser()?.role ?? null);
  private readonly profile = computed(() => {
    const role = this.role();
    return role ? PROFILES[role] : null;
  });
  readonly home = computed(() => this.profile()?.home ?? '/login');
  readonly nav = computed(() => {
    const allowed = this.profile()?.nav ?? [];
    return NAV_ITEMS.filter((item) => allowed.includes(item.path));
  });

  can(permission: Permission): boolean {
    return this.profile()?.permissions.includes(permission) ?? false;
  }

  /**
   * Whether `url` belongs to a section shown in this role's nav (`/sites/3` → `/sites`)
   * and, for create and edit forms, whether the role has the matching permission.
   */
  canVisit(url: string): boolean {
    const path = url.split(/[?#]/)[0];
    const section = '/' + (path.split('/')[1] ?? '');
    const form = FORM_PERMISSIONS.find(([pattern]) => pattern.test(path));
    return (this.profile()?.nav.includes(section) ?? false) && (!form || this.can(form[1]));
  }
}

/** Sends pages the current role may not visit (typed URL, reload) to that role's home. */
export const roleGuard: CanActivateChildFn = (_route, state) => {
  if (!inject(AuthService).currentUser()) return inject(Router).parseUrl('/login');
  const roles = inject(RoleService);
  return roles.canVisit(state.url) || inject(Router).parseUrl(roles.home());
};
