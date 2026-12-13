import type { Map as MapLibreMap } from 'maplibre-gl';
import type { EquipmentStatus } from '../equipment/equipment.models';

/** The colours of one Quiet theme mode. Map paint takes literal colours, so these are not tokens. */
export interface MapPalette {
  land: string;
  water: string;
  park: string;
  building: string;
  major: string;
  majorCase: string;
  minor: string;
  rail: string;
  text: string;
  halo: string;
  boundary: string;
}

/** "Quiet": greys that sit behind the status colours, so the machines are what you see first. */
export const QUIET: Record<'light' | 'dark', MapPalette> = {
  light: {
    land: '#f2f3f5',
    water: '#d5dce4',
    park: '#e6ebe6',
    building: '#e4e6ea',
    major: '#ffffff',
    majorCase: '#d9dce1',
    minor: '#ffffff',
    rail: '#d0d3d8',
    text: '#5e6570',
    halo: '#f2f3f5',
    boundary: '#c3c7cd',
  },
  dark: {
    land: '#14171b',
    water: '#0c1014',
    park: '#171c1a',
    building: '#1b1f24',
    major: '#2a2f36',
    majorCase: '#1f2329',
    minor: '#22262c',
    rail: '#2a2e34',
    text: '#8b929c',
    halo: '#14171b',
    boundary: '#30353c',
  },
};

export const BASE_STYLE = 'https://tiles.openfreemap.org/styles/positron';

/** Bucharest: where the fleet operates, shown while there is nothing else to frame. */
export const MAP_HOME: [number, number] = [26.1025, 44.4268];

// Exactly the credit OpenFreeMap's style carries, so MapLibre shows it once; set here as well so it
// stays visible if the style ever drops it.
export const MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';


type LayerKind = keyof MapPalette | 'label';

/** What a base-style layer draws, guessed from its type and id (OpenMapTiles layer names). */
function layerKind(layer: { id: string; type: string }): LayerKind | null {
  const id = layer.id;
  if (layer.type === 'background') return 'land';
  if (layer.type === 'symbol') return 'label';
  if (/water|ocean|river|lake/.test(id)) return 'water';
  if (/park|wood|grass|landcover|forest|green|cemetery|pitch/.test(id)) return 'park';
  if (/building/.test(id)) return 'building';
  if (/rail|transit/.test(id)) return 'rail';
  if (/boundary|admin/.test(id)) return 'boundary';
  const casing = /casing|case|outline/.test(id);
  if (/motorway|trunk|primary|major/.test(id)) return casing ? 'majorCase' : 'major';
  if (/highway|road|street|tunnel|bridge|secondary|tertiary|minor|service|path|track/.test(id)) {
    return casing ? 'majorCase' : 'minor';
  }
  if (/landuse|residential|industrial|aeroway/.test(id)) return 'building';
  return null;
}

/** Repaints a loaded base style in the Quiet palette and hides the POI icons. */
export function applyQuietTheme(map: MapLibreMap, mode: 'light' | 'dark'): void {
  const palette = QUIET[mode];
  for (const layer of map.getStyle().layers ?? []) {
    const kind = layerKind(layer);
    if (!kind || layer.id.startsWith('site-area')) continue;
    const colour = kind === 'label' ? palette.text : palette[kind];
    try {
      switch (layer.type) {
        case 'background':
          map.setPaintProperty(layer.id, 'background-color', palette.land);
          break;
        case 'fill':
          map.setPaintProperty(layer.id, 'fill-color', colour);
          if (kind === 'building') map.setPaintProperty(layer.id, 'fill-outline-color', palette.majorCase);
          break;
        case 'line':
          map.setPaintProperty(layer.id, 'line-color', colour);
          break;
        case 'fill-extrusion':
          map.setPaintProperty(layer.id, 'fill-extrusion-color', palette.building);
          break;
        case 'symbol':
          map.setPaintProperty(layer.id, 'text-color', palette.text);
          map.setPaintProperty(layer.id, 'text-halo-color', palette.halo);
          if (/poi/.test(layer.id) && layer.layout?.['icon-image']) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
          break;
      }
    } catch {
      // A layer without that paint property: leave it as the base style draws it.
    }
  }
}

/** The amber of site work areas drawn on a map (`--color-primary`). */
export const AREA_COLOUR = '#e0a100';

/** The `--status-*-dot` token behind each equipment status. */
const DOT_TOKENS: Record<EquipmentStatus, string> = {
  available: '--status-available-dot',
  reserved: '--status-reserved-dot',
  in_service: '--status-service-dot',
  defective: '--status-defective-dot',
  retired: '--status-retired-dot',
};

/**
 * Status dot colours for maps drawn on a canvas, where CSS can't reach: read from the
 * `--status-*-dot` tokens of the theme the page shows now, so there is one place to change them.
 */
export function statusDots(): Record<EquipmentStatus, string> {
  const style = getComputedStyle(document.documentElement);
  const read = (status: EquipmentStatus) => style.getPropertyValue(DOT_TOKENS[status]).trim();
  return {
    available: read('available'),
    reserved: read('reserved'),
    in_service: read('in_service'),
    defective: read('defective'),
    retired: read('retired'),
  };
}
