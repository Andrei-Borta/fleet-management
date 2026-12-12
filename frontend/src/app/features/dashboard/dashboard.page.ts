import { DecimalPipe, DOCUMENT, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { Skeleton } from '../../shared/skeleton/skeleton';
import {
  BarController,
  BarElement,
  CategoryScale,
  ChartData,
  ChartOptions,
  LinearScale,
  Plugin,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { catchError, finalize, forkJoin, of } from 'rxjs';

import { RoleService } from '../../core/role.service';
import { ThemeService } from '../../core/theme.service';
import { EquipmentHero } from '../../shared/equipment-hero/equipment-hero';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Equipment, EquipmentStatus } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { FleetPeriod, FleetStats } from './dashboard.models';
import { DashboardService, fleetPeriod, FleetPeriodPreset } from './dashboard.service';
import { PendingRequestsWidget } from './pending-requests.widget';
import { FleetMapWidget } from './fleet-map.widget';
import { ServiceDueWidget } from './service-due.widget';
import { ServiceForecastWidget } from './service-forecast.widget';
import { OperatingCostsWidget } from './operating-costs.widget';
import { pickSpotlights, Spotlight } from './spotlight';
import { Press } from '../../shared/press/press';
import { Swipe } from '../../shared/swipe/swipe';

/** Status → token family (`--status-<tone>-*`). */
const STATUS_TONE: Record<EquipmentStatus, string> = {
  available: 'available',
  reserved: 'reserved',
  in_service: 'service',
  defective: 'defective',
  retired: 'retired',
};
const STATUS_NAME: Record<EquipmentStatus, string> = {
  available: 'Available',
  reserved: 'Reserved',
  in_service: 'In workshop',
  defective: 'Defective',
  retired: 'Retired',
};
/** Equipment types shown as rows in the fleet status card; smaller types fold into "Other". */
const MAX_TYPE_ROWS = 6;

const LOAD_ANIMATION_MS = 600;
/** How long each top priority stays in the hero before the next one slides in. */
const CAROUSEL_INTERVAL_MS = 7000;

@Component({
  selector: 'app-dashboard-page',
  imports: [Swipe, Press, Skeleton, 
    PageHeader, StatusBadge, MatButtonModule, MatButtonToggleModule, RouterLink, BaseChartDirective, PendingRequestsWidget, FleetMapWidget, ServiceDueWidget, ServiceForecastWidget, OperatingCostsWidget,
    EquipmentHero, NgTemplateOutlet, TitleCasePipe, DecimalPipe,
  ],
  providers: [provideCharts({
    registerables: [BarController, BarElement, CategoryScale, LinearScale, Tooltip],
  })],
  template: `
    <app-page-header title="Dashboard" subtitle="Fleet overview">
      <a mat-stroked-button routerLink="/dashboard/costs">Site costs</a>
      @if (roles.can('reservations.request')) {
        <a mat-flat-button routerLink="/reservations/new"><span class="material-symbols-rounded" matButtonIcon aria-hidden="true">add</span>New reservation</a>
      }
    </app-page-header>
    <section aria-label="Fleet overview" [attr.aria-busy]="loading()">
      @if (loading() && !fleet()) {
        <div class="card"><app-skeleton data-testid="fleet-loading"  label="Loading fleet overview" /></div>
      } @else if (failed() && !fleet()) {
        <div class="card empty-state">
          <p>Fleet availability could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (fleet(); as data) {
        <ng-template #kpiTiles>
          <div class="stat-grid" data-testid="fleet-kpis">
            @for (kpi of kpis(); track kpi.label; let index = $index) {
              <div class="kpi stat-tile" [attr.data-testid]="kpi.testId">
                <span class="stat-label">
                  <span class="icon-chip material-symbols-rounded" [class]="kpi.tone ? 'tone-' + kpi.tone : ''" aria-hidden="true">{{ kpi.icon }}</span>
                  <span class="kpi-label">{{ kpi.label }}</span>
                </span>
                <span class="stat-value">
                  <span class="text-display num" aria-hidden="true">{{ displayedCounts()[index] }}</span>
                  <span class="visually-hidden">{{ kpi.value }}</span>
                  <span class="stat-unit">{{ kpi.unit }}</span>
                </span>
              </div>
            }
          </div>
        </ng-template>
        @if (spotlight(); as spot) {
          <div class="hero-carousel" role="group" aria-roledescription="carousel" aria-label="Top priorities"
            (appSwipe)="step($event)"
            (mouseenter)="paused.set(true)" (mouseleave)="paused.set(false)"
            (focusin)="paused.set(true)" (focusout)="paused.set(false)"
            (pointerdown)="touchPause($event, true)" (pointerup)="touchPause($event, false)"
            (pointercancel)="touchPause($event, false)">
          <app-equipment-hero
            class="hero"
            [class.slide]="sliding()"
            [class.back]="slideBack()"
            data-testid="dashboard-spotlight"
            [type]="spot.equipment.type"
            [name]="spot.equipment.name"
            [subtitle]="(spot.equipment.type | titlecase) + ' · ' + spot.equipment.serial_no"
            [photoAlt]="spot.equipment.type"
          >
            <span heroTags class="priority"><span class="pulse" aria-hidden="true"></span>Top priority</span>
            <app-status-badge heroTags [status]="spot.equipment.status" />
            <div heroNote class="spot-note">
              <span class="note-icon material-symbols-rounded" aria-hidden="true">{{ spotIcon(spot) }}</span>
              <span class="note-text">
                <span class="fact-label">{{ spotLabel(spot) }}</span>
                <span class="fact-value">{{ spotText(spot) }}</span>
              </span>
              @if (roles.canVisit('/maintenance')) {
                <a mat-stroked-button class="compact" routerLink="/maintenance">
                  <span class="material-symbols-rounded" matButtonIcon aria-hidden="true">build</span>Plan repair
                </a>
              } @else {
                <a mat-stroked-button class="compact" [routerLink]="['/equipment', spot.equipment.id]">View machine</a>
              }
            </div>
            <div heroFacts class="hero-fact">
              <span class="material-symbols-rounded" aria-hidden="true">location_on</span>
              <span><span class="fact-label">Location</span><span class="fact-value">{{ spot.equipment.location?.name ?? '—' }}</span></span>
            </div>
            <div heroFacts class="hero-fact">
              <span class="material-symbols-rounded" aria-hidden="true">speed</span>
              <span><span class="fact-label">Engine hours</span><span class="fact-value num">{{ spot.equipment.engine_hours | number: '1.0-1' }} h</span></span>
            </div>
            @if (spot.serviceDays !== null) {
              <div heroFacts class="hero-fact">
                <span class="material-symbols-rounded" aria-hidden="true">{{ spot.serviceDays < 0 ? 'warning' : 'schedule' }}</span>
                <span><span class="fact-label">Service</span><span class="fact-value">{{ daysText(spot.serviceDays) }}</span></span>
              </div>
            }
            @if (spotlights().length > 1) {
              <div heroFacts class="carousel-controls">
                <button mat-stroked-button class="carousel-arrow" type="button" aria-label="Previous priority" (appPress)="step(-1)">
                  <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
                </button>
                <span class="carousel-count num" aria-live="polite">{{ spotIndex() + 1 }} / {{ spotlights().length }}</span>
                <button mat-stroked-button class="carousel-arrow" type="button" aria-label="Next priority" (appPress)="step(1)">
                  <span class="material-symbols-rounded" aria-hidden="true">chevron_right</span>
                </button>
              </div>
            }
            <div heroStats><ng-container [ngTemplateOutlet]="kpiTiles" /></div>
          </app-equipment-hero>
          </div>
        } @else {
          <div class="hero-fallback"><ng-container [ngTemplateOutlet]="kpiTiles" /></div>
        }
        @if (data.total_equipment === 0) {
          <p class="text-muted">No equipment in the fleet yet.</p>
        }
      }
    </section>
    <div class="dash-grid">
      <app-fleet-map-widget class="span-7" />
      @if (fleet(); as data) {
          <section class="card fleet-status span-5" aria-labelledby="status-heading">
            <div class="card-header">
              <span class="card-icon material-symbols-rounded" aria-hidden="true">donut_small</span>
              <h2 id="status-heading">Fleet status</h2>
              <span class="spacer"></span>
              <a class="header-link" routerLink="/equipment">All machines<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
            </div>
            @if (data.total_equipment === 0) {
              <div class="empty-state"><p>No equipment to display.</p></div>
            } @else {
              <div class="ready">
                <span class="ready-figure">{{ readyPercent() }}<small>%</small></span>
                <span class="ready-caption">ready to work<b>{{ statusCount('available') }} of {{ data.total_equipment }} machines</b></span>
              </div>
              <div class="split" data-testid="fleet-status-bar" role="img" [attr.aria-label]="splitLabel()">
                @for (status of statuses; track status) {
                  @if (statusCount(status) > 0) {
                    <i [style.flex]="statusCount(status)" [style.background]="'var(--status-' + tone(status) + '-dot)'"></i>
                  }
                }
              </div>
              @if (typeRows().length) {
                <div class="type-rows" data-testid="fleet-status-types">
                  @for (row of typeRows(); track row.type) {
                    <div class="type-row">
                      <span class="type-name">{{ row.type | titlecase }}</span>
                      <span class="cells">
                        @for (machine of row.machines; track machine.id) {
                          <a class="cell" [routerLink]="['/equipment', machine.id]" [class]="'tone-' + tone(machine.status)"
                            [attr.aria-label]="machine.name + ', ' + statusName(machine.status)" [title]="machine.name + ' · ' + statusName(machine.status)"></a>
                        }
                      </span>
                      <span class="type-count num">{{ row.available }}/{{ row.machines.length }}</span>
                    </div>
                  }
                </div>
              }
              <ul class="status-list" aria-label="Status distribution">
                @for (status of statuses; track status) {
                  <li [class.zero]="statusCount(status) === 0"><app-status-badge [status]="status" /><span class="num">{{ statusCount(status) }}</span></li>
                }
              </ul>
            }
          </section>
          <section class="card utilization-card span-7" aria-labelledby="utilization-heading">
            @if (loading()) {
              <app-skeleton class="chart-skeleton" label="Updating utilization" shape="block" />
            }
            <div class="card-header">
              <span class="card-icon material-symbols-rounded" aria-hidden="true">monitoring</span>
              <h2 id="utilization-heading">Utilization per equipment</h2>
              <span class="spacer"></span>
              <mat-button-toggle-group class="period-toggle" aria-label="Utilization period"
                [value]="preset()" [disabled]="loading()" (change)="selectPeriod($event.value)"
                hideSingleSelectionIndicator>
                <mat-button-toggle value="1m" aria-label="Last 1 month">1M</mat-button-toggle>
                <mat-button-toggle value="3m" aria-label="Last 3 months">3M</mat-button-toggle>
                <mat-button-toggle value="6m" aria-label="Last 6 months">6M</mat-button-toggle>
                <mat-button-toggle value="1y" aria-label="Last 1 year">1Y</mat-button-toggle>
              </mat-button-toggle-group>
            </div>
            @if (failed()) {
              <div class="empty-state">
                <p>Fleet availability could not be loaded. Showing the previous period.</p>
                <button mat-stroked-button (click)="load()">Retry</button>
              </div>
            }
            @if (data.utilization.length === 0) {
              <div class="empty-state"><p>No active equipment to display.</p></div>
            } @else {
              <div class="utilization-chart"><canvas baseChart [type]="'bar'" [data]="utilizationChart()" [options]="utilizationOptions()" [plugins]="utilizationLabels" aria-hidden="true"></canvas></div>
              <ul class="visually-hidden" aria-label="Equipment utilization">
                @for (item of visibleUtilization(); track item.equipment_id) {
                  <li><span>{{ item.name }}</span> <span class="num">{{ item.utilization_percent }}%</span></li>
                }
              </ul>
              @if (data.utilization.length > pageSize) {
                <div class="chart-pagination">
                  <button mat-stroked-button (appPress)="changePage(-1)" [disabled]="page() === 0"><span class="pagination-label"><span class="material-symbols-rounded" aria-hidden="true">arrow_back</span> Previous</span></button>
                  <span class="text-muted num">{{ page() + 1 }} / {{ pageCount() }}</span>
                  <button mat-stroked-button (appPress)="changePage(1)" [disabled]="page() + 1 >= pageCount()"><span class="pagination-label">Next <span class="material-symbols-rounded" aria-hidden="true">arrow_forward</span></span></button>
                </div>
              }
            }
          </section>
      }
      <app-pending-requests-widget class="span-5" />
      @if (roles.can('maintenance.manage')) {
        <app-service-forecast-widget class="span-7" />
        <app-service-due-widget class="span-5" />
      } @else {
        <app-service-due-widget class="span-12" />
      }
    </div>
    <app-operating-costs-widget class="costs-summary" />
  `,
  styles: `
    :host > section { display: block; margin-bottom: var(--space-3); }
    .hero-fallback { display: block; margin-bottom: var(--space-3); }
    .hero-carousel { position: relative; display: block; overflow: hidden; border-radius: var(--radius-md); }
    /* Swipe: the hero follows the drag with rubber-band resistance, and the edges fade while it moves. */
    .hero-carousel > .hero { translate: var(--drag, 0px) 0; transition: translate 240ms cubic-bezier(0.2, 0, 0, 1); }
    .hero-carousel.dragging > .hero { transition: none; }
    .hero-carousel.dragging { mask-image: linear-gradient(90deg, transparent, #000 var(--space-6), #000 calc(100% - var(--space-6)), transparent); }
    .carousel-controls { display: flex; align-items: center; gap: 6px; margin-left: auto; padding-left: var(--space-3); }
    .carousel-arrow { --mat-button-outlined-container-height: 30px; --mat-button-outlined-horizontal-padding: 4px; min-width: 30px; background: var(--color-surface); }
    .carousel-arrow .material-symbols-rounded { font-size: var(--icon-sm); }
    .carousel-count { min-width: 36px; text-align: center; font-size: var(--text-caption); color: var(--color-text-muted); }
    .hero-fallback .stat-grid { grid-template-columns: repeat(4, 1fr); }
    .priority { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--text-caption); font-weight: 500; color: var(--status-defective-fg); }
    .pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--status-defective-dot); box-shadow: 0 0 0 3px var(--status-defective-bg); }
    .spot-note { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: var(--space-2) var(--space-3); }
    .spot-note > a { grid-column: 2; justify-self: start; }
    
    .note-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--color-border); background: var(--color-surface-alt); color: var(--color-text-muted); font-size: var(--icon-sm); }
    .note-text { display: grid; min-width: 0; }
    .note-text .fact-label { font-size: var(--text-caption); color: var(--color-text-muted); }
    .note-text .fact-value { font-weight: 500; }
    .note-text .fact-value { white-space: normal; }
    .dash-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--space-3); }
    .span-7 { grid-column: span 7; }
    .span-5 { grid-column: span 5; }
    .span-12 { grid-column: 1 / -1; }
    .dash-grid > .card + .card { margin-top: 0; }
        .ready { display: flex; align-items: flex-end; gap: var(--space-3); }
    .ready-figure { font-family: var(--font-heading); font-size: var(--text-figure-xl); font-weight: 600; line-height: 0.9; letter-spacing: -0.03em; }
    .ready-figure small { font-size: 0.5em; font-weight: 500; color: var(--color-text-muted); margin-left: 1px; }
    .ready-caption { display: grid; font-size: var(--text-caption); color: var(--color-text-muted); line-height: 1.3; }
    .ready-caption b { color: var(--color-text); font-weight: 500; font-size: var(--text-small); }
    .split { display: flex; gap: 2px; height: 6px; margin: var(--space-3) 0 var(--space-4); }
    .split i { min-width: 6px; border-radius: 999px; opacity: 0.75; }
    .type-rows { display: grid; gap: var(--space-2); }
    .type-row { display: grid; grid-template-columns: 96px 1fr 40px; align-items: center; gap: var(--space-3); }
    .type-name { font-size: var(--text-small); color: var(--color-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .type-count { text-align: right; font-size: var(--text-caption); color: var(--color-text-muted); }
    .cells { display: grid; grid-template-columns: repeat(auto-fill, 13px); gap: 3px; }
    .cell { height: 13px; border-radius: 2px; background: color-mix(in srgb, var(--cell) 66%, var(--color-surface)); transition: box-shadow var(--transition); }
    .cell:hover, .cell:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 3.5px var(--cell); }
    .cell.tone-available { --cell: var(--status-available-dot); background: color-mix(in srgb, var(--cell) 66%, var(--color-surface)); }
    .cell.tone-reserved { --cell: var(--status-reserved-dot); }
    .cell.tone-service { --cell: var(--status-service-dot); }
    .cell.tone-defective { --cell: var(--status-defective-dot); background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--cell) 65%, var(--color-surface)) 0 5px, color-mix(in srgb, var(--cell) 30%, var(--color-surface)) 5px 8px); }
    .cell.tone-retired { --cell: var(--status-retired-dot); opacity: 0.55; }
    .cell.tone-pending { --cell: var(--status-pending-dot); }
    .status-list { list-style: none; display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin: var(--space-4) 0 0; padding: 0; }
    .status-list li { display: inline-flex; align-items: center; gap: var(--space-2); }
    .status-list li.zero { opacity: 0.5; }
    .period-toggle { --mat-button-toggle-height: 30px; }
    .costs-summary { display: block; margin-top: var(--space-3); }
    .utilization-card { position: relative; }
    .utilization-card .card-header { flex-wrap: wrap; row-gap: var(--space-2); }
    /* A refresh keeps the old chart and lays a translucent shimmer over it below the header. */
    .chart-skeleton { position: absolute; inset: 56px 0 0; z-index: 1; background: color-mix(in srgb, var(--color-surface) 70%, transparent); border-radius: 0 0 var(--radius-island) var(--radius-island); }
    .utilization-chart { height: 232px; } /* six bars of about 32px plus the axis */
    .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
    .chart-pagination { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); margin-top: var(--space-4); }
    .pagination-label { display: inline-flex; align-items: center; gap: var(--space-1); }
    .pagination-label .material-symbols-rounded { font-size: var(--space-4); }
    @media (max-width: 1100px) {
      .span-7, .span-5 { grid-column: 1 / -1; }
    }
    @media (max-width: 700px) {
      .hero-fallback .stat-grid { grid-template-columns: 1fr 1fr; }
    }
`,
})
export class DashboardPage {
  private readonly api = inject(DashboardService);
  protected readonly roles = inject(RoleService);
  private readonly document = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reducedMotion = signal(true);
  private readonly animateCharts = signal(false);
  private readonly animateUtilization = signal(false);
  private firstLoad = true;
  private periodChanged = false;
  private frameId: number | undefined;
  private animationTimer: number | undefined;
  protected readonly displayedCounts = signal<number[]>([]);
  protected readonly statuses: EquipmentStatus[] = [
    'available', 'reserved', 'in_service', 'defective', 'retired',
  ];
  protected readonly pageSize = 6;
  protected readonly page = signal(0);
  protected readonly preset = signal<FleetPeriodPreset>('1m');
  private appliedPeriod: FleetPeriod = fleetPeriod('1m');
  protected readonly fleet = signal<FleetStats | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly visibleUtilization = computed(() =>
    (this.fleet()?.utilization ?? []).slice(
      this.page() * this.pageSize,
      (this.page() + 1) * this.pageSize,
    ),
  );
  protected readonly pageCount = computed(() =>
    Math.ceil((this.fleet()?.utilization.length ?? 0) / this.pageSize),
  );
  protected readonly utilizationChart = computed<ChartData<'bar'>>(() => ({
    labels: this.visibleUtilization().map((item) => item.name),
    datasets: [{
      data: this.visibleUtilization().map((item) => item.utilization_percent),
      backgroundColor: this.colors(['--chart-1'])[0],
      borderRadius: 4,
      barThickness: 14,
      label: 'Utilization',
    }],
  }));
  protected readonly utilizationLabels: Plugin<'bar'>[] = [{
    id: 'utilizationLabels',
    afterDatasetsDraw: (chart) => {
      const { ctx } = chart;
      ctx.save();
      ctx.fillStyle = this.colors(['--color-text'])[0];
      ctx.font = this.document.defaultView?.getComputedStyle(chart.canvas).font || ctx.font;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      chart.getDatasetMeta(0).data.forEach((bar, index) => {
        const value = chart.scales['x'].getValueForPixel(bar.x) ?? 0;
        const target = chart.data.datasets[0].data[index];
        if (typeof target !== 'number') return;
        const displayed = Math.min(100, Math.max(0, value));
        ctx.fillText(`${Number(displayed.toFixed(2))}%`, chart.width - 4, bar.y);
      });
      ctx.restore();
    },
  }];
  protected readonly utilizationOptions = computed<ChartOptions<'bar'>>(() => {
    const [text, grid] = this.colors(['--color-text-muted', '--color-border-soft']);
    const styles = this.document.defaultView?.getComputedStyle(this.document.body);
    const context = this.document.createElement('canvas').getContext('2d');
    if (context && styles) context.font = styles.font;
    const widestLabel = Math.max(
      0,
      ...this.visibleUtilization().map((item) =>
        context?.measureText(`${item.utilization_percent}%`).width ?? 0,
      ),
    );
    const gap = Number.parseFloat(this.colors(['--space-4'])[0]) || 16;
    return {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      animation: this.chartAnimation(this.animateCharts() || this.animateUtilization()),
      layout: { padding: { right: Math.ceil(widestLabel) + gap + 4 } },
      scales: {
        x: { min: 0, max: 100, ticks: { color: text, callback: (value) => `${value}%` }, grid: { color: grid } },
        y: {
          grid: { display: false },
          ticks: {
            color: text,
            // Phones: shorten long names so the axis doesn't push them off the canvas.
            callback(value) {
              const label = this.getLabelForValue(Number(value));
              const max = this.chart.width < 420 ? 14 : 32;
              return label.length > max ? `${label.slice(0, max - 1)}…` : label;
            },
          },
        },
      },
    };
  });
  protected readonly kpis = computed(() => {
    const data = this.fleet();
    const count = (status: EquipmentStatus) =>
      data?.by_status.find((item) => item.status === status)?.count ?? 0;
    const total = data?.total_equipment ?? 0;
    return [
      { label: 'Total equipment', value: total, unit: total === 1 ? 'machine' : 'machines', testId: 'kpi-total', icon: 'construction', tone: '' },
      { label: 'Available', value: count('available'), unit: `of ${total}`, testId: 'kpi-available', icon: 'check_circle', tone: 'available' },
      { label: 'Reserved', value: count('reserved'), unit: 'on sites', testId: 'kpi-reserved', icon: 'event_available', tone: 'reserved' },
      {
        // "In workshop", never "In service" (STYLE_GUIDE §3.4); red only when a machine is broken.
        label: 'In workshop',
        value: count('in_service') + count('defective'),
        unit: `${count('defective')} defective`,
        testId: 'kpi-service-defective',
        icon: 'build',
        tone: count('defective') ? 'defective' : 'service',
      },
    ];
  });

  private readonly equipmentApi = inject(EquipmentService);
  private readonly maintenanceApi = inject(MaintenanceService);
  /** All machines, for the hero and the per-type rows. Empty if the list can't be loaded. */
  protected readonly machines = signal<Equipment[]>([]);
  /** Top priorities shown one at a time in the hero carousel. */
  protected readonly spotlights = signal<Spotlight[]>([]);
  protected readonly spotIndex = signal(0);
  protected readonly spotlight = computed(() => this.spotlights()[this.spotIndex()] ?? null);
  protected readonly paused = signal(false);

  /** A finger on the carousel pauses autoplay, so a slide never changes under a swipe. The mouse uses hover. */
  protected touchPause(event: PointerEvent, down: boolean): void {
    if (event.pointerType !== 'mouse') this.paused.set(down);
  }
  protected readonly slideBack = signal(false);
  /** Re-applied on every step so the slide-in animation restarts without re-creating the hero. */
  protected readonly sliding = signal(false);
  protected readonly readyPercent = computed(() => {
    const total = this.fleet()?.total_equipment ?? 0;
    return total ? Math.round((this.statusCount('available') / total) * 100) : 0;
  });
  protected readonly splitLabel = computed(() =>
    this.statuses.map((status) => `${STATUS_NAME[status]} ${this.statusCount(status)}`).join(', '),
  );
  /** One row per equipment type (largest first), one cell per machine; the rest fold into "Other". */
  protected readonly typeRows = computed(() => {
    const groups = new Map<string, Equipment[]>();
    for (const machine of this.machines()) {
      const type = (machine.type ?? '').trim().toLowerCase() || 'other';
      groups.set(type, [...(groups.get(type) ?? []), machine]);
    }
    const order = (status: EquipmentStatus) => this.statuses.indexOf(status);
    const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    const rows = sorted.slice(0, MAX_TYPE_ROWS);
    const rest = sorted.slice(MAX_TYPE_ROWS).flatMap(([, machines]) => machines);
    if (rest.length) rows.push(['other', rest]);
    return rows.map(([type, machines]) => ({
      type,
      machines: [...machines].sort(
        (a, b) => order(a.status) - order(b.status) || (a.name ?? '').localeCompare(b.name ?? ''),
      ),
      available: machines.filter((machine) => machine.status === 'available').length,
    }));
  });

  constructor() {
    this.loadSpotlight();
    this.startCarousel();
    const media = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.set(media?.matches ?? true);
    const onMotionChange = (event: MediaQueryListEvent) => {
      this.reducedMotion.set(event.matches);
      if (event.matches) this.stopAnimation();
    };
    media?.addEventListener('change', onMotionChange);
    this.destroyRef.onDestroy(() => {
      media?.removeEventListener('change', onMotionChange);
      this.stopAnimation();
    });
    this.load();
  }

  private chartAnimation(enabled: boolean): false | { duration: number; easing: 'easeOutCubic' } {
    return enabled && !this.reducedMotion()
      ? { duration: LOAD_ANIMATION_MS, easing: 'easeOutCubic' }
      : false;
  }

  private stopAnimation(): void {
    const view = this.document.defaultView;
    if (this.frameId !== undefined) view?.cancelAnimationFrame(this.frameId);
    if (this.animationTimer !== undefined) view?.clearTimeout(this.animationTimer);
    this.frameId = undefined;
    this.animationTimer = undefined;
    this.animateCharts.set(false);
    this.animateUtilization.set(false);
    this.displayedCounts.set(this.kpis().map((item) => item.value));
  }

  private animateCounts(): void {
    const view = this.document.defaultView;
    const targets = this.kpis().map((item) => item.value);
    if (!view || this.reducedMotion()) {
      this.displayedCounts.set(targets);
      return;
    }
    this.displayedCounts.set(targets.map(() => 0));
    let start: number | undefined;
    const tick = (time: number) => {
      start ??= time;
      const progress = Math.min((time - start) / LOAD_ANIMATION_MS, 1);
      const eased = 1 - (1 - progress) ** 3;
      this.displayedCounts.set(targets.map((value) => Math.round(value * eased)));
      if (progress < 1) this.frameId = view.requestAnimationFrame(tick);
      else this.frameId = undefined;
    };
    this.frameId = view.requestAnimationFrame(tick);
  }

  protected changePage(direction: number): void {
    this.stopAnimation();
    this.page.update((page) => page + direction);
  }

  protected tone(status: EquipmentStatus): string {
    return STATUS_TONE[status];
  }

  protected statusName(status: EquipmentStatus): string {
    return STATUS_NAME[status];
  }

  protected spotIcon(spot: Spotlight): string {
    if (spot.defect) return 'report';
    return spot.reason === 'in_service' ? 'build' : 'schedule';
  }

  protected spotLabel(spot: Spotlight): string {
    if (spot.defect) return spot.defect.severity === 'critical' ? 'Critical defect' : 'Open defect';
    return spot.reason === 'in_service' ? 'In the workshop' : 'Service overdue';
  }

  protected spotText(spot: Spotlight): string {
    if (spot.defect) return spot.defect.description;
    if (spot.reason === 'in_service') return 'Not bookable until the repair is done';
    return spot.serviceDays !== null ? this.daysText(spot.serviceDays) : 'Service is due';
  }

  protected daysText(days: number): string {
    const count = Math.abs(days);
    const unit = count === 1 ? 'day' : 'days';
    return days < 0 ? `${count} ${unit} late` : `due in ${count} ${unit}`;
  }

  /** The hero and the per-type rows are extras: if a request fails the dashboard still works. */
  private loadSpotlight(): void {
    forkJoin({
      equipment: this.equipmentApi.list().pipe(catchError(() => of([] as Equipment[]))),
      defects: this.maintenanceApi.openDefects().pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ equipment, defects }) => {
        this.machines.set(equipment);
        this.spotlights.set(pickSpotlights(equipment, defects));
        this.spotIndex.set(0);
      });
  }

  /** Move the hero carousel by one machine, wrapping around. */
  protected step(direction: 1 | -1): void {
    const count = this.spotlights().length;
    if (count < 2) return;
    this.slideBack.set(direction < 0);
    this.sliding.set(false);
    this.spotIndex.update((index) => (index + direction + count) % count);
    requestAnimationFrame(() => this.sliding.set(true));
  }

  private startCarousel(): void {
    const timer = setInterval(() => {
      if (!this.paused() && this.document.visibilityState !== 'hidden') this.step(1);
    }, CAROUSEL_INTERVAL_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  protected statusCount(status: EquipmentStatus): number {
    return this.fleet()?.by_status.find((item) => item.status === status)?.count ?? 0;
  }

  private colors(tokens: string[]): string[] {
    this.theme.theme();
    const styles = this.document.defaultView?.getComputedStyle(this.document.documentElement);
    return tokens.map((token) => styles?.getPropertyValue(token).trim() ?? '');
  }

  protected selectPeriod(preset: FleetPeriodPreset): void {
    this.stopAnimation();
    this.preset.set(preset);
    this.appliedPeriod = fleetPeriod(preset);
    this.periodChanged = true;
    this.page.set(0);
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .fleet(this.appliedPeriod)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => {
          const animatePeriod = !this.firstLoad && this.periodChanged && !this.reducedMotion();
          this.animateUtilization.set(animatePeriod);
          this.fleet.set(data);
          if (this.firstLoad && !this.reducedMotion()) {
            this.animateCharts.set(true);
            this.animateCounts();
          } else {
            this.displayedCounts.set(this.kpis().map((item) => item.value));
          }
          if ((this.firstLoad && !this.reducedMotion()) || animatePeriod) {
            this.animationTimer = this.document.defaultView?.setTimeout(() => {
              this.animateCharts.set(false);
              this.animateUtilization.set(false);
            }, LOAD_ANIMATION_MS + 100);
          }
          this.firstLoad = false;
          this.periodChanged = false;
        },
        error: () => this.failed.set(true),
      });
  }
}
