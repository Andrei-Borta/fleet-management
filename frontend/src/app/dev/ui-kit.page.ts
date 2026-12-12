import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { finalize } from 'rxjs';

import { API_URL } from '../core/api';
import { asConflict } from '../core/api-error';
import { NotificationService } from '../core/notification.service';
import { ConfirmService } from '../shared/confirm-dialog/confirm.service';
import { PageHeader } from '../shared/page-header/page-header';
import { StatusBadge } from '../shared/status-badge/status-badge';
import { EditFrame } from '../shared/edit-frame/edit-frame';
import { EquipmentImage } from '../shared/equipment-image/equipment-image';
import { ListToolbar } from '../shared/list-toolbar/list-toolbar';
import { SortOption } from '../shared/list-toolbar/sort';
import { MiniMap } from '../shared/mini-map/mini-map';
import { MiniMapScene } from '../shared/mini-map/mini-map-renderer';
import { RowCard } from '../shared/row-card/row-card';
import { HoldToConfirm } from '../shared/hold-to-confirm/hold-to-confirm';

/** Endpoint that doesn't exist on the backend. Playwright mocks it to simulate responses. */
export const UI_KIT_PROBE_URL = `${API_URL}/dev/ui-kit-probe`;

/**
 * Dev-only page (registered only in dev builds, not in the nav) that shows the shared UI
 * building blocks and gives the Playwright specs something to drive. Open it at /dev/ui-kit.
 * Also a working example of the loading/error pattern from core/README.md.
 */
