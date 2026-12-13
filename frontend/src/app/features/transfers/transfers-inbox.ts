import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule } from '@angular/material/paginator';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { HoldToConfirm } from '../../shared/hold-to-confirm/hold-to-confirm';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { debounced } from '../../shared/debounce/debounced';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { sortItems } from '../../shared/list-toolbar/sort';
import { RowCard } from '../../shared/row-card/row-card';
import { Transfer } from './transfers.models';
import { TransfersService } from './transfers.service';

@Component({
  selector: 'app-transfers-inbox',
  imports: [
    Skeleton,
    HoldToConfirm,
    DatePipe,
    EquipmentImage,
    MatButtonModule,
    MatPaginatorModule,
    ListToolbar,
    RowCard,
    MatTabsModule,
    MatTooltipModule,
    StatusBadge,
  ],
  templateUrl: './transfers-inbox.html',
  styleUrl: './transfers-inbox.scss',
})
export class TransfersInbox {
  private readonly api = inject(TransfersService);
  private readonly feedback = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly roles = inject(RoleService);
  protected readonly items = signal<Transfer[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal('');
  protected readonly busy = signal<number | null>(null);
  protected readonly tab = signal(0);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  /** Soonest transfer first. */
  protected readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    return sortItems(
      this.items().filter(
        (t) =>
          (this.tab() === 2 || t.status === (this.tab() === 0 ? 'requested' : 'approved')) &&
          (!search ||
            t.equipment.name.toLowerCase().includes(search) ||
            t.from_location.name.toLowerCase().includes(search) ||
            t.to_location.name.toLowerCase().includes(search)),
      ),
      (t) => t.transfer_date,
    );
  });
  /** Transfers in the open tab, before the search. */
  protected readonly tabTotal = computed(
    () =>
      this.items().filter(
        (t) => this.tab() === 2 || t.status === (this.tab() === 0 ? 'requested' : 'approved'),
      ).length,
  );
  protected readonly countText = computed(() => {
    const total = this.tabTotal();
    const shown = this.filtered().length;
    const noun = total === 1 ? 'transfer' : 'transfers';
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
  });
  protected readonly visible = computed(() =>
    this.filtered().slice(
      this.pageIndex() * this.pageSize(),
      (this.pageIndex() + 1) * this.pageSize(),
    ),
  );

  constructor() {
    // A new search starts again from the first page.
    effect(() => {
      this.query();
      untracked(() => this.pageIndex.set(0));
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .list()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.pageIndex.set(0);
        },
        error: () => this.failed.set(true),
      });
  }

  protected countOf(status: Transfer['status']): number {
    return this.items().filter((t) => t.status === status).length;
  }

  protected act(t: Transfer, action: 'approve' | 'reject' | 'complete'): void {
    if (this.busy() !== null || !this.roles.can('transfers.decide')) return;
    // Reject arrives here only after a full hold on its button.
    this.submit(t, action);
  }

  private submit(t: Transfer, action: 'approve' | 'reject' | 'complete'): void {
    if (this.busy() !== null || !this.roles.can('transfers.decide')) return;
    this.busy.set(t.id);
    this.message.set('');
    // Optimistic: the row shows its new status at once; a refusal reloads the list.
    const status = ({ approve: 'approved', reject: 'rejected', complete: 'completed' } as const)[
      action
    ];
    this.items.update((items) =>
      items.map((item) => (item.id === t.id ? { ...item, status } : item)),
    );
    this.api
      .act(t.id, action)
      .pipe(
        finalize(() => this.busy.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.items.update((items) =>
            items.map((item) => (item.id === updated.id ? updated : item)),
          );
          this.pageIndex.set(0);
          const labels = { approve: 'approved', reject: 'rejected', complete: 'completed' };
          this.feedback.success(`Transfer ${labels[action]}`);
        },
        error: (error: unknown) => {
          const conflict = asConflict(error);
          if (conflict) this.message.set(conflict.detail);
          this.load();
        },
      });
  }
}
