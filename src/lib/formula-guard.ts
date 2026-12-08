/**
 * A text cell with a leading `=`, `+`, `-`, `@`, tab or carriage return guarded
 * with `'`, so a spreadsheet that opens the file does not run it as a formula
 * (OWASP's CSV-injection list). Data API, workspace and annotation values come
 * from other users, and BLAST hit ids from whatever a custom database's FASTA
 * was named. BLAST's hit table guards both its CSV and its Text (TSV) cells;
 * the two table serializers (`use-data-table-download.ts`,
 * `resource-export.ts`) guard CSV only, and their TXT output is not guarded.
 * Strings only: a caller that writes a number as a number never passes it here.
 *
 * Apply it after line breaks are flattened to spaces and before the cell is
 * quoted.
 */
export function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
