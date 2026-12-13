import { DecimalPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { debounced } from '../../shared/debounce/debounced';
import { HoldToConfirm } from '../../shared/hold-to-confirm/hold-to-confirm';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { SortOption, sortItems } from '../../shared/list-toolbar/sort';
import { MapAttribution } from '../../shared/mini-map/map-attribution';
import { MiniMap } from '../../shared/mini-map/mini-map';
import { MiniMapScene } from '../../shared/mini-map/mini-map-renderer';
import { latestPositionsSignal, machineCount, placeScene, positionsByLocation } from '../../shared/mini-map/scenes';
import { PageHeader } from '../../shared/page-header/page-header';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { DepotDialog } from './depot-dialog';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { Location, LocationKind } from './locations.models';
import { LocationsService } from './locations.service';
import { MiniMapRenderer } from '../../shared/mini-map/mini-map-renderer';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-locations-page',
  imports: [
    DecimalPipe,
    FormsModule,
    HoldToConfirm,
    ListToolbar,
    MapAttribution,
    MatButtonModule,
    MatFormFieldModule,
    MatPaginatorModule,
    MatSelectModule,
    MiniMap,
    PageHeader,
    RouterLink,
    RowCard,
    Skeleton,
  ],
  templateUrl: './locations.page.html',
  styleUrl: './locations.page.scss',
})
export class LocationsPage {
  private readonly api = inject(LocationsService);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  private readonly miniMaps = inject(MiniMapRenderer);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly roles = inject(RoleService);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sortOptions: SortOption[] = [
    { value: 'name', label: 'Name' },
    { value: 'kind', label: 'Kind' },
  ];
  /** Where the machines are, for the mini maps; refreshed every 30 s. */
  private readonly positions = latestPositionsSignal();
  protected readonly items = signal<Location[]>([]);
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly kind = signal<LocationKind | ''>('');
  protected readonly sort = signal('name');
  protected readonly pageIndex = signal(0);
  protected readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    const kind = this.kind();
    return this.items().filter(
      (item) =>
        (!kind || item.kind === kind) &&
        (item.name.toLowerCase().includes(search) || item.address.toLowerCase().includes(search)),
    );
  });
  protected readonly visible = computed(() => {
    const items = this.filtered();
    // Depots first when sorting by kind, then by name.
    const sorted =
      this.sort() === 'kind'
        ? sortItems(items, (item) => (item.kind === 'depot' ? '0' : '1') + item.name)
        : sortItems(items, (item) => item.name);
    const start = this.pageIndex() * PAGE_SIZE;
    return sorted.slice(start, start + PAGE_SIZE);
  });
  protected readonly countText = computed(() => {
    const total = this.items().length;
    const shown = this.filtered().length;
    const noun = total === 1 ? 'location' : 'locations';
    return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
  });
  /** Each location's mini-map scene and the number of machines there. */
  protected readonly maps = computed(() => {
    const byLocation = positionsByLocation(this.positions());
    return new Map<number, { scene: MiniMapScene; machines: number; label: string }>(
      this.items().map((item) => {
        const here = byLocation.get(item.id) ?? [];
        const label = `Map of ${item.name} with ${machineCount(here.length)}`;
        return [item.id, { scene: placeScene(item, here), machines: here.length, label }];
      }),
    );
  });
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  constructor() {
    // The card pictures need a hidden map: build it while the list request is on its way.
    this.miniMaps.warm();
    // A new search, filter or sort starts again from the first page; a reload or a delete doesn't.
    effect(() => {
      this.query();
      this.kind();
      this.sort();
      untracked(() => this.pageIndex.set(0));
    });
    // When the list shrinks under the current page (its last row deleted), show the last page there is.
    effect(() => {
      const last = Math.max(0, Math.ceil(this.filtered().length / PAGE_SIZE) - 1);
      if (untracked(this.pageIndex) > last) this.pageIndex.set(last);
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (items) => this.items.set(items),
        error: () => this.failed.set(true),
      });
  }

  protected edit(location: Location | null = null): void {
    if (location?.kind === 'site' || !this.roles.can('locations.manage')) return;
    this.dialog
      .open<DepotDialog, Location | null, Location>(DepotDialog, editDialogConfig(location, true))
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) {
          this.error.set('');
          this.load();
        }
      });
  }

  protected machinesText(location: Location, count: number): string {
    return `${machineCount(count)} ${location.kind === 'depot' ? 'parked' : 'on site'}`;
  }

  protected page(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
  }

  /** Confirmed by holding the button. Optimistic: the row goes at once and comes back on failure. */
  protected remove(location: Location): void {
    if (this.busy() || location.kind !== 'depot' || !this.roles.can('locations.manage')) return;
    this.busy.set(true);
    this.error.set('');
    const before = this.items();
    this.items.set(before.filter((item) => item.id !== location.id));
    this.api
      .delete(location.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => this.notifications.success('Depot deleted'),
        error: (error: unknown) => {
          this.items.set(before);
          this.error.set(asConflict(error)?.detail ?? 'Depot could not be deleted.');
        },
      });
  }
}
