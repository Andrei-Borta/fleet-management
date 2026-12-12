import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { finalize, forkJoin } from 'rxjs';

import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { RowCard } from '../../shared/row-card/row-card';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { Site } from '../sites/sites.models';
import { SitesService } from '../sites/sites.service';
import { UsageRead } from './operations.models';
import { OperationsService } from './operations.service';

const PAGE_SIZE = 20;

interface UsageGroup {
  equipment_id: number;
  site_id: number;
  hours: number;
  fuel: number;
  entries: number;
}

/** The Hours and fuel tab: totals per machine and site and the history, newest first. */
@Component({
  selector: 'app-usage-log',
  imports: [
    DatePipe,
    DecimalPipe,
    EquipmentImage,
    FormsModule,
    ListToolbar,
    MatButtonModule,
    MatFormFieldModule,
    MatPaginatorModule,
    MatSelectModule,
    RowCard,
    Skeleton,
  ],
  templateUrl: './usage-log.html',
  styleUrl: './usage-log.scss',
})
export class UsageLog {
  private readonly api = inject(OperationsService);
  private readonly equipmentApi = inject(EquipmentService);
  private readonly sitesApi = inject(SitesService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly equipment = signal<Equipment[]>([]);
  /** Every site, archived ones included, so past entries keep their site name. */
  protected readonly sites = signal<Site[]>([]);
  protected readonly items = signal<UsageRead[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly machineId = signal<number | null>(null);
  protected readonly siteId = signal<number | null>(null);
  protected readonly totalsPage = signal(0);
  protected readonly historyPage = signal(0);

  /** Machines and sites that have entries, for the filters. */
  protected readonly machineOptions = computed(() =>
    this.equipment().filter((machine) => this.items().some((item) => item.equipment_id === machine.id)),
  );
  protected readonly siteOptions = computed(() =>
    this.sites().filter((site) => this.items().some((item) => item.site_id === site.id)),
  );

  protected readonly filtered = computed(() =>
    this.items()
      .filter(
        (item) =>
          (this.machineId() === null || item.equipment_id === this.machineId()) &&
          (this.siteId() === null || item.site_id === this.siteId()),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id),
  );

  protected readonly totals = computed(() => {
    const groups = new Map<string, UsageGroup>();
    for (const item of this.filtered()) {
      const key = `${item.equipment_id}:${item.site_id}`;
      const group = groups.get(key) ?? { equipment_id: item.equipment_id, site_id: item.site_id, hours: 0, fuel: 0, entries: 0 };
      group.hours += item.hours;
      group.fuel += item.fuel_liters;
      group.entries += 1;
      groups.set(key, group);
    }
    return [...groups.values()].sort(
      (a, b) =>
        this.machineName(a.equipment_id).localeCompare(this.machineName(b.equipment_id)) ||
        this.siteName(a.site_id).localeCompare(this.siteName(b.site_id)),
    );
  });

  protected readonly countText = computed(() => {
    const hours = this.filtered().reduce((sum, item) => sum + item.hours, 0);
    const fuel = this.filtered().reduce((sum, item) => sum + item.fuel_liters, 0);
    return `${round(hours)} h · ${round(fuel)} L`;
  });

  protected readonly visibleTotals = computed(() => page(this.totals(), this.totalsPage()));
  protected readonly visibleHistory = computed(() => page(this.filtered(), this.historyPage()));

  constructor() {
    // A new filter starts both lists again from their first page.
    effect(() => {
      this.machineId();
      this.siteId();
      untracked(() => {
        this.totalsPage.set(0);
        this.historyPage.set(0);
      });
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    forkJoin({
      equipment: this.equipmentApi.list(),
      sites: this.sitesApi.list(true),
      usage: this.api.listUsage(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ equipment, sites, usage }) => {
          this.equipment.set(equipment);
          this.sites.set(sites);
          this.items.set(usage.items);
        },
        error: () => this.failed.set(true),
      });
  }

  protected machineType(id: number): string {
    return this.equipment().find((item) => item.id === id)?.type ?? 'generic';
  }

  protected machineName(id: number): string {
    return this.equipment().find((item) => item.id === id)?.name ?? `Equipment #${id}`;
  }

  protected siteName(id: number): string {
    return this.sites().find((item) => item.id === id)?.name ?? `Site #${id}`;
  }

  protected clearFilters(): void {
    this.machineId.set(null);
    this.siteId.set(null);
  }
}

function page<T>(items: readonly T[], index: number): T[] {
  return items.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE);
}

function round(value: number): string {
  return String(Math.round(value * 100) / 100);
}
