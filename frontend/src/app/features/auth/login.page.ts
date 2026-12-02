import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth.service';
import { RoleService } from '../../core/role.service';
import { PageHeader } from '../../shared/page-header/page-header';

@Component({
  selector: 'app-login-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    PageHeader,
  ],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly role = inject(RoleService);
  private readonly router = inject(Router);
  protected readonly demoLogins = environment.demoLogins;
  protected readonly demoPassword = environment.demoPassword;
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected email = '';
  protected password = '';
  protected readonly accounts = [
    { label: 'Fleet manager', email: 'fleet@demo.ro' },
    { label: 'Site manager', email: 'site@demo.ro' },
    { label: 'Mechanic', email: 'mechanic@demo.ro' },
    { label: 'Operator', email: 'operator@demo.ro' },
  ];

  protected signIn(email = this.email, password = this.password): void {
    if (this.loading()) return;
    this.error.set('');
    this.loading.set(true);
    this.auth
      .login({ email, password })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => void this.router.navigateByUrl(this.role.home()),
        error: (error: unknown) =>
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 401
              ? 'Email or password is incorrect, or the account is inactive.'
              : 'Sign in failed. Please try again.',
          ),
      });
  }
}
