import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { finalize } from 'rxjs';

import { AuthService } from '../../core/auth.service';
import { ROLES } from '../../core/role.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import type { User } from './users.models';
import { UsersService } from './users.service';

@Component({
  selector: 'app-users-page',
  imports: [
    MatButtonModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTableModule,
    PageHeader,
    StatusBadge,
  ],
  templateUrl: './users.page.html',
  styleUrl: './users.page.scss',
})
export class UsersPage {
  private readonly auth = inject(AuthService);
  private readonly service = inject(UsersService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = ['full_name', 'email', 'role', 'status'];
  protected readonly users = signal<User[]>([]);
  protected readonly currentUserId = computed(() => this.auth.currentUser()?.id);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly pageSize = 20;
  protected readonly pageIndex = signal(0);
  protected readonly visibleUsers = computed(() => {
    const start = this.pageIndex() * this.pageSize;
    return this.users().slice(start, start + this.pageSize);
  });

  constructor() {
    this.load();
  }

  protected roleLabel(role: User['role']): string {
    return ROLES.find((option) => option.value === role)?.label ?? role;
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.pageIndex.set(0);
    this.service
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (users) => this.users.set(users),
        error: () => this.failed.set(true),
      });
  }
}