@Component({
  selector: 'app-ui-kit-page',
  imports: [
    PageHeader,
    MatButtonModule,
    MatProgressBarModule,
    StatusBadge,
    EditFrame,
    EquipmentImage,
    ListToolbar,
    MiniMap,
    RowCard,
    HoldToConfirm,
  ],
  template: `
    <app-page-header title="UI kit" subtitle="Shared building blocks (dev only)" />

    <section class="card">
      <h2>Maintenance statuses</h2>
      <div class="actions">
        <app-status-badge status="planned" />
        <app-status-badge status="in_progress" />
        <app-status-badge status="done" />
      </div>
    </section>
    <section class="card">
      <h2>Notifications</h2>
      <div class="actions">
        <button mat-stroked-button data-testid="notify-success" (click)="showSuccess()">
          Show success
        </button>
        <button mat-stroked-button data-testid="notify-error" (click)="showError()">
          Show error
        </button>
      </div>
    </section>

    <section class="card">
      <h2>Confirm dialog</h2>
      <div class="actions">
        <button mat-flat-button class="danger" data-testid="delete-sample" (click)="deleteSample()">
          Delete sample
        </button>
      </div>
      @if (confirmResult(); as result) {
        <p class="text-muted" data-testid="confirm-result">{{ result }}</p>
      }
    </section>

    <section class="card">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" data-testid="probe-loading" />
      }
      <h2>API request</h2>
      <div class="actions">
        <button mat-stroked-button data-testid="probe-request" (click)="sendRequest()">
          Send test request
        </button>
      </div>
      @if (requestResult(); as result) {
        <p class="text-muted" data-testid="probe-result">{{ result }}</p>
      }
    </section>

    <h2 class="kit-heading">Lists</h2>
    <app-list-toolbar [(search)]="search" count="2 samples" [sortOptions]="sortOptions" [(sort)]="sort" />
    <ul class="card-list" aria-label="Samples">
      <li>
        <app-row-card heading="Sample excavator" subtitle="SN-001">
          <app-equipment-image rowMedia size="card" type="excavator" />
          <span class="fact"
            ><span class="material-symbols-rounded" aria-hidden="true">schedule</span>1 240 h</span
          >
          <app-status-badge rowAside status="available" />
        </app-row-card>
      </li>
      <li>
        <app-row-card heading="Sample site" subtitle="Ring road 1">
          <app-mini-map rowMedia [scene]="scene" label="Map of the sample site" />
          <span class="fact"
            ><span class="material-symbols-rounded" aria-hidden="true">construction</span>2 machines on
            site</span
          >
          <app-status-badge rowAside status="active" />
        </app-row-card>
      </li>
    </ul>

    <h2 class="kit-heading">Edit frame</h2>
    <app-edit-frame page icon="edit" heading="Sample record" subtitle="Fields in sections, actions below">
      <section class="edit-section">
        <h3>Details</h3>
        <p class="section-hint">Fields go here; a map goes in the editMap slot.</p>
      </section>
      <ng-container editActions>
        <button mat-button type="button">Cancel</button>
        <button mat-flat-button type="button">Save</button>
      </ng-container>
    </app-edit-frame>

    <h2 class="kit-heading">Hold answer row</h2>
    <section class="card edit-section">
      <fieldset class="check-row" [attr.data-answer]="brakes() === null ? null : brakes() ? 'ok' : 'bad'">
        <legend>Brakes</legend>
        <span class="answer-state">
          @if (brakes() === true) {
            <span class="material-symbols-rounded" aria-hidden="true">check_circle</span>OK
          } @else if (brakes() === false) {
            <span class="material-symbols-rounded" aria-hidden="true">cancel</span>Not OK
          }
        </span>
        <span class="answers">
          <button
            mat-stroked-button
            type="button"
            class="answer answer-ok"
            appHoldToConfirm
            hint="Hold to confirm Brakes are OK"
            [attr.aria-pressed]="brakes() === true"
            (confirmed)="brakes.set(true)"
          >
            OK
          </button>
          <button
            mat-stroked-button
            type="button"
            class="answer answer-bad"
            appHoldToConfirm
            hint="Hold to report Brakes as faulty"
            [attr.aria-pressed]="brakes() === false"
            (confirmed)="brakes.set(false)"
          >
            Not OK
          </button>
        </span>
      </fieldset>
    </section>
  `,
  styles: `
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    p {
      margin: var(--space-4) 0 0;
    }
    .kit-heading {
      margin: var(--space-6) 0 var(--space-3);
    }
    mat-progress-bar {
      margin: calc(-1 * var(--space-5)) calc(-1 * var(--space-5)) var(--space-4);
      width: auto;
    }
  `,
})
export class UiKitPage {
  /** The sample hold answer row's recorded answer. */
  protected readonly brakes = signal<boolean | null>(null);
  private readonly http = inject(HttpClient);
  private readonly notifications = inject(NotificationService);
  private readonly confirmService = inject(ConfirmService);

  protected readonly confirmResult = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly requestResult = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly sort = signal('name');
  protected readonly sortOptions: SortOption[] = [{ value: 'name', label: 'Name' }];
  protected readonly scene: MiniMapScene = {
    ring: null,
    center: [26.1025, 44.4268],
    dots: [{ lng: 26.1025, lat: 44.4268, status: 'available', offline: false }],
  };

  protected showSuccess(): void {
    this.notifications.success('Sample saved');
  }

  protected showError(): void {
    this.notifications.error('Sample could not be saved');
  }

  protected deleteSample(): void {
    this.confirmService
      .confirm({
        title: 'Delete sample?',
        message: 'This removes the sample. It cannot be undone.',
        confirmLabel: 'Delete',
        destructive: true,
      })
      .subscribe((confirmed) => this.confirmResult.set(confirmed ? 'Confirmed' : 'Cancelled'));
  }

  protected sendRequest(): void {
    this.loading.set(true);
    this.requestResult.set(null);
    this.http
      .get<unknown>(UI_KIT_PROBE_URL)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.requestResult.set('Request succeeded'),
        error: (error: unknown) => {
          const conflict = asConflict(error);
          this.requestResult.set(
            conflict
              ? `Conflict handled by the page: ${conflict.detail} (${conflict.alternatives?.length ?? 0} alternatives)`
              : 'Request failed',
          );
        },
      });
  }
}
