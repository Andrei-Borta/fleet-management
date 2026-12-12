import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { PageHeader } from '../../shared/page-header/page-header';
import { ListToolbar } from '../../shared/list-toolbar/list-toolbar';
import { editDialogConfig } from '../../shared/edit-frame/edit-dialog-config';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { Equipment } from '../equipment/equipment.models';
import { Site } from '../sites/sites.models';
import { CalendarEvent } from './calendar.models';
import { CalendarService } from './calendar.service';
import { CalendarEventDialog } from './event-dialog';
import { Press } from '../../shared/press/press';

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function localIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function addDays(date: Date, count: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + count);
  return copy;
}
/** Sorts after any real date, for events without an end. */
const OPEN_END = '9999-12-31';

@Component({
  selector: 'app-calendar-page',
  imports: [Press, Skeleton, ListToolbar, 
    MatTableModule,
    MatPaginatorModule,
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatTooltipModule,
    PageHeader,
    EquipmentImage,
  ],
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.scss',
})

export class CalendarPage {
  private readonly api = inject(CalendarService);
  private readonly dialog = inject(MatDialog);
  private readonly refresh = new Subject<void>();
  protected readonly mode = signal<'week' | 'month'>('week');
  protected readonly anchor = signal(
    new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()),
  );
  protected readonly site = signal<number | null>(null);
  protected readonly type = signal('');
  protected readonly events = signal<CalendarEvent[]>([]);
  protected readonly equipment = signal<Equipment[]>([]);
  protected readonly sites = signal<Site[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly types = computed(() =>
    [...new Set(this.equipment().map((e) => e.type))].sort(),
  );
  protected readonly start = computed(() => {
    const a = this.anchor();
    const day = new Date(Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()));
    return this.mode() === 'month'
      ? new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1))
      : addDays(day, -((day.getUTCDay() + 6) % 7));
  });
  protected readonly days = computed(() => {
    const start = this.start();
    const count =
      this.mode() === 'week'
        ? 7
        : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    return Array.from({ length: count }, (_, i) => iso(addDays(start, i)));
  });
  protected readonly rows = computed(() =>
    this.equipment().filter(
      (e) =>
        (!this.type() || e.type === this.type()) &&
        (this.site() === null || this.events().some((event) => event.equipment.id === e.id)),
    ),
  );
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(20);
  protected readonly columns = computed(() => ['equipment', ...this.days()]);
  protected readonly visibleRows = computed(() =>
    this.rows().slice(this.pageIndex() * this.pageSize(), (this.pageIndex() + 1) * this.pageSize()),
  );
  protected readonly hasEvents = computed(() =>
    this.events().some((e) => !this.type() || e.equipment.type === this.type()),
  );
  constructor() {
    this.refresh
      .pipe(
        startWith(undefined),
        switchMap(() => {
          this.pageIndex.set(0);
          this.loading.set(true);
          this.failed.set(false);
          return forkJoin({
            events: this.api.events(this.days()[0], this.days().at(-1)!, this.site()),
            equipment: this.api.equipment(),
            sites: this.api.sites(),
          }).pipe(
            map((data) => ({ data, failed: false })),
            catchError(() => of({ data: null, failed: true })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.loading.set(false);
        this.failed.set(result.failed);
        if (result.data) {
          this.events.set(result.data.events);
          this.equipment.set(result.data.equipment);
          this.sites.set(result.data.sites);
        }
      });
  }
  protected load(): void {
    this.refresh.next();
  }
  protected navigate(direction: number): void {
    const a = this.anchor();
    this.anchor.set(
      this.mode() === 'week'
        ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + direction * 7)
        : new Date(a.getFullYear(), a.getMonth() + direction, 1),
    );
    this.load();
  }
  protected today(): void {
    this.anchor.set(new Date());
    this.load();
  }
  /**
   * Each machine's events packed into lanes: an event keeps one lane for its whole span, so a
   * long bar stays on one line and an overlapping event sits in the lane below it.
   */
  protected readonly lanes = computed(() => {
    const byMachine = new Map<number, CalendarEvent[][]>();
    const sorted = [...this.events()].sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id);
    for (const event of sorted) {
      const lanes = byMachine.get(event.equipment.id) ?? [];
      const free = lanes.find((lane) => (lane.at(-1)!.end ?? OPEN_END) < event.start);
      if (free) free.push(event);
      else lanes.push([event]);
      byMachine.set(event.equipment.id, lanes);
    }
    return byMachine;
  });

  protected lanesOf(id: number): CalendarEvent[][] {
    return this.lanes().get(id) ?? [];
  }

  protected inLane(lane: CalendarEvent[], day: string): CalendarEvent | null {
    return lane.find((e) => e.start <= day && (e.end === null || e.end >= day)) ?? null;
  }

  protected readonly todayIso = localIso(new Date());

  protected isWeekend(day: string): boolean {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    return weekday === 0 || weekday === 6;
  }

  /** Bars are drawn as one segment per day; the first and last visible segments get rounded ends. */
  protected isFirst(event: CalendarEvent, day: string): boolean {
    return event.start >= day || day === this.days()[0];
  }

  protected isLast(event: CalendarEvent, day: string): boolean {
    return (event.end !== null && event.end <= day) || day === this.days().at(-1);
  }

  /** Visible days from `day` to the event end, so the label can run across the whole bar. */
  protected spanFrom(event: CalendarEvent, day: string): number {
    const days = this.days();
    const last = event.end === null || event.end > days.at(-1)! ? days.length - 1 : days.indexOf(event.end);
    return Math.max(1, last - days.indexOf(day) + 1);
  }

  protected eventClass(event: CalendarEvent, day: string): string {
    const tone =
      event.type === 'transfer'
        ? 'transfer'
        : event.type === 'maintenance'
          ? event.status === 'done' ? 'done' : 'service'
          : event.status === 'pending' ? 'pending' : 'reserved';
    return ['event', tone, this.isFirst(event, day) ? 'first' : '', this.isLast(event, day) ? 'last' : '']
      .filter(Boolean)
      .join(' ');
  }

  protected icon(event: CalendarEvent): string {
    if (event.type === 'maintenance') return 'build';
    if (event.type === 'transfer') return 'local_shipping';
    return event.status === 'pending' ? 'schedule' : 'event';
  }

  protected label(event: CalendarEvent): string {
    if (event.type === 'maintenance') {
      if (event.status === 'in_progress') return 'Service · in progress';
      return event.status === 'done' ? 'Service done' : 'Service';
    }
    if (event.type === 'transfer') return event.site ? `Transfer · ${event.site.name}` : 'Transfer';
    const site = event.site?.name ?? 'Reservation';
    return event.status === 'pending' ? `${site} · pending` : site;
  }
  protected open(event: CalendarEvent): void {
    this.dialog.open(CalendarEventDialog, editDialogConfig(event, false));
  }
}
