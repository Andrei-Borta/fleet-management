import { Component, DestroyRef, inject, signal, ElementRef } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { finalize, map } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { latitudeValidators, longitudeValidators } from './coordinate-validators';
import { DepotCreate, Location } from './locations.models';
import { LocationsService } from './locations.service';
import { AsyncButton } from '../../shared/async-button/async-button';
import { shakeInvalid } from '../../shared/motion/shake';
import { EditFrame } from '../../shared/edit-frame/edit-frame';
import { LocationPicker, PickedPoint } from '../../shared/location-picker/location-picker';

@Component({
  selector: 'app-depot-dialog',
  imports: [AsyncButton, EditFrame, LocationPicker, 
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" data-testid="depot-form">
      <app-edit-frame
        icon="warehouse"
        [heading]="location ? 'Edit depot' : 'Add depot'"
        subtitle="Where machines are parked between jobs"
      >
        <section class="edit-section">
          <h3>Details</h3>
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
        </section>
        <section class="edit-section">
          <h3>Coordinates</h3>
          <div class="field-row">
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
          <p class="section-hint">Set by the pin on the map; type here to fine-tune.</p>
        </section>
        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
        <app-location-picker
          editMap
          [lat]="coords().lat"
          [lng]="coords().lng"
          (picked)="place($event)"
        />
        <ng-container editActions>
          <button mat-button type="button" [disabled]="saving()" mat-dialog-close>Cancel</button>
          <button
            mat-flat-button
            type="submit"
            [disabled]="saving()"
            [appAsyncButton]="saving()"
            [asyncFailed]="!!error()"
          >
            Save depot
          </button>
        </ng-container>
      </app-edit-frame>
    </form>
  `,
  styles: `
    form {
      display: contents;
    }
    .form-error {
      margin: var(--space-3) 0 0;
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

  /** The typed coordinates the picker follows; one the form rejects (out of range, a 7th decimal) is
   * passed as null, so the pin stays where it was. */
  protected readonly coords = toSignal(this.form.valueChanges.pipe(map(() => this.validCoords())), {
    initialValue: this.validCoords(),
  });

  private validCoords(): { lat: number | null; lng: number | null } {
    const { lat, lng } = this.form.controls;
    return { lat: lat.valid ? lat.value : null, lng: lng.valid ? lng.value : null };
  }

  protected place(point: PickedPoint): void {
    this.form.patchValue({ lat: point.lat, lng: point.lng });
    this.form.controls.lat.markAsDirty();
    this.form.controls.lng.markAsDirty();
  }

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
