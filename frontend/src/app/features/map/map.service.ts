import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { API_URL } from '../../core/api';
import { SKIP_ERROR_NOTIFICATION } from '../../core/error.interceptor';
import { LatestPosition } from './map.models';

@Injectable({ providedIn: 'root' })
export class MapService {
  private readonly http = inject(HttpClient);

  /** The latest fix of every working machine; with `locationId`, only the machines there. */
  latestPositions(locationId?: number) {
    const params: Record<string, number> = locationId === undefined ? {} : { location_id: locationId };
    return this.http.get<LatestPosition[]>(API_URL + '/logistics/positions/latest', { params });
  }

  /** The latest fix of one machine (an empty list when it has none, or is retired). Quiet. */
  latestPositionOf(equipmentId: number) {
    return this.http.get<LatestPosition[]>(API_URL + '/logistics/positions/latest', {
      params: { equipment_id: equipmentId },
      context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
    });
  }

  /** Like `latestPositions()`, without the error message: for pictures that can do without dots. */
  latestPositionsQuietly() {
    return this.http.get<LatestPosition[]>(API_URL + '/logistics/positions/latest', {
      context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
    });
  }
}
