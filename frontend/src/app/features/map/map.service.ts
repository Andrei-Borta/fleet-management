import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { API_URL } from '../../core/api';
import { LatestPosition } from './map.models';

@Injectable({ providedIn: 'root' })
export class MapService {
  private readonly http = inject(HttpClient);

  latestPositions() {
    return this.http.get<LatestPosition[]>(API_URL + '/logistics/positions/latest');
  }
}
