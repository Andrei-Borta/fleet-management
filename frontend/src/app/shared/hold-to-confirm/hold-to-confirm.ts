import { LiveAnnouncer } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, Directive, effect, inject, input, output, signal } from '@angular/core';
import { MatMenuItem } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';

import { NotificationService } from '../../core/notification.service';

/** How long a destructive action has to be held. */
export const HOLD_MS = 1000;
/** How long a first assistive-technology activation stays armed. */
export const ARM_MS = 5000;

/**
 * Hold to confirm for destructive buttons (STYLE_GUIDE §6.7), instead of a confirm dialog.
 * The button fills while held with a pointer, Enter or Space; `confirmed` fires when it is full.
 * Letting go early cancels, and a plain click only shows the hint (its tooltip, or a short message).
 *
 * Screen readers, voice control and switch access cannot hold: they send a bare click with no
 * pointer press. The first such click arms the button and says so; a second one within ARM_MS confirms.
 */
@Directive({
  selector: 'button[appHoldToConfirm]',
  host: {
    class: 'hold-confirm',
    '[class.holding]': 'holding()',
    '[class.armed]': 'armed()',
    '[style.--hold-ms]': "holdMs() + 'ms'",
    '[attr.aria-description]': 'description()',
    '[attr.title]': 'tooltip ? null : hint()',
    '(pointerdown)': 'start($event)',
    '(pointerup)': 'cancel()',
    '(pointerleave)': 'cancel()',
    '(pointercancel)': 'cancel()',
    '(keydown)': 'key($event, true)',
    '(keyup)': 'key($event, false)',
    '(blur)': 'cancel()',
    '(contextmenu)': '$event.preventDefault()',
    '(click)': 'swallow($event)',
  },
})
export class HoldToConfirm {
  /** Spoken and shown as a tooltip: "Hold to delete". */
  readonly hint = input('Hold to confirm');
  readonly holdMs = input(HOLD_MS);
  readonly confirmed = output<void>();

  protected readonly holding = signal(false);
  protected readonly armed = signal(false);
  protected readonly description = computed(() =>
    this.armed() ? `Activate again to confirm: ${lowerFirst(this.hint())}` : this.hint(),
  );
  private readonly announcer = inject(LiveAnnouncer);
  private readonly document = inject(DOCUMENT);
  private readonly notifications = inject(NotificationService);
  /** Set when the button is a menu item: the menu closes once the hold confirms. */
  private readonly menuItem = inject(MatMenuItem, { optional: true, self: true });
  /** A matTooltip on the button shows the hint instead of the native title, and pops up on a plain click. */
  protected readonly tooltip = inject(MatTooltip, { optional: true, self: true });
  private timer?: ReturnType<typeof setTimeout>;
  private armTimer?: ReturnType<typeof setTimeout>;
  /** Set when a hold has just confirmed: the click that ends that press is not a plain click. */
  private justConfirmed = false;
  /** Set while a key that started the hold is still down. */
  private heldKey: string | null = null;

  constructor() {
    effect(() => {
      if (this.tooltip) this.tooltip.message = this.hint();
    });
    // The held-key listeners outlive the button on purpose: a menu item is destroyed as soon as its
    // menu closes, while the key is still down. They remove themselves (see releaseKey).
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      clearTimeout(this.armTimer);
    });
  }

  protected start(event: PointerEvent): void {
    if (event.button !== 0 || this.holding()) return;
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    this.begin();
  }

  protected key(event: KeyboardEvent, down: boolean): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // The button must not run a click from the key: only the hold counts.
    event.preventDefault();
    if (!down) {
      this.heldKey = null;
      this.cancel();
    } else if (!event.repeat) {
      this.heldKey = event.key;
      this.begin();
    }
  }

  /**
   * A pointer click is not a confirmation: keep it from submitting a form or closing a menu.
   * A bare click (`detail` 0, no pointer press) comes from assistive technology: it arms, then confirms.
   */
  protected swallow(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.detail !== 0 || this.holding()) {
      // A quick click must not look like nothing happened: say how to confirm.
      if (this.justConfirmed) this.justConfirmed = false;
      else if (this.tooltip) this.tooltip.show();
      else if (!this.holding()) this.notifications.info(this.hint());
    } else if (this.armed()) {
      this.confirm();
      // No pointer press follows an assistive-technology confirm.
      this.justConfirmed = false;
    } else {
      this.armed.set(true);
      this.announcer.announce(this.description());
      clearTimeout(this.armTimer);
      this.armTimer = setTimeout(() => this.armed.set(false), ARM_MS);
    }
  }

  protected cancel(): void {
    clearTimeout(this.timer);
    this.holding.set(false);
  }

  private begin(): void {
    this.justConfirmed = false;
    this.holding.set(true);
    this.timer = setTimeout(() => this.confirm(), this.holdMs());
  }

  private confirm(): void {
    this.justConfirmed = true;
    clearTimeout(this.armTimer);
    this.holding.set(false);
    this.armed.set(false);
    // The key that held the button keeps repeating after the menu closes and focus moves on:
    // swallow it until it is released, so it cannot press whatever has focus next.
    if (this.heldKey) {
      this.document.addEventListener('keydown', this.swallowHeldKey, true);
      // Chrome can still deliver keypress for a repeat, and a focused button activates on it.
      this.document.addEventListener('keypress', this.swallowKeypress, true);
      this.document.addEventListener('keyup', this.releaseHeldKey, true);
      this.document.defaultView?.addEventListener('blur', this.releaseKey);
    }
    this.confirmed.emit();
    this.menuItem?._parentMenu?.close.emit('click');
  }

  private readonly swallowHeldKey = (event: KeyboardEvent): void => {
    if (event.key !== this.heldKey) return;
    // A fresh press (the keyup was missed) is a new action: stop swallowing and let it through.
    if (!event.repeat) {
      this.releaseKey();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly swallowKeypress = (event: KeyboardEvent): void => {
    if (event.key !== this.heldKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly releaseHeldKey = (event: KeyboardEvent): void => {
    if (event.key !== this.heldKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.releaseKey();
  };

  /** Stops swallowing the held key: on its keyup, a fresh press, or when the window loses focus. */
  private readonly releaseKey = (): void => {
    this.heldKey = null;
    this.document.removeEventListener('keydown', this.swallowHeldKey, true);
    this.document.removeEventListener('keypress', this.swallowKeypress, true);
    this.document.removeEventListener('keyup', this.releaseHeldKey, true);
    this.document.defaultView?.removeEventListener('blur', this.releaseKey);
  };
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
