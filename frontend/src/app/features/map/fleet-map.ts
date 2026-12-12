import { booleanAttribute, Component, ElementRef, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import * as L from 'leaflet';

import { ThemeService } from '../../core/theme.service';
import { statusTone } from '../../shared/status-badge/status-badge';
import { EquipmentStatus } from '../equipment/equipment.models';

/** One machine placed on the fleet map. */
export interface FleetMapMarker {
  equipmentId: number;
  name: string;
  status: EquipmentStatus;
  lat: number;
  lng: number;
}

const STATUS_LABEL: Record<EquipmentStatus, string> = {
  available: 'Available',
  reserved: 'Reserved',
  in_service: 'In workshop',
  defective: 'Defective',
  retired: 'Retired',
};

/** Bucharest: where the fleet operates, shown while no machine has a position yet. */
const DEFAULT_CENTER: L.LatLngTuple = [44.4268, 26.1025];

/**
 * A thin Leaflet wrapper (OpenStreetMap tiles, one coloured dot per machine). Not a library
 * integration: Leaflet is used directly, there is no Angular wrapper around it besides this.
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
    }
  `,
})
export class FleetMap {
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');
  readonly markers = input<FleetMapMarker[]>([]);
  /**
   * A small map inside a scrolling page (the dashboard): the wheel scrolls the page instead of zooming,
   * and on phones a one-finger drag scrolls instead of panning. The zoom buttons and pinch still work.
   */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly viewDetails = output<number>();
  private readonly theme = inject(ThemeService);

  private map?: L.Map;
  private markerLayer?: L.LayerGroup;
  private hasFitBounds = false;

  constructor() {
    effect((onCleanup) => {
      const compact = untracked(this.compact);
      const map = L.map(this.container().nativeElement, {
        attributionControl: true,
        scrollWheelZoom: !compact,
        dragging: !(compact && L.Browser.mobile),
      }).setView(
        DEFAULT_CENTER,
        11,
      );
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      this.markerLayer = L.layerGroup().addTo(map);
      this.map = map;
      onCleanup(() => map.remove());
    });
    // Reading the theme redraws the markers when it changes, so their colours follow the tokens.
    effect(() => {
      this.theme.theme();
      this.renderMarkers(this.markers());
    });
  }

  private renderMarkers(markers: FleetMapMarker[]): void {
    const layer = this.markerLayer;
    if (!layer) return;
    layer.clearLayers();
    for (const marker of markers) {
      L.circleMarker([marker.lat, marker.lng], {
        radius: 7,
        weight: 2,
        color: this.token('--color-surface'),
        fillColor: this.dotColor(marker.status),
        fillOpacity: 1,
      })
        .bindPopup(this.popup(marker))
        .addTo(layer)
        .getElement()
        ?.setAttribute('data-testid', 'map-marker-' + marker.equipmentId);
    }
    if (!this.hasFitBounds && markers.length > 0 && this.map) {
      this.map.fitBounds(
        markers.map((marker) => [marker.lat, marker.lng] as L.LatLngTuple),
        { maxZoom: 14, padding: [24, 24] },
      );
      this.hasFitBounds = true;
    }
  }

  /** The resolved colour of the status dot, read live so light and dark tokens both work. */
  private dotColor(status: EquipmentStatus): string {
    return this.token(`--status-${statusTone(status)}-dot`);
  }

  private token(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private popup(marker: FleetMapMarker): HTMLElement {
    // Built with raw DOM, not an Angular template: Leaflet appends it outside this component's
    // view. Its look comes from the global `.fleet-popup` styles in styles.scss.
    const root = document.createElement('div');
    root.className = 'fleet-popup';
    const title = document.createElement('p');
    title.className = 'fleet-popup-name';
    title.textContent = marker.name;
    const status = document.createElement('p');
    status.className = 'fleet-popup-status';
    const dot = document.createElement('span');
    dot.className = `fleet-popup-dot tone-${statusTone(marker.status)}`;
    status.append(dot, document.createTextNode(STATUS_LABEL[marker.status]));
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'fleet-popup-link';
    link.textContent = 'View details';
    link.dataset['testid'] = 'map-popup-view-details';
    link.addEventListener('click', () => this.viewDetails.emit(marker.equipmentId));
    root.append(title, status, link);
    return root;
  }
}
