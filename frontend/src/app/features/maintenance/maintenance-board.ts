import { CurrencyPipe, DatePipe, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, Subscription } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { ConfirmService } from '../../shared/confirm-dialog/confirm.service';
import { toLocalIsoDate } from '../../shared/date-utils';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { EquipmentService } from '../equipment/equipment.service';
import { InterventionDialog, InterventionDialogData } from './intervention-dialog';
import { MaintenanceService } from './maintenance.service';
import { Defect, Intervention, InterventionStatus } from './maintenance.models';

const COLUMNS: { status: InterventionStatus; title: string; tone: string }[] = [
  { status: 'planned', title: 'Planned', tone: 'reserved' },
  { status: 'in_progress', title: 'In progress', tone: 'service' },
  { status: 'done', title: 'Done', tone: 'available' },
];

/** Open defects waiting for a repair, and interventions by status (mechanic view). */
@Component({
  selector: 'app-maintenance-board',
  imports: [
    CurrencyPipe,
    DatePipe,
    MatButtonModule,
    MatProgressBarModule,
    RouterLink,
    EquipmentImage,
    TitleCasePipe,
  ],
  template: `
    @if (loading()) {
      <section class="card full">
        <mat-progress-bar mode="indeterminate" aria-label="Loading maintenance" />
      </section>
    } @else if (failed()) {
      <section class="card full">
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">error</span>
          <p>Maintenance could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      </section>
    } @else {
      <section class="card list-card defects-card" aria-labelledby="defects-title">
        <div class="card-header">
          <span class="card-icon material-symbols-rounded" aria-hidden="true">report</span>
          <h2 id="defects-title">Open defects</h2>
          <span class="spacer"></span>
          @if (unplannedDefects().length) {
            <span class="count-tag num">{{ unplannedDefects().length }}</span>
          }
        </div>
        @if (unplannedDefects().length === 0) {
          <div class="empty-state">
            <span class="material-symbols-rounded" aria-hidden="true">check_circle</span>
            <p>No open defects need a repair.</p>
          </div>
        } @else {
          <ul class="row-list">
            @for (defect of unplannedDefects(); track defect.id) {
              <li data-testid="open-defect">
                <app-equipment-image [type]="equipmentType(defect.equipment_id)" />
                <span class="row-main">
                  <a class="row-link" [routerLink]="['/equipment', defect.equipment_id]">{{
                    equipmentName(defect.equipment_id)
                  }}</a>
                  <span class="description">{{ defect.description }}</span>
                  <span class="row-sub"
                    ><span [class]="'severity sev-' + defect.severity">{{
                      defect.severity | titlecase
                    }}</span>
                    · reported {{ defect.reported_at | date: 'dd MMM yyyy' }}</span
                  >
                </span>
                @if (canManage()) {
                  <span class="row-actions">
                    <button
                      mat-button
                      class="row-action compact"
                      [disabled]="busy()"
                      (click)="resolveDefect(defect)"
                      [attr.aria-label]="'Resolve defect ' + defect.id + ' as a false alarm'"
                    >
                      Resolve
                    </button>
                    <button
                      mat-stroked-button
                      class="row-action compact"
                      [disabled]="busy()"
                      (click)="planRepair(defect)"
                      [attr.aria-label]="'Plan repair for defect ' + defect.id"
                    >
                      Plan repair
                    </button>
                  </span>
                }
              </li>
            }
          </ul>
        }
      </section>

      <div class="board">
        @for (column of columns; track column.status) {
          <section
            class="column"
            [attr.aria-labelledby]="'column-' + column.status"
            [attr.data-testid]="'column-' + column.status"
          >
            <h2 [id]="'column-' + column.status">
              <span class="dot" [class]="'dot tone-' + column.tone" aria-hidden="true"></span>
              {{ column.title }}
              <span class="count-tag num">{{ byStatus()[column.status].length }}</span>
            </h2>
            @for (item of byStatus()[column.status]; track item.id) {
              <article class="item" data-testid="intervention-card">
                <header>
                  <app-equipment-image [type]="equipmentType(item.equipment_id)" />
                  <span class="item-title">
                    <a [routerLink]="['/equipment', item.equipment_id]">{{
                      equipmentName(item.equipment_id)
                    }}</a>
                    <span class="row-sub"
                      >{{ item.kind === 'repair' ? 'Repair' : 'Revision' }} ·
                      {{ item.scheduled_date | date: 'dd MMM yyyy' }}</span
                    >
                  </span>
                  @if (item.kind === 'revision' && item.auto_planned) {
                    <span
                      class="count-tag auto-tag"
                      data-testid="auto-planned"
                      title="Planned automatically from the service interval"
                      >Auto</span
                    >
                  }
                </header>
                @if (item.description) {
                  <p class="description">{{ item.description }}</p>
                }
                <p class="cost">
                  <span class="row-sub"
                    >{{ item.parts.length }} {{ item.parts.length === 1 ? 'part' : 'parts' }} ·
                    {{ item.labor_hours }} h labour</span
                  >
                  <span class="num" data-testid="intervention-total">{{
                    item.total_cost | currency: 'RON' : 'code' : '1.2-2' : 'ro'
                  }}</span>
                </p>
                <div class="actions">
                  <button
                    mat-button
                    (click)="openCosts(item)"
                    [attr.aria-label]="'Parts and labour for intervention ' + item.id"
                  >
                    {{ canManage() && item.status !== 'done' ? 'Parts and labour' : 'View costs' }}
                  </button>
                  @if (canManage() && item.status === 'planned') {
                    <button
                      mat-stroked-button
                      [disabled]="busy()"
                      (click)="move(item, 'in_progress')"
                      [attr.aria-label]="'Start intervention ' + item.id"
                    >
                      Start
                    </button>
                  } @else if (canManage() && item.status === 'in_progress') {
                    <button
                      mat-stroked-button
                      [disabled]="busy()"
                      (click)="move(item, 'done')"
                      [attr.aria-label]="'Complete intervention ' + item.id"
                    >
                      Complete
                    </button>
                  }
                </div>
              </article>
            } @empty {
              <p class="text-muted empty">No interventions.</p>
            }
          </section>
        }
      </div>
    }
  `,
  styles: `
    // Host is display: contents so the defects card and the board sit in the page grid.
    :host {
      display: contents;
    }
    .full {
      grid-column: 1 / -1;
    }
    .defects-card {
      grid-column: span 5;
    }
    .board {
      grid-column: 1 / -1;
    }
    .severity {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--color-text-2);
      font-weight: 500;
    }
    .defects-card .description {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      font-size: var(--text-small);
      color: var(--color-text-2);
    }
    .defects-card li {
      align-items: flex-start;
    }
    .defects-card app-equipment-image,
    .defects-card .row-action {
      margin-top: 2px;
    }
    .compact {
      --mat-button-outlined-container-height: 30px;
      --mat-button-outlined-horizontal-padding: 10px;
      --mat-button-text-container-height: 30px;
      --mat-button-text-horizontal-padding: 10px;
      font-size: var(--text-caption);
    }
    .row-actions {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-1);
    }
    .severity::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--sev);
    }
    .sev-critical {
      --sev: var(--status-defective-dot);
    }
    .sev-medium {
      --sev: var(--status-service-dot);
    }
    .sev-low {
      --sev: var(--status-available-dot);
    }
    .board {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-3);
    }
    .column {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-height: 220px;
      padding: 10px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
      h2 {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        margin: 0;
        padding: 2px 4px 4px;
        font-size: var(--text-h2);
      }
      .count-tag {
        margin-left: auto;
      }
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .dot.tone-reserved {
      background: var(--status-reserved-dot);
    }
    .dot.tone-service {
      background: var(--status-service-dot);
    }
    .dot.tone-available {
      background: var(--status-available-dot);
    }
    .item {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding: 10px var(--space-3);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      header {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .item-title {
        display: flex;
        flex: 1;
        flex-direction: column;
        min-width: 0;
        line-height: 1.3;
      }
      .item-title a {
        color: var(--color-text);
        font-weight: 500;
        text-decoration: none;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .item-title a:hover {
        text-decoration: underline;
      }
      // Neutral, like the other small tags: a planned revision is routine, not a warning.
      .auto-tag {
        align-self: flex-start;
        font-family: var(--font-sans);
      }
      p {
        margin: 0;
      }
      .description {
        font-size: var(--text-small);
        color: var(--color-text-2);
      }
    }
    .cost {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      font-weight: 500;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-2);
    }
    .empty {
      margin: var(--space-2) 4px;
      font-size: var(--text-small);
    }
    @media (max-width: 1100px) {
      .defects-card {
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 899px) {
      .board {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class MaintenanceBoard {
  private request?: Subscription;
  private readonly api = inject(MaintenanceService);
  private readonly equipment = inject(EquipmentService);
  private readonly notifications = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly roles = inject(RoleService);

  /** An intervention was started or completed, which changes its machine's service status. */
  readonly statusChanged = output<void>();

  protected readonly columns = COLUMNS;
  protected readonly canManage = computed(() => this.roles.can('maintenance.manage'));
  protected readonly interventions = signal<Intervention[]>([]);
  protected readonly defects = signal<Defect[]>([]);
  private readonly names = signal(new Map<number, string>());
  private readonly types = signal(new Map<number, string>());
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);

  protected readonly byStatus = computed(() => {
    const groups: Record<InterventionStatus, Intervention[]> = {
      planned: [],
      in_progress: [],
      done: [],
    };
    for (const item of this.interventions()) {
      groups[item.status].push(item);
    }
    groups.planned.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
    groups.done.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
    return groups;
  });

  /** Open defects with no intervention yet (a completed repair resolves its defect). */
  protected readonly unplannedDefects = computed(() => {
    const planned = new Set(this.interventions().map((item) => item.defect_id));
    return this.defects().filter((defect) => !planned.has(defect.id));
  });

  constructor() {
    this.load();
  }

  /** Loads the board; `quiet` keeps the current cards on screen while it refreshes. */
  load(quiet = false): void {
    this.request?.unsubscribe();
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    this.request = forkJoin({
      interventions: this.api.interventions(),
      defects: this.api.openDefects(),
      equipment: this.equipment.list(),
    })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ interventions, defects, equipment }) => {
          this.interventions.set(interventions);
          this.defects.set(defects);
          this.names.set(new Map(equipment.map((item) => [item.id, item.name])));
          this.types.set(new Map(equipment.map((item) => [item.id, item.type])));
        },
        error: () => this.failed.set(true),
      });
  }

  protected equipmentType(id: number): string {
    return this.types().get(id) ?? 'generic';
  }

  protected equipmentName(id: number): string {
    return this.names().get(id) ?? `Equipment #${id}`;
  }

  protected planRepair(defect: Defect): void {
    this.busy.set(true);
    this.api
      .createIntervention({
        equipment_id: defect.equipment_id,
        defect_id: defect.id,
        kind: 'repair',
        scheduled_date: toLocalIsoDate(new Date()),
        description: defect.description,
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (created) => {
          this.interventions.update((items) => [...items, created]);
          this.notifications.success('Repair planned');
        },
        error: (error: unknown) => this.showConflict(error),
      });
  }

  /** A false alarm: close the defect without a repair. */
  protected resolveDefect(defect: Defect): void {
    // Busy while the confirm is open, so a double click can't open a second one.
    this.busy.set(true);
    this.confirm
      .confirm({
        title: 'Resolve defect?',
        message: `Mark "${defect.description}" on ${this.equipmentName(defect.equipment_id)} as a false alarm. No repair is planned.`,
        confirmLabel: 'Resolve',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          this.busy.set(false);
          return;
        }
        this.api
          .resolveDefect(defect.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.busy.set(false)),
          )
          .subscribe({
            next: () => {
              this.defects.update((items) => items.filter((item) => item.id !== defect.id));
              this.notifications.success('Defect resolved');
              this.statusChanged.emit();
            },
            error: (error: unknown) => this.showConflict(error),
          });
      });
  }

  protected move(item: Intervention, status: 'in_progress' | 'done'): void {
    if (status === 'in_progress') {
      this.update(item, status, 'Intervention started');
      return;
    }
    // Busy while the confirm is open, so a double click can't open a second one.
    this.busy.set(true);
    this.confirm
      .confirm({
        title: 'Complete intervention?',
        message: 'Parts and labour cannot be changed afterwards.',
        confirmLabel: 'Complete',
      })
      .subscribe((confirmed) =>
        confirmed ? this.update(item, status, 'Intervention completed') : this.busy.set(false),
      );
  }

  protected openCosts(item: Intervention): void {
    this.dialog.open<InterventionDialog, InterventionDialogData>(InterventionDialog, {
      data: {
        intervention: item,
        equipmentName: this.equipmentName(item.equipment_id),
        changed: (updated) => this.replace(updated),
      },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
    });
  }

  private update(item: Intervention, status: InterventionStatus, message: string): void {
    this.busy.set(true);
    this.api
      .updateIntervention(item.id, { status })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (updated) => {
          this.replace(updated);
          this.notifications.success(message);
          this.statusChanged.emit();
        },
        error: (error: unknown) => this.showConflict(error),
      });
  }

  private replace(updated: Intervention): void {
    this.interventions.update((items) =>
      items.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  /** 409s are not shown by the interceptor; everything else already was. */
  private showConflict(error: unknown): void {
    const conflict = asConflict(error);
    if (conflict) {
      this.notifications.error(conflict.detail);
    }
  }
}
