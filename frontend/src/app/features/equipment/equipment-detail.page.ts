import { CurrencyPipe, DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { EquipmentHero } from '../../shared/equipment-hero/equipment-hero';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Intervention } from '../maintenance/maintenance.models';
import { MaintenanceForecast } from '../recommendations/recommendations.models';
import { forecastBasis, RecommendationsService } from '../recommendations/recommendations.service';
import { Reservation } from '../reservations/reservations.models';
import { TransferRequestDialog } from '../transfers/transfer-request-dialog';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { Transfer } from '../transfers/transfers.models';
import { Equipment } from './equipment.models';
import { EquipmentService } from './equipment.service';
import { serviceDueInDays } from './service-due-days';

import { LatestPosition } from '../map/map.models';
import { MapService } from '../map/map.service';

/** The trackers report every few seconds. */
const GPS_REFRESH_MS = 5_000;

@Component({
  selector: 'app-equipment-detail-page',
  imports: [Skeleton, 
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    EquipmentHero,
    MatButtonModule,
    MatTabsModule,
    PageHeader,
    RouterLink,
    StatusBadge,
    TitleCasePipe,
  ],
  templateUrl: './equipment-detail.page.html',
  styles: `
    .gps { display: inline-flex; align-items: center; gap: var(--space-2); }
    .gps.offline { color: var(--color-text-muted); }
    .live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--status-available-dot); }
    .ring { width: 10px; height: 10px; border: 2px dashed var(--color-text-muted); border-radius: 50%; }
    .hero {
      margin-bottom: var(--space-3);
    }
    .hero-note {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      align-self: flex-start;
      margin: 0;
      padding: 4px 10px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      font-size: var(--text-caption);
      color: var(--color-text-2);
    }
    .hero-note .material-symbols-rounded {
      font-size: var(--icon-sm);
      color: var(--status-defective-dot);
    }
    .tab-content {
      padding: var(--space-4) 0;
    }
    dl {
      margin: 0;
      row-gap: var(--space-4);
    }
    dt {
      color: var(--color-text-muted);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      padding: var(--space-3) 0;
      border-bottom: 1px solid var(--color-border);
      overflow-wrap: anywhere;
    }
  `,
})
export class EquipmentDetailPage {
  private readonly service = inject(EquipmentService);
  private readonly dialog = inject(MatDialog);
  private readonly recommendations = inject(RecommendationsService);
  private readonly mapService = inject(MapService);
  protected readonly roles = inject(RoleService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
  protected readonly hasSiteDetails = inject(Router).config.some(
    (route) => route.path === 'sites/:id',
  );

  protected readonly equipment = signal<Equipment | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly reservations = signal<Reservation[] | null>(null);
  protected readonly loadingReservations = signal(false);
  protected readonly reservationsFailed = signal(false);
  protected readonly interventions = signal<Intervention[] | null>(null);
  protected readonly loadingInterventions = signal(false);
  protected readonly interventionsError = signal('');
  protected readonly transfers = signal<Transfer[] | null>(null);
  protected readonly loadingTransfers = signal(false);
  protected readonly transfersFailed = signal(false);
  /** Predicted next service from recent usage; null until loaded or when there is none. */
  protected readonly forecast = signal<MaintenanceForecast | null>(null);
  protected readonly forecastBasis = forecastBasis;
  /** The machine's latest GPS fix; undefined while loading or when it can't be read, null if none. */
  protected readonly gps = signal<LatestPosition | null | undefined>(undefined);

  constructor() {
    this.load();
    this.loadForecast();
    this.loadGps();
  }

  /**
   * Optional: if the position can't be loaded the row just shows a dash. Follows the tracker every
   * few seconds, like the maps; a tick is skipped while the last request is still out.
   */
  private loadGps(): void {
    let busy = false;
    const read = () => {
      if (busy) return;
      busy = true;
      this.mapService
        .latestPositionOf(Number(this.id))
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => (busy = false)),
        )
        .subscribe({
          next: (rows) => this.gps.set(rows[0] ?? null),
          error: () => this.gps.set(undefined),
        });
    };
    read();
    const timer = setInterval(read, GPS_REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /** Optional: if the forecast can't be loaded the row just shows a dash. */
  private loadForecast(): void {
    this.recommendations
      .maintenanceForecast()
      .pipe(
        catchError(() => of([] as MaintenanceForecast[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) =>
        this.forecast.set(items.find((item) => String(item.equipment_id) === this.id) ?? null),
      );
  }

  protected serviceInterval(item: Equipment): string {
    const parts = [
      item.service_interval_days !== null ? `${item.service_interval_days} d` : null,
      item.service_interval_hours !== null ? `${item.service_interval_hours} h` : null,
    ].filter((part) => part !== null);
    return parts.length ? parts.join(' / ') : '—';
  }

  /**
   * Days until the next service, matching "Predicted next service" in Details: negative while the
   * calendar interval is late, otherwise the forecast (the earlier of days and engine hours), else
   * the calendar interval alone.
   */
  protected nextServiceInDays(item: Equipment): number | null {
    const calendar = serviceDueInDays(item);
    const predicted = this.forecast()?.predicted_service_date;
    if (!predicted || (calendar !== null && calendar < 0)) return calendar;
    const [year, month, day] = predicted.split('-').map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((new Date(year, month - 1, day).getTime() - today.getTime()) / 86_400_000));
  }

  protected hoursSinceService(item: Equipment): number | null {
    return item.last_service_hours === null
      ? null
      : Math.max(0, item.engine_hours - item.last_service_hours);
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .get(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (equipment) => this.equipment.set(equipment),
        error: () => this.failed.set(true),
      });
  }

  protected loadTab(index: number): void {
    if (index === 1 && this.reservations() === null && !this.loadingReservations()) {
      this.loadReservations();
    }
    if (index === 2 && this.interventions() === null && !this.loadingInterventions()) {
      this.loadInterventions();
    }
    if (index === 3 && this.transfers() === null && !this.loadingTransfers()) {
      this.loadTransfers();
    }
  }

  protected requestTransfer(): void {
    const equipment = this.equipment();
    if (!equipment) return;
    this.dialog
      .open(TransferRequestDialog, editDialogConfig({ equipment }, false))
      .afterClosed()
      .subscribe((transfer) => {
        if (transfer) this.loadTransfers();
      });
  }

  protected loadTransfers(): void {
    this.loadingTransfers.set(true);
    this.transfersFailed.set(false);
    this.service
      .transfers(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingTransfers.set(false)),
      )
      .subscribe({
        next: (transfers) => this.transfers.set(transfers),
        error: () => this.transfersFailed.set(true),
      });
  }

  protected loadReservations(): void {
    this.loadingReservations.set(true);
    this.reservationsFailed.set(false);
    this.service
      .reservations(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingReservations.set(false)),
      )
      .subscribe({
        next: (reservations) => this.reservations.set(reservations),
        error: () => this.reservationsFailed.set(true),
      });
  }

  protected loadInterventions(): void {
    this.loadingInterventions.set(true);
    this.interventionsError.set('');
    this.service
      .interventions(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingInterventions.set(false)),
      )
      .subscribe({
        next: (interventions) => this.interventions.set(interventions),
        error: (error: unknown) => {
          const unavailable =
            error instanceof HttpErrorResponse && error.status === HttpStatusCode.NotFound;
          this.interventionsError.set(
            unavailable
              ? 'Maintenance history is unavailable on this server.'
              : 'Maintenance history could not be loaded.',
          );
        },
      });
  }
}
