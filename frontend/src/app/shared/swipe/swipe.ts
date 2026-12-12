import { Directive, output, signal } from '@angular/core';

/** How far a drag must travel to count as a swipe. */
export const SWIPE_THRESHOLD = 48;
/** The furthest the content follows the finger: past this it resists like a rubber band. */
const MAX_PULL = 96;

/** Rubber-band resistance: follows the finger at first, then gives less and less (STYLE_GUIDE §6.7). */
export function rubberBand(distance: number, max = MAX_PULL): number {
  const pulled = max * (1 - 1 / ((Math.abs(distance) * 0.55) / max + 1));
  return Math.sign(distance) * pulled;
}

/**
 * Swipe for carousels: the content follows a horizontal drag with rubber-band resistance and the
 * host gets `.dragging` (its edges fade with a mask). A drag past the threshold emits the direction.
 * The content reads `--drag` for its offset; vertical scrolling stays with the page.
 */
@Directive({
  selector: '[appSwipe]',
  host: {
    '[class.dragging]': 'dragging()',
    '[style.--drag.px]': 'offset()',
    '[style.touch-action]': "'pan-y'",
    '(pointerdown)': 'down($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'up($event)',
    '(pointercancel)': 'reset()',
    '(lostpointercapture)': 'reset()',
  },
})
export class Swipe {
  /** 1 for "next" (dragged left), -1 for "previous". */
  readonly appSwipe = output<1 | -1>();
  protected readonly dragging = signal(false);
  protected readonly offset = signal(0);
  private startX = 0;
  private distance = 0;
  private pointer: number | null = null;

  protected down(event: PointerEvent): void {
    if (event.button !== 0 || (event.target as Element).closest('button, a, input')) return;
    this.pointer = event.pointerId;
    this.startX = event.clientX;
    this.distance = 0;
  }

  protected move(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) return;
    this.distance = event.clientX - this.startX;
    if (!this.dragging() && Math.abs(this.distance) > 6) {
      this.dragging.set(true);
      (event.currentTarget as Element).setPointerCapture(event.pointerId);
    }
    if (this.dragging()) this.offset.set(rubberBand(this.distance));
  }

  protected up(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) return;
    if (this.dragging() && Math.abs(this.distance) >= SWIPE_THRESHOLD) {
      this.appSwipe.emit(this.distance < 0 ? 1 : -1);
    }
    this.reset();
  }

  protected reset(): void {
    this.pointer = null;
    this.dragging.set(false);
    this.offset.set(0);
  }
}
