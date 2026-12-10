import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api';
import { SKIP_ERROR_NOTIFICATION } from '../../core/error.interceptor';
import { SiteCostsReport } from './costs.models';

@Injectable({ providedIn: 'root' })
export class CostsService {
  private readonly http = inject(HttpClient);
  list() {
    return this.http.get<SiteCostsReport>(`${API_URL}/dashboard/costs`);
  }
  /** Same report for pages where costs are only extra context: a failure shows no error message. */
  listQuietly() {
    return this.http.get<SiteCostsReport>(`${API_URL}/dashboard/costs`, {
      context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
    });
  }
}
