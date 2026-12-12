import { CurrencyPipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment, EquipmentStatus } from './equipment.models';
import { EquipmentService } from './equipment.service';
import { debounced } from '../../shared/debounce/debounced';

@Component({
  selector: 'app-equipment-page',
  imports: [Skeleton, 
    EquipmentImage,
    CurrencyPipe,
    TitleCasePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
    PageHeader,
    RouterLink,
    StatusBadge,
  ],
  templateUrl: './equipment.page.html',
  styleUrl: './equipment.page.scss',
})
export class EquipmentPage {
  private readonly service = inject(EquipmentService);
  protected readonly roles = inject(RoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sort = viewChild(MatSort);
  private readonly paginator = viewChild(MatPaginator);

  protected readonly columns = [
    'name',
    'type',
    'status',
    'location',
    'engine_hours',
    'hourly_cost',
  ];
  protected readonly table = new MatTableDataSource<Equipment>();
  protected readonly items = signal<Equipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly search = signal('');
  /** The search the list filters by: follows `search` once typing pauses. */
  private readonly query = debounced(this.search);
  protected readonly type = signal('');
  protected readonly status = signal<EquipmentStatus | ''>('');
  protected readonly location = signal('');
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
        item.name.toLowerCase().includes(search) &&
        (!type || item.type === type) &&
        (!status || item.status === status) &&
        (!location || String(item.location?.id ?? 'unassigned') === location),
    );
  });

  constructor() {
    effect(() => {
      this.table.sort = this.sort() ?? null;
      this.table.paginator = this.paginator() ?? null;
    });
    effect(() => {
      this.table.data = this.filtered();
      this.table.paginator?.firstPage();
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

  protected clearFilters(): void {
    this.search.set('');
    this.type.set('');
    this.status.set('');
    this.location.set('');
  }
}
