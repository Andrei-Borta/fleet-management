import { Component } from '@angular/core';

/** The map data credit, shown once under any list of mini maps (the pictures can't carry it). */
@Component({
  selector: 'app-map-attribution',
  template: `
    Maps
    <a href="https://openfreemap.org" target="_blank" rel="noopener">© OpenFreeMap</a>
    <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a>
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
  `,
  host: { 'data-testid': 'map-attribution' },
  styles: `
    :host {
      display: block;
      margin-top: var(--space-3);
      font-size: var(--text-micro);
      color: var(--color-text-muted);
      text-align: right;
    }
    a {
      color: inherit;
      margin-left: var(--space-1);
    }
  `,
})
export class MapAttribution {}
