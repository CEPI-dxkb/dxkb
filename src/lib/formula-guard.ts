/**
 * Prefixes a text cell that starts with `=`, `+`, `-`, `@`, tab or CR with `'`,
 * so a spreadsheet does not run another user's value as a formula (OWASP CSV
 * injection). Strings only, after line breaks are flattened and before quoting:
 * a number written as a number never passes here.
 */
export function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
