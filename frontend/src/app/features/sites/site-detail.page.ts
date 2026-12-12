import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { ConfirmService } from '../../shared/confirm-dialog/confirm.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { Reservation } from '../reservations/reservations.models';
import { Site } from './sites.models';
import { SitesService } from './sites.service';

@Component({
  selector: 'app-site-detail-page',
  imports: [
    CurrencyPipe,
    DatePipe,
    MatButtonModule,
    MatProgressBarModule,
    PageHeader,
    RouterLink,
    StatusBadge,
  ],
  templateUrl: './site-detail.page.html',
  styles: `
    dl {
      margin: 0;
      row-gap: var(--space-4);
    }
    dt {
      color: var(--color-text-muted);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .archived-note {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-4);
      color: var(--color-text-2);
    }
    li {
      padding: var(--space-3) 0;
      border-bottom: 1px solid var(--color-border);
      overflow-wrap: anywhere;
    }
  `,
})
export class SiteDetailPage {
  private readonly service = inject(SitesService);
  protected readonly roles = inject(RoleService);
  private readonly confirm = inject(ConfirmService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
  protected readonly hasEquipmentDetails = inject(Router).config.some(
    (route) => route.path === 'equipment/:id',
  );
  protected readonly site = signal<Site | null>(null);
  protected readonly reservations = signal<Reservation[]>([]);
  private readonly equipmentNames = signal<Map<number, string>>(new Map());
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly loadingReservations = signal(false);
  protected readonly reservationsFailed = signal(false);
  protected readonly archiving = signal(false);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .get(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (site) => {
          this.site.set(site);
          this.loadReservations();
        },
        error: () => this.failed.set(true),
      });
  }

  protected loadReservations(): void {
    this.loadingReservations.set(true);
    this.reservationsFailed.set(false);
    forkJoin({
      reservations: this.service.reservations(this.id),
      equipment: this.service.equipment(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingReservations.set(false)),
      )
      .subscribe({
        next: ({ reservations, equipment }) => {
          this.reservations.set(reservations);
          this.equipmentNames.set(new Map(equipment.map((item) => [item.id, item.name])));
        },
        error: () => this.reservationsFailed.set(true),
      });
  }

  /** A finished site is archived: hidden from lists, history kept. The backend refuses while it is in use. */
  protected archive(): void {
    const site = this.site();
    if (!site || site.archived || this.archiving() || !this.roles.can('sites.manage')) return;
    this.archiving.set(true);
    this.confirm
      .confirm({
        title: 'Archive site?',
        message: `${site.name} will be hidden from site lists and can no longer be booked. Its history is kept, and it can be restored.`,
        confirmLabel: 'Archive',
        destructive: true,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          this.archiving.set(false);
          return;
        }
        this.service
          .archive(this.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.archiving.set(false)),
          )
          .subscribe({
            next: () => {
              this.notifications.success('Site archived');
              void this.router.navigate(['/sites']);
            },
            error: (error: unknown) => {
              // Machines, open bookings or transfers still at the site; other errors were already shown.
              const conflict = asConflict(error);
              if (conflict) this.notifications.error(conflict.detail);
            },
          });
      });
  }

  /** Undoes an archive: the site is listed and bookable again. Not destructive, so no confirmation. */
  protected restore(): void {
    const site = this.site();
    if (!site || !site.archived || this.archiving() || !this.roles.can('sites.manage')) return;
    this.archiving.set(true);
    this.service
      .update(this.id, { archived: false })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.archiving.set(false)),
      )
      .subscribe((updated) => {
        // Errors were already shown by the interceptor.
        this.site.set(updated);
        this.notifications.success('Site restored');
      });
  }

  protected equipmentName(id: number): string {
    return this.equipmentNames().get(id) ?? `Equipment #${id}`;
  }
}
