import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { ConfirmService } from '../../shared/confirm-dialog/confirm.service';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Transfer } from './transfers.models';
import { TransfersService } from './transfers.service';

@Component({
  selector: 'app-transfers-inbox',
  imports: [
    DatePipe,
    EquipmentImage,
    MatButtonModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTableModule,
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
  private readonly confirm = inject(ConfirmService);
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
  protected readonly columns = ['equipment', 'route', 'date', 'status', 'actions'];
  protected readonly filtered = computed(() =>
    this.items().filter(
      (t) => this.tab() === 2 || t.status === (this.tab() === 0 ? 'requested' : 'approved'),
    ),
  );
  protected readonly visible = computed(() =>
    this.filtered().slice(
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
    if (action === 'approve' || action === 'complete') {
      this.submit(t, action);
      return;
    }
    this.confirm
      .confirm({
        title: 'Reject transfer?',
        message: `This closes the request for ${t.equipment.name}.`,
        confirmLabel: 'Reject',
        destructive: true,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed) this.submit(t, action);
      });
  }

  private submit(t: Transfer, action: 'approve' | 'reject' | 'complete'): void {
    if (this.busy() !== null || !this.roles.can('transfers.decide')) return;
    this.busy.set(t.id);
    this.message.set('');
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
