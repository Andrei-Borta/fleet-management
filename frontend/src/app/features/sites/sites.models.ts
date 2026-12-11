export interface Site {
  id: number;
  name: string;
  address: string;
  budget: number;
  start_date: string;
  end_date: string;
  /** The site's location (kept in sync with its name and address). */
  location_id: number | null;
  /** Coordinates of the site's location; null until set (the map then shows it at the depot). */
  lat: number | null;
  lng: number | null;
  /** Archived sites are hidden by default (`?include_archived=true`) and keep their history. */
  archived: boolean;
}

/** `lat` and `lng` are optional but go together (422 otherwise). */
export type SiteCreate = Omit<Site, 'id' | 'location_id' | 'lat' | 'lng' | 'archived'> & {
  lat?: number;
  lng?: number;
};
export type SiteUpdate = Partial<SiteCreate> & { archived?: boolean };
