import { Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { finalize } from 'rxjs';

import { AsyncButton } from '../../shared/async-button/async-button';
import { EditFrame } from '../../shared/edit-frame/edit-frame';
import { shakeInvalid } from '../../shared/motion/shake';
import { Equipment } from '../equipment/equipment.models';
import { Site } from '../sites/sites.models';
import { UsageRead } from './operations.models';
import { OperationsService } from './operations.service';
import { localToday } from './today-status';

export interface UsageDialogData {
  machine: Equipment;
  /** Active sites: usage can only be logged on one. */
  sites: Site[];
}

const AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;

/** Logs a machine's working hours and fuel for one day. Closes with the saved entry. */
@Component({
  selector: 'app-usage-dialog',
  imports: [
    AsyncButton,
    EditFrame,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <app-edit-frame [equipmentType]="data.machine.type" heading="Log hours and fuel" [subtitle]="data.machine.name">
        <section class="edit-section">
          <h3>Work</h3>
          <mat-form-field appearance="outline">
            <mat-label>Site</mat-label>
            <mat-select formControlName="site_id" required>
              @for (site of data.sites; track site.id) {
                <mat-option [value]="site.id">{{ site.name }}</mat-option>
              }
            </mat-select>
            @if (form.controls.site_id.touched && form.controls.site_id.hasError('required')) {
              <mat-error>Choose a site.</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Date</mat-label>
            <input matInput type="date" formControlName="date" required />
            @if (form.controls.date.touched && form.controls.date.invalid) {
              <mat-error>Enter a valid date.</mat-error>
            }
          </mat-form-field>
          <div class="field-row">
            <mat-form-field appearance="outline">
              <mat-label>Hours worked</mat-label>
              <input matInput type="number" min="0" max="24" step="0.01" formControlName="hours" required />
              @if (form.controls.hours.touched && form.controls.hours.invalid) {
                <mat-error>Enter 0–24 hours with up to two decimal places.</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Fuel (liters)</mat-label>
              <input matInput type="number" min="0" step="0.01" formControlName="fuel_liters" required />
              @if (form.controls.fuel_liters.touched && form.controls.fuel_liters.invalid) {
                <mat-error>Enter non-negative liters with up to two decimal places.</mat-error>
              }
            </mat-form-field>
          </div>
        </section>
        <ng-container editActions>
          <button mat-button type="button" [disabled]="saving()" mat-dialog-close>Cancel</button>
          <button
            mat-flat-button
            type="submit"
            [disabled]="saving()"
            [appAsyncButton]="saving()"
            [asyncFailed]="saveFailed()"
          >
            Save
          </button>
        </ng-container>
      </app-edit-frame>
    </form>
  `,
  styles: `
    form {
      display: contents;
    }
  `,
})
export class UsageDialog {
  protected readonly data = inject<UsageDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<UsageDialog, UsageRead>>(MatDialogRef);
  private readonly api = inject(OperationsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fb = inject(FormBuilder);

  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly form = this.fb.group({
    // The machine's current site, when it is on one.
    site_id: this.fb.control<number | null>(
      this.data.sites.find(
        (site) => site.location_id !== null && site.location_id === this.data.machine.location?.id,
      )?.id ?? null,
      Validators.required,
    ),
    date: this.fb.nonNullable.control(localToday(), [Validators.required, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)]),
    hours: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(24),
      Validators.pattern(AMOUNT),
    ]),
    fuel_liters: this.fb.control<number | null>(null, [Validators.required, Validators.min(0), Validators.pattern(AMOUNT)]),
  });

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      shakeInvalid(this.host.nativeElement);
      return;
    }
    const value = this.form.getRawValue();
    this.saving.set(true);
    this.saveFailed.set(false);
    this.api
      .logUsage({
        equipment_id: this.data.machine.id,
        site_id: value.site_id as number,
        date: value.date,
        hours: Number(value.hours),
        fuel_liters: Number(value.fuel_liters),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (entry) => this.dialogRef.close(entry),
        // The error interceptor reports the failure; the values stay for a retry.
        error: () => this.saveFailed.set(true),
      });
  }
}
