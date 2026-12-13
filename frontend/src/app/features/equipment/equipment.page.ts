import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { debounced } from '../../shared/debounce/debounced';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { SortOption, sortItems } from '../../shared/list-toolbar/sort';
import { PageHeader } from '../../shared/page-header/page-header';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment, EquipmentStatus } from './equipment.models';
import { EquipmentService } from './equipment.service';
import { serviceDueInDays } from './service-due-days';

const PAGE_SIZE = 20;
const STATUS_ORDER: EquipmentStatus[] = ['available', 'reserved', 'in_service', 'defective', 'retired'];

/** "Service in 18 days", "Service due today", "Service overdue 4 days", or null without an interval. */
export function serviceText(days: number | null): string | null {
  if (days === null) return null;
  if (days === 0) return 'Service due today';
  const unit = (n: number) => (n === 1 ? 'day' : 'days');
  return days > 0
    ? `Service in ${days} ${unit(days)}`
    : `Service overdue ${-days} ${unit(-days)}`;
}

@Component({
  selector: 'app-equipment-page',
  imports: [
    CurrencyPipe,
    DecimalPipe,
    EquipmentImage,
    FormsModule,
    ListToolbar,
    MatButtonModule,
    MatFormFieldModule,
    MatPaginatorModule,
    MatSelectModule,
    PageHeader,
    RouterLink,
    RowCard,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './equipment.page.html',
  styleUrl: './equipment.page.scss',
})
export class EquipmentPage {
  private readonly service = inject(EquipmentService);
  protected readonly roles = inject(RoleService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sortOptions: SortOption[] = [
    { value: 'name', label: 'Name' },
    { value: 'status', label: 'Status' },
    { value: 'service', label: 'Next service' },
    { value: 'hours', label: 'Engine hours' },
  ];
  protected readonly items = signal<Equipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly search = signal('');
  /** The search the list filters by: follows `search` once typing pauses. */
  private readonly query = debounced(this.search);
  protected readonly type = signal('');
  protected readonly status = signal<EquipmentStatus | ''>('');
  protected readonly location = signal('');
  protected readonly sort = signal('name');
  protected readonly pageIndex = signal(0);
  protected readonly locations = computed(() => {
    const locations = new Map(
      this.items().flatMap((item) =>
        item.location ? [[item.location.id, item.location] as const] : [],
      ),
    );
    return [...locations.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly types = computed(() =>
    [...new Set(this.items().map((item) => item.type))].sort((a, b) => a.localeCompare(b)),
  );
  protected readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    const type = this.type();
    const status = this.status();
    const location = this.location();
    return this.items().filter(
      (item) =>
        (item.name.toLowerCase().includes(search) ||
          (item.serial_no ?? '').toLowerCase().includes(search)) &&
        (!type || item.type === type) &&
        (!status || item.status === status) &&
        (!location || String(item.location?.id ?? 'unassigned') === location),
    );
  });
  protected readonly sorted = computed(() => {
    const items = this.filtered();
    switch (this.sort()) {
      case 'status':
        return sortItems(items, (item) => STATUS_ORDER.indexOf(item.status));
      case 'service':
        return sortItems(items, (item) => serviceDueInDays(item));
      case 'hours':
        return sortItems(items, (item) => item.engine_hours, 'desc');
      default:
        return sortItems(items, (item) => item.name);
    }
  });
  protected readonly visible = computed(() => {
    const start = this.pageIndex() * PAGE_SIZE;
    return this.sorted().slice(start, start + PAGE_SIZE);
  });
  protected readonly countText = computed(() => {
    const total = this.items().length;
    const shown = this.filtered().length;
    const noun = total === 1 ? 'machine' : 'machines';
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
  });

  constructor() {
    // A new search, filter or sort starts again from the first page; a reload or a delete doesn't.
    effect(() => {
      this.query();
      this.type();
      this.status();
      this.location();
      this.sort();
      untracked(() => this.pageIndex.set(0));
    });
    // When the list shrinks under the current page (its last row deleted), show the last page there is.
    effect(() => {
      const last = Math.max(0, Math.ceil(this.filtered().length / PAGE_SIZE) - 1);
      if (untracked(this.pageIndex) > last) this.pageIndex.set(last);
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (items) => this.items.set(items),
        error: () => this.failed.set(true),
      });
  }

  protected nextService(item: Equipment): { text: string; late: boolean } | null {
    const days = serviceDueInDays(item);
    const text = serviceText(days);
    return text === null ? null : { text, late: days !== null && days < 0 };
  }

  protected page(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.type.set('');
    this.status.set('');
    this.location.set('');
  }
}
