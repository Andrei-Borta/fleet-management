import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';

import { formatDateRange } from '../../shared/date-utils';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { Reservation } from '../reservations/reservations.models';
import { Site } from '../sites/sites.models';
import { SitesService } from '../sites/sites.service';
import { DashboardService } from './dashboard.service';

/** Most recent requests listed on the dashboard; the reservations page has the rest. */
const RECENT_ROWS = 5;

@Component({
  selector: 'app-pending-requests-widget',
  imports: [EquipmentImage, MatButtonModule, MatProgressBarModule, RouterLink],
  template: `
    <section class="card" aria-labelledby="pending-heading" [attr.aria-busy]="loading()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading pending requests" />
      }
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">pending_actions</span>
        <h2 id="pending-heading">Pending requests</h2>
        <span class="spacer"></span>
        <a class="header-link" routerLink="/reservations">View requests<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
      </div>
      @if (failed()) {
        <div class="empty-state">
          <p>Pending requests could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (!loading() && count() === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          <p>No pending requests.</p>
        </div>
      } @else if (!loading()) {
        <p class="pending-figure"><span class="figure text-display num">{{ count() }}</span>
          {{ count() === 1 ? 'request awaiting approval' : 'requests awaiting approval' }}</p>
        <ul class="row-list" aria-label="Most recent requests">
          @for (request of recent(); track request.id) {
            <li data-testid="dashboard-pending-item">
              <app-equipment-image [type]="equipment(request.equipment_id)?.type ?? 'generic'" />
              <span class="row-main">
                <a class="row-link" routerLink="/reservations">{{ equipment(request.equipment_id)?.name ?? 'Equipment #' + request.equipment_id }}</a>
                <span class="row-sub">{{ siteName(request.site_id) }} · {{ dates(request.start_date, request.end_date) }}</span>
              </span>
              <span class="pending-tag">Pending</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host { display: flex; }
    section { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .pending-figure { display: flex; align-items: baseline; gap: var(--space-2); margin: 0 0 var(--space-2); color: var(--color-text-muted); font-size: var(--text-caption); }
    .pending-figure .figure { font: 600 var(--text-figure)/1 var(--font-heading); color: var(--color-text); }
    .row-list { margin: 0 calc(-1 * var(--space-4)); }
    .row-list li { position: relative; }
    .row-link::after { content: ''; position: absolute; inset: 0; }
    .pending-tag { display: inline-flex; align-items: center; gap: 6px; flex: none; height: 22px; padding: 0 8px; border-radius: 999px; background: var(--status-pending-bg); color: var(--status-pending-fg); font-size: var(--text-caption); font-weight: 500; }
    .pending-tag::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--status-pending-dot); }
  `,
})
export class PendingRequestsWidget {
  private readonly api = inject(DashboardService);
  private readonly equipmentApi = inject(EquipmentService);
  private readonly sitesApi = inject(SitesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = signal<Reservation[]>([]);
  private readonly machines = signal(new Map<number, Equipment>());
  private readonly sites = signal(new Map<number, Site>());
  protected readonly count = computed(() => this.requests().length);
  /** Newest first: reservation ids grow with each request. */
  protected readonly recent = computed(() =>
    [...this.requests()].sort((a, b) => b.id - a.id).slice(0, RECENT_ROWS),
  );
  protected readonly dates = formatDateRange;
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    this.load();
    // Names for the rows; without them the rows fall back to ids.
    forkJoin({
      equipment: this.equipmentApi.list().pipe(catchError(() => of([] as Equipment[]))),
      sites: this.sitesApi.list().pipe(catchError(() => of([] as Site[]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ equipment, sites }) => {
        this.machines.set(new Map(equipment.map((item) => [item.id, item])));
        this.sites.set(new Map(sites.map((site) => [site.id, site])));
      });
  }

  protected equipment(id: number): Equipment | undefined {
    return this.machines().get(id);
  }

  protected siteName(id: number): string {
    return this.sites().get(id)?.name ?? `Site #${id}`;
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.pendingRequests()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (requests) => this.requests.set(requests),
        error: () => this.failed.set(true),
      });
  }
}
