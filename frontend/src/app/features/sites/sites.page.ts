import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { formatDateRange } from '../../shared/date-utils';
import { debounced } from '../../shared/debounce/debounced';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { SortOption, sortItems } from '../../shared/list-toolbar/sort';
import { MapAttribution } from '../../shared/mini-map/map-attribution';
import { MiniMap } from '../../shared/mini-map/mini-map';
import { MiniMapScene } from '../../shared/mini-map/mini-map-renderer';
import { latestPositionsSignal, machineCount, placeScene, positionsByLocation } from '../../shared/mini-map/scenes';
import { PageHeader } from '../../shared/page-header/page-header';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { SiteCost } from '../dashboard/costs.models';
import { CostsService } from '../dashboard/costs.service';
import { Site } from './sites.models';
import { SitesService } from './sites.service';
import { MiniMapRenderer } from '../../shared/mini-map/mini-map-renderer';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-sites-page',
  imports: [
    CurrencyPipe,
    DecimalPipe,
    ListToolbar,
    MapAttribution,
    MatButtonModule,
    MatButtonToggleModule,
    MatPaginatorModule,
    MiniMap,
    PageHeader,
    RouterLink,
    RowCard,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './sites.page.html',
  styleUrl: './sites.page.scss',
})
export class SitesPage {
  private readonly service = inject(SitesService);
  protected readonly roles = inject(RoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly costs = inject(CostsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly miniMaps = inject(MiniMapRenderer);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly dateRange = formatDateRange;
  protected readonly sortOptions: SortOption[] = [
    { value: 'name', label: 'Name' },
    { value: 'start', label: 'Start date' },
    { value: 'budget', label: 'Budget' },
  ];
  /** Spend per site; the meter stays empty if the report can't be loaded. */
  private readonly costBySite = signal(new Map<number, SiteCost>());
  /** Where the machines are, for the mini maps; refreshed every 30 s. */
  private readonly positions = latestPositionsSignal();
  protected readonly items = signal<Site[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  /** Finished sites are archived and hidden unless the user asks for them (kept in `?archived=1`). */
  protected readonly showArchived = signal(this.route.snapshot.queryParamMap.get('archived') === '1');
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly sort = signal('name');
  protected readonly pageIndex = signal(0);
  protected readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    return this.items().filter(
      (site) => site.name.toLowerCase().includes(search) || site.address.toLowerCase().includes(search),
    );
  });
  protected readonly visible = computed(() => {
    const items = this.filtered();
    const sorted =
      this.sort() === 'start'
        ? sortItems(items, (site) => site.start_date)
        : this.sort() === 'budget'
          ? sortItems(items, (site) => site.budget, 'desc')
          : sortItems(items, (site) => site.name);
    const start = this.pageIndex() * PAGE_SIZE;
    return sorted.slice(start, start + PAGE_SIZE);
  });
  protected readonly countText = computed(() => {
    const total = this.items().length;
    const shown = this.filtered().length;
    const noun = total === 1 ? 'site' : 'sites';
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
  });
  /** Each site's mini-map scene and the number of machines on it. */
  protected readonly maps = computed(() => {
    const byLocation = positionsByLocation(this.positions());
    return new Map<number, { scene: MiniMapScene; machines: number; label: string }>(
      this.items().map((site) => {
        const here = site.location_id === null ? [] : (byLocation.get(site.location_id) ?? []);
        const label = `Map of ${site.name} with ${machineCount(here.length)}`;
        return [site.id, { scene: placeScene(site, here), machines: here.length, label }];
      }),
    );
  });

  constructor() {
    // The card pictures need a hidden map: build it while the list request is on its way.
    this.miniMaps.warm();
    // A new search, filter or sort starts again from the first page; a reload or a delete doesn't.
    effect(() => {
      this.query();
      this.sort();
      untracked(() => this.pageIndex.set(0));
    });
    // When the list shrinks under the current page (its last row deleted), show the last page there is.
    effect(() => {
      const last = Math.max(0, Math.ceil(this.filtered().length / PAGE_SIZE) - 1);
      if (untracked(this.pageIndex) > last) this.pageIndex.set(last);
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

  protected machinesText(count: number): string {
    return `${machineCount(count)} on site`;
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

  protected page(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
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
        next: (sites) => this.items.set(sites),
        error: () => this.failed.set(true),
      });
  }
}
