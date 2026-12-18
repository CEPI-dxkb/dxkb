/**
 * Display formatters for Data API numbers, so every grid, panel and record page
 * writes a value the same way; sorting, filters and exports keep the stored
 * value. An unreadable value is returned as a string, so a placeholder such as
 * Domains and Motifs' "-" e-value stays visible.
 */

export type NumberFormat = "integer" | "gcContent" | "evalue";

const integerFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : String(value);
}

/** A count or length with thousands separators: 9471553 → "9,471,553". A non-integer is left as is. */
export function formatInteger(value: unknown): string {
  const number = asNumber(value);
  return number !== null && Number.isInteger(number)
    ? integerFormatter.format(number)
    : asText(value);
}

/** A count with its noun: (10000, "value", "values") → "10,000 values". */
export function formatCountOf(count: number, one: string, many: string): string {
  return `${formatInteger(count)} ${count === 1 ? one : many}`;
}

/** GC content (a percentage) to 2 decimals: 43.078133 → "43.08". */
export function formatGcContent(value: unknown): string {
  const number = asNumber(value);
  return number === null ? asText(value) : number.toFixed(2);
}

/**
 * An e-value in scientific notation with 3 significant digits:
 * "4.79974E-25" → "4.80e-25". Zero (an exact match) stays "0".
 */
export function formatEvalue(value: unknown): string {
  const number = asNumber(value);
  if (number === null) return asText(value);
  return number === 0 ? "0" : number.toExponential(2);
}

export function formatNumber(format: NumberFormat, value: unknown): string {
  switch (format) {
    case "integer":
      return formatInteger(value);
    case "gcContent":
      return formatGcContent(value);
    case "evalue":
      return formatEvalue(value);
  }
}

/**
 * Counts and lengths that read better with separators. Identifiers, years,
 * ages, coordinates in degrees and decimal scores are deliberately absent:
 * "taxon_id 1,313" or "collection_year 2,024" would be wrong.
 */
const integerFields: ReadonlySet<string> = new Set([
  "genome_length",
  "contigs",
  "chromosomes",
  "plasmids",
  "contig_l50",
  "contig_n50",
  "cds",
  "patric_cds",
  "trna",
  "rrna",
  "mat_peptide",
  "length",
  "na_length",
  "aa_length",
  "start",
  "end",
  "segment_count",
  "entity_count",
  "genomes",
  "samples",
  "biosets",
  "total_assays",
  "bcell_assays",
  "tcell_assays",
  "mhc_assays",
]);

/** The display format for a Data API field, by name (as `resources.ts` infers field types), or undefined to show the value as stored. */
export function fieldNumberFormat(field: string): NumberFormat | undefined {
  if (field === "gc_content") return "gcContent";
  if (field === "e_value") return "evalue";
  return integerFields.has(field) ? "integer" : undefined;
}
