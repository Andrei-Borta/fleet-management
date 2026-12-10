import { PortalModule } from '@angular/cdk/portal';
import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './core/auth.service';
import { ROLES, RoleService } from './core/role.service';
import { ThemeService } from './core/theme.service';
import { PageHeaderHost } from './shared/page-header/page-header-host';
import { NotificationsFeedService } from './features/notifications/notifications.service';

@Component({
  selector: 'app-root',
  imports: [
    DatePipe,
    PortalModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatMenuModule,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '(document:keydown.escape)': 'handleEscape()',
    '(document:click)': 'closeNotificationsOutside($event)',
  },
})
export class App {
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);
  protected readonly roleService = inject(RoleService);
  protected readonly theme = inject(ThemeService);
  protected readonly notificationFeed = inject(NotificationsFeedService);
  protected readonly pageHeader = inject(PageHeaderHost);
  protected readonly roles = ROLES;
  protected readonly navOpen = signal(false);
  protected readonly notificationOpen = signal(false);

  private readonly sidenav = viewChild.required<ElementRef<HTMLElement>>('sidenav');
  private readonly menuButton = viewChild.required('menuButton', { read: ElementRef });
  private readonly notificationMenu = viewChild<ElementRef<HTMLElement>>('notificationMenu');

  constructor() {
    // The top bar hosts the page header only while the signed-in shell is shown.
    effect(() => this.pageHeader.active.set(!!this.auth.currentUser()));
  }

  protected roleLabel(): string {
    return this.roles.find((role) => role.value === this.auth.currentUser()?.role)?.label ?? '';
  }

  protected toggleNotifications(): void {
    this.notificationOpen.update((open) => !open);
  }

  protected openNotification(id: number): void {
    this.notificationFeed.markRead(id);
    this.notificationOpen.set(false);
  }

  protected closeNotifications(): void {
    this.notificationOpen.set(false);
  }

  /** Clicking anywhere outside the bell and its panel closes the panel. */
  protected closeNotificationsOutside(event: MouseEvent): void {
    const menu = this.notificationMenu()?.nativeElement;
    if (this.notificationOpen() && menu && !menu.contains(event.target as Node)) {
      this.closeNotifications();
    }
  }
  protected handleEscape(): void {
    this.closeNav(true);
    this.closeNotifications();
  }

  protected toggleNav(): void {
    if (this.navOpen()) {
      this.closeNav(true);
    } else {
      this.openNav();
    }
  }

  /** Mobile only: slides the nav in and moves focus to its first link. */
  protected openNav(): void {
    this.navOpen.set(true);
    afterNextRender(() => this.sidenav().nativeElement.querySelector('a')?.focus(), {
      injector: this.injector,
    });
  }

  /** Closes the mobile nav. `restoreFocus` returns focus to the menu button (Esc, backdrop). */
  protected closeNav(restoreFocus = false): void {
    if (!this.navOpen()) {
      return;
    }
    this.navOpen.set(false);
    if (restoreFocus) {
      (this.menuButton().nativeElement as HTMLElement).focus();
    }
  }
}
