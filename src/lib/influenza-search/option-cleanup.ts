/**
 * Cleans the option lists the Influenza Search form reads from the Data API.
 * The facets come back as they are stored, junk included (a count of "1" for a
 * subtype, `mixed` beside `Mixed`, `H050`), so the lists are cleaned here and
 * never rewritten: a value shown is a value the data holds, spelled as it is,
 * so picking it finds the records it counted. The one exception is padding: the
 * counts of values that differ only by it (` H3N2` and `H3N2`) are merged under
 * the trimmed value, so a shown count can exceed what the trimmed `eq(...)` finds.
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
 * An influenza A full subtype: an H number 1 to 19 and an N number 1 to 11,
 * either as `x` for unknown, then an optional `pdm09` or swine-variant `v`. The
 * form's H Subtype list stops at H18 (the legacy list was hard-coded), but H19 is
 * a real, recently described subtype that the data holds and the legacy Full
 * Subtype list showed, so this data-driven list keeps it. Case-sensitive on
 * purpose, so `h5n1` (10 genomes, beside 35,430 for `H5N1`) and `Mixed` do not
 * pass, and a number outside the range or with a leading zero (`H91`, `H0N1`,
 * `H01N2`: one genome each) is junk.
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
 * The countries the data stores under a short name, with the name the form
 * shows and the other names that find it. The Data API holds the United States
 * as `USA` only (every other country is spelled out, and no genome carries
 * `United States`), so a search for "United States" found nothing. The stored
 * value stays `USA`: it is what the RQL, the URL hash and old bookmarks carry.
 */
const countryNames: ReadonlyMap<string, { label: string; keywords: readonly string[] }> = new Map([
  ["USA", { label: "United States", keywords: ["USA", "US", "America"] }],
]);

/**
 * The country list: `cleanFacetOptions`, with the stored short names shown by
 * their full name and sorted where that name falls ("United Kingdom", "United
 * States", "Uruguay"). A name the data also spells out as a value of its own
 * (a future `United States` bucket) is not borrowed, so two options never share
 * a label; both stay pickable.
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
