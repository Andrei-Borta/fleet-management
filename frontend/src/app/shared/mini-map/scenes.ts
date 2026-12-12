import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, switchMap, timer } from 'rxjs';

import { LatestPosition } from '../../features/map/map.models';
import { MapService } from '../../features/map/map.service';
import { MINI_MAP_REFRESH_MS } from './mini-map';
import { MiniMapScene } from './mini-map-renderer';

/**
 * The latest machine positions as a signal, refreshed every `MINI_MAP_REFRESH_MS`. A failed refresh
 * keeps the last positions. Call from an injection context (a field initialiser).
 */
export function latestPositionsSignal() {
  const map = inject(MapService);
  return toSignal(
    timer(0, MINI_MAP_REFRESH_MS).pipe(switchMap(() => map.latestPositionsQuietly().pipe(catchError(() => EMPTY)))),
    { initialValue: [] as LatestPosition[] },
  );
}

/** Positions grouped by the location the machine is at. */
export function positionsByLocation(positions: readonly LatestPosition[]): Map<number, LatestPosition[]> {
  const groups = new Map<number, LatestPosition[]>();
  for (const position of positions) {
    const id = position.location_id ?? position.location?.id ?? null;
    if (id === null) continue;
    const group = groups.get(id) ?? [];
    group.push(position);
    groups.set(id, group);
  }
  return groups;
}

/** The mini-map scene of a place: its ring, else its coordinates, plus the machines there. */
export function placeScene(
  place: { boundary?: number[][] | null; lat: number | null; lng: number | null },
  positions: readonly LatestPosition[],
): MiniMapScene {
  return {
    ring: place.boundary?.length ? place.boundary : null,
    center: place.lat !== null && place.lng !== null ? [place.lng, place.lat] : null,
    dots: positions.map((position) => ({
      lng: position.lng,
      lat: position.lat,
      status: position.equipment_status,
      offline: position.is_offline === true,
    })),
  };
}

/** "3 machines", "1 machine". */
export function machineCount(count: number): string {
  return `${count} ${count === 1 ? 'machine' : 'machines'}`;
}
