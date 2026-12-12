/**
 * Shakes every invalid field inside `root` once and focuses the first one (STYLE_GUIDE §6.7).
 * Call it when a submit finds the form invalid, after `form.markAllAsTouched()`.
 */
export function shakeInvalid(root: HTMLElement): void {
  const fields = [...root.querySelectorAll<HTMLElement>('.mat-mdc-form-field.ng-invalid, .mat-form-field-invalid')];
  for (const field of fields) {
    field.classList.remove('shake');
    // Restart the animation when the same field shakes twice in a row.
    void field.offsetWidth;
    field.classList.add('shake');
    field.addEventListener('animationend', () => field.classList.remove('shake'), { once: true });
  }
  fields[0]?.querySelector<HTMLElement>('input, textarea, mat-select, [tabindex]')?.focus();
}
