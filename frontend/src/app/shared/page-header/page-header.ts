import { BreakpointObserver } from '@angular/cdk/layout';
import { TemplatePortal } from '@angular/cdk/portal';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  TemplateRef,
  ViewContainerRef,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { PageHeaderHost } from './page-header-host';

/** Wide screens show the page title and actions in the top bar; the side nav is docked there too. */
export const SHELL_WIDE_QUERY = '(min-width: 960px)';

/**
 * Mandatory header for every routed page (docs/STYLE_GUIDE.md §5.2).
 * Project the page's single primary action as content. On wide screens inside the shell the title and
 * actions render in the top bar; on phones and outside the shell (sign-in) they render in place.
 */
@Component({
  selector: 'app-page-header',
  imports: [NgTemplateOutlet],
  template: `
    <ng-template #content>
      <div class="page-header" [class.in-topbar]="inTopbar()">
        <div class="titles">
          <h1 data-testid="page-title">{{ title() }}</h1>
          @if (subtitle()) {
            <p class="subtitle">{{ subtitle() }}</p>
          }
        </div>
        <div class="actions"><ng-content /></div>
      </div>
    </ng-template>
    @if (!inTopbar()) {
      <ng-container [ngTemplateOutlet]="content" />
    }
  `,
  styles: `
    :host {
      display: block;
    }
    :host:has(.page-header:not(.in-topbar)) {
      margin-bottom: var(--space-4);
    }
    .page-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      min-width: 0;
    }
    .titles {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    h1 {
      font-size: var(--text-title);
      font-weight: 600;
    }
    .subtitle {
      margin: 2px 0 0;
      color: var(--color-text-muted);
      font-size: var(--text-caption);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .in-topbar {
      flex: 1;
      flex-wrap: nowrap;

      .titles {
        flex-direction: row;
        align-items: baseline;
        gap: var(--space-2);
        overflow: hidden;
        white-space: nowrap;
      }
      h1 {
        font-size: var(--text-h1);
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .subtitle {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        &::before {
          content: '/';
          margin-right: var(--space-2);
          color: var(--color-text-faint);
        }
      }
      .actions {
        flex-wrap: nowrap;
      }
    }
    @media (max-width: 1199px) {
      .in-topbar .subtitle {
        display: none;
      }
    }
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();

  private readonly host = inject(PageHeaderHost);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly content = viewChild<TemplateRef<unknown>>('content');
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly wide = toSignal(
    this.breakpoints.observe(SHELL_WIDE_QUERY).pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched(SHELL_WIDE_QUERY) },
  );
  protected readonly inTopbar = computed(() => this.wide() && this.host.active());
  private portal?: TemplatePortal;

  constructor() {
    effect(() => {
      const template = this.content();
      if (!template) return;
      if (this.inTopbar()) {
        this.portal ??= new TemplatePortal(template, this.viewContainer);
        this.host.attach(this.portal);
      } else {
        this.host.detach(this.portal);
      }
    });
    inject(DestroyRef).onDestroy(() => this.host.detach(this.portal));
  }
}
