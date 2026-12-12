import { booleanAttribute, Component, ElementRef, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import maplibregl, { type LngLatBoundsLike, type Map as MapLibreMap } from 'maplibre-gl';

import { ThemeService } from '../../core/theme.service';
import { statusTone } from '../../shared/status-badge/status-badge';
import { EquipmentStatus } from '../equipment/equipment.models';
import { applyQuietTheme, BASE_STYLE, QUIET } from './map-theme';

/** One machine placed on the fleet map. */
export interface FleetMapMarker {
  equipmentId: number;
  name: string;
  status: EquipmentStatus;
  lat: number;
  lng: number;
  /** The tracker has not reported for a while: drawn as a dashed ring at its last known place. */
  offline?: boolean;
  /** When the last position was recorded (ISO). */
  lastSeen?: string;
}

const STATUS_LABEL: Record<EquipmentStatus, string> = {
  available: 'Available',
  reserved: 'Reserved',
  in_service: 'In workshop',
  defective: 'Defective',
  retired: 'Retired',
};

/** Bucharest: where the fleet operates, shown while there is nothing else to frame. */
const DEFAULT_CENTER: [number, number] = [26.1025, 44.4268];
const GLIDE_MS = 1000;
// Exactly the credit OpenFreeMap's style carries, so MapLibre shows it once; set here as well so it
// stays visible if the style ever drops it.
const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';
const TONES = ['available', 'reserved', 'service', 'defective', 'retired'].map((tone) => 'tone-' + tone);

interface PlacedMarker {
  marker: maplibregl.Marker;
  element: HTMLElement;
  /** The popup's own root element, refilled in place (MapLibre refocuses replaced content). */
  popupRoot: HTMLElement;
  /** What the popup shows, so a refresh that changes nothing leaves it alone. */
  popupKey: string;
  glide?: number;
}

/** "14:05", in the viewer's time zone. */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * The one map of the app (map page, dashboard card, site page): MapLibre on OpenFreeMap vector
 * tiles, repainted in our "Quiet" theme, with one HTML dot per machine that glides between fixes.
 */
@Component({
  selector: 'app-fleet-map',
  template: `<div #container class="map" data-testid="fleet-map"></div>`,
  styles: `
    :host {
      display: block;
      height: 100%;
      min-height: 20rem;
    }
    .map {
      height: 100%;
      width: 100%;
      border-radius: inherit;
      background: var(--color-surface-alt);
    }
  `,
})
export class FleetMap {
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  readonly markers = input<FleetMapMarker[]>([]);
  /**
   * A small map inside a scrolling page (dashboard, site page): the wheel scrolls the page instead
   * of zooming, and on touch screens a one-finger drag scrolls instead of panning. The zoom buttons
   * and pinch still work.
   */
  readonly compact = input(false, { transform: booleanAttribute });
  /** A work area to outline and frame: a closed ring of [lng, lat] points. */
  readonly boundary = input<number[][] | null>(null);
  /** Where to look ([lng, lat]) when there is no work area and no machine yet. */
  readonly center = input<[number, number] | null>(null);
  readonly viewDetails = output<number>();
  private readonly theme = inject(ThemeService);

  private map?: MapLibreMap;
  private loaded = false;
  private readonly onLoad: (() => void)[] = [];
  private readonly placed = new Map<number, PlacedMarker>();
  private framed = false;

  constructor() {
    effect((onCleanup) => {
      const element = this.container().nativeElement;
      const compact = untracked(this.compact);
      const map = new maplibregl.Map({
        container: element,
        style: BASE_STYLE,
        center: DEFAULT_CENTER,
        zoom: 11,
        attributionControl: { compact: true, customAttribution: ATTRIBUTION },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      if (compact) {
        map.scrollZoom.disable();
        element.dataset['scrollZoom'] = 'off';
        // A touch-first device, not a touchscreen laptop (which has a mouse to drag with).
        if (matchMedia('(pointer: coarse)').matches) {
          map.dragPan.disable();
          element.dataset['dragPan'] = 'off';
        }
      }
      map.on('load', () => {
        this.loaded = true;
        this.onLoad.splice(0).forEach((run) => run());
      });
      const resize = new ResizeObserver(() => map.resize());
      resize.observe(element);
      this.map = map;
      onCleanup(() => {
        resize.disconnect();
        this.placed.forEach((placed) => cancelAnimationFrame(placed.glide ?? 0));
        this.placed.clear();
        map.remove();
        this.map = undefined;
        this.loaded = false;
      });
    });
    // Queued until the style has loaded, so a theme switched while it loads is never lost.
    effect(() => {
      this.theme.theme();
      this.whenLoaded(() => this.paint());
    });
    effect(() => {
      const ring = this.boundary();
      this.whenLoaded(() => this.drawBoundary(ring));
    });
    effect(() => {
      const markers = this.markers();
      const ring = this.boundary();
      const center = this.center();
      untracked(() => {
        this.renderMarkers(markers);
        this.frame(markers, ring, center);
      });
    });
  }

  private whenLoaded(run: () => void): void {
    if (!this.map) return;
    if (this.loaded) run();
    else this.onLoad.push(run);
  }

  private paint(): void {
    const map = this.map;
    if (!map) return;
    const mode = this.theme.theme();
    applyQuietTheme(map, mode);
    if (map.getLayer('site-area-fill')) {
      const primary = this.token('--color-primary');
      map.setPaintProperty('site-area-fill', 'fill-color', primary);
      map.setPaintProperty('site-area-line', 'line-color', primary);
    }
    const element = this.container().nativeElement;
    element.dataset['mapTheme'] = mode;
    element.dataset['mapLand'] = QUIET[mode].land;
  }

  private drawBoundary(ring: number[][] | null): void {
    const map = this.map;
    if (!map) return;
    const data: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: ring ? [ring] : [] },
    };
    const source = map.getSource('site-area') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    const primary = this.token('--color-primary');
    map.addSource('site-area', { type: 'geojson', data });
    map.addLayer({
      id: 'site-area-fill',
      type: 'fill',
      source: 'site-area',
      paint: { 'fill-color': primary, 'fill-opacity': 0.12 },
    });
    map.addLayer({
      id: 'site-area-line',
      type: 'line',
      source: 'site-area',
      paint: { 'line-color': primary, 'line-width': 2, 'line-dasharray': [2, 2] },
    });
  }

  /** Frames the work area, else the machines, else the given centre; once, so a user's pan stays. */
  private frame(markers: FleetMapMarker[], ring: number[][] | null, center: [number, number] | null): void {
    const map = this.map;
    if (!map || this.framed) return;
    const points: [number, number][] = ring?.length
      ? ring.map(([lng, lat]) => [lng, lat])
      : markers.map((marker) => [marker.lng, marker.lat]);
    if (points.length > 0) {
      const lngs = points.map(([lng]) => lng);
      const lats = points.map(([, lat]) => lat);
      const bounds: LngLatBoundsLike = [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];
      map.fitBounds(bounds, { padding: 32, maxZoom: ring?.length ? 17 : 15, duration: 0 });
      this.framed = true;
    } else if (center) {
      map.jumpTo({ center, zoom: 15 });
      this.framed = true;
    }
  }

  private renderMarkers(markers: FleetMapMarker[]): void {
    const map = this.map;
    if (!map) return;
    const seen = new Set<number>();
    for (const data of markers) {
      seen.add(data.equipmentId);
      const existing = this.placed.get(data.equipmentId);
      if (existing) {
        this.decorate(existing.element, data);
        const key = this.popupKey(data);
        if (key !== existing.popupKey) {
          this.fillPopup(existing.popupRoot, data);
          existing.popupKey = key;
        }
        this.glide(existing, [data.lng, data.lat]);
        continue;
      }
      const element = document.createElement('div');
      element.dataset['testid'] = 'map-marker-' + data.equipmentId;
      element.setAttribute('role', 'button');
      element.tabIndex = 0;
      const popupRoot = document.createElement('div');
      popupRoot.className = 'fleet-popup';
      this.fillPopup(popupRoot, data);
      const popup = new maplibregl.Popup({ offset: 12, closeButton: false, maxWidth: '260px' }).setDOMContent(
        popupRoot,
      );
      const marker = new maplibregl.Marker({ element }).setLngLat([data.lng, data.lat]).setPopup(popup).addTo(map);
      this.decorate(element, data);
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          marker.togglePopup();
        }
      });
      this.placed.set(data.equipmentId, { marker, element, popupRoot, popupKey: this.popupKey(data) });
    }
    for (const [id, placed] of this.placed) {
      if (seen.has(id)) continue;
      cancelAnimationFrame(placed.glide ?? 0);
      placed.marker.remove();
      this.placed.delete(id);
    }
  }

  /** Classes and accessible name; colours come from the global `.fleet-marker` styles (tokens). */
  private decorate(element: HTMLElement, data: FleetMapMarker): void {
    // classList, not className: MapLibre's own marker classes position the element.
    element.classList.remove(...TONES);
    element.classList.add('fleet-marker', `tone-${statusTone(data.status)}`);
    element.classList.toggle('offline', !!data.offline);
    element.setAttribute(
      'aria-label',
      data.offline && data.lastSeen
        ? `${data.name}, offline, last seen ${clockTime(data.lastSeen)}`
        : `${data.name}, ${STATUS_LABEL[data.status]}`,
    );
  }

  /** Moves a marker to its new fix over a second, so machines drive instead of jumping. */
  private glide(placed: PlacedMarker, to: [number, number]): void {
    cancelAnimationFrame(placed.glide ?? 0);
    const from = placed.marker.getLngLat();
    if ((from.lng === to[0] && from.lat === to[1]) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      placed.marker.setLngLat(to);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / GLIDE_MS, 1);
      const eased = t * (2 - t);
      placed.marker.setLngLat([from.lng + (to[0] - from.lng) * eased, from.lat + (to[1] - from.lat) * eased]);
      placed.glide = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    placed.glide = requestAnimationFrame(step);
  }

  private token(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private popupKey(marker: FleetMapMarker): string {
    const seen = marker.offline && marker.lastSeen ? clockTime(marker.lastSeen) : '';
    return [marker.name, marker.status, seen].join('|');
  }

  private fillPopup(root: HTMLElement, marker: FleetMapMarker): void {
    // Built with raw DOM, not an Angular template: MapLibre puts popups outside this component's
    // view. Their look comes from the global `.fleet-popup` styles in styles.scss.
    const title = document.createElement('p');
    title.className = 'fleet-popup-name';
    title.textContent = marker.name;
    const status = document.createElement('p');
    status.className = 'fleet-popup-status';
    const dot = document.createElement('span');
    dot.className = `fleet-popup-dot tone-${statusTone(marker.status)}`;
    status.append(dot, document.createTextNode(STATUS_LABEL[marker.status]));
    root.replaceChildren(title, status);
    if (marker.offline && marker.lastSeen) {
      const seen = document.createElement('p');
      seen.className = 'fleet-popup-seen';
      seen.dataset['testid'] = 'map-popup-last-seen';
      seen.textContent = `Tracker offline · last seen ${clockTime(marker.lastSeen)}`;
      root.append(seen);
    }
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'fleet-popup-link';
    link.textContent = 'View details';
    link.dataset['testid'] = 'map-popup-view-details';
    link.addEventListener('click', () => this.viewDetails.emit(marker.equipmentId));
    root.append(link);
  }
}
