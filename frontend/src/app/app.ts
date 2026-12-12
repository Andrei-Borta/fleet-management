import { BreakpointObserver } from '@angular/cdk/layout';
import { PortalModule } from '@angular/cdk/portal';
import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './core/auth.service';
import { ROLES, RoleService } from './core/role.service';
import { ThemeService } from './core/theme.service';
import { PageHeaderHost } from './shared/page-header/page-header-host';
import { SHELL_WIDE_QUERY } from './shared/page-header/page-header';
import { NotificationsFeedService } from './features/notifications/notifications.service';
import { Press } from './shared/press/press';

@Component({
  selector: 'app-root',
  imports: [Press, 
    DatePipe,
    PortalModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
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

  private readonly breakpoints = inject(BreakpointObserver);
  /** Desktop shell: sidebar beside the content (collapsible, resizable) and the account card in it. */
  protected readonly wide = toSignal(
    this.breakpoints.observe(SHELL_WIDE_QUERY).pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched(SHELL_WIDE_QUERY) },
  );
  protected readonly minNavWidth = 224;
  protected readonly maxNavWidth = 360;
  protected readonly railWidth = 64;
  private readonly defaultNavWidth = 248;
  protected readonly collapsed = signal(readStored(NAV_COLLAPSED_KEY) === '1');
  protected readonly navWidth = signal(this.clampWidth(Number(readStored(NAV_WIDTH_KEY)) || this.defaultNavWidth));
  /** Icon-only sidebar: collapsed on a wide screen (the phone drawer always shows labels). */
  protected readonly rail = computed(() => this.wide() && this.collapsed());
  protected readonly initials = computed(() =>
    (this.auth.currentUser()?.full_name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join(''),
  );

  private readonly sidenav = viewChild.required<ElementRef<HTMLElement>>('sidenav');
  private readonly menuButton = viewChild.required('menuButton', { read: ElementRef });
  private readonly notificationMenu = viewChild<ElementRef<HTMLElement>>('notificationMenu');

  constructor() {
    // The top bar hosts the page header only while the signed-in shell is shown.
    effect(() => this.pageHeader.active.set(!!this.auth.currentUser()));
  }

  protected toggleCollapsed(): void {
    this.collapsed.update((value) => !value);
    writeStored(NAV_COLLAPSED_KEY, this.collapsed() ? '1' : '0');
  }

  /** Drag the sidebar edge to resize it; dragging it narrow enough collapses it to icons. */
  protected startResize(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.target as HTMLElement;
    const left = this.sidenav().nativeElement.getBoundingClientRect().left;
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing-nav');
    const move = (moveEvent: PointerEvent) => {
      const width = moveEvent.clientX - left;
      if (width < this.minNavWidth - 60) {
        this.collapsed.set(true);
        return;
      }
      this.collapsed.set(false);
      this.navWidth.set(this.clampWidth(width));
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      document.body.classList.remove('resizing-nav');
      this.saveWidth();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  protected resizeWithKeys(event: KeyboardEvent): void {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      if (this.collapsed()) {
        if (event.key === 'ArrowRight') this.collapsed.set(false);
      } else if (event.key === 'ArrowLeft' && this.navWidth() <= this.minNavWidth) {
        this.collapsed.set(true);
      } else {
        this.navWidth.update((width) => this.clampWidth(width + (event.key === 'ArrowRight' ? step : -step)));
      }
      this.saveWidth();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      this.collapsed.set(false);
      this.navWidth.set(event.key === 'Home' ? this.minNavWidth : this.maxNavWidth);
      this.saveWidth();
    }
  }

  protected resetWidth(): void {
    this.collapsed.set(false);
    this.navWidth.set(this.defaultNavWidth);
    this.saveWidth();
  }

  private saveWidth(): void {
    writeStored(NAV_WIDTH_KEY, String(this.navWidth()));
    writeStored(NAV_COLLAPSED_KEY, this.collapsed() ? '1' : '0');
  }

  private clampWidth(width: number): number {
    return Math.min(this.maxNavWidth, Math.max(this.minNavWidth, Math.round(width)));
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

const NAV_COLLAPSED_KEY = 'fleet.nav.collapsed';
const NAV_WIDTH_KEY = 'fleet.nav.width';

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or storage disabled: the layout just isn't remembered.
  }
}
