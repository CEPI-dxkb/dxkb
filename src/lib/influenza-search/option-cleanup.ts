/**
 * Cleans the option lists the Influenza Search form reads from the Data API.
 * The facets come back as they are stored, junk included (a count of "1" for a
 * subtype, `mixed` beside `Mixed`, `H050`), so the lists are cleaned here and
 * never rewritten: a value shown is a value the data holds, spelled as it is,
 * so picking it finds the records it counted. The one exception is padding: the
 * counts of values that differ only by it (` H3N2` and `H3N2`) are merged under
 * the trimmed value, so a shown count can exceed what the trimmed `eq(...)` finds.
 */

/** One facet value and the number of genomes (or features) holding it. */
export interface FluOption {
  value: string;
  count: number;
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

function compareValues(first: FluOption, second: FluOption): number {
  return first.value.localeCompare(second.value, sortLocale, { numeric: true });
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
