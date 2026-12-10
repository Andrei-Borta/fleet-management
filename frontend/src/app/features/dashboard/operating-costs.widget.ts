import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { formatRon } from './costs.format';
import { SiteCost } from './costs.models';
import { CostsService } from './costs.service';

/** Sites shown per page; the card stays as short as the cards above it. */
const PAGE_SIZE = 6;

@Component({
  selector: 'app-operating-costs-widget',
  imports: [MatButtonModule, MatProgressBarModule, RouterLink],
  template: `
    <section class="card costs-card" aria-labelledby="operating-costs-heading" [attr.aria-busy]="loading()">
      @if (loading()) {
        <mat-progress-bar class="card-progress" mode="indeterminate" aria-label="Loading operating costs" />
      }
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">account_balance_wallet</span>
        <h2 id="operating-costs-heading">Operating costs</h2>
        <span class="header-sub">Hours, fuel and service against budget</span>
        <span class="spacer"></span>
        <a class="header-link" routerLink="/dashboard/costs">All sites<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
      </div>
      @if (failed()) {
        <div class="empty-state">
          <p>Operating costs could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (!loading() && items().length === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">payments</span>
          <p>No site costs to display.</p>
        </div>
      } @else if (!loading()) {
        <ul class="budget-list" aria-label="Budget used by site">
          @for (site of visible(); track site.site_id) {
            <li [class]="tone(site)">
              <span class="fill" [style.width.%]="fillOf(site)" aria-hidden="true"></span>
              <span class="label">
                <a
                  routerLink="/dashboard/costs"
                  [queryParams]="{ site_id: site.site_id }"
                  [attr.aria-label]="'Cost breakdown for ' + site.site_name"
                  >{{ site.site_name }}</a
                >
                <span class="amounts num">{{ money(site.spent) }} of {{ money(site.budget) }}</span>
              </span>
              <span class="value">
                @if (site.over_budget) {
                  <span class="over">Over budget</span>
                }
                @if (site.budget === 0) {
                  <span class="amounts">No budget</span>
                } @else {
                  <b class="num">{{ site.percent_used }}%</b>
                }
              </span>
            </li>
          }
        </ul>
        @if (pageCount() > 1) {
          <div class="list-pager">
            <button mat-stroked-button class="compact" type="button" aria-label="Previous page" [disabled]="pageIndex() === 0" (click)="pageIndex.set(pageIndex() - 1)">
              <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
            </button>
            <span class="num">{{ pageIndex() + 1 }} / {{ pageCount() }}</span>
            <button mat-stroked-button class="compact" type="button" aria-label="Next page" [disabled]="pageIndex() + 1 >= pageCount()" (click)="pageIndex.set(pageIndex() + 1)">
              <span class="material-symbols-rounded" aria-hidden="true">chevron_right</span>
            </button>
          </div>
        }
      }
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .costs-card { position: relative; }
    .card-progress { position: absolute; top: 0; left: 0; right: 0; }
    .header-sub { font-size: var(--text-caption); font-weight: 400; color: var(--color-text-muted); }
    .budget-list { list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2) var(--space-3); margin: 0; padding: 0; }
    li {
      --fill: var(--status-pending-bg);
      position: relative; display: flex; align-items: center; gap: var(--space-3);
      min-height: 48px; padding: 6px var(--space-3); overflow: hidden;
      border: 1px solid var(--color-border-soft); border-radius: var(--radius-sm);
    }
    li.close { --fill: var(--status-service-bg); }
    li.over { --fill: var(--status-defective-bg); }
    .fill { position: absolute; inset: 0 auto 0 0; background: var(--fill); opacity: 0.7; }
    .label, .value { position: relative; }
    .label { display: grid; flex: 1; min-width: 0; }
    .label a { overflow: hidden; color: var(--color-text); font-weight: 500; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
    .label a:hover { text-decoration: underline; }
    .amounts { font-size: var(--text-caption); color: var(--color-text-muted); }
    .value { display: inline-flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
    .value b { font-weight: 600; }
    li.over .value b { color: var(--status-defective-fg); }
    .value .over { padding: 1px 8px; border-radius: 999px; background: var(--color-surface); font-size: var(--text-caption); color: var(--status-defective-fg); }
    .list-pager { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-3); font-size: var(--text-caption); color: var(--color-text-muted); }
    .list-pager .mat-mdc-button-base { min-width: 32px; padding: 0 4px; }
    .empty-state > .material-symbols-rounded { font-size: var(--space-8); }
    @media (max-width: 899px) {
      .budget-list { grid-template-columns: minmax(0, 1fr); }
      .header-sub { display: none; }
    }
  `,
})
export class OperatingCostsWidget {
  private readonly api = inject(CostsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly money = formatRon;
  protected readonly items = signal<SiteCost[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly pageIndex = signal(0);
  /** Most used budgets first, as in the cost report. */
  private readonly sorted = computed(() =>
    [...this.items()].sort((a, b) => b.percent_used - a.percent_used || a.site_id - b.site_id),
  );
  protected readonly pageCount = computed(() => Math.ceil(this.items().length / PAGE_SIZE));
  protected readonly visible = computed(() =>
    this.sorted().slice(this.pageIndex() * PAGE_SIZE, (this.pageIndex() + 1) * PAGE_SIZE),
  );

  protected fillOf(site: SiteCost): number {
    return site.budget === 0 ? 0 : Math.min(site.percent_used, 100);
  }

  /** Fill tone: amber while in budget, orange from 90%, red over budget. */
  protected tone(site: SiteCost): string {
    if (site.over_budget) return 'over';
    return site.percent_used >= 90 ? 'close' : '';
  }

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (report) => {
          this.items.set(report.sites);
          this.pageIndex.set(0);
        },
        error: () => this.failed.set(true),
      });
  }
}
