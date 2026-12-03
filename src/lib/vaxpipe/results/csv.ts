import { ResultsParseError } from "./types";

/**
 * A small quote-aware CSV reader for the pipeline's result files.
 *
 * `plot-frequencies.cwl` and `plot-energy.cwl` write plain pandas output, but a
 * reader that splits on commas would turn a quoted comma into a column shift
 * that parses without complaint, so this one follows RFC 4180: quoted fields,
 * `""` escapes, CRLF, and newlines inside quotes. It exists so the dashboard
 * does not import `csv-parse/sync`, which needs a Buffer polyfill (see
 * `src/__tests__/workspace-lazy-imports.test.ts`).
 */

interface CsvRecord {
  fields: string[];
  /** 1-based physical line the record starts on. */
  line: number;
}

/** A syntax error in the raw text, before a file name is known. */
class CsvSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvSyntaxError";
  }
}

const byteOrderMark = 0xfeff;

function readRecords(text: string): CsvRecord[] {
  const source = text.charCodeAt(0) === byteOrderMark ? text.slice(1) : text;
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  let quoteLine = 1;

  const endRecord = () => {
    fields.push(field);
    // A line with nothing on it is not a record. A quoted empty field, or any
    // comma, is.
    const blank = fields.length === 1 && !quoted && field.trim() === "";
    if (!blank) records.push({ fields, line: recordLine });
    fields = [];
    field = "";
    quoted = false;
  };

  let index = 0;
  while (index < source.length) {
    const char = source.charAt(index);
    if (inQuotes) {
      if (char === '"') {
        if (source.charAt(index + 1) === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
      } else {
        if (char === "\n") line += 1;
        field += char;
      }
      index += 1;
      continue;
    }
    if (char === '"' && field === "") {
      inQuotes = true;
      quoted = true;
      quoteLine = line;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source.charAt(index + 1) === "\n") index += 1;
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      field += char;
    }
    index += 1;
  }
  if (inQuotes) {
    throw new CsvSyntaxError(
      `unterminated quoted field starting on line ${String(quoteLine)}`,
    );
  }
  if (field !== "" || fields.length > 0 || quoted) endRecord();
  return records;
}

/**
 * RFC 4180-ish: quoted fields (commas and newlines survive), `""` unescapes,
 * `\r\n` and `\n` both end a record, a leading byte order mark is dropped and
 * blank lines are skipped. Cells are returned as written. Throws the
 * unexported `CsvSyntaxError` for an unterminated quoted field (`readTableRows`
 * turns it into a `ResultsParseError` naming the file).
 */
export function parseCsv(text: string): string[][] {
  return readRecords(text).map((record) => record.fields);
}

export interface TableRow {
  /** 1-based physical line in the file, for error messages. */
  line: number;
  cells: Record<string, string>;
}

/**
 * The records of a CSV with a header, keyed by column name. Columns are read
 * by name because the summary file's column order changed on 2026-09-02.
 * Throws a `ResultsParseError` naming `file` when the file has no data rows,
 * lacks one of `requiredColumns` (naming it and the columns that were found),
 * names one of them twice (a later column would silently win), or has a record
 * with the wrong number of fields (naming its line).
 */
export function readTableRows(
  text: string,
  file: string,
  requiredColumns: readonly string[],
): TableRow[] {
  let records: CsvRecord[];
  try {
    records = readRecords(text);
  } catch (error) {
    if (error instanceof CsvSyntaxError) {
      throw new ResultsParseError(file, `${file}: ${error.message}.`);
    }
    throw error;
  }
  if (records.length === 0) {
    throw new ResultsParseError(file, `${file} is empty.`);
  }
  if (records.length < 2) {
    throw new ResultsParseError(file, `${file} has a header but no data rows.`);
  }

  const header = records[0].fields.map((name) => name.trim());
  const missing = requiredColumns.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    throw new ResultsParseError(
      file,
      `${file} is missing required column${missing.length > 1 ? "s" : ""}: ` +
        `${missing.join(", ")}. Found: ${header.join(", ")}.`,
    );
  }

  const repeated = requiredColumns.filter(
    (name) => header.filter((found) => found === name).length > 1,
  );
  if (repeated.length > 0) {
    throw new ResultsParseError(
      file,
      `${file} repeats required column${repeated.length > 1 ? "s" : ""}: ` +
        `${repeated.join(", ")}, so which one holds the values is ambiguous. ` +
        `Found: ${header.join(", ")}.`,
    );
  }

  return records.slice(1).map((record) => {
    if (record.fields.length !== header.length) {
      throw new ResultsParseError(
        file,
        `${file} line ${String(record.line)} has ${String(record.fields.length)} ` +
          `fields, expected ${String(header.length)}.`,
      );
    }
    const cells: Record<string, string> = {};
    header.forEach((name, column) => {
      cells[name] = record.fields[column].trim();
    });
    return { line: record.line, cells };
  });
}

export function readTable(
  text: string,
  file: string,
  requiredColumns: readonly string[],
): Record<string, string>[] {
  return readTableRows(text, file, requiredColumns).map((row) => row.cells);
}

function cellError(
  row: TableRow,
  column: string,
  file: string,
  problem: string,
): ResultsParseError {
  const got = row.cells[column] ?? "";
  return new ResultsParseError(
    file,
    `${file} line ${String(row.line)}: column "${column}" ${problem} (got "${got}").`,
  );
}

/** A finite number; a blank cell is not zero and `NaN`/`Infinity` are errors. */
export function requireNumber(
  row: TableRow,
  column: string,
  file: string,
): number {
  const raw = row.cells[column] ?? "";
  const value = raw === "" ? Number.NaN : Number(raw);
  if (!Number.isFinite(value)) {
    throw cellError(row, column, file, "is not a finite number");
  }
  return value;
}

export function requireInteger(
  row: TableRow,
  column: string,
  file: string,
): number {
  const value = requireNumber(row, column, file);
  if (!Number.isInteger(value)) {
    throw cellError(row, column, file, "is not a whole number");
  }
  return value;
}

/** A number, or `null` when the column is absent or the cell blank or not finite. */
export function optionalNumber(row: TableRow, column: string): number | null {
  const raw = row.cells[column] ?? "";
  if (raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function requireText(
  row: TableRow,
  column: string,
  file: string,
): string {
  const raw = row.cells[column] ?? "";
  if (raw === "") {
    throw new ResultsParseError(
      file,
      `${file} line ${String(row.line)}: column "${column}" is empty.`,
    );
  }
  return raw;
}
