/**
 * The GenBank accessions in a free-text box: split on whitespace, commas and
 * semicolons, upper-cased, a trailing `.<digits>` version removed (a versioned
 * id matches nothing in the Data API), empties and duplicates dropped, first
 * occurrence kept.
 */
export function parseAccessions(text: string): string[] {
  const accessions = text
    .split(/[\s,;]+/)
    .map((token) => token.toUpperCase().replace(/\.\d+$/, ""))
    .filter((token) => token !== "");
  return [...new Set(accessions)];
}
