import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { RoleService } from '../../core/role.service';
import { ConfirmService } from '../../shared/confirm-dialog/confirm.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { DepotDialog } from './depot-dialog';
import { Location } from './locations.models';
import { LocationsService } from './locations.service';

@Component({
  selector: 'app-locations-page',
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTableModule,
    PageHeader,
    RouterLink,
    TitleCasePipe,
  ],
  templateUrl: './locations.page.html',
  styleUrl: './locations.page.scss',
})
export class LocationsPage {
  private readonly api = inject(LocationsService);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly paginator = viewChild(MatPaginator);
  protected readonly roles = inject(RoleService);
  protected readonly columns = ['name', 'kind', 'address', 'coordinates', 'actions'];
  protected readonly table = new MatTableDataSource<Location>();
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      this.table.paginator = this.paginator() ?? null;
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
        next: (items) => (this.table.data = items),
        error: () => this.failed.set(true),
      });
  }

  protected edit(location: Location | null = null): void {
    if (location?.kind === 'site' || !this.roles.can('locations.manage')) return;
    this.dialog
      .open<DepotDialog, Location | null, Location>(DepotDialog, {
        data: location,
        width: '560px',
        maxWidth: 'calc(100vw - 32px)',
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) {
          this.error.set('');
          this.load();
        }
      });
  }

  protected remove(location: Location): void {
    if (this.busy() || location.kind !== 'depot' || !this.roles.can('locations.manage')) return;
    this.busy.set(true);
    this.error.set('');
    this.confirm
      .confirm({
        title: 'Delete depot?',
        message: `Delete ${location.name}?`,
        confirmLabel: 'Delete',
        destructive: true,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (!confirmed) {
          this.busy.set(false);
          return;
        }
        this.api
          .delete(location.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.busy.set(false)),
          )
          .subscribe({
            next: () => {
              this.notifications.success('Depot deleted');
              this.load();
            },
            error: (error: unknown) =>
              this.error.set(asConflict(error)?.detail ?? 'Depot could not be deleted.'),
          });
      });
  }
}
