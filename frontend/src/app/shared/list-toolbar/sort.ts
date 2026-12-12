/** One entry of a list's "Sort by" menu. */
export interface SortOption {
  value: string;
  label: string;
}

/**
 * A sorted copy of `items` by `key`. Strings compare with `localeCompare`, numbers numerically, and
 * items whose key is null always go last, whichever the direction.
 */
export function sortItems<T>(
  items: readonly T[],
  key: (item: T) => string | number | null,
  direction: 'asc' | 'desc' = 'asc',
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const left = key(a);
    const right = key(b);
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    if (typeof left === 'string' && typeof right === 'string') return sign * left.localeCompare(right);
    return sign * (Number(left) - Number(right));
  });
}
