/**
 * Facets come back as stored, junk included, so lists are cleaned here and never rewritten: a value shown is one the data holds, so picking it finds what it counted.
 * Counts of values differing only by padding merge under the trimmed value, so a count can exceed the `eq(...)` match.
 */

/**
 * One facet value and the number of genomes (or features) holding it. `label`
 * and `keywords` are what a control shows and finds it by when they differ from
 * the stored `value` (the same two fields as `SelectOption`).
 */
export interface FluOption {
  value: string;
  count: number;
  label?: string;
  keywords?: readonly string[];
}

/**
 * An influenza A full subtype: H 1 to 19 and N 1 to 11, either as `x` for unknown, then an optional `pdm09` or swine-variant `v`.
 * Case-sensitive on purpose (`h5n1` and `Mixed` are junk), and H19 stays though the form's H Subtype list stops at H18.
 */
const fluASubtypePattern = /^H([1-9]|1[0-9]|x)(N([1-9]|1[01]|x))?(pdm09|v)?$/;

/** A fixed locale, so every visitor sees the same order. */
const sortLocale = "en";

function compareText(first: string, second: string): number {
  return first.localeCompare(second, sortLocale, { numeric: true });
}

function compareValues(first: FluOption, second: FluOption): number {
  return compareText(first.value, second.value);
}

/**
 * Drops the empty and whitespace-only values (the "no value" bucket, which is
 * the form's "Any"), trims, merges values that differ only by padding, and
 * sorts alphabetically with numbers in numeric order (`H9` before `H10`).
 */
export function cleanFacetOptions(options: readonly FluOption[]): FluOption[] {
  const merged = new Map<string, number>();
  for (const { value, count } of options) {
    const text = value.trim();
    if (text !== "") merged.set(text, (merged.get(text) ?? 0) + count);
  }
  return [...merged].map(([value, count]) => ({ value, count })).sort(compareValues);
}

/**
 * The influenza A full-subtype list: only values shaped like a subtype
 * (`H3N2`, `H1N1pdm09`, `H3`, `HxNx`), then `cleanFacetOptions`.
 */
export function cleanSubtypeOptions(options: readonly FluOption[]): FluOption[] {
  return cleanFacetOptions(options.filter((option) => fluASubtypePattern.test(option.value.trim())));
}

/**
 * Countries stored under a short name: the Data API holds the United States as `USA` only, so the label and keywords are what a "United States" search finds.
 * The stored value stays `USA`, which the RQL, the URL hash and old bookmarks carry.
 */
const countryNames: ReadonlyMap<string, { label: string; keywords: readonly string[] }> = new Map([
  ["USA", { label: "United States", keywords: ["USA", "US", "America"] }],
]);

/**
 * `cleanFacetOptions` with short names shown by their full name and sorted by it.
 * A name the data also holds as its own value (a future `United States` bucket) is not borrowed, so two options never share a label.
 */
export function cleanCountryOptions(options: readonly FluOption[]): FluOption[] {
  const cleaned = cleanFacetOptions(options);
  const stored = new Set(cleaned.map((option) => option.value));
  return cleaned
    .map((option) => {
      const name = countryNames.get(option.value);
      return name && !stored.has(name.label) ? { ...option, ...name } : option;
    })
    .sort((first, second) =>
      compareText(first.label ?? first.value, second.label ?? second.value),
    );
}
