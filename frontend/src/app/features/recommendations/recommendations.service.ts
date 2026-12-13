import { formatNumber } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { API_URL } from '../../core/api';
import { SKIP_ERROR_NOTIFICATION } from '../../core/error.interceptor';
import { MaintenanceForecast } from './recommendations.models';

/** Explainable suggestions computed by the backend (`/recommendations`). */
@Injectable({ providedIn: 'root' })
export class RecommendationsService {
  private readonly http = inject(HttpClient);

  /** Optional extra on its pages, so a failure only hides the forecast instead of raising an error message. */
  maintenanceForecast() {
    return this.http.get<MaintenanceForecast[]>(`${API_URL}/recommendations/maintenance`, {
      context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
    });
  }
}

/**
 * Why the date was predicted, e.g. "by engine hours, about 6,5 h a day". A machine predicted by hours
 * with no recent usage is due because its engine-hours limit is already reached.
 */
export function forecastBasis(item: MaintenanceForecast): string {
  if (item.basis === 'hours' && item.avg_daily_hours <= 0) return 'engine hours limit reached';
  if (item.basis === 'hours') {
    return `by engine hours, about ${formatNumber(item.avg_daily_hours, 'ro', '1.0-1')} h a day`;
  }
  if (item.basis === 'days') return 'by the service interval in days';
  return '';
}
