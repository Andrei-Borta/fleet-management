import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { SiteCost } from '../dashboard/costs.models';
import { CostsService } from '../dashboard/costs.service';
import { Site } from './sites.models';
import { SitesService } from './sites.service';

@Component({
  selector: 'app-sites-page',
  imports: [
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTableModule,
    PageHeader,
    RouterLink,
    StatusBadge,
  ],
  templateUrl: './sites.page.html',
  styleUrl: './sites.page.scss',
})
export class SitesPage {
  private readonly service = inject(SitesService);
  protected readonly roles = inject(RoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly paginator = viewChild(MatPaginator);

  protected readonly columns = ['name', 'period', 'budget', 'used', 'open'];
  private readonly costs = inject(CostsService);
  /** Spend per site; the meter column stays empty if the report can't be loaded. */
  private readonly costBySite = signal(new Map<number, SiteCost>());
  protected readonly table = new MatTableDataSource<Site>();
  protected readonly items = signal<Site[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** Finished sites are archived and hidden unless the user asks for them (kept in `?archived=1`). */
  protected readonly showArchived = signal(this.route.snapshot.queryParamMap.get('archived') === '1');

  constructor() {
    effect(() => {
      this.table.paginator = this.paginator() ?? null;
    });
    this.load();
    this.costs
      .listQuietly()
      .pipe(
        catchError(() => of({ sites: [] as SiteCost[] })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((report) => this.costBySite.set(new Map(report.sites.map((cost) => [cost.site_id, cost]))));
  }

  protected costOf(id: number): SiteCost | undefined {
    return this.costBySite().get(id);
  }

  protected toggleArchived(show: boolean): void {
    this.showArchived.set(show);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { archived: show ? 1 : null },
      replaceUrl: true,
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .list(this.showArchived())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (sites) => {
          this.items.set(sites);
          this.table.data = sites;
        },
        error: () => this.failed.set(true),
      });
  }
}
