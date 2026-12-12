import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { EditFrame } from '../../shared/edit-frame/edit-frame';

import { asConflict } from '../../core/api-error';
import { ROLES } from '../../core/role.service';
import type { User } from './users.models';
import { UsersService } from './users.service';

@Component({
  selector: 'app-change-user-role-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    EditFrame,
    MatFormFieldModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" [attr.aria-busy]="saving()">
      <app-edit-frame icon="badge" heading="Change role" [subtitle]="user.full_name">
        <section class="edit-section">
        <h3>Access</h3>
        <mat-form-field appearance="outline">
          <mat-label>Role</mat-label>
          <mat-select formControlName="role">
            @for (role of roles; track role.value) {
              <mat-option [value]="role.value">{{ role.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        </section>
        @if (conflict()) {
          <p class="form-error" role="alert">{{ conflict() }}</p>
        }
        <ng-container editActions>
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button
          mat-flat-button
          type="submit"
          [disabled]="saving() || form.controls.role.value === user.role"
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
    mat-form-field {
      width: 100%;
    }
    .form-error {
      color: var(--color-danger);
    }
  `,
})
export class ChangeUserRoleDialog {
  private readonly service = inject(UsersService);
  private readonly dialog = inject<MatDialogRef<ChangeUserRoleDialog, User>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly user = inject<User>(MAT_DIALOG_DATA);
  protected readonly roles = ROLES;
  protected readonly saving = signal(false);
  protected readonly conflict = signal('');
  protected readonly form = new FormGroup({
    role: new FormControl(this.user.role, { nonNullable: true }),
  });

  protected save(): void {
    const role = this.form.controls.role.value;
    if (this.saving() || role === this.user.role) return;

    this.saving.set(true);
    this.conflict.set('');
    this.dialog.disableClose = true;
    this.form.disable();
    this.service
      .update(this.user.id, { role })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (user) => this.dialog.close(user),
        error: (error: unknown) => {
          this.form.enable();
          this.saving.set(false);
          this.dialog.disableClose = false;
          this.conflict.set(asConflict(error)?.detail ?? '');
        },
      });
  }
}
