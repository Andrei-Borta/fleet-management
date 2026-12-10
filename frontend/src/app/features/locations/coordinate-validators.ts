import { ValidatorFn, Validators } from '@angular/forms';

const precision = Validators.pattern(/^-?\d+(\.\d{1,6})?$/);

export const latitudeValidators = [Validators.min(-90), Validators.max(90), precision];
export const longitudeValidators = [Validators.min(-180), Validators.max(180), precision];

/** Optional coordinates are submitted together, including zero on the equator or prime meridian. */
export const coordinatePair: ValidatorFn = (group) => {
  const lat = group.get('lat')?.value;
  const lng = group.get('lng')?.value;
  return (lat === null) !== (lng === null) ? { coordinatePair: true } : null;
};
