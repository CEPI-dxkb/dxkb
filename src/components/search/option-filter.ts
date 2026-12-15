/**
 * The type-ahead filtering shared by `ChipMultiSelect` and `SearchableSelect`.
 * Facet lists can hold thousands of values (3,365 isolation sources), so the
 * controls render only the first `cap` matches and end the list with a "Load
 * more" row for the rest (`trailingLoadMore`, `option-select-parts.tsx`).
 */

export interface SelectOption {
  /** What the caller stores and sends. */
  value: string;
  /** What the list and the chip show, when it differs from `value` ("H5" for "5"). */
  label?: string;
  /** How many records carry the value, shown beside it. */
  count?: number;
  /**
   * Other names the type-ahead finds the option by, though the list never shows
   * them ("USA", "America" for "United States", whose stored value is "USA").
   */
  keywords?: readonly string[];
}

/** How many matches a list renders at most. */
export const optionDisplayCap = 100;

export function optionLabel(option: SelectOption): string {
  return option.label ?? option.value;
}

export interface FilteredOptions<T extends SelectOption> {
  /**
   * At most `cap` matches in three tiers, each in list order: those whose label
   * starts with the query, then those a keyword starts with ("us" finds the
   * United States, keyword "USA", before "Russia"), then those whose label or a
   * keyword contains it.
   */
  shown: T[];
  /** How many options matched in all. */
  total: number;
}

function startsWithKeyword(option: SelectOption, needle: string): boolean {
  return option.keywords?.some((keyword) => keyword.toLowerCase().startsWith(needle)) ?? false;
}

function containsKeyword(option: SelectOption, needle: string): boolean {
  return option.keywords?.some((keyword) => keyword.toLowerCase().includes(needle)) ?? false;
}

/**
 * The options whose label or any keyword contains `query`, ignoring case and
 * surrounding spaces. A keyword never ranks an option above one whose label
 * starts with the query, but one a keyword starts with ranks above the rest.
 */
export function filterOptions<T extends SelectOption>(
  options: readonly T[],
  query: string,
  cap: number,
): FilteredOptions<T> {
  const needle = query.trim().toLowerCase();
  if (!needle) return { shown: options.slice(0, cap), total: options.length };

  const starting: T[] = [];
  const keywordStarting: T[] = [];
  const containing: T[] = [];
  for (const option of options) {
    const position = optionLabel(option).toLowerCase().indexOf(needle);
    if (position === 0) starting.push(option);
    else if (startsWithKeyword(option, needle)) keywordStarting.push(option);
    else if (position > 0 || containsKeyword(option, needle)) containing.push(option);
  }
  const matches = [...starting, ...keywordStarting, ...containing];
  return { shown: matches.slice(0, cap), total: matches.length };
}
