import { Locator } from '@playwright/test';

/** Holds a hold-to-confirm button (STYLE_GUIDE §6.7) with the mouse until it confirms. */
export async function holdToConfirm(button: Locator, ms = 1200): Promise<void> {
  await button.hover();
  const page = button.page();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
