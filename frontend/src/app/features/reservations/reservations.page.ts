import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatTabsModule } from '@angular/material/tabs';
import { MatPaginatorModule } from '@angular/material/paginator';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { RouterLink } from '@angular/router';
import { forkJoin, finalize } from 'rxjs';
import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { HoldToConfirm } from '../../shared/hold-to-confirm/hold-to-confirm';
import { formatDateRange, toLocalIsoDate } from '../../shared/date-utils';
import { PageHeader } from '../../shared/page-header/page-header';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { debounced } from '../../shared/debounce/debounced';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { SortOption, sortItems } from '../../shared/list-toolbar/sort';
import { RowCard } from '../../shared/row-card/row-card';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment } from '../equipment/equipment.models';
import { Site } from '../sites/sites.models';
import { TransfersInbox } from '../transfers/transfers-inbox';
import { Reservation, ReservationConflict, ReservationConflictBody } from './reservations.models';
import { ReservationsService } from './reservations.service';

@Component({
  selector: 'app-reservations-page',
  imports: [Skeleton, 
    HoldToConfirm,
    EquipmentImage,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ListToolbar,
    RowCard,
    MatTabsModule,
    MatTooltipModule,
    MatPaginatorModule,
    RouterLink,
    PageHeader,
    StatusBadge,
    TransfersInbox,
  ],
  templateUrl: './reservations.page.html',
  styleUrl: './reservations.page.scss',
})
export class ReservationsPage {
  private readonly api = inject(ReservationsService);
  private readonly feedback = inject(NotificationService);
  protected readonly roles = inject(RoleService);
  protected readonly outerTab = signal(0);
  protected readonly items = signal<Reservation[]>([]);
  protected readonly sites = signal<Site[]>([]);
  protected readonly equipment = signal<Equipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal('');
  /** What blocked the last approval: bookings and maintenance of the same machine. */
  protected readonly conflicts = signal<ReservationConflict[]>([]);
  protected readonly busy = signal<number | null>(null);
  protected readonly tab = signal(0);
  protected readonly site = signal<number | null>(null);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly sort = signal('start');
  protected readonly sortOptions: SortOption[] = [
    { value: 'start', label: 'Start date' },
    { value: 'machine', label: 'Machine' },
    { value: 'site', label: 'Site' },
  ];
  protected readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    return this.items().filter(
      (r) =>
        (this.tab() === 2 || r.status === (this.tab() === 0 ? 'pending' : 'approved')) &&
        (this.site() === null || r.site_id === this.site()) &&
        (!search ||
          this.equipmentName(r.equipment_id).toLowerCase().includes(search) ||
          this.siteName(r.site_id).toLowerCase().includes(search)),
    );
  });
  protected readonly sorted = computed(() => {
    const items = this.filtered();
    switch (this.sort()) {
      case 'machine':
        return sortItems(items, (r) => this.equipmentName(r.equipment_id));
      case 'site':
        return sortItems(items, (r) => this.siteName(r.site_id) + ' ' + r.start_date);
      default:
        return sortItems(items, (r) => r.start_date);
    }
  });
  protected readonly visible = computed(() =>
    this.sorted().slice(
      this.pageIndex() * this.pageSize(),
      (this.pageIndex() + 1) * this.pageSize(),
    ),
  );
  /** How far through its dates a booking is, 0–100, for the period bar. */
  protected progress(r: Reservation): number {
    const today = toLocalIsoDate(new Date());
    if (today < r.start_date) return 0;
    if (today > r.end_date) return 100;
    const start = new Date(r.start_date).getTime();
    const end = new Date(r.end_date).getTime() + 86_400_000;
    return Math.min(100, Math.max(0, Math.round(((Date.now() - start) / (end - start)) * 100)));
  }
  constructor() {
    // A new search or sort starts again from the first page.
    effect(() => {
      this.query();
      this.sort();
      untracked(() => this.pageIndex.set(0));
    });
    this.load();
  }
  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    forkJoin({ items: this.api.list(), sites: this.api.sites(true), equipment: this.api.equipment() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => {
          this.items.set(data.items);
          this.sites.set(data.sites);
          this.equipment.set(data.equipment);
          this.pageIndex.set(0);
        },
        error: () => this.failed.set(true),
      });
  }
  /** Tab counts follow the site filter. */
  protected countOf(status: Reservation['status']): number {
    const site = this.site();
    return this.items().filter((r) => r.status === status && (site === null || r.site_id === site))
      .length;
  }
  protected readonly dateRange = formatDateRange;
  protected equipmentOf(id: number): Equipment | undefined {
    return this.equipment().find((e) => e.id === id);
  }
  protected equipmentName(id: number): string {
    return this.equipment().find((e) => e.id === id)?.name ?? `Equipment #${id}`;
  }
  protected siteName(id: number): string {
    return this.sites().find((s) => s.id === id)?.name ?? `Site #${id}`;
  }
  protected canCancel(r: Reservation): boolean {
    // The MVP identifies request ownership by role, not by individual user.
    // Approved bookings can only be cancelled before they start (the backend refuses afterwards).
    return (
      this.roles.role() === 'site_manager' &&
      r.requested_by_role === 'site_manager' &&
      (r.status === 'pending' || (r.status === 'approved' && r.start_date > toLocalIsoDate(new Date())))
    );
  }
  /** One line per conflict, naming the booking's site from the reloaded list when it is there. */
  protected conflictText(conflict: ReservationConflict): string {
    if (conflict.kind === 'maintenance') {
      return conflict.end_date
        ? `Maintenance on ${this.dateRange(conflict.start_date, conflict.end_date)}`
        : `In maintenance since ${this.dateRange(conflict.start_date, conflict.start_date)}, no end date yet`;
    }
    const booking = this.items().find((item) => item.id === conflict.id);
    const where = booking ? ` at ${this.siteName(booking.site_id)}` : '';
    return `Booking #${conflict.id}${where}, ${this.dateRange(conflict.start_date, conflict.end_date ?? conflict.start_date)} (${conflict.status})`;
  }
  protected act(r: Reservation, action: 'approve' | 'reject' | 'cancel'): void {
    if (
      this.busy() !== null ||
      (action === 'cancel'
        ? !this.canCancel(r)
        : !this.roles.can('reservations.decide') || r.status !== 'pending')
    )
      return;
    // Reject and cancel arrive here only after a full hold on their button.
    this.submit(r, action);
  }
  private submit(r: Reservation, action: 'approve' | 'reject' | 'cancel'): void {
    // Check permissions again in case the role changed meanwhile.
    if (
      this.busy() !== null ||
      (action === 'cancel' ? !this.canCancel(r) : !this.roles.can('reservations.decide'))
    )
      return;
    this.busy.set(r.id);
    this.message.set('');
    this.conflicts.set([]);
    // Optimistic: the row shows its new status at once; a refusal reloads the list.
    const status = ({ approve: 'approved', reject: 'rejected', cancel: 'cancelled' } as const)[action];
    this.items.update((items) => items.map((item) => (item.id === r.id ? { ...item, status } : item)));
    this.api
      .act(r.id, action)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (updated) => {
          this.items.update((items) =>
            items.map((item) => (item.id === updated.id ? updated : item)),
          );
          this.pageIndex.set(0);
          this.feedback.success(`Reservation ${updated.status}`);
        },
        error: (error: unknown) => {
          // Other failures already get a snackbar from the error interceptor.
          const conflict = asConflict<ReservationConflictBody>(error);
          if (conflict) {
            this.message.set(conflict.detail);
            this.conflicts.set(conflict.conflicts ?? []);
          }
          // The request may have changed meanwhile (approved, cancelled, machine blocked).
          this.load();
        },
      });
  }
}
