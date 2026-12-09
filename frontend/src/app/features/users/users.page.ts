import { Component, DestroyRef, ViewContainerRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { filter, finalize, switchMap } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';
import { ROLES } from '../../core/role.service';
import { ConfirmService } from '../../shared/confirm-dialog/confirm.service';
import { PageHeader } from '../../shared/page-header/page-header';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { ChangeUserRoleDialog } from './change-user-role-dialog';
import { CreateUserDialog } from './create-user-dialog';
import type { User } from './users.models';
import { UsersService } from './users.service';

@Component({
  selector: 'app-users-page',
  imports: [
    MatButtonModule,
    MatMenuModule,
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
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly notifications = inject(NotificationService);
  private readonly dialogOptions = {
    maxWidth: 'calc(100vw - 32px)',
    viewContainerRef: inject(ViewContainerRef),
  };

  protected readonly columns = ['full_name', 'email', 'role', 'status', 'actions'];
  protected readonly users = signal<User[]>([]);
  protected readonly currentUserId = computed(() => this.auth.currentUser()?.id);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly updatingIds = signal<ReadonlySet<number>>(new Set());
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

  protected trackUser(_index: number, user: User): number {
    return user.id;
  }

  protected canManage(user: User): boolean {
    const actor = this.auth.currentUser();
    return actor?.role === 'fleet_manager' && actor.id !== user.id;
  }

  protected addUser(): void {
    this.dialog
      .open<CreateUserDialog, void, User>(CreateUserDialog, {
        ...this.dialogOptions,
        width: '560px',
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        if (this.failed()) {
          this.load();
        } else {
          this.users.update((users) => [...users, user]);
          this.pageIndex.set(Math.floor((this.users().length - 1) / this.pageSize));
        }
        this.notifications.success('User created');
      });
  }

  protected changeRole(user: User): void {
    if (!this.canManage(user) || this.updatingIds().has(user.id)) return;

    this.dialog
      .open<ChangeUserRoleDialog, User, User>(ChangeUserRoleDialog, {
        ...this.dialogOptions,
        data: user,
        width: '400px',
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => {
        this.replaceUser(updated);
        this.notifications.success('Role updated');
      });
  }

  protected deactivate(user: User): void {
    if (!this.canManage(user) || !user.is_active || this.updatingIds().has(user.id)) return;

    this.confirm
      .confirm({
        title: 'Deactivate user?',
        message: `${user.full_name} will lose access to the app.`,
        confirmLabel: 'Deactivate',
        destructive: true,
      })
      .pipe(
        filter((confirmed) => confirmed && this.canManage(user)),
        switchMap(() => {
          this.updatingIds.update((ids) => new Set(ids).add(user.id));
          return this.service.update(user.id, { is_active: false }).pipe(
            finalize(() => {
              this.updatingIds.update((ids) => {
                const pending = new Set(ids);
                pending.delete(user.id);
                return pending;
              });
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.replaceUser(updated);
          this.notifications.success('User deactivated');
        },
        error: (error: unknown) => {
          const conflict = asConflict(error);
          if (conflict) this.notifications.error(conflict.detail);
        },
      });
  }

  /** Undoes a deactivation: the account can sign in again. Not destructive, so no confirmation. */
  protected activate(user: User): void {
    if (!this.canManage(user) || user.is_active || this.updatingIds().has(user.id)) return;

    this.updatingIds.update((ids) => new Set(ids).add(user.id));
    this.service
      .update(user.id, { is_active: true })
      .pipe(
        finalize(() => {
          this.updatingIds.update((ids) => {
            const pending = new Set(ids);
            pending.delete(user.id);
            return pending;
          });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.replaceUser(updated);
          this.notifications.success('User activated');
        },
        error: (error: unknown) => {
          const conflict = asConflict(error);
          if (conflict) this.notifications.error(conflict.detail);
        },
      });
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

  private replaceUser(updated: User): void {
    this.users.update((users) => users.map((user) => (user.id === updated.id ? updated : user)));
  }
}
