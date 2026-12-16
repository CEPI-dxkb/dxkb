/** Characters of FASTA the dialog draws; Copy and Download always use the full text. */
export const fastaPreviewMaxChars = 1_000_000;

export interface FastaText {
  text: string;
  recordCount: number;
  residueCount: number;
  /** Records the upstream sent with a header and no sequence (non-coding features asked for protein). */
  droppedCount: number;
}

function sequenceOf(record: string): string {
  const newline = record.indexOf("\n");
  return newline === -1 ? "" : record.slice(newline + 1);
}

/** Splits at each line that starts with `>`; the lookahead keeps the header with its record. */
function recordsOf(text: string): string[] {
  return text.split(/(?=^>)/m).filter((record) => record.trim() !== "");
}

export function cleanFastaText(raw: string): FastaText {
  const records = recordsOf(raw);
  const kept = records.filter((record) => sequenceOf(record).trim() !== "");
  let residueCount = 0;
  for (const record of kept) {
    residueCount += sequenceOf(record).replace(/\s/g, "").length;
  }
  return {
    text: kept.join(""),
    recordCount: kept.length,
    residueCount,
    droppedCount: records.length - kept.length,
  };
}

/**
 * Cuts `text` at the last record (else line) boundary whose newline is at or
 * before `maxChars`, so a preview can run one character past it. With no such
 * newline, or only the header in range, it cuts at `maxChars` so some residues
 * show; `lastRecordCut` marks a cut inside a record.
 */
export function previewFastaText(
  text: string,
  maxChars: number,
): {
  preview: string;
  truncated: boolean;
  shownRecords: number;
  lastRecordCut: boolean;
} {
  if (text.length <= maxChars) {
    return {
      preview: text,
      truncated: false,
      shownRecords: recordsOf(text).length,
      lastRecordCut: false,
    };
  }
  const recordBoundary = text.lastIndexOf("\n>", maxChars);
  if (recordBoundary > 0) {
    const preview = text.slice(0, recordBoundary + 1);
    return {
      preview,
      truncated: true,
      shownRecords: recordsOf(preview).length,
      lastRecordCut: false,
    };
  }
  const lineCut = text.lastIndexOf("\n", maxChars) + 1;
  const headerEnd = text.indexOf("\n") + 1;
  const preview = text.slice(0, lineCut > headerEnd ? lineCut : maxChars);
  if (preview.length === text.length) {
    // The last newline is the character past `maxChars`: nothing was left out.
    return {
      preview,
      truncated: false,
      shownRecords: recordsOf(preview).length,
      lastRecordCut: false,
    };
  }
  return {
    preview,
    truncated: true,
    shownRecords: recordsOf(preview).length,
    lastRecordCut: true,
  };
}
