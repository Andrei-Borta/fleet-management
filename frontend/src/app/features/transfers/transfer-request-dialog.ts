import { Component, DestroyRef, inject, signal, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { MatSelectModule } from '@angular/material/select';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { Equipment } from '../equipment/equipment.models';
import { Location } from '../locations/locations.models';
import { LocationsService } from '../locations/locations.service';
import { Transfer, TransferCreate } from './transfers.models';
import { TransfersService } from './transfers.service';
import { AsyncButton } from '../../shared/async-button/async-button';
import { shakeInvalid } from '../../shared/motion/shake';
import { EditFrame } from '../../shared/edit-frame/edit-frame';

export interface TransferRequestDialogData {
  equipment: Equipment;
}

/** ISO date for today, in the browser's local time zone. */
function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

@Component({
  selector: 'app-transfer-request-dialog',
  imports: [AsyncButton, Skeleton, EditFrame, 
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  templateUrl: './transfer-request-dialog.html',
  styles: `
    .form-error {
      color: var(--color-danger);
    }
    form {
      display: contents;
    }
  `,
})
export class TransferRequestDialog {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly data = inject<TransferRequestDialogData>(MAT_DIALOG_DATA);
  private readonly locationsApi = inject(LocationsService);
  private readonly api = inject(TransfersService);
  private readonly dialog = inject(MatDialogRef<TransferRequestDialog, Transfer>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);

  protected readonly todayIso = todayIso();
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly destinations = signal<Location[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = this.fb.group({
    to_location_id: this.fb.control<number | null>(null, Validators.required),
    transfer_date: this.fb.nonNullable.control(this.todayIso, [
      Validators.required,
      Validators.pattern(/^\d{4}-\d{2}-\d{2}$/),
    ]),
    note: this.fb.nonNullable.control('', Validators.maxLength(1000)),
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.locationsApi
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (locations) => {
          this.destinations.set(
            locations.filter((location) => location.id !== this.data.equipment.location_id),
          );
        },
        error: () => this.failed.set(true),
      });
  }

  protected save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const { to_location_id, transfer_date, note } = this.form.getRawValue();
    if (this.form.invalid || to_location_id === null) {
      shakeInvalid(this.host.nativeElement);
      return;
    }
    const request: TransferCreate = {
      equipment_id: this.data.equipment.id,
      to_location_id,
      transfer_date,
      note: note.trim() || null,
    };
    this.saving.set(true);
    this.error.set('');
    this.dialog.disableClose = true;
    this.api
      .create(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.dialog.disableClose = false;
        }),
      )
      .subscribe({
        next: (transfer) => {
          this.notifications.success('Transfer requested');
          this.dialog.close(transfer);
        },
        error: (error: unknown) =>
          this.error.set(asConflict(error)?.detail ?? 'Transfer could not be requested.'),
      });
  }
}
