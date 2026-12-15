/**
 * The type-ahead filtering shared by `ChipMultiSelect` and `SearchableSelect`.
 * Facet lists can hold thousands of values (3,365 isolation sources), so the
 * controls render only the first `cap` matches and say how many there are.
 */

export interface SelectOption {
  /** What the caller stores and sends. */
  value: string;
  /** What the list and the chip show, when it differs from `value` ("H5" for "5"). */
  label?: string;
  /** How many records carry the value, shown beside it. */
  count?: number;
}

/** How many matches a list renders at most. */
export const optionDisplayCap = 100;

export function optionLabel(option: SelectOption): string {
  return option.label ?? option.value;
}

export interface FilteredOptions<T extends SelectOption> {
  /** At most `cap` matches: those whose label starts with the query first, each group in list order. */
  shown: T[];
  /** How many options matched in all. */
  total: number;
}

/** The options whose label contains `query`, ignoring case and surrounding spaces. */
export function filterOptions<T extends SelectOption>(
  options: readonly T[],
  query: string,
  cap: number,
): FilteredOptions<T> {
  const needle = query.trim().toLowerCase();
  if (!needle) return { shown: options.slice(0, cap), total: options.length };

  const starting: T[] = [];
  const containing: T[] = [];
  for (const option of options) {
    const position = optionLabel(option).toLowerCase().indexOf(needle);
    if (position === 0) starting.push(option);
    else if (position > 0) containing.push(option);
  }
  return {
    shown: [...starting, ...containing].slice(0, cap),
    total: starting.length + containing.length,
  };
}
