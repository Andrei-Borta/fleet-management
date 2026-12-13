import { CurrencyPipe, DatePipe, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of, Subscription, switchMap } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { toLocalIsoDate } from '../../shared/date-utils';
import { debounced } from '../../shared/debounce/debounced';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { HoldToConfirm } from '../../shared/hold-to-confirm/hold-to-confirm';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { InterventionDialog, InterventionDialogData } from './intervention-dialog';
import {
  Defect,
  DueEquipment,
  Intervention,
  InterventionKind,
  InterventionStatus,
} from './maintenance.models';
import { MaintenanceService } from './maintenance.service';
import { serviceDueRemaining, serviceLate } from './service-due';

const SEVERITY_ORDER: Record<Defect['severity'], number> = { critical: 0, medium: 1, low: 2 };
/** How many finished jobs the Done column shows; the History tab has the rest. */
export const DONE_SHOWN = 10;

/**
 * The Work tab: open defects without a repair on top, then a board of Planned (with the service-due
 * facts of each machine, and due machines that still have no revision), In progress and Done (the
 * latest finished jobs).
 */
@Component({
  selector: 'app-maintenance-work',
  imports: [
    CurrencyPipe,
    DatePipe,
    EquipmentImage,
    FormsModule,
    HoldToConfirm,
    ListToolbar,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    NgTemplateOutlet,
    RouterLink,
    RowCard,
    Skeleton,
    StatusBadge,
    TitleCasePipe,
  ],
  templateUrl: './maintenance-work.html',
  styleUrl: './maintenance-work.scss',
})
export class MaintenanceWork {
  private request?: Subscription;
  private readonly api = inject(MaintenanceService);
  private readonly equipmentApi = inject(EquipmentService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly roles = inject(RoleService);

  /** Asks the page to open the History tab. */
  readonly showHistory = output<void>();

  protected readonly canManage = computed(() => this.roles.can('maintenance.manage'));
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly planning = signal(false);
  protected readonly planErrors = signal<Record<number, string>>({});

  protected readonly interventions = signal<Intervention[]>([]);
  protected readonly defects = signal<Defect[]>([]);
  protected readonly due = signal<DueEquipment[]>([]);
  /** The last due list could not be read: the work still shows, without fresh service facts. */
  protected readonly dueFailed = signal(false);
  private readonly machines = signal(new Map<number, Equipment>());

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly kind = signal<'' | InterventionKind>('');

  private readonly dueById = computed(
    () => new Map(this.due().map((item) => [item.equipment_id, item])),
  );

  private matches(equipmentId: number, kind: InterventionKind): boolean {
    const query = this.query().trim().toLowerCase();
    if (this.kind() && this.kind() !== kind) return false;
    return !query || this.equipmentName(equipmentId).toLowerCase().includes(query);
  }

  /** Open defects with no intervention yet; critical first, then the oldest report. */
  private readonly openDefects = computed(() => {
    const planned = new Set(this.interventions().map((item) => item.defect_id));
    return this.defects()
      .filter((defect) => !planned.has(defect.id))
      .sort(
        (a, b) =>
          SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
          a.reported_at.localeCompare(b.reported_at),
      );
  });
  private byStatus(status: InterventionStatus): Intervention[] {
    return this.interventions()
      .filter((item) => item.status === status)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.id - b.id);
  }
  /** Due machines with no planned or in-progress revision. */
  private readonly unplannedDue = computed(() => {
    const open = new Set(
      this.interventions()
        .filter((item) => item.kind === 'revision' && item.status !== 'done')
        .map((item) => item.equipment_id),
    );
    return this.due().filter((item) => !open.has(item.equipment_id));
  });

  private readonly allCount = computed(
    () =>
      this.openDefects().length +
      this.interventions().filter((item) => item.status !== 'done').length +
      this.unplannedDue().length,
  );
  protected readonly defectRows = computed(() =>
    this.openDefects().filter((defect) => this.matches(defect.equipment_id, 'repair')),
  );
  protected readonly inProgressRows = computed(() =>
    this.byStatus('in_progress').filter((item) => this.matches(item.equipment_id, item.kind)),
  );
  protected readonly plannedRows = computed(() =>
    this.byStatus('planned').filter((item) => this.matches(item.equipment_id, item.kind)),
  );
  private readonly dueRows = computed(() =>
    this.unplannedDue().filter((item) => this.matches(item.equipment_id, 'revision')),
  );
  /** Overdue machines with no revision lead the Planned column; ones merely due come last. */
  protected readonly overdueRows = computed(() => this.dueRows().filter((item) => item.overdue));
  protected readonly dueSoonRows = computed(() => this.dueRows().filter((item) => !item.overdue));
  private readonly doneAll = computed(() =>
    this.interventions()
      .filter((item) => item.status === 'done' && this.matches(item.equipment_id, item.kind))
      .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') || b.id - a.id),
  );
  protected readonly doneCount = computed(() => this.doneAll().length);
  protected readonly doneRows = computed(() => this.doneAll().slice(0, DONE_SHOWN));
  /** A search or a kind is set. */
  protected readonly filtered = computed(() => !!this.query().trim() || !!this.kind());
  protected readonly shownCount = computed(
    () =>
      this.defectRows().length +
      this.inProgressRows().length +
      this.plannedRows().length +
      this.dueRows().length,
  );
  protected readonly hasWork = computed(() => this.allCount() > 0);
  protected readonly countText = computed(() => `${this.shownCount()} to do`);

