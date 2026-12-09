import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { API_URL } from '../../core/api';
import type { User, UserCreate, UserUpdate } from './users.models';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/users`;

  list() {
    return this.http.get<User[]>(this.url);
  }

  create(data: UserCreate) {
    return this.http.post<User>(this.url, data);
  }

  update(id: number, data: UserUpdate) {
    return this.http.patch<User>(`${this.url}/${id}`, data);
  }
}
