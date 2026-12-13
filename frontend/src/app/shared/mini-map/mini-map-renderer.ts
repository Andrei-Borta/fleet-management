import { Injectable } from '@angular/core';
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl';

import { EquipmentStatus } from '../../features/equipment/equipment.models';
import { AREA_COLOUR, BASE_STYLE, QUIET, applyQuietTheme, statusDots } from '../../features/map/map-theme';

/** A machine dot on a mini map. */
export interface MiniMapDot {
  lng: number;
  lat: number;
  status: EquipmentStatus;
  offline: boolean;
}

/** What a mini map shows: a work area (closed [lng, lat] ring) or a centre, and the machines. */
export interface MiniMapScene {
  ring: number[][] | null;
  center: [number, number] | null;
  dots: MiniMapDot[];
}

type Mode = 'light' | 'dark';

/** How long a style load or a render may take before the picture falls back to the outline. */
export const MINI_MAP_TIMEOUT_MS = 8_000;
/** How long pictures are skipped after the map timed out or failed (the cards keep their outline). */
export const MINI_MAP_COOL_DOWN_MS = 30_000;
/** Size of the picture box in CSS pixels; drawn at twice the size for sharp screens. */
const WIDTH = 132;
const HEIGHT = 84;
const CACHE_LIMIT = 200;

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** The cache key of a scene: coordinates rounded to about a metre, so GPS jitter reuses a picture. */
export function sceneKey(scene: MiniMapScene, mode: Mode): string {
  return JSON.stringify([
    mode,
    scene.ring?.map(([lng, lat]) => [round(lng), round(lat)]) ?? null,
    scene.center ? scene.center.map(round) : null,
    scene.dots.map((dot) => [round(dot.lng), round(dot.lat), dot.status, dot.offline]),
  ]);
}

function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Draws mini maps as pictures with one hidden MapLibre map, one scene at a time. Browsers allow only
 * about 16 live WebGL maps per page, so lists show these pictures instead of live maps. Pictures are
 * cached per scene and theme. `render` resolves to null when the map style can't load or a render
 * stalls; the caller then draws its own outline.
 */
@Injectable({ providedIn: 'root' })
export class MiniMapRenderer {
  private map: MapLibreMap | null = null;
  private ready: Promise<MapLibreMap> | null = null;
  private mode: Mode | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly cache = new Map<string, string>();
  /** Bumped by reset(), so a map still being built for an abandoned attempt is thrown away. */
  private generation = 0;
  private abort: AbortController | null = null;
  /** After a timeout or error, pictures are skipped until then: a slow map server costs one wait. */
  private failedUntil = 0;

  render(scene: MiniMapScene, mode: Mode): Promise<string | null> {
    const key = sceneKey(scene, mode);
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const job = this.queue.then(() => this.draw(scene, mode, key));
    this.queue = job.catch(() => undefined);
    return job;
  }

  /**
   * Starts building the hidden map (style fetch, WebGL) ahead of the first picture: a list calls it as
   * it starts loading, so the cold start runs alongside its API request instead of after it.
   */
  warm(): void {
    if (Date.now() < this.failedUntil) return;
    // A failure here surfaces again (and is handled) when the first picture awaits the same map.
    this.load().catch(() => undefined);
  }

