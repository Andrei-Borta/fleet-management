import { DatePipe, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { catchError, finalize, map, of, switchMap } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { RoleService } from '../../core/role.service';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { MaintenanceService } from './maintenance.service';
import { DueEquipment, Intervention } from './maintenance.models';
import { serviceDueRemaining } from './service-due';

/**
 * "Service due" section of the maintenance page, from `GET /maintenance/due`.
 *
 * That request also runs the backend planner, which plans a revision for every due machine that
 * has none. Each row therefore shows its open revision; "Plan now" only appears when a machine
 * still has none (the planner skips a machine another request is updating) and runs it again.
 */
@Component({
  selector: 'app-service-due-soon',
  imports: [
    DatePipe,
    EquipmentImage,
    MatButtonModule,
    MatProgressBarModule,
    RouterLink,
    StatusBadge,
    TitleCasePipe,
  ],
  template: `
    <section
      class="card list-card"
      aria-labelledby="service-due-title"
      [attr.aria-busy]="loading()"
    >
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">schedule</span>
        <h2 id="service-due-title">Service due</h2>
        <span class="spacer"></span>
        @if (!loading() && !failed() && items().length) {
          <span class="count-tag num">{{ items().length }}</span>
        }
      </div>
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
        <ul class="row-list">
          @for (item of items(); track item.equipment_id) {
            <li [class.overdue]="item.overdue" data-testid="service-due-item">
              <app-equipment-image [type]="item.type" />
              <span class="row-main">
                <a class="row-link" [routerLink]="['/equipment', item.equipment_id]">{{
                  item.name
                }}</a>
                <span class="row-sub"
                  >{{ item.type | titlecase }} ·
                  <span class="num">{{ remaining(item) }}</span></span
                >
                @let revision = revisions()[item.equipment_id];
                @let error = errors()[item.equipment_id];
                @if (error || revision) {
                  <span class="row-plan" role="status">
                    @if (error) {
                      {{ error }}
                    } @else if (revision?.status === 'in_progress') {
                      Revision in progress
                    } @else {
                      Revision planned for {{ revision?.scheduled_date | date: 'dd MMM yyyy' }}
                    }
                  </span>
                }
              </span>
              <app-status-badge [status]="item.status" />
              <span class="row-when">
                @if (item.overdue) {
                  <span class="late">Overdue</span>
                } @else {
                  Due soon
                }
              </span>
              @if (!revision && roles.can('maintenance.manage')) {
                <button
                  mat-stroked-button
                  class="row-action compact"
                  data-testid="plan-revision"
                  [disabled]="planning()"
                  [attr.aria-label]="'Plan now for ' + item.name"
                  (click)="plan(item)"
                >
                  {{ planning() ? 'Planning…' : 'Plan now' }}
                </button>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
    }
    .list-card {
      flex: 1;
    }
    .row-plan {
      font-size: var(--text-caption);
      color: var(--color-text-2);
    }
  `,
})
export class ServiceDueSoon {
  private readonly api = inject(MaintenanceService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly roles = inject(RoleService);
  /** The open revisions changed (the planner added one, or one was finished): the board should refresh. */
  readonly revisionsPlanned = output<void>();

  protected readonly items = signal<DueEquipment[]>([]);
  private readonly interventions = signal<Intervention[]>([]);
  private knownRevisions: string | null = null;
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly planning = signal(false);
  protected readonly errors = signal<Record<number, string>>({});

  /** Each machine's open revision (planned or in progress), the earliest first. */
  protected readonly revisions = computed(() => {
    const open: Record<number, Intervention> = {};
    for (const item of this.interventions()) {
      if (item.kind !== 'revision' || item.status === 'done') continue;
      const current = open[item.equipment_id];
      if (!current || item.scheduled_date < current.scheduled_date) open[item.equipment_id] = item;
    }
    return open;
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.refresh()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.announceChanges(),
        error: () => this.failed.set(true),
      });
  }

  protected plan(item: DueEquipment): void {
    if (this.planning()) return;
    this.planning.set(true);
    this.errors.update((errors) => ({ ...errors, [item.equipment_id]: '' }));
    this.refresh()
      .pipe(
        finalize(() => this.planning.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          if (!this.revisions()[item.equipment_id]) {
            this.errors.update((errors) => ({
              ...errors,
              [item.equipment_id]: 'A revision could not be planned yet. Try again.',
            }));
          }
          this.announceChanges();
        },
        error: (error: unknown) =>
          this.errors.update((errors) => ({
            ...errors,
            [item.equipment_id]:
              asConflict(error)?.detail ?? 'A revision could not be planned. Try again.',
          })),
      });
  }

  /** Tells the board to refresh, but only when the set of open revisions changed. */
  private announceChanges(): void {
    const ids = Object.values(this.revisions())
      .map((revision) => revision.id)
      .sort((a, b) => a - b)
      .join(',');
    if (ids === this.knownRevisions) return;
    // The first refresh always announces: the board may have loaded before the planner committed.
    this.knownRevisions = ids;
    this.revisionsPlanned.emit();
  }

  /** Runs the planner (through the due list), then reads the revisions it left. */
  private refresh() {
    return this.api.due().pipe(
      switchMap((items) => {
        this.items.set(items);
        // The board reports its own load errors; without the list, rows just show no revision.
        return this.api.interventions().pipe(catchError(() => of(this.interventions())));
      }),
      map((interventions) => this.interventions.set(interventions)),
    );
  }

  protected readonly remaining = serviceDueRemaining;
}
