import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { API_URL } from '../../core/api';
import { DepotCreate, DepotUpdate, Location } from './locations.models';

@Injectable({ providedIn: 'root' })
export class LocationsService {
  private readonly http = inject(HttpClient);
  private readonly url = API_URL + '/locations';

  list() {
    return this.http.get<Location[]>(this.url);
  }

  create(data: DepotCreate) {
    return this.http.post<Location>(this.url, data);
  }

  update(id: number, data: DepotUpdate) {
    return this.http.patch<Location>(`${this.url}/${id}`, data);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
