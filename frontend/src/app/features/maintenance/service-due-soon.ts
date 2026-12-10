import { formatDate } from '@angular/common';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { finalize, switchMap } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { MaintenanceService } from './maintenance.service';
import { DueEquipment } from './maintenance.models';
import { serviceDueRemaining } from './service-due';

/** "Service due soon" section of the maintenance page, from `GET /maintenance/due`. */
@Component({
  selector: 'app-service-due-soon',
  imports: [MatButtonModule, MatProgressBarModule, RouterLink, StatusBadge],
  template: `
    <section class="card" aria-labelledby="service-due-title" [attr.aria-busy]="loading()">
      <h2 id="service-due-title">Service due soon</h2>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading service due" />
      } @else if (failed()) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">error</span>
          <p>Service due could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (items().length === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          <p>No machine needs service in the next 7 days or 50 engine hours.</p>
        </div>
      } @else {
        <ul class="due-list">
          @for (item of items(); track item.equipment_id) {
            <li [class.overdue]="item.overdue" data-testid="service-due-item">
              <div>
                <a [routerLink]="['/equipment', item.equipment_id]">{{ item.name }}</a>
                <span class="text-caption">{{ item.type }}</span>
              </div>
              <span class="num">{{ remaining(item) }}</span>
              @if (item.overdue) {
                <span class="text-caption overdue-label">Overdue</span>
              }
              <app-status-badge [status]="item.status" />
              @if (roles.can('maintenance.manage')) {
                <div class="planning">
                  <button
                    mat-stroked-button
                    [disabled]="planning() !== null"
                    [attr.aria-label]="'Plan now for ' + item.name"
                    data-testid="plan-revision"
                    (click)="plan(item)"
                  >
                    {{ planning() === item.equipment_id ? 'Planning…' : 'Plan now' }}
                  </button>
                  @if (messages()[item.equipment_id]; as message) {
                    <span class="text-caption" role="status">{{ message }}</span>
                  }
                </div>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .due-list {
      list-style: none;
      margin: var(--space-3) 0 0;
      padding: 0;
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto auto auto;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3) 0;
      border-top: 1px solid var(--color-border);
    }
    li div {
      display: flex;
      flex-direction: column;
    }
    .overdue-label {
      color: var(--color-danger);
      font-weight: 600;
    }
    .planning {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      align-items: flex-start;
    }
    app-status-badge {
      justify-self: start;
    }
    @media (max-width: 700px) {
      li {
        grid-template-columns: minmax(0, 1fr);
      }
      li div {
        overflow-wrap: anywhere;
      }
    }
  `,
})
export class ServiceDueSoon {
  private readonly api = inject(MaintenanceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(NotificationService);
  protected readonly roles = inject(RoleService);
  readonly revisionsPlanned = output<void>();
  protected readonly planning = signal<number | null>(null);
  protected readonly messages = signal<Record<number, string>>({});

  protected readonly items = signal<DueEquipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .due()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          this.items.set(items);
          // GET /maintenance/due may auto-plan revisions. Refresh the board after it commits.
          this.revisionsPlanned.emit();
        },
        error: () => this.failed.set(true),
      });
  }

  protected plan(item: DueEquipment): void {
    if (this.planning() !== null || !this.roles.can('maintenance.manage')) return;
    this.planning.set(item.equipment_id);
    this.messages.update((messages) => ({ ...messages, [item.equipment_id]: '' }));
    // The existing due endpoint runs the booking-aware, idempotent planner. Reuse it so
    // repeated clicks reuse an open revision instead of creating duplicate interventions.
    this.api
      .due()
      .pipe(
        switchMap((items) => {
          this.items.set(items);
          return this.api.interventions();
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.planning.set(null)),
      )
      .subscribe({
        next: (interventions) => {
          const revision = interventions.find(
            (revision) =>
              revision.equipment_id === item.equipment_id &&
              revision.kind === 'revision' &&
              revision.status !== 'done',
          );
          const message = revision
            ? `Revision ${revision.status === 'in_progress' ? 'in progress' : 'planned for ' + formatDate(revision.scheduled_date, 'dd MMM yyyy', 'en')}`
            : 'A revision could not be planned. Try again.';
          this.messages.update((messages) => ({ ...messages, [item.equipment_id]: message }));
          if (revision) this.notifications.success(message);
          this.revisionsPlanned.emit();
        },
        error: (error: unknown) =>
          this.messages.update((messages) => ({
            ...messages,
            [item.equipment_id]:
              asConflict(error)?.detail ?? 'Revision could not be planned. Try again.',
          })),
      });
  }

  protected readonly remaining = serviceDueRemaining;
}
