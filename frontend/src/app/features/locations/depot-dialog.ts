import { Component, DestroyRef, inject, signal, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { latitudeValidators, longitudeValidators } from './coordinate-validators';
import { DepotCreate, Location } from './locations.models';
import { LocationsService } from './locations.service';
import { AsyncButton } from '../../shared/async-button/async-button';
import { shakeInvalid } from '../../shared/motion/shake';

@Component({
  selector: 'app-depot-dialog',
  imports: [AsyncButton, 
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ location ? 'Edit depot' : 'Add depot' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" data-testid="depot-form">
      <mat-dialog-content>
        <div class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Name</mat-label>
            <input matInput formControlName="name" required maxlength="200" />
            <mat-error>Enter a depot name.</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Address</mat-label>
            <input matInput formControlName="address" required maxlength="500" />
            <mat-error>Enter a depot address.</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Latitude</mat-label>
            <input
              matInput
              type="number"
              step="0.000001"
              min="-90"
              max="90"
              formControlName="lat"
              required
            />
            <mat-error>Enter -90 to 90 with up to 6 decimal places.</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Longitude</mat-label>
            <input
              matInput
              type="number"
              step="0.000001"
              min="-180"
              max="180"
              formControlName="lng"
              required
            />
            <mat-error>Enter -180 to 180 with up to 6 decimal places.</mat-error>
          </mat-form-field>
        </div>
        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="saving()" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()" [appAsyncButton]="saving()" [asyncFailed]="!!error()">Save depot</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .form-error {
      color: var(--color-danger);
    }
  `,
})
export class DepotDialog {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly location = inject<Location | null>(MAT_DIALOG_DATA);
  private readonly api = inject(LocationsService);
  private readonly dialog = inject(MatDialogRef<DepotDialog, Location>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.group({
    name: this.fb.nonNullable.control(this.location?.name ?? '', [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(200),
    ]),
    address: this.fb.nonNullable.control(this.location?.address ?? '', [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(500),
    ]),
    lat: this.fb.control<number | null>(this.location?.lat ?? null, [
      Validators.required,
      ...latitudeValidators,
    ]),
    lng: this.fb.control<number | null>(this.location?.lng ?? null, [
      Validators.required,
      ...longitudeValidators,
    ]),
  });

  protected save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const values = this.form.getRawValue();
    if (this.form.invalid || values.lat === null || values.lng === null) {
      shakeInvalid(this.host.nativeElement);
      return;
    }
    const body: DepotCreate = {
      name: values.name.trim(),
      address: values.address.trim(),
      lat: values.lat,
      lng: values.lng,
    };
    this.saving.set(true);
    this.error.set('');
    this.dialog.disableClose = true;
    const request = this.location ? this.api.update(this.location.id, body) : this.api.create(body);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.dialog.disableClose = false;
        }),
      )
      .subscribe({
        next: (location) => {
          this.notifications.success(this.location ? 'Depot saved' : 'Depot added');
          this.dialog.close(location);
        },
        error: (error: unknown) =>
          this.error.set(asConflict(error)?.detail ?? 'Depot could not be saved.'),
      });
  }
}
