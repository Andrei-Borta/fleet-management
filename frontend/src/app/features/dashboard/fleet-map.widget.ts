import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { EquipmentStatus } from '../equipment/equipment.models';
import { FleetMap, FleetMapMarker } from '../map/fleet-map';
import { LatestPosition } from '../map/map.models';
import { MapService } from '../map/map.service';

const REFRESH_MS = 5_000;
const STATUS_ORDER: EquipmentStatus[] = ['available', 'reserved', 'in_service', 'defective', 'retired'];

/** Where the fleet is right now: a compact fleet map on the dashboard, linked to the full map page. */
@Component({
  selector: 'app-fleet-map-widget',
  imports: [FleetMap, MatButtonModule, RouterLink, Skeleton, StatusBadge],
  template: `
    <section class="card" aria-labelledby="dash-map-heading" data-testid="dashboard-map">
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">map</span>
        <h2 id="dash-map-heading">Fleet map</h2>
        @if (!loading() && !failed()) {
          <span class="count-tag num" data-testid="dashboard-map-count">{{ positions().length }}</span>
        }
        <span class="spacer"></span>
        <a class="header-link" routerLink="/map">Open map<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
      </div>
      <div class="map-well">
        @if (loading()) {
          <app-skeleton shape="block" label="Loading fleet map" />
        } @else if (failed()) {
          <div class="empty-state">
            <p>The fleet map could not be loaded.</p>
            <button mat-stroked-button (click)="load()">Retry</button>
          </div>
        } @else if (positions().length === 0) {
          <div class="empty-state">
            <span class="material-symbols-rounded" aria-hidden="true">location_off</span>
            <p>No machine has sent a position yet.</p>
          </div>
        } @else {
          <app-fleet-map compact [markers]="markers()" (viewDetails)="open($event)" />
        }
      </div>
      @if (legend().length) {
        <ul class="legend" aria-label="Machines by status">
          @for (item of legend(); track item.status) {
            <li><app-status-badge [status]="item.status" /><span class="num">{{ item.count }}</span></li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host { display: flex; }
    .card { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .map-well {
      position: relative;
      flex: 1;
      min-height: 20rem;
      margin: 0 calc(-1 * var(--space-4));
      border-block: 1px solid var(--color-border-soft);
      overflow: hidden;
    }
    app-fleet-map { position: absolute; inset: 0; min-height: 0; }
    .empty-state { height: 100%; display: grid; place-content: center; justify-items: center; }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
      margin: 0;
      padding: var(--space-3) 0 0;
      list-style: none;
    }
    .legend li { display: inline-flex; align-items: center; gap: var(--space-2); color: var(--color-text-muted); }
  `,
})
export class FleetMapWidget {
  private readonly mapService = inject(MapService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly positions = signal<LatestPosition[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  protected readonly markers = computed<FleetMapMarker[]>(() =>
    this.positions().map((p) => ({
      equipmentId: p.equipment_id,
      name: p.equipment_name,
      status: p.equipment_status,
      lat: p.lat,
      lng: p.lng,
      offline: p.is_offline,
      lastSeen: p.recorded_at,
    })),
  );
  protected readonly legend = computed(() => {
    const counts = new Map<EquipmentStatus, number>();
    for (const p of this.positions()) counts.set(p.equipment_status, (counts.get(p.equipment_status) ?? 0) + 1);
    return STATUS_ORDER.filter((s) => counts.has(s)).map((status) => ({ status, count: counts.get(status)! }));
  });

  constructor() {
    this.load();
    // Live like the map page; a refresh that fails keeps the last positions on screen.
    const timer = setInterval(() => this.load(false), REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /** Set while a request is out: a slow backend must not stack refreshes or answer out of order. */
  private busy = false;

  protected load(initial = true): void {
    if (this.busy && !initial) return;
    this.busy = true;
    if (initial) {
      this.loading.set(true);
      this.failed.set(false);
    }
    this.mapService
      .latestPositions()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy = false;
          if (initial) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (positions) => {
          this.failed.set(false);
          this.positions.set(positions);
        },
        error: () => {
          if (initial) this.failed.set(true);
        },
      });
  }

  protected open(equipmentId: number): void {
    this.router.navigate(['/equipment', equipmentId]);
  }
}
