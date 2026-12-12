import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';

import { ThemeService } from '../../core/theme.service';
import { Skeleton } from '../skeleton/skeleton';
import { statusTone } from '../status-badge/status-badge';
import { MiniMapRenderer, MiniMapScene } from './mini-map-renderer';

/** How often lists with mini maps refresh the machine dots (the full map page refreshes every 5 s). */
export const MINI_MAP_REFRESH_MS = 30_000;

const WIDTH = 132;
const HEIGHT = 84;
const PAD = 10;

/** A scene projected into the picture box, for the outline drawn when the map can't load. */
export function projectScene(scene: MiniMapScene): { ring: string; dots: { x: number; y: number; tone: string; offline: boolean }[] } {
  const points = [...(scene.ring ?? []), ...scene.dots.map((dot) => [dot.lng, dot.lat]), ...(scene.center ? [scene.center] : [])];
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  const minLng = Math.min(...lngs);
  const maxLat = Math.max(...lats);
  // Degrees of longitude are shorter away from the equator; scale them so shapes keep their proportions.
  const squash = Math.cos(((Math.min(...lats) + maxLat) / 2) * (Math.PI / 180));
  const spanX = (Math.max(...lngs) - minLng) * squash || 1e-4;
  const spanY = maxLat - Math.min(...lats) || 1e-4;
  const scale = Math.min((WIDTH - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY);
  const offsetX = (WIDTH - spanX * scale) / 2;
  const offsetY = (HEIGHT - spanY * scale) / 2;
  const x = (lng: number) => offsetX + (lng - minLng) * squash * scale;
  const y = (lat: number) => offsetY + (maxLat - lat) * scale;
  return {
    ring: (scene.ring ?? []).map(([lng, lat]) => `${x(lng).toFixed(1)},${y(lat).toFixed(1)}`).join(' '),
    dots: scene.dots.map((dot) => ({ x: x(dot.lng), y: y(dot.lat), tone: statusTone(dot.status), offline: dot.offline })),
  };
}

type State = { kind: 'loading' } | { kind: 'image'; src: string } | { kind: 'fallback' };

/**
 * A small picture of a place on the Quiet map: its work area and its machines (STYLE_GUIDE, Lists).
 * Drawn once by `MiniMapRenderer` and shown as an image, redrawn when the scene or the theme changes.
 * Without coordinates it says so; when the map can't load it draws the outline and dots by itself.
 */
@Component({
  selector: 'app-mini-map',
  imports: [Skeleton],
  template: `
    @if (empty()) {
      <span class="empty" data-testid="mini-map-empty">
        <span class="material-symbols-rounded" aria-hidden="true">location_off</span>
        <span class="empty-text">No location yet</span>
      </span>
    } @else {
      @switch (state().kind) {
        @case ('image') {
          <img data-testid="mini-map-image" [src]="src()" [alt]="label()" draggable="false" />
        }
        @case ('fallback') {
          <svg data-testid="mini-map-fallback" role="img" [attr.aria-label]="label()" viewBox="0 0 132 84">
            @if (outline().ring) {
              <polygon class="area" [attr.points]="outline().ring" />
            }
            @for (dot of outline().dots; track $index) {
              <circle
                [class]="dot.offline ? 'dot offline' : 'dot tone-' + dot.tone"
                [attr.cx]="dot.x"
                [attr.cy]="dot.y"
                r="4"
              />
            }
          </svg>
        }
        @default {
          <app-skeleton shape="block" label="Loading map" />
        }
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      width: 100%;
      height: 100%;
      overflow: hidden;
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
    }
    img,
    svg,
    app-skeleton {
      grid-area: 1 / 1;
      width: 100%;
      height: 100%;
      display: block;
    }
    img {
      object-fit: cover;
    }
    // Phones: the media box is too small for the words; screen readers still hear them.
    @media (max-width: 599px) {
      .empty-text {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      font-size: var(--text-caption);
      color: var(--color-text-muted);
    }
    .area {
      fill: color-mix(in srgb, var(--color-primary) 16%, transparent);
      stroke: var(--color-primary);
      stroke-width: 1.5;
      stroke-dasharray: 3 3;
    }
    .dot {
      stroke: var(--color-surface);
      stroke-width: 2;
    }
    .dot.offline {
      fill: var(--color-surface);
      stroke: var(--status-retired-dot);
    }
    .tone-available { fill: var(--status-available-dot); }
    .tone-reserved { fill: var(--status-reserved-dot); }
    .tone-service { fill: var(--status-service-dot); }
    .tone-defective { fill: var(--status-defective-dot); }
    .tone-retired { fill: var(--status-retired-dot); }
    .tone-pending { fill: var(--status-pending-dot); }
  `,
})
export class MiniMap {
  private readonly renderer = inject(MiniMapRenderer);
  private readonly theme = inject(ThemeService);
  readonly scene = input.required<MiniMapScene>();
  /** The picture's text alternative, e.g. "Map of Dambovita Bridge with 4 machines". */
  readonly label = input.required<string>();
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly empty = computed(() => !this.scene().ring?.length && !this.scene().center);
  protected readonly src = computed(() => {
    const state = this.state();
    return state.kind === 'image' ? state.src : '';
  });
  protected readonly outline = computed(() => projectScene(this.scene()));
  private request = 0;

  constructor() {
    effect(() => {
      const scene = this.scene();
      const mode = this.theme.isDark() ? 'dark' : 'light';
      if (this.empty()) return;
      const request = ++this.request;
      // Keep the current picture while a new one is drawn, so a refresh never flashes a skeleton.
      if (untracked(this.state).kind === 'fallback') this.state.set({ kind: 'loading' });
      void this.renderer.render(scene, mode).then((src) => {
        if (request !== this.request) return;
        this.state.set(src ? { kind: 'image', src } : { kind: 'fallback' });
      });
    });
  }
}
