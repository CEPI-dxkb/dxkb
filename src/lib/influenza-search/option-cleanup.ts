/**
 * Cleans the option lists the Influenza Search form reads from the Data API.
 * The facets come back as they are stored, junk included (a count of "1" for a
 * subtype, `mixed` beside `Mixed`, `H050`), so the lists are cleaned here and
 * never rewritten: a value shown is a value the data holds, spelled as it is,
 * so picking it finds the records it counted.
 */

/** One facet value and the number of genomes (or features) holding it. */
export interface FluOption {
  value: string;
  count: number;
}

/**
 * An influenza A full subtype: H and N numbers (or `x` for unknown), then an
 * optional `pdm09` or swine-variant `v`. Case-sensitive on purpose, so `h5n1`
 * (10 genomes, beside 35,430 for `H5N1`) and `Mixed` do not pass.
 */
const fluASubtypePattern = /^H(\d{1,2}|x)(N(\d{1,2}|x))?(pdm09|v)?$/;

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
 * (`H3N2`, `H1N1pdm09`, `H3`, `HxNx`), a value that arrives twice (compared
 * without case) keeps its higher count, then `cleanFacetOptions`.
 */
export function cleanSubtypeOptions(options: readonly FluOption[]): FluOption[] {
  const best = new Map<string, FluOption>();
  for (const option of options) {
    const value = option.value.trim();
    if (!fluASubtypePattern.test(value)) continue;
    const key = value.toLowerCase();
    const known = best.get(key);
    if (!known || option.count > known.count) best.set(key, { value, count: option.count });
  }
  return cleanFacetOptions([...best.values()]);
}
