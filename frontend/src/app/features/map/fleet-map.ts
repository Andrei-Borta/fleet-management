import { booleanAttribute, Component, ElementRef, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import maplibregl, { type LngLatBoundsLike, type Map as MapLibreMap } from 'maplibre-gl';

import { ThemeService } from '../../core/theme.service';
import { statusTone } from '../../shared/status-badge/status-badge';
import { EquipmentStatus } from '../equipment/equipment.models';
import { applyQuietTheme, BASE_STYLE, MAP_ATTRIBUTION, MAP_HOME, QUIET } from './map-theme';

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

const DEFAULT_CENTER = MAP_HOME;
/** How long a move takes when the fix times don't say (the trackers report every 5 s). */
const GLIDE_MS = 5000;
/**
 * A move is planned to take twice the gap between its two fixes, within these bounds. The next fix
 * normally takes over halfway, so a refresh that finds no new fix never leaves a machine standing.
 */
const GLIDE_STRETCH = 2;
const GLIDE_MIN_MS = 1000;
const GLIDE_MAX_MS = 15_000;
const TONES = ['available', 'reserved', 'service', 'defective', 'retired'].map((tone) => 'tone-' + tone);

interface PlacedMarker {
  marker: maplibregl.Marker;
  element: HTMLElement;
  /** The popup's own root element, refilled in place (MapLibre refocuses replaced content). */
  popupRoot: HTMLElement;
  /** What the popup shows, so a refresh that changes nothing leaves it alone. */
  popupKey: string;
  glide?: number;
  /** When the fix it is moving to was recorded (ms), to time the next move. */
  seenAt?: number;
}

/** "14:05", in the viewer's time zone. */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** When a tracker last reported: "14:05" today, "10 Dec, 14:05" on another day. */
export function lastSeenText(iso: string, now = new Date()): string {
  const seen = new Date(iso);
  if (seen.toDateString() === now.toDateString()) return clockTime(iso);
  const day = seen.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `${day}, ${clockTime(iso)}`;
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
        attributionControl: { compact: true, customAttribution: MAP_ATTRIBUTION },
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

  /** Runs now if the map's style has loaded, else once it has (even if the map isn't made yet). */
  private whenLoaded(run: () => void): void {
    if (this.map && this.loaded) run();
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
        this.glide(existing, [data.lng, data.lat], data.lastSeen);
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
      // Sub-pixel placement: a machine at walking pace moves less than a pixel per frame, and
      // whole-pixel rounding would turn its glide into a jump every second or two.
      const marker = new maplibregl.Marker({ element, subpixelPositioning: true })
        .setLngLat([data.lng, data.lat])
        .setPopup(popup)
        .addTo(map);
      this.decorate(element, data);
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          marker.togglePopup();
        }
      });
      this.placed.set(data.equipmentId, {
        marker,
        element,
        popupRoot,
        popupKey: this.popupKey(data),
        seenAt: data.lastSeen ? Date.parse(data.lastSeen) : undefined,
      });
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
        ? `${data.name}, offline, last seen ${lastSeenText(data.lastSeen)}`
        : `${data.name}, ${STATUS_LABEL[data.status]}`,
    );
  }

  /**
   * Moves a marker toward its new fix at a steady pace, planned to take twice the gap between the
   * two fixes, so a machine is still driving when the next fix arrives (even a refresh late) instead
   * of stopping and waiting. The next fix takes over from wherever the marker is. The map runs about
   * one fix behind the tracker; in exchange, machines move without pauses.
   */
  private glide(placed: PlacedMarker, to: [number, number], recordedAt?: string): void {
    const at = recordedAt ? Date.parse(recordedAt) : undefined;
    const previous = placed.seenAt;
    // The same fix again (a refresh between two reports): let the current move finish.
    if (at !== undefined && at === previous && placed.glide !== undefined) return;
    cancelAnimationFrame(placed.glide ?? 0);
    placed.glide = undefined;
    placed.seenAt = at;
    const from = placed.marker.getLngLat();
    if ((from.lng === to[0] && from.lat === to[1]) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      placed.marker.setLngLat(to);
      return;
    }
    const gap = at !== undefined && previous !== undefined && at > previous ? at - previous : GLIDE_MS;
    const duration = Math.min(Math.max(gap * GLIDE_STRETCH, GLIDE_MIN_MS), GLIDE_MAX_MS);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      placed.marker.setLngLat([from.lng + (to[0] - from.lng) * t, from.lat + (to[1] - from.lat) * t]);
      placed.glide = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    placed.glide = requestAnimationFrame(step);
  }

  private token(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private popupKey(marker: FleetMapMarker): string {
    const seen = marker.offline && marker.lastSeen ? lastSeenText(marker.lastSeen) : '';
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
      seen.textContent = `Tracker offline · last seen ${lastSeenText(marker.lastSeen)}`;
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