  private async draw(scene: MiniMapScene, mode: Mode, key: string): Promise<string | null> {
    const cached = this.cache.get(key);
    if (cached) return cached;
    if (Date.now() < this.failedUntil) return null;
    let map: MapLibreMap;
    try {
      map = await this.load();
    } catch {
      this.fail();
      return null;
    }
    try {
      if (this.mode !== mode) {
        applyQuietTheme(map, mode);
        this.paintOverlays(map, mode);
        this.mode = mode;
      }
      (map.getSource('area') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: scene.ring
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [scene.ring] } }]
          : [],
      });
      (map.getSource('dots') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: scene.dots.map((dot) => ({
          type: 'Feature',
          properties: { status: dot.status, offline: dot.offline },
          geometry: { type: 'Point', coordinates: [dot.lng, dot.lat] },
        })),
      });
      this.frame(map, scene);
      let onIdle = (): void => undefined;
      const idle = new Promise<void>((resolve) => {
        onIdle = () => resolve();
        map.once('idle', onIdle);
      });
      map.triggerRepaint();
      try {
        await timeout(idle, MINI_MAP_TIMEOUT_MS);
      } finally {
        map.off('idle', onIdle);
      }
      const src = map.getCanvas().toDataURL('image/png');
      this.remember(key, src);
      return src;
    } catch {
      // A map that stalls (tiles hanging, a hidden tab) is rebuilt after the cool-down.
      this.fail();
      return null;
    }
  }

  private load(): Promise<MapLibreMap> {
    this.ready ??= timeout(this.create(this.generation), MINI_MAP_TIMEOUT_MS);
    return this.ready;
  }

  private async create(generation: number): Promise<MapLibreMap> {
    this.abort = new AbortController();
    // The pictures are too small for labels: drop them from the style, so no fonts are fetched.
    const response = await fetch(BASE_STYLE, { signal: this.abort.signal });
    if (!response.ok) throw new Error(`style ${response.status}`);
    const base = (await response.json()) as StyleSpecification;
    if (generation !== this.generation) throw new Error('abandoned');
    const style: StyleSpecification = { ...base, layers: base.layers.filter((layer) => layer.type !== 'symbol') };
    const container = document.createElement('div');
    container.setAttribute('aria-hidden', 'true');
    Object.assign(container.style, {
      position: 'fixed',
      left: '-10000px',
      top: '0',
      width: `${WIDTH}px`,
      height: `${HEIGHT}px`,
      pointerEvents: 'none',
    });
    document.body.appendChild(container);
    const map = new maplibregl.Map({
      container,
      style,
      interactive: false,
      attributionControl: false,
      preserveDrawingBuffer: true,
      pixelRatio: 2,
      fadeDuration: 0,
    });
    this.map = map;
    return new Promise<MapLibreMap>((resolve, reject) => {
      map.once('load', () => {
        map.addSource('area', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addSource('dots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'site-area-fill', type: 'fill', source: 'area', paint: { 'fill-color': AREA_COLOUR, 'fill-opacity': 0.16 } });
        map.addLayer({
          id: 'site-area-line',
          type: 'line',
          source: 'area',
          paint: { 'line-color': AREA_COLOUR, 'line-width': 1.5, 'line-dasharray': [2, 2] },
        });
        map.addLayer({ id: 'mini-dots', type: 'circle', source: 'dots', paint: { 'circle-radius': 4.5, 'circle-stroke-width': 2 } });
        resolve(map);
      });
      map.once('error', (event: { error?: Error }) => reject(event.error ?? new Error('map error')));
    });
  }

  private fail(): void {
    this.reset();
    this.failedUntil = Date.now() + MINI_MAP_COOL_DOWN_MS;
  }

  /** Forgets a map whose style failed or stalled, so a later render builds a new one. */
  private reset(): void {
    this.generation++;
    this.abort?.abort();
    this.abort = null;
    const container = this.map?.getContainer();
    this.map?.remove();
    container?.remove();
    this.map = null;
    this.ready = null;
    this.mode = null;
  }

  private paintOverlays(map: MapLibreMap, mode: Mode): void {
    const dots = statusDots();
    const land = QUIET[mode].land;
    map.setPaintProperty('mini-dots', 'circle-color', [
      'case',
      ['get', 'offline'],
      land,
      ['match', ['get', 'status'], 'available', dots.available, 'reserved', dots.reserved, 'in_service', dots.in_service, 'defective', dots.defective, dots.retired],
    ]);
    map.setPaintProperty('mini-dots', 'circle-stroke-color', ['case', ['get', 'offline'], dots.retired, land]);
  }

  private frame(map: MapLibreMap, scene: MiniMapScene): void {
    const points = scene.ring ?? [];
    if (points.length) {
      const lngs = points.map(([lng]) => lng);
      const lats = points.map(([, lat]) => lat);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 10, duration: 0, maxZoom: 17 },
      );
    } else if (scene.center) {
      map.jumpTo({ center: scene.center, zoom: 15.5 });
    }
  }

  private remember(key: string, src: string): void {
    if (this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, src);
  }
}
