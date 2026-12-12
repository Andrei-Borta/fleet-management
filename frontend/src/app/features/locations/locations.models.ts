// Mirrors the location schemas in backend/app/modules/logistics/schemas.py.

/** A location is the company depot or the location of a construction site. */
export type LocationKind = 'depot' | 'site';

/** Where a machine is, as shown next to it (`Equipment.location`). */
export interface LocationSummary {
  id: number;
  name: string;
  kind: LocationKind;
}

export interface Location extends LocationSummary {
  /** Set for site locations, null for depots. */
  site_id: number | null;
  address: string;
  /** Null until the coordinates are known. */
  lat: number | null;
  lng: number | null;
  /** The work area or yard: a closed ring of [lng, lat] points, or null. */
  boundary?: number[][] | null;
}

/**
 * Only depots are created through `/locations`; site locations follow their site and return
 * 409 on PATCH or DELETE. Deleting a depot that still holds machines returns 409 too.
 */
export interface DepotCreate {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

/** PATCH body: send only the changed fields; `lat` and `lng` go together. */
export type DepotUpdate = Partial<DepotCreate>;

/** Query parameters of `GET /locations`. */
export interface LocationFilters {
  kind?: LocationKind;
}
