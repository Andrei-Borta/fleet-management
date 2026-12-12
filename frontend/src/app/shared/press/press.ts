import { Directive, output } from '@angular/core';

/**
 * Runs a safe action on pointerdown instead of click, so it feels instant (STYLE_GUIDE §6.7).
 * Only for controls a stray tap can't hurt: tabs, toggles, filters, nav, carousel arrows, theme switch.
 * Keyboard (Enter, Space) still fires through click; a mouse or touch press doesn't fire twice.
 */
@Directive({
  selector: '[appPress]',
  host: {
    '(pointerdown)': 'down($event)',
    '(click)': 'click($event)',
  },
})
export class Press {
  readonly appPress = output<Event>();
  private pressed = false;

  protected down(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.pressed = true;
    this.appPress.emit(event);
  }

  protected click(event: MouseEvent): void {
    // detail 0 means keyboard or assistive tech: no pointerdown came first.
    if (this.pressed && event.detail !== 0) {
      this.pressed = false;
      return;
    }
    this.pressed = false;
    this.appPress.emit(event);
  }
}