  constructor() {
    this.load();
  }

  /**
   * Reads the due list first (that request runs the backend planner), then the work it left.
   * `quiet` keeps the cards on screen while it refreshes.
   */
  load(quiet = false, then?: () => void, failed?: (error: unknown) => void): void {
    this.request?.unsubscribe();
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    let dueError: unknown = null;
    this.request = this.api
      .due()
      .pipe(
        // A planner hiccup must not hide the defects and the work: keep the last due list instead.
        catchError((error: unknown) => {
          dueError = error;
          return of(null);
        }),
        switchMap((due) =>
          forkJoin({
            interventions: this.api.interventions(),
            defects: this.api.openDefects(),
            equipment: this.equipmentApi.list(),
          }).pipe(map((work) => ({ ...work, due }))),
        ),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ interventions, defects, equipment, due }) => {
          // All four together, so a new due list never meets the old work (no stale Plan now).
          this.interventions.set(interventions);
          this.defects.set(defects);
          this.machines.set(new Map(equipment.map((item) => [item.id, item])));
          if (due) this.due.set(due);
          this.dueFailed.set(!due);
          if (dueError && failed) failed(dueError);
          else then?.();
        },
        error: (error: unknown) => {
          if (failed) failed(error);
          else if (!quiet) this.failed.set(true);
        },
      });
  }

  protected clearFilters(): void {
    this.search.set('');
    this.kind.set('');
  }

  protected equipmentName(id: number): string {
    return this.machines().get(id)?.name ?? this.dueById().get(id)?.name ?? `Equipment #${id}`;
  }
  protected equipmentType(id: number): string {
    return this.machines().get(id)?.type ?? this.dueById().get(id)?.type ?? 'generic';
  }

  /**
   * "Service overdue: 2 days overdue · 12,5 h left", "Service due: engine hours reached · 5 days left",
   * or null when the machine isn't due. "Overdue" only when a limit is passed, not just reached.
   */
  protected serviceFact(equipmentId: number): { text: string; overdue: boolean } | null {
    const item = this.dueById().get(equipmentId);
    if (!item) return null;
    const label = serviceLate(item) ? 'Service overdue' : 'Service due';
    return { text: `${label}: ${serviceDueRemaining(item)}`, overdue: item.overdue };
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

  /** A false alarm: close the defect without a repair. Held to confirm; optimistic, back on failure. */
  protected resolveDefect(defect: Defect): void {
    this.busy.set(true);
    const before = this.defects();
    this.defects.set(before.filter((item) => item.id !== defect.id));
    this.api
      .resolveDefect(defect.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => {
          this.notifications.success('Defect resolved');
          this.load(true);
        },
        error: (error: unknown) => {
          this.defects.set(before);
          this.showConflict(error);
        },
      });
  }

  /** Start is a click; Complete locks parts and labour, so it is held to confirm. */
  protected move(item: Intervention, status: 'in_progress' | 'done'): void {
    this.busy.set(true);
    this.replace({ ...item, status });
    this.api
      .updateIntervention(item.id, { status })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (updated) => {
          this.replace(updated);
          this.notifications.success(
            status === 'done' ? 'Intervention completed' : 'Intervention started',
          );
          this.load(true);
        },
        error: (error: unknown) => {
          this.replace(item);
          this.showConflict(error);
        },
      });
  }

  /** Runs the planner again; if it still leaves the machine without a revision, the card says so. */
  protected planNow(item: DueEquipment): void {
    if (this.planning()) return;
    this.planning.set(true);
    this.planErrors.update((errors) => ({ ...errors, [item.equipment_id]: '' }));
    const showError = (message: string) =>
      this.planErrors.update((errors) => ({ ...errors, [item.equipment_id]: message }));
    this.load(
      true,
      () => {
        if (this.unplannedDue().some((due) => due.equipment_id === item.equipment_id)) {
          showError('A revision could not be planned yet. Try again.');
        }
      },
      (error) =>
        showError(asConflict(error)?.detail ?? 'A revision could not be planned. Try again.'),
    );
    this.request?.add(() => this.planning.set(false));
  }

  protected openCosts(item: Intervention): void {
    this.dialog.open<InterventionDialog, InterventionDialogData>(
      InterventionDialog,
      editDialogConfig(
        {
          intervention: item,
          equipmentName: this.equipmentName(item.equipment_id),
          changed: (updated) => this.replace(updated),
        },
        false,
      ),
    );
  }

  private replace(updated: Intervention): void {
    this.interventions.update((items) =>
      items.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  /** 409s are not shown by the interceptor; everything else already was. */
  private showConflict(error: unknown): void {
    const conflict = asConflict(error);
    if (conflict) this.notifications.error(conflict.detail);
  }
}
