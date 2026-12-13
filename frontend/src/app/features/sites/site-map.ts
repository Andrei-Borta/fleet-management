import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { finalize, forkJoin, of } from 'rxjs';

import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment, EquipmentStatus } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { FleetMap, FleetMapMarker, lastSeenText } from '../map/fleet-map';
import { LatestPosition } from '../map/map.models';
import { MapService } from '../map/map.service';
import { Site } from './sites.models';

const REFRESH_MS = 5_000;
/** The site's machine list changes rarely (a transfer); it is re-read this often. */
const EQUIPMENT_REFRESH_MS = 60_000;

interface SiteMachine {
  id: number;
  name: string;
  status: EquipmentStatus;
  /** "live", "offline" (with when it was last seen) or "none" (never sent a position). */
  tracker: 'live' | 'offline' | 'none';
  lastSeen: string | null;
}

/** "On site now": the site's work area with only its own machines, live, and who is where. */
@Component({
  selector: 'app-site-map',
  imports: [FleetMap, MatButtonModule, RouterLink, Skeleton, StatusBadge],
  template: `
    <section class="card" aria-labelledby="site-map-heading" data-testid="site-map" [attr.aria-busy]="loading()">
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">location_on</span>
        <h2 id="site-map-heading">On site now</h2>
        @if (!loading() && !failed()) {
          <span class="summary" data-testid="site-map-summary">{{ summary() }}</span>
        }
      </div>
      @if (loading()) {
        <app-skeleton shape="block" label="Loading site map" />
      } @else if (failed()) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">error</span>
          <p>Machines on this site could not be loaded.</p>
          <button mat-stroked-button (click)="load(true)">Retry</button>
        </div>
      } @else {
        <div class="map-well">
          <app-fleet-map
            compact
            [markers]="markers()"
            [boundary]="site().boundary ?? null"
            [center]="center()"
            (viewDetails)="open($event)"
          />
        </div>
        @if (machines().length) {
          <ul class="machines" aria-label="Machines on this site">
            @for (machine of machines(); track machine.id) {
              <li [attr.data-testid]="'site-map-machine-' + machine.id">
                <a class="name" [routerLink]="['/equipment', machine.id]">{{ machine.name }}</a>
                <app-status-badge [status]="machine.status" />
                @if (machine.tracker === 'offline' && machine.lastSeen) {
                  <span class="tracker offline"><span class="ring" aria-hidden="true"></span>Offline · last seen {{ time(machine.lastSeen) }}</span>
                } @else if (machine.tracker === 'none') {
                  <span class="tracker">No position yet</span>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="text-muted none" role="status">No machines on this site right now.</p>
        }
      }
    </section>
  `,
  styles: `
    .card-header { flex-wrap: wrap; row-gap: var(--space-1); }
    .summary { color: var(--color-text-muted); font-size: var(--text-caption); }
    .map-well {
      position: relative;
      height: clamp(16rem, 50dvh, 26rem);
      margin: 0 calc(-1 * var(--space-4));
      border-block: 1px solid var(--color-border-soft);
      overflow: hidden;
      isolation: isolate;
    }
    app-fleet-map { position: absolute; inset: 0; min-height: 0; }
    .machines {
      display: grid;
      gap: var(--space-2);
      margin: 0;
      padding: var(--space-3) 0 0;
      list-style: none;
    }
    .machines li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-3);
      min-width: 0;
    }
    .name { font-weight: 500; overflow-wrap: anywhere; }
    .tracker {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      color: var(--color-text-muted);
      font-size: var(--text-caption);
    }
    .ring {
      width: 10px;
      height: 10px;
      border: 2px dashed var(--color-text-muted);
      border-radius: 50%;
    }
    .none { margin: var(--space-3) 0 0; }
  `,
})
export class SiteMap {
  readonly site = input.required<Site>();
  private readonly mapService = inject(MapService);
  private readonly equipmentService = inject(EquipmentService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly positions = signal<LatestPosition[]>([]);
  private readonly equipment = signal<Equipment[]>([]);
  /** When the machine list was last read (ms), and whether a refresh is out. */
  private equipmentReadAt = 0;
  private refreshing = false;
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  protected readonly center = computed<[number, number] | null>(() => {
    const { lat, lng } = this.site();
    return lat != null && lng != null ? [lng, lat] : null;
  });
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
  /** Every machine on the site: those with a fix first (live, then offline), then those without. */
  protected readonly machines = computed<SiteMachine[]>(() => {
    const tracked = this.positions().map<SiteMachine>((p) => ({
      id: p.equipment_id,
      name: p.equipment_name,
      status: p.equipment_status,
      tracker: p.is_offline ? 'offline' : 'live',
      lastSeen: p.recorded_at,
    }));
    const seen = new Set(tracked.map((machine) => machine.id));
    const untracked = this.equipment()
      .filter((item) => !seen.has(item.id) && item.status !== 'retired')
      .map<SiteMachine>((item) => ({ id: item.id, name: item.name, status: item.status, tracker: 'none', lastSeen: null }));
    const order = { live: 0, offline: 1, none: 2 };
    return [...tracked, ...untracked].sort((a, b) => order[a.tracker] - order[b.tracker] || a.name.localeCompare(b.name));
  });
  protected readonly summary = computed(() => {
    const machines = this.machines();
    const count = (tracker: SiteMachine['tracker']) => machines.filter((m) => m.tracker === tracker).length;
    const tracked = machines.length - count('none');
    const parts = [`${tracked} ${tracked === 1 ? 'machine' : 'machines'}`, `${count('live')} live`, `${count('offline')} offline`];
    if (count('none')) parts.push(`${count('none')} no position yet`);
    return parts.join(' · ');
  });

  constructor() {
    // Reload when the page shows another site.
    const locationId = computed(() => this.site().location_id);
    effect(() => {
      locationId();
      untracked(() => this.load(true));
    });
    const timer = setInterval(() => this.refresh(), REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  protected load(initial: boolean): void {
    const locationId = this.site().location_id;
    if (locationId == null) {
      this.loading.set(false);
      return;
    }
    if (initial) {
      this.loading.set(true);
      this.failed.set(false);
    }
    forkJoin({
      positions: this.mapService.latestPositions(locationId),
      equipment: this.equipmentService.list(locationId),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ positions, equipment }) => {
          this.failed.set(false);
          this.positions.set(positions);
          this.equipment.set(equipment);
          this.equipmentReadAt = Date.now();
        },
        error: () => this.failed.set(true),
      });
  }

  /**
   * Every few seconds the positions, and every minute the machine list too, so a machine that left
   * drops off. Quiet: a failed refresh keeps the last ones. Skipped while one is still out.
   */
  private refresh(): void {
    const locationId = this.site().location_id;
    if (locationId == null || this.loading() || this.failed() || this.refreshing) return;
    this.refreshing = true;
    const withEquipment = Date.now() - this.equipmentReadAt >= EQUIPMENT_REFRESH_MS;
    forkJoin({
      positions: this.mapService.latestPositions(locationId),
      equipment: withEquipment ? this.equipmentService.list(locationId) : of(null),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => (this.refreshing = false)),
      )
      .subscribe({
        next: ({ positions, equipment }) => {
          this.positions.set(positions);
          if (equipment) {
            this.equipment.set(equipment);
            this.equipmentReadAt = Date.now();
          }
        },
        error: () => undefined,
      });
  }

  protected time(iso: string): string {
    return lastSeenText(iso);
  }

  protected open(equipmentId: number): void {
    this.router.navigate(['/equipment', equipmentId]);
  }
}
