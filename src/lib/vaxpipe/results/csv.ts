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
  /** A quoted field has just closed: only a comma or a line end may follow. */
  let afterQuote = false;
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
    afterQuote = false;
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
        afterQuote = true;
      } else {
        if (char === "\n") line += 1;
        field += char;
      }
      index += 1;
      continue;
    }
    if (afterQuote && char !== "," && char !== "\n" && char !== "\r") {
      // `"5"0` would otherwise read as 50, and `"a" ,` as `a `.
      throw new CsvSyntaxError(
        `unexpected text after a closing quote on line ${String(line)}`,
      );
    }
    if (char === '"' && field === "") {
      inQuotes = true;
      quoted = true;
      quoteLine = line;
    } else if (char === ",") {
      fields.push(field);
      field = "";
      afterQuote = false;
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
 * unexported `CsvSyntaxError` for an unterminated quoted field, or for
 * anything but a comma or a line end after a closing quote (`"5"0`, `"a" ,`)
 * (`readTableRows` turns it into a `ResultsParseError` naming the file).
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
 * names one of the columns it reads twice (a later column would silently win;
 * `optionalColumns` are the ones read when present, which may be absent but
 * not ambiguous), or has a record with the wrong number of fields (naming its
 * line).
 */
export function readTableRows(
  text: string,
  file: string,
  requiredColumns: readonly string[],
  optionalColumns: readonly string[] = [],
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

  const isRepeated = (name: string) =>
    header.filter((found) => found === name).length > 1;
  const repeatedRequired = requiredColumns.filter(isRepeated);
  const repeatedOptional = optionalColumns.filter(isRepeated);
  const repeated = [...repeatedRequired, ...repeatedOptional];
  if (repeated.length > 0) {
    const kind =
      repeatedOptional.length === 0
        ? "required column"
        : repeatedRequired.length === 0
          ? "optional column"
          : "column";
    throw new ResultsParseError(
      file,
      `${file} repeats ${kind}${repeated.length > 1 ? "s" : ""}: ` +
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
  optionalColumns: readonly string[] = [],
): Record<string, string>[] {
  return readTableRows(text, file, requiredColumns, optionalColumns).map(
    (row) => row.cells,
  );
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

/**
 * A decimal number: an optional sign, digits with an optional fraction, and an
 * optional exponent (pandas writes `1.5e-05`). `Number()` alone also reads
 * `0x10`, `0b1` and `0o7`, which are never what a result file means.
 */
const decimalNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** A whole number written in decimals: no exponent, and at most an all-zero fraction (`3.0`). */
const wholeNumber = /^[+-]?\d+(?:\.0*)?$/;

/** A finite decimal number; a blank cell is not zero, and `NaN`, `Infinity` and `0x10` are errors. */
export function requireNumber(
  row: TableRow,
  column: string,
  file: string,
): number {
  const raw = row.cells[column] ?? "";
  const value = decimalNumber.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value)) {
    throw cellError(row, column, file, "is not a finite number");
  }
  return value;
}

/** A whole decimal number: `1e1` and `1.5` are errors, `0x10` is not a number at all. */
export function requireInteger(
  row: TableRow,
  column: string,
  file: string,
): number {
  const value = requireNumber(row, column, file);
  if (!wholeNumber.test(row.cells[column] ?? "")) {
    throw cellError(row, column, file, "is not a whole number");
  }
  return value;
}

/** A whole number of 0 or more, for a count (`Count`, `n`). */
export function requireCount(
  row: TableRow,
  column: string,
  file: string,
): number {
  const value = requireInteger(row, column, file);
  if (value < 0) {
    throw cellError(row, column, file, "must not be negative");
  }
  return value;
}

/** A whole number of 1 or more, for a 1-based number (`Position`, `mutation_index`). */
export function requirePositiveInteger(
  row: TableRow,
  column: string,
  file: string,
): number {
  const value = requireInteger(row, column, file);
  if (value < 1) {
    throw cellError(row, column, file, "must be 1 or more");
  }
  return value;
}

/**
 * A decimal number, or `null` for a blank cell: a column the tool writes empty
 * on purpose (a standard deviation over one model is NaN, which pandas writes
 * as nothing). A cell that holds anything else must still be a finite number.
 */
export function requireNumberOrBlank(
  row: TableRow,
  column: string,
  file: string,
): number | null {
  if ((row.cells[column] ?? "") === "") return null;
  return requireNumber(row, column, file);
}

/** A decimal number, or `null` when the column is absent or the cell blank, not decimal or not finite. */
export function optionalNumber(row: TableRow, column: string): number | null {
  const raw = row.cells[column] ?? "";
  if (!decimalNumber.test(raw)) return null;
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
