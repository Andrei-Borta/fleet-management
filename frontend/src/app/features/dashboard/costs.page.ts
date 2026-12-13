import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize } from 'rxjs';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { formatRon } from './costs.format';
import { SiteCost } from './costs.models';
import { CostsService } from './costs.service';
import { BUDGET_MARK, CostStatus, costStatus, segments, totals } from './costs.view';

type StatusFilter = 'all' | CostStatus;

/** Worst first: over budget, then close to the limit, then on track; by % used within each. */
const STATUS_RANK: Record<CostStatus, number> = { over: 0, near: 1, ok: 2 };

/** Sites per page; the paginator only appears past this. */
const PAGE_SIZE = 20;

@Component({
  selector: 'app-costs-page',
  imports: [
    Skeleton,
    MatTooltipModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatPaginatorModule,
    ListToolbar,
    PageHeader,
  ],
  templateUrl: './costs.page.html',
  styleUrl: './costs.page.scss',
})
export class CostsPage {
  private readonly api = inject(CostsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly items = signal<SiteCost[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly status = signal<StatusFilter>('all');
  protected readonly search = signal('');
  protected readonly expandedId = signal<number | null>(null);
  /** The site named by `?site_id`; the list narrows to it once the report has loaded. */
  private readonly linkedId = signal<number | null>(null);
  /** The linked site, shown alone while the search still holds its name (names need not be unique). */
  private readonly pinned = signal<SiteCost | null>(null);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly budgetMark = BUDGET_MARK;
  protected readonly money = formatRon;
  protected readonly statusOf = costStatus;
  protected readonly bar = segments;

  protected readonly totals = computed(() => totals(this.items()));
  protected readonly counts = computed(() => {
    const counts: Record<StatusFilter, number> = { all: 0, over: 0, near: 0, ok: 0 };
    for (const s of this.items()) {
      counts.all++;
      counts[costStatus(s)]++;
    }
    return counts;
  });
  private readonly sorted = computed(() =>
    [...this.items()].sort(
      (a, b) =>
        STATUS_RANK[costStatus(a)] - STATUS_RANK[costStatus(b)] ||
        b.percent_used - a.percent_used ||
        a.site_name.localeCompare(b.site_name, undefined, { numeric: true }),
    ),
  );
  protected readonly filtered = computed(() => {
    const pinned = this.pinned();
    if (pinned && this.search() === pinned.site_name) {
      return this.sorted().filter((s) => s.site_id === pinned.site_id);
    }
    const query = this.search().trim().toLowerCase();
    return this.sorted().filter(
      (s) =>
        (this.status() === 'all' || costStatus(s) === this.status()) &&
        (!query || s.site_name.toLowerCase().includes(query)),
    );
  });
  protected readonly visible = computed(() =>
    this.filtered().slice(this.pageIndex() * PAGE_SIZE, (this.pageIndex() + 1) * PAGE_SIZE),
  );
  protected readonly countText = computed(() => {
    const total = this.items().length;
    const shown = this.filtered().length;
    const noun = total === 1 ? 'site' : 'sites';
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
  });
  protected readonly totalPercent = computed(() => {
    const { budget, spent } = this.totals();
    return budget > 0 ? Math.round((spent / budget) * 1000) / 10 : 0;
  });

  protected readonly abs = Math.abs;
  /** Up to two site names for a totals tile, then "+N more". */
  protected names(sites: SiteCost[]): string {
    if (!sites.length) return 'None';
    const shown = sites.slice(0, 2).map((s) => s.site_name);
    return sites.length > 2 ? `${shown.join(', ')} +${sites.length - 2} more` : shown.join(', ');
  }

  protected setStatus(value: StatusFilter): void {
    this.status.set(value);
    this.pageIndex.set(0);
  }
  protected setSearch(value: string): void {
    // Typing ends the link's exact match: from here the search filters by name as usual.
    this.pinned.set(null);
    this.search.set(value);
    this.pageIndex.set(0);
  }
  protected toggle(id: number): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const value = params.get('site_id') ?? '';
        const id =
          /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
        this.linkedId.set(id);
        this.expandedId.set(id);
        this.narrowToLinked();
      });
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
          this.narrowToLinked();
        },
        error: () => this.failed.set(true),
      });
  }
  /** A `?site_id` link shows just that site (by searching its name) with its breakdown open. */
  private narrowToLinked(): void {
    if (this.linkedId() === null || !this.items().length) return;
    const site = this.items().find((s) => s.site_id === this.linkedId());
    // Once: a later refresh keeps whatever the user has searched since, even if the site was missing.
    this.linkedId.set(null);
    if (!site) return;
    this.pinned.set(site);
    this.status.set('all');
    this.search.set(site.site_name);
    this.pageIndex.set(0);
  }
}
