import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { formatRon } from './costs.format';
import { SiteCost } from './costs.models';
import { CostsService } from './costs.service';

@Component({
  selector: 'app-operating-costs-widget',
  imports: [MatButtonModule, MatPaginatorModule, MatProgressBarModule, MatTableModule, RouterLink],
  template: `
    <section class="card" aria-labelledby="operating-costs-heading" [attr.aria-busy]="loading()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading operating costs" />
      }
      <h2 id="operating-costs-heading">Operating costs</h2>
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
        <div class="table-scroll" tabindex="0" role="region" aria-label="Operating costs by site">
          <table mat-table [dataSource]="visible()">
            <ng-container matColumnDef="site">
              <th mat-header-cell *matHeaderCellDef class="text-caption">Site</th>
              <td mat-cell *matCellDef="let site">
                <a
                  routerLink="/dashboard/costs"
                  [queryParams]="{ site_id: site.site_id }"
                  [attr.aria-label]="'Cost breakdown for ' + site.site_name"
                  >{{ site.site_name }}</a
                >
              </td>
            </ng-container>
            <ng-container matColumnDef="total">
              <th mat-header-cell *matHeaderCellDef class="num text-caption">Committed</th>
              <td mat-cell *matCellDef="let site" class="num">{{ money(site.spent) }}</td>
            </ng-container>
            <ng-container matColumnDef="budget">
              <th mat-header-cell *matHeaderCellDef class="num text-caption">Budget</th>
              <td mat-cell *matCellDef="let site" class="num">{{ money(site.budget) }}</td>
            </ng-container>
            <ng-container matColumnDef="used">
              <th mat-header-cell *matHeaderCellDef class="text-caption">Budget used</th>
              <td mat-cell *matCellDef="let site">
                @if (site.over_budget) {
                  <strong class="over-budget">Over budget · </strong>
                }
                {{ site.percent_used }}%
                @if (site.budget === 0) {
                  <span class="text-caption"> (no budget allocated)</span>
                }
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns"></tr>
          </table>
        </div>
        @if (items().length > 20) {
          <mat-paginator
            [length]="items().length"
            [pageIndex]="pageIndex()"
            [pageSize]="pageSize()"
            [pageSizeOptions]="[20, 50]"
            (page)="pageIndex.set($event.pageIndex); pageSize.set($event.pageSize)"
          />
        }
      }
      <a mat-stroked-button routerLink="/dashboard/costs">View cost report</a>
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .table-scroll {
      overflow-x: auto;
      margin-bottom: var(--space-4);
    }
    table {
      width: 100%;
    }
    th {
      background: var(--color-surface-alt) !important;
      color: var(--color-text-muted);
    }
    tr.mat-mdc-row {
      height: 52px;
    }
    tr.mat-mdc-row:hover {
      background: var(--color-surface-alt);
    }
    td {
      white-space: nowrap;
    }
    td a {
      display: inline-flex;
      align-items: center;
      min-height: var(--target-min);
    }
    .num {
      text-align: right;
    }
    .over-budget {
      color: var(--color-danger);
    }
    .empty-state > .material-symbols-rounded {
      font-size: var(--space-8);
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
  protected readonly columns = ['site', 'total', 'budget', 'used'];
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly visible = computed(() =>
    this.items().slice(
      this.pageIndex() * this.pageSize(),
      (this.pageIndex() + 1) * this.pageSize(),
    ),
  );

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
