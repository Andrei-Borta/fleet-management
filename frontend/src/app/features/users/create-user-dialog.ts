import { Component, DestroyRef, inject, signal, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { asConflict } from '../../core/api-error';
import { ROLES } from '../../core/role.service';
import type { User } from './users.models';
import { UsersService } from './users.service';
import { AsyncButton } from '../../shared/async-button/async-button';
import { shakeInvalid } from '../../shared/motion/shake';

@Component({
  selector: 'app-create-user-dialog',
  imports: [AsyncButton, 
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
  ],
  templateUrl: './create-user-dialog.html',
  styles: `
    .form-grid {
      grid-template-columns: minmax(0, 1fr);
      padding-block-start: var(--space-4);
      row-gap: var(--space-3);
    }
  `,
})
export class CreateUserDialog {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly service = inject(UsersService);
  private readonly dialog = inject<MatDialogRef<CreateUserDialog, User>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  protected readonly roles = ROLES;
  protected readonly saving = signal(false);
  /** The last save failed: the submit button shows no success check. */
  protected readonly saveFailed = signal(false);
  protected readonly form = this.fb.nonNullable.group({
    full_name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]],
    email: [
      '',
      [
        Validators.required,
        Validators.pattern(/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/),
        Validators.maxLength(254),
      ],
    ],
    role: this.fb.control<User['role'] | null>(null, Validators.required),
    password: ['', [Validators.required, Validators.maxLength(1024)]],
  });

  protected save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const { full_name, email, role, password } = this.form.getRawValue();
    if (this.form.invalid || !role) {
      shakeInvalid(this.host.nativeElement);
      return;
    }

    this.saveFailed.set(false);
    this.saving.set(true);
    this.dialog.disableClose = true;
    this.form.disable();
    this.service
      .create({ full_name: full_name.trim(), email: email.trim(), role, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (user) => this.dialog.close(user),
        error: (error: unknown) => {
          this.form.enable();
          this.saveFailed.set(true);
          this.saving.set(false);
          this.dialog.disableClose = false;
          const conflict = asConflict(error);
          if (conflict) this.form.controls.email.setErrors({ duplicate: conflict.detail });
        },
      });
  }
}
