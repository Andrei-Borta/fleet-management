import { DOCUMENT } from '@angular/common';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, firstValueFrom, of, switchMap, tap, throwError } from 'rxjs';

import type { CurrentUser, LoginRequest, TokenResponse } from '../features/auth/auth.models';
import { API_URL } from './api';

export const TOKEN_STORAGE_KEY = 'fleet.access_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  readonly currentUser = signal<CurrentUser | null>(null);
  readonly token = signal<string | null>(this.readToken());

  async restore(): Promise<void> {
    const token = this.token();
    if (!token) return;
    await firstValueFrom(
      this.http
        .get<CurrentUser>(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
        .pipe(
          tap((user) => this.currentUser.set(user)),
          catchError(() => {
            this.clear();
            return of(null);
          }),
        ),
    );
  }

  login(credentials: LoginRequest): Observable<CurrentUser> {
    return this.http.post<TokenResponse>(`${API_URL}/auth/login`, credentials).pipe(
      switchMap(({ access_token }) =>
        this.http
          .get<CurrentUser>(`${API_URL}/auth/me`, {
            headers: { Authorization: `Bearer ${access_token}` },
          })
          .pipe(
            tap((user) => {
              this.saveToken(access_token);
              this.currentUser.set(user);
            }),
          ),
      ),
      catchError((error: unknown) => {
        this.clear();
        return throwError(() => error);
      }),
    );
  }

  logout(): void {
    this.clear();
    void this.router.navigateByUrl('/login');
  }

  private readToken(): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem(TOKEN_STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private saveToken(token: string): void {
    this.token.set(token);
    try {
      this.document.defaultView?.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      /* Session remains available until reload. */
    }
  }

  private clear(): void {
    this.token.set(null);
    this.currentUser.set(null);
    try {
      this.document.defaultView?.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      /* Storage may be unavailable. */
    }
  }
}
