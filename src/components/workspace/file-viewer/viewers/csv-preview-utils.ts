/**
 * Trims a byte-truncated CSV preview back to the last complete RFC 4180 record
 * boundary (a `\n` or `\r\n` outside double-quoted fields). Prevents `csv-parse`
 * from throwing when the preview byte cutoff lands inside a multiline quoted
 * field or in the middle of a trailing record.
 */
export function trimTruncatedCsvToCompleteRecords(text: string): string {
  let inQuotes = false;
  let lastRecordEnd = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = false;
        }
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === "\n") {
      lastRecordEnd = i + 1;
    }
  }

  return text.slice(0, lastRecordEnd);
}
