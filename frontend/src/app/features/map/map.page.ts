import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { EquipmentStatus } from '../equipment/equipment.models';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { FleetMap, FleetMapMarker } from './fleet-map';
import { MachineMarker } from './map.models';
import { MapService } from './map.service';

/** The GPS simulator and real trackers report every few seconds; the map follows them. */
const REFRESH_MS = 5_000;

/** Legend order: the same order as the status filter. */
const STATUS_ORDER: EquipmentStatus[] = ['available', 'reserved', 'in_service', 'defective', 'retired'];

@Component({
  selector: 'app-map-page',
  imports: [Skeleton, 
    FleetMap,
    ListToolbar,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    PageHeader,
    StatusBadge,
  ],
  templateUrl: './map.page.html',
  styleUrl: './map.page.scss',
})
export class MapPage {
  private readonly mapService = inject(MapService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly items = signal<MachineMarker[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly type = signal('');
  protected readonly status = signal<EquipmentStatus | ''>('');
  protected readonly location = signal('');
  protected readonly offlineOnly = signal(false);

  protected readonly locations = computed(() => {
    const locations = new Map(
      this.items().flatMap((item) =>
        item.location ? [[item.location.id, item.location] as const] : [],
      ),
    );
    return [...locations.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly types = computed(() =>
    [
      ...new Set(
        this.items().flatMap((item) => (item.equipment_type ? [item.equipment_type] : [])),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );
  protected readonly filtered = computed(() => {
    const type = this.type();
    const status = this.status();
    const location = this.location();
    const offlineOnly = this.offlineOnly();
    return this.items().filter(
      (item) =>
        (!type || item.equipment_type === type) &&
        (!status || item.equipment_status === status) &&
        (!location || String(item.location?.id ?? '') === location) &&
        (!offlineOnly || item.is_offline),
    );
  });
  /** Machines on the map whose tracker stopped reporting. */
  protected readonly offlineCount = computed(() => this.filtered().filter((item) => item.is_offline).length);
  /** One legend entry per status shown on the map, with its machine count. */
  protected readonly legend = computed(() => {
    const counts = new Map<EquipmentStatus, number>();
    for (const item of this.filtered()) {
      counts.set(item.equipment_status, (counts.get(item.equipment_status) ?? 0) + 1);
    }
    return STATUS_ORDER.filter((status) => counts.has(status)).map((status) => ({
      status,
      count: counts.get(status)!,
    }));
  });
  protected readonly markers = computed<FleetMapMarker[]>(() =>
    this.filtered().map((item) => ({
      equipmentId: item.equipment_id,
      name: item.equipment_name,
      status: item.equipment_status,
      lat: item.lat,
      lng: item.lng,
      offline: item.is_offline,
      lastSeen: item.recorded_at,
    })),
  );

  constructor() {
    this.load(true);
    const timer = setInterval(() => this.load(false), REFRESH_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /** The first load shows the loading bar and an error state on failure; later refreshes stay
   * quiet and simply keep the last known positions if the request fails. */
  /** Set while a request is out: a slow backend must not stack refreshes or answer out of order. */
  private busy = false;

  protected load(initial: boolean): void {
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
          // A refresh that works after a failed first load replaces the error with the map.
          this.failed.set(false);
          this.items.set(positions);
        },
        error: () => {
          if (initial) this.failed.set(true);
        },
      });
  }

  protected clearFilters(): void {
    this.type.set('');
    this.status.set('');
    this.location.set('');
    this.offlineOnly.set(false);
  }

  protected goToEquipment(equipmentId: number): void {
    this.router.navigate(['/equipment', equipmentId]);
  }
}
