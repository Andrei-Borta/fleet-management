import { Injectable, signal } from '@angular/core';
import { TemplatePortal } from '@angular/cdk/portal';

/**
 * Lets the routed page's `<app-page-header>` render its title and actions in the shell's top bar
 * (docs/STYLE_GUIDE.md §5.2). The shell marks itself active; the header attaches its template here.
 */
@Injectable({ providedIn: 'root' })
export class PageHeaderHost {
  /** True while the signed-in shell (with its top bar) is on screen. */
  readonly active = signal(false);
  readonly portal = signal<TemplatePortal | null>(null);

  attach(portal: TemplatePortal): void {
    this.portal.set(portal);
  }

  /** Clears the slot, but only if `portal` is still the one shown (the next page may have attached already). */
  detach(portal: TemplatePortal | undefined): void {
    if (portal && this.portal() === portal) {
      this.portal.set(null);
    }
  }
}
