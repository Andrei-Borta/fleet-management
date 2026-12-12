import type { Page } from '@playwright/test';

/**
 * Serves a minimal MapLibre style instead of OpenFreeMap, so map tests never need the network.
 * The style has a single `background` layer (the Quiet theme paints it as land) and no sources.
 * `delayMs` holds the style back, to test what happens while the map is still loading it.
 */
export async function stubMapTiles(page: Page, { delayMs = 0 }: { delayMs?: number } = {}) {
  await page.route('**/tiles.openfreemap.org/**', async (route) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({
      json: {
        version: 8,
        name: 'stub',
        sources: {},
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } }],
      },
    });
  });
}
