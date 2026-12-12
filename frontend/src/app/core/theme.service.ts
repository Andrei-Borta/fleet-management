import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'fleet.theme';

/**
 * Light/dark theme. The choice is saved in localStorage and restored on the next visit.
 * Light is the default (docs/STYLE_GUIDE.md §2). Tokens switch through `<html data-theme>`.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly theme = signal<Theme>(this.readStored() ?? 'light');
  readonly isDark = computed(() => this.theme() === 'dark');

  constructor() {
    this.apply(this.theme());
  }

  toggle(): void {
    this.set(this.isDark() ? 'light' : 'dark');
  }

  set(theme: Theme): void {
    this.theme.set(theme);
    this.apply(theme);
    try {
      this.document.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be blocked (private mode, disabled site data). The theme still applies.
    }
  }

  /** Switches the tokens with transitions off for that frame, so nothing fades between themes. */
  private apply(theme: Theme): void {
    const root = this.document.documentElement;
    root.classList.add('theme-switching');
    root.dataset['theme'] = theme;
    // Reading a style forces the new colours to apply before transitions come back.
    void this.document.defaultView?.getComputedStyle(root).color;
    this.document.defaultView?.requestAnimationFrame(() => root.classList.remove('theme-switching'));
  }

  private readStored(): Theme | null {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  }
}
