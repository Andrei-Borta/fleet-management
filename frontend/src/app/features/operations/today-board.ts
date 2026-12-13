import { DecimalPipe, DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';

import { NotificationService } from '../../core/notification.service';
import { debounced } from '../../shared/debounce/debounced';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { SortOption, sortItems } from '../../shared/list-toolbar/sort';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { Site } from '../sites/sites.models';
import { SitesService } from '../sites/sites.service';
import { ChecklistDialog, ChecklistDialogData } from './checklist-dialog';
import { ChecklistRead, UsageRead } from './operations.models';
import { UsageDialog, UsageDialogData } from './usage-dialog';
import { OperationsService } from './operations.service';
import { localToday, TodayState, todayStatus, TodayStatus } from './today-status';

const PAGE_SIZE = 20;
/** Status sort: what still needs doing first. */
const STATE_ORDER: Record<TodayState, number> = { not_checked: 0, blocked: 1, in_workshop: 2, checked: 3 };

export interface TodayRow {
  machine: Equipment;
  status: TodayStatus;
  /** Hours logged for the machine today, on any site. */
  hoursToday: number;
}

/** The Today tab: every active machine with today's safety check and hours. */
@Component({
  selector: 'app-today-board',
  imports: [
    DecimalPipe,
    EquipmentImage,
    FormsModule,
    ListToolbar,
    MatButtonModule,
    MatFormFieldModule,
    MatPaginatorModule,
    MatSelectModule,
    RouterLink,
    RowCard,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './today-board.html',
  styleUrl: './today-board.scss',
})
export class TodayBoard {
  private readonly equipmentApi = inject(EquipmentService);
  private readonly sitesApi = inject(SitesService);
  protected readonly api = inject(OperationsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly sortOptions: SortOption[] = [
    { value: 'status', label: 'Status' },
    { value: 'name', label: 'Name' },
    { value: 'site', label: 'Site' },
  ];
  protected readonly machines = signal<Equipment[]>([]);
  protected readonly checklists = signal<ChecklistRead[]>([]);
  protected readonly usage = signal<UsageRead[]>([]);
  protected readonly sites = signal<Site[]>([]);
  protected readonly activeSites = computed(() => this.sites().filter((site) => !site.archived));
  /** The day the board was loaded for. */
  protected readonly day = signal(localToday());
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly state = signal<TodayState | ''>('');
  protected readonly siteId = signal<number | null>(null);
  protected readonly sort = signal('status');
  protected readonly pageIndex = signal(0);

  protected readonly rows = computed<TodayRow[]>(() => {
    const day = this.day();
    const hours = new Map<number, number>();
    for (const entry of this.usage()) {
      if (entry.date === day) hours.set(entry.equipment_id, (hours.get(entry.equipment_id) ?? 0) + entry.hours);
    }
    return this.machines()
      .filter((machine) => machine.status !== 'retired')
      .map((machine) => ({
        machine,
        status: todayStatus(machine, this.checklists()),
        hoursToday: hours.get(machine.id) ?? 0,
      }));
  });

  protected readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    const state = this.state();
    const site = this.activeSites().find((item) => item.id === this.siteId());
    const rows = this.rows().filter(
      (row) =>
        (!query ||
          row.machine.name.toLowerCase().includes(query) ||
          row.machine.serial_no.toLowerCase().includes(query)) &&
        (!state || row.status.state === state) &&
        (!site || (site.location_id !== null && row.machine.location?.id === site.location_id)),
    );
    switch (this.sort()) {
      case 'name':
        return sortItems(rows, (row) => row.machine.name);
      case 'site':
        return sortItems(rows, (row) => row.machine.location?.name ?? null);
      default:
        return sortItems(sortItems(rows, (row) => row.machine.name), (row) => STATE_ORDER[row.status.state]);
    }
  });

  protected readonly visible = computed(() => {
    const start = this.pageIndex() * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  protected readonly countText = computed(() => {
    const count = this.filtered().length;
    return `${count} ${count === 1 ? 'machine' : 'machines'}`;
  });

  constructor() {
    // A new search, filter or sort starts again from the first page.
    effect(() => {
      this.query();
      this.state();
      this.siteId();
      this.sort();
      untracked(() => this.pageIndex.set(0));
    });
    // A board left open overnight turns over to the new day: at local midnight while it is on
    // screen, and when the operator comes back to the tab or window.
    const onVisible = () => {
      if (this.document.visibilityState === 'visible' && localToday() !== this.day()) this.load();
    };
    const view = this.document.defaultView;
    this.document.addEventListener('visibilitychange', onVisible);
    view?.addEventListener('focus', onVisible);
    this.destroyRef.onDestroy(() => {
      this.document.removeEventListener('visibilitychange', onVisible);
      view?.removeEventListener('focus', onVisible);
      clearTimeout(this.midnight);
    });
    this.load();
  }

  private midnight?: ReturnType<typeof setTimeout>;

  /** Reloads just after the next local midnight. */
  private scheduleMidnight(): void {
    clearTimeout(this.midnight);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    this.midnight = setTimeout(() => this.load(true), next.getTime() - now.getTime());
  }

  /** Numbers each load, so only the newest one's answer is used (a slow one can land last). */
  private loadSeq = 0;

  load(quiet = false): void {
    const day = localToday();
    const seq = ++this.loadSeq;
    this.scheduleMidnight();
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    forkJoin({
      machines: this.equipmentApi.list(),
      checklists: this.api.listChecklists(day),
      usage: this.api.listUsage(),
      sites: this.sitesApi.list(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (seq === this.loadSeq) this.loading.set(false);
        }),
      )
      .subscribe({
        next: ({ machines, checklists, usage, sites }) => {
          if (seq !== this.loadSeq) return;
          this.day.set(day);
          this.machines.set(machines);
          this.checklists.set(checklists);
          this.usage.set(usage.items);
          this.sites.set(sites);
        },
        error: () => {
          if (!quiet && seq === this.loadSeq) this.failed.set(true);
        },
      });
  }

  /** Opens the safety check for a machine: a new one, or today's latest read-only. */
  protected openCheck(machine: Equipment, view: ChecklistRead | null = null): void {
    this.dialog
      .open<ChecklistDialog, ChecklistDialogData, ChecklistRead>(ChecklistDialog, editDialogConfig({ machine, view }, false))
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((checklist) => {
        if (!checklist) return;
        const blocks = checklist.items.some((item) => item.critical && !item.ok);
        // Show the result at once; the quiet reload then brings the machine's new status.
        this.checklists.update((items) => [checklist, ...items]);
        if (blocks) {
          this.machines.update((items) =>
            items.map((item) => (item.id === machine.id ? { ...item, status: 'defective' } : item)),
          );
        }
        this.notifications.success(blocks ? 'Machine blocked and reported to maintenance' : 'Safety check saved');
        this.load(true);
      });
  }

  /** Logs a machine's hours and fuel; today's entries show on its card at once. */
  protected openLog(machine: Equipment): void {
    this.dialog
      .open<UsageDialog, UsageDialogData, UsageRead>(
        UsageDialog,
        editDialogConfig({ machine, sites: this.activeSites() }, false),
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((entry) => {
        if (!entry) return;
        this.usage.update((items) => [entry, ...items]);
        this.notifications.success('Hours and fuel saved');
        this.load(true);
      });
  }

  protected clearFilters(): void {
    this.search.set('');
    this.state.set('');
    this.siteId.set(null);
  }

  protected page(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
  }

  protected failedText(row: TodayRow): string {
    return row.status.failed.length ? row.status.failed.join(', ') : 'Open critical defect';
  }
}
