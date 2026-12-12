import { Component, computed, effect, ElementRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';

import { ThemeService } from '../../core/theme.service';
import { applyQuietTheme, BASE_STYLE, MAP_ATTRIBUTION, MAP_HOME } from '../../features/map/map-theme';

export interface PickedPoint {
  lat: number;
  lng: number;
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;
const valid = (lat: number | null, lng: number | null): boolean =>
  lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) &&
  Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * A live map for placing one point: click the map or drag the amber pin, and the picked latitude and
 * longitude come out rounded to 6 decimals. Typed values move the pin only when both are valid.
 */
@Component({
  selector: 'app-location-picker',
  host: { 'data-testid': 'location-picker', '[attr.data-pin]': 'pinText()' },
  template: `
    <div #map class="picker-map" aria-label="Map for placing the location"></div>
    <span class="picker-hint"
      ><span class="material-symbols-rounded" aria-hidden="true">touch_app</span>Click the map to move
      the pin</span
    >
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      min-height: 320px;
      height: 100%;
      overflow: hidden;
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
    }
    .picker-map {
      position: absolute;
      inset: 0;
    }
    .picker-hint {
      position: absolute;
      top: var(--space-2);
      left: var(--space-2);
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      padding: 4px 10px;
      border: 1px solid var(--color-border);
      border-radius: 999px;
      background: var(--color-surface);
      color: var(--color-text-2);
      font-size: var(--text-caption);
      pointer-events: none;

      .material-symbols-rounded {
        font-size: var(--icon-xs);
      }
    }
    @media (max-width: 599px) {
      :host {
        min-height: 240px;
        height: 240px;
      }
    }
  `,
})
export class LocationPicker {
  readonly lat = input<number | null>(null);
  readonly lng = input<number | null>(null);
  readonly picked = output<PickedPoint>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly theme = inject(ThemeService);
  private readonly pin = signal<PickedPoint | null>(null);
  protected readonly pinText = computed(() => {
    const pin = this.pin();
    return pin ? `${pin.lat},${pin.lng}` : null;
  });
  private map?: MapLibreMap;
  private marker?: maplibregl.Marker;
  private loaded = false;

  constructor() {
    // Typed values move the pin only when both are valid; anything else leaves it where it was.
    effect(() => {
      const lat = this.lat();
      const lng = this.lng();
      if (!valid(lat, lng)) return;
      untracked(() => this.place({ lat: lat as number, lng: lng as number }, true));
    });
    effect((onCleanup) => {
      const element = this.container().nativeElement;
      const start = untracked(this.pin);
      const map = new maplibregl.Map({
        container: element,
        style: BASE_STYLE,
        center: start ? [start.lng, start.lat] : MAP_HOME,
        zoom: start ? 15 : 11,
        attributionControl: { compact: true, customAttribution: MAP_ATTRIBUTION },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      map.touchZoomRotate.disableRotation();
      map.scrollZoom.disable();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.on('click', (event) => this.pick(event.lngLat.lat, event.lngLat.lng));
      map.on('load', () => {
        this.loaded = true;
        applyQuietTheme(map, untracked(this.theme.theme));
      });
      const resize = new ResizeObserver(() => map.resize());
      resize.observe(element);
      this.map = map;
      if (start) this.showMarker(start);
      onCleanup(() => {
        resize.disconnect();
        map.remove();
        this.map = undefined;
        this.marker = undefined;
        this.loaded = false;
      });
    });
    effect(() => {
      const mode = this.theme.theme();
      if (this.map && this.loaded) applyQuietTheme(this.map, mode);
    });
  }

  private pick(lat: number, lng: number): void {
    const point = { lat: round6(lat), lng: round6(lng) };
    this.place(point, false);
    this.picked.emit(point);
  }

  private place(point: PickedPoint, follow: boolean): void {
    this.pin.set(point);
    if (!this.map) return;
    this.showMarker(point);
    if (follow && !this.map.getBounds().contains([point.lng, point.lat])) {
      this.map.jumpTo({ center: [point.lng, point.lat], zoom: Math.max(this.map.getZoom(), 13) });
    }
  }

  private showMarker(point: PickedPoint): void {
    if (!this.map) return;
    if (!this.marker) {
      // The pin's shape sits on an inner element: rotating the marker itself would rotate the
      // position MapLibre gives it.
      const element = document.createElement('span');
      element.className = 'picker-pin';
      element.appendChild(document.createElement('span'));
      this.marker = new maplibregl.Marker({ element, draggable: true, anchor: 'bottom' })
        .setLngLat([point.lng, point.lat])
        .addTo(this.map);
      this.marker.on('dragend', () => {
        const at = this.marker!.getLngLat();
        this.pick(at.lat, at.lng);
      });
    } else {
      this.marker.setLngLat([point.lng, point.lat]);
    }
  }
}
