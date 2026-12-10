import { TitleCasePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { MaintenanceService } from './maintenance.service';
import { DueEquipment } from './maintenance.models';
import { serviceDueRemaining } from './service-due';

/** "Service due soon" section of the maintenance page, from `GET /maintenance/due`. */
@Component({
  selector: 'app-service-due-soon',
  imports: [EquipmentImage, MatButtonModule, MatProgressBarModule, RouterLink, StatusBadge, TitleCasePipe],
  template: `
    <section class="card list-card" aria-labelledby="service-due-title" [attr.aria-busy]="loading()">
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">schedule</span>
        <h2 id="service-due-title">Service due</h2>
        <span class="spacer"></span>
        @if (!loading() && !failed() && items().length) {
          <span class="count-tag num">{{ items().length }}</span>
        }
      </div>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading service due" />
      } @else if (failed()) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">error</span>
          <p>Service due could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (items().length === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          <p>No machine needs service in the next 7 days or 50 engine hours.</p>
        </div>
      } @else {
        <ul class="row-list">
          @for (item of items(); track item.equipment_id) {
            <li [class.overdue]="item.overdue" data-testid="service-due-item">
              <app-equipment-image [type]="item.type" />
              <span class="row-main">
                <a class="row-link" [routerLink]="['/equipment', item.equipment_id]">{{ item.name }}</a>
                <span class="row-sub">{{ item.type | titlecase }} · <span class="num">{{ remaining(item) }}</span></span>
              </span>
              <app-status-badge [status]="item.status" />
              <span class="row-when">
                @if (item.overdue) {
                  <span class="late">Overdue</span>
                } @else {
                  Due soon
                }
              </span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host { display: flex; }
    .list-card { flex: 1; }
  `,
})
export class ServiceDueSoon {
  private readonly api = inject(MaintenanceService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly items = signal<DueEquipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .due()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => this.items.set(items),
        error: () => this.failed.set(true),
      });
  }

  protected readonly remaining = serviceDueRemaining;
}
