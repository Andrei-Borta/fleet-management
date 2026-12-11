import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { API_URL } from '../../core/api';
import { Transfer, TransferAction, TransferCreate, TransferFilters } from './transfers.models';

@Injectable({ providedIn: 'root' })
export class TransfersService {
  private readonly http = inject(HttpClient);
  private readonly url = API_URL + '/transfers';

  list(filters: TransferFilters = {}) {
    return this.http.get<Transfer[]>(this.url, { params: { ...filters } });
  }

  create(data: TransferCreate) {
    return this.http.post<Transfer>(this.url, data);
  }

  act(id: number, action: TransferAction) {
    return this.http.post<Transfer>(`${this.url}/${id}/${action}`, {});
  }
}
