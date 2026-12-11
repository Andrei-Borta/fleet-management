import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';

import { toLocalIsoDate } from '../../shared/date-utils';
import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { Equipment } from '../equipment/equipment.models';
import { EquipmentService } from '../equipment/equipment.service';
import { MaintenanceForecast } from '../recommendations/recommendations.models';
import { forecastBasis, RecommendationsService } from '../recommendations/recommendations.service';

/** Machines shown on the dashboard; each equipment page has its own prediction. */
const MAX_ROWS = 5;

/** When the next services are expected, from each machine's recent usage (`GET /recommendations/maintenance`). */
@Component({
  selector: 'app-service-forecast-widget',
  imports: [DatePipe, EquipmentImage, MatButtonModule, MatProgressBarModule, RouterLink],
  template: `
    <section class="card" aria-labelledby="forecast-heading" [attr.aria-busy]="loading()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading service forecast" />
      }
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">insights</span>
        <h2 id="forecast-heading">Service forecast</h2>
        <span class="spacer"></span>
        <a class="header-link" routerLink="/maintenance">View maintenance<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
      </div>
      @if (failed()) {
        <div class="empty-state">
          <p>Service forecast could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (!loading() && shown().length === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          <p>No service can be predicted yet.</p>
        </div>
      } @else if (!loading()) {
        <ul class="row-list" aria-label="Predicted services">
          @for (item of shown(); track item.equipment_id) {
            <li data-testid="forecast-item">
              <app-equipment-image [type]="type(item.equipment_id)" />
              <span class="row-main">
                <a class="row-link" [routerLink]="['/equipment', item.equipment_id]">{{ item.equipment_name }}</a>
                <span class="row-sub">{{ basis(item) }}</span>
              </span>
              <span class="row-when num">
                @if (dueNow(item)) {
                  <span class="late">Due now</span>
                } @else {
                  {{ item.predicted_service_date | date: 'dd MMM yyyy' }}
                }
              </span>
            </li>
          }
        </ul>
        @if (hidden() > 0) {
          <p class="text-caption more">and {{ hidden() }} more</p>
        }
      }
    </section>
  `,
  styles: `
    :host { display: flex; }
    section { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .row-list { margin: 0 calc(-1 * var(--space-4)); }
    .row-list li { position: relative; }
    // The whole row opens the machine.
    .row-link::after { content: ''; position: absolute; inset: 0; }
    app-equipment-image { flex: none; }
    .more { margin: var(--space-3) 0 0; }
  `,
})
export class ServiceForecastWidget {
  private readonly api = inject(RecommendationsService);
  private readonly equipmentApi = inject(EquipmentService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly items = signal<MaintenanceForecast[]>([]);
  /** Machine types for the thumbnails; without them the rows show the generic image. */
  private readonly types = signal(new Map<number, string>());
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  /** The endpoint lists the soonest first; machines without a prediction are left out. */
  private readonly predicted = computed(() =>
    this.items().filter((item) => item.predicted_service_date !== null),
  );
  protected readonly shown = computed(() => this.predicted().slice(0, MAX_ROWS));
  protected readonly hidden = computed(() => Math.max(0, this.predicted().length - MAX_ROWS));
  protected readonly basis = forecastBasis;

  constructor() {
    this.load();
    this.equipmentApi
      .list()
      .pipe(
        catchError(() => of([] as Equipment[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((equipment) => this.types.set(new Map(equipment.map((item) => [item.id, item.type]))));
  }

  protected type(id: number): string {
    return this.types().get(id) ?? 'generic';
  }

  /** Overdue machines are predicted for today: a forecast is never in the past. */
  protected dueNow(item: MaintenanceForecast): boolean {
    return item.predicted_service_date !== null && item.predicted_service_date <= toLocalIsoDate(new Date());
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .maintenanceForecast()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (items) => this.items.set(items),
        error: () => this.failed.set(true),
      });
  }
}
