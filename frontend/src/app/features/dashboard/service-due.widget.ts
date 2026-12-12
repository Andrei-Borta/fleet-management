import { TitleCasePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { EquipmentImage } from '../../shared/equipment-image/equipment-image';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { DueEquipment } from '../maintenance/maintenance.models';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { serviceDueRemaining } from '../maintenance/service-due';

/** Rows shown on the dashboard: as many as fit beside the fleet status card. The maintenance page lists the rest. */
const MAX_ROWS = 7;

/** Machines overdue or due for service soon (`GET /maintenance/due`, 7 days / 50 h). */
@Component({
  selector: 'app-service-due-widget',
  imports: [EquipmentImage, MatButtonModule, MatProgressBarModule, RouterLink, StatusBadge, TitleCasePipe],
  template: `
    <section class="card" aria-labelledby="service-due-heading" [attr.aria-busy]="loading()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading service due" />
      }
      <div class="card-header">
        <span class="card-icon material-symbols-rounded" aria-hidden="true">schedule</span>
        <h2 id="service-due-heading">Service due</h2>
        <span class="spacer"></span>
        <a class="header-link" routerLink="/maintenance">View maintenance<span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></a>
      </div>
      @if (failed()) {
        <div class="empty-state">
          <p>Service due could not be loaded.</p>
          <button mat-stroked-button (click)="load()">Retry</button>
        </div>
      } @else if (!loading() && items().length === 0) {
        <div class="empty-state">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          <p>No machine needs service in the next 7 days or 50 engine hours.</p>
        </div>
      } @else if (!loading()) {
        <ul class="due-list">
          @for (item of shown(); track item.equipment_id) {
            <li [class.overdue]="item.overdue" data-testid="dashboard-service-due-item">
              <app-equipment-image [type]="item.type" />
              <span class="machine">
                <a [routerLink]="['/equipment', item.equipment_id]">{{ item.name }}</a>
                <span class="sub">{{ item.type | titlecase }} · <span class="num">{{ remaining(item) }}</span></span>
              </span>
              <app-status-badge [status]="item.status" />
              <span class="when">
                @if (item.overdue) {
                  <span class="overdue-label">Overdue</span>
                } @else {
                  Due soon
                }
              </span>
              <span class="chev material-symbols-rounded" aria-hidden="true">chevron_right</span>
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
    .due-list { list-style: none; margin: calc(-1 * var(--space-4)) calc(-1 * var(--space-4)) 0; padding: 0; }
    li {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-height: 56px;
      padding: var(--space-2) var(--space-4);
      border-bottom: 1px solid var(--color-border-soft);
      transition: background var(--transition);
    }
    li:last-child { border-bottom: 0; }
    li:hover { background: var(--color-surface-hover); }
    app-equipment-image { flex: none; }
    .machine { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.35; }
    .machine a { color: var(--color-text); font-weight: 500; text-decoration: none; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    // The whole row opens the machine.
    .machine a::after { content: ''; position: absolute; inset: 0; }
    .machine a:focus-visible { outline: none; }
    li:has(a:focus-visible) { outline: 2px solid var(--color-focus-ring); outline-offset: -2px; }
    .sub { font-size: var(--text-caption); color: var(--color-text-muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .when { min-width: 72px; text-align: right; font-size: var(--text-caption); color: var(--color-text-muted); white-space: nowrap; }
    .overdue-label { display: inline-flex; align-items: center; gap: 6px; color: var(--color-text-2); font-weight: 500; }
    .overdue-label::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--status-defective-dot); }
    .chev { color: var(--color-text-faint); font-size: var(--icon-sm); }
    .more { margin: var(--space-3) 0 0; }
    @media (max-width: 599px) {
      app-status-badge, .chev { display: none; }
    }
  `,
})
export class ServiceDueWidget {
  private readonly api = inject(MaintenanceService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly items = signal<DueEquipment[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  /** The endpoint already lists overdue machines first. */
  protected readonly shown = computed(() => this.items().slice(0, MAX_ROWS));
  protected readonly hidden = computed(() => Math.max(0, this.items().length - MAX_ROWS));
  protected readonly remaining = serviceDueRemaining;

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api
      .due()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (items) => this.items.set(items),
        error: () => this.failed.set(true),
      });
  }
}
