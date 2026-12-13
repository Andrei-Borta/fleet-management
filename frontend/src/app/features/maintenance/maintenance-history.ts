import { CurrencyPipe, DatePipe, formatCurrency } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { finalize, forkJoin } from 'rxjs';

import { debounced } from '../../shared/debounce/debounced';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { InterventionDialog, InterventionDialogData } from './intervention-dialog';
import { Intervention, InterventionKind } from './maintenance.models';
import { MaintenanceService } from './maintenance.service';

const PAGE_SIZE = 20;

/** The History tab: finished interventions, newest first, with their cost. */
@Component({
  selector: 'app-maintenance-history',
  imports: [
    CurrencyPipe,
    DatePipe,
    EquipmentImage,
    FormsModule,
    ListToolbar,
    MatButtonModule,
    MatFormFieldModule,
    MatPaginatorModule,
    MatSelectModule,
    RowCard,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './maintenance-history.html',
  styleUrl: './maintenance-work.scss',
})
export class MaintenanceHistory {
  private readonly api = inject(MaintenanceService);
  private readonly equipmentApi = inject(EquipmentService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  private readonly items = signal<Intervention[]>([]);
  private readonly machines = signal(new Map<number, Equipment>());

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly kind = signal<'' | InterventionKind>('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = PAGE_SIZE;

  private readonly finished = computed(() =>
    this.items()
      .filter((item) => item.status === 'done')
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || b.id - a.id),
  );
  protected readonly hasAny = computed(() => this.finished().length > 0);
  protected readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.finished().filter(
      (item) =>
        (!this.kind() || item.kind === this.kind()) &&
        (!query || this.equipmentName(item.equipment_id).toLowerCase().includes(query)),
    );
  });
  protected readonly visible = computed(() =>
    this.filtered().slice(this.pageIndex() * PAGE_SIZE, (this.pageIndex() + 1) * PAGE_SIZE),
  );
  protected readonly countText = computed(() => {
    const total = this.filtered().reduce((sum, item) => sum + item.total_cost, 0);
    return `${this.filtered().length} done · ${formatCurrency(total, 'ro', 'RON', 'RON', '1.2-2')}`;
  });

  constructor() {
    effect(() => {
      this.query();
      this.kind();
      untracked(() => this.pageIndex.set(0));
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    forkJoin({ interventions: this.api.interventions(), equipment: this.equipmentApi.list() })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ interventions, equipment }) => {
          this.items.set(interventions);
          this.machines.set(new Map(equipment.map((item) => [item.id, item])));
        },
        error: () => this.failed.set(true),
      });
  }

  protected clearFilters(): void {
    this.search.set('');
    this.kind.set('');
  }

  protected onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
  }

  protected equipmentName(id: number): string {
    return this.machines().get(id)?.name ?? `Equipment #${id}`;
  }
  protected equipmentType(id: number): string {
    return this.machines().get(id)?.type ?? 'generic';
  }

  protected openCosts(item: Intervention): void {
    this.dialog.open<InterventionDialog, InterventionDialogData>(
      InterventionDialog,
      editDialogConfig(
        { intervention: item, equipmentName: this.equipmentName(item.equipment_id), changed: () => undefined },
        false,
      ),
    );
  }
}
