import { Component, ElementRef, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';

import { EquipmentStatus } from '../equipment/equipment.models';
import { statusTone } from '../../shared/status-badge/status-badge';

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
      min-height: 420px;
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
  readonly viewDetails = output<number>();

  private map?: L.Map;
  private markerLayer?: L.LayerGroup;
  private hasFitBounds = false;

  constructor() {
    effect((onCleanup) => {
      const map = L.map(this.container().nativeElement, { attributionControl: true }).setView(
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
    effect(() => this.renderMarkers(this.markers()));
  }

  private renderMarkers(markers: FleetMapMarker[]): void {
    const layer = this.markerLayer;
    if (!layer) return;
    layer.clearLayers();
    for (const marker of markers) {
      L.circleMarker([marker.lat, marker.lng], {
        radius: 7,
        weight: 2,
        color: '#ffffff',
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
    const tone = statusTone(status);
    return getComputedStyle(document.documentElement)
      .getPropertyValue(`--status-${tone}-dot`)
      .trim();
  }

  private popup(marker: FleetMapMarker): HTMLElement {
    // Built with raw DOM, not an Angular template: Leaflet appends this outside the component's
    // view, so it is styled inline instead of through component or global styles.
    const root = document.createElement('div');
    root.style.display = 'flex';
    root.style.flexDirection = 'column';
    root.style.gap = '6px';
    root.style.fontFamily = 'var(--font-sans)';
    const title = document.createElement('p');
    title.style.margin = '0';
    title.style.fontWeight = '500';
    title.style.color = 'var(--color-text)';
    title.textContent = marker.name;
    const status = document.createElement('p');
    status.style.margin = '0';
    status.style.display = 'flex';
    status.style.alignItems = 'center';
    status.style.gap = '6px';
    status.style.fontSize = '12.5px';
    status.style.color = 'var(--color-text-2)';
    const dot = document.createElement('span');
    dot.style.width = '6px';
    dot.style.height = '6px';
    dot.style.borderRadius = '50%';
    dot.style.background = this.dotColor(marker.status);
    status.append(dot, document.createTextNode(STATUS_LABEL[marker.status]));
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = 'View details';
    link.dataset['testid'] = 'map-popup-view-details';
    link.style.alignSelf = 'flex-start';
    link.style.border = 'none';
    link.style.background = 'none';
    link.style.padding = '0';
    link.style.font = 'inherit';
    link.style.fontWeight = '500';
    link.style.color = 'var(--color-primary-text)';
    link.style.cursor = 'pointer';
    link.addEventListener('click', () => this.viewDetails.emit(marker.equipmentId));
    root.append(title, status, link);
    return root;
  }
}
