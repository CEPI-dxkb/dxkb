import {
  optionalNumber,
  parseCsv,
  readTable,
  readTableRows,
  requireInteger,
  requireNumber,
  requireText,
} from "../csv";
import { ResultsParseError } from "../types";

function parseError(run: () => unknown): ResultsParseError {
  try {
    run();
  } catch (error) {
    if (error instanceof ResultsParseError) return error;
    throw error;
  }
  throw new Error("expected a ResultsParseError");
}

describe("parseCsv", () => {
  it("splits plain rows and fields", () => {
    expect(parseCsv("a,b,c\n1,2,3\n4,5,6\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
      ["4", "5", "6"],
    ]);
  });

  it("keeps commas inside quoted fields", () => {
    expect(parseCsv('name,note\nx,"a,b,c"\n')).toEqual([
      ["name", "note"],
      ["x", "a,b,c"],
    ]);
  });

  it('unescapes doubled quotes ("")', () => {
    expect(parseCsv('a\n"say ""hi"""\n')).toEqual([["a"], ['say "hi"']]);
  });

  it("keeps a newline inside a quoted field", () => {
    expect(parseCsv('a,b\n"line one\nline two",2\n')).toEqual([
      ["a", "b"],
      ["line one\nline two", "2"],
    ]);
  });

  it("reads CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("strips a leading byte order mark", () => {
    expect(parseCsv("﻿a,b\n1,2\n")[0]).toEqual(["a", "b"]);
  });

  it("drops blank and whitespace-only lines", () => {
    expect(parseCsv("a,b\n\n1,2\n   \n\n3,4\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("keeps a row of empty cells (it is not a blank line)", () => {
    expect(parseCsv("a,b\n,\n")).toEqual([
      ["a", "b"],
      ["", ""],
    ]);
  });

  it("keeps a lone quoted empty cell (only an unquoted empty line is blank)", () => {
    expect(parseCsv('a\n""\n')).toEqual([["a"], [""]]);
  });

  it("keeps an empty trailing field", () => {
    expect(parseCsv("a,b\n1,\n")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });

  it("returns no rows for empty text", () => {
    expect(parseCsv("")).toEqual([]);
  });

  it("rejects an unterminated quoted field instead of swallowing the rest", () => {
    expect(() => parseCsv('a,b\n1,"never closed\n2,3\n')).toThrow(
      /unterminated/i,
    );
  });
});

describe("readTable", () => {
  it("returns records keyed by the header, reading columns by name", () => {
    const rows = readTable("b,a\n2,1\n4,3\n", "x.csv", ["a", "b"]);
    expect(rows).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
  });

  it("finds the header behind a BOM and trims header names", () => {
    const rows = readTable("﻿Position , Count\n2,5\n", "x.csv", [
      "Position",
      "Count",
    ]);
    expect(rows).toEqual([{ Position: "2", Count: "5" }]);
  });

  it("rejects an empty file, naming it", () => {
    const error = parseError(() => readTable("", "empty.csv", ["a"]));
    expect(error.file).toBe("empty.csv");
    expect(error.message).toContain("empty.csv");
  });

  it("rejects a header with no data rows (fewer than two lines)", () => {
    const error = parseError(() => readTable("a,b\n", "head.csv", ["a"]));
    expect(error.file).toBe("head.csv");
    expect(error.message).toMatch(/no data rows/);
  });

  it("names the file, the missing columns and the columns found", () => {
    const error = parseError(() =>
      readTable("Position,WildType\n1,A\n", "freq.csv", [
        "Position",
        "WildType",
        "Mutation",
        "Count",
      ]),
    );
    expect(error.file).toBe("freq.csv");
    expect(error.message).toContain("freq.csv");
    expect(error.message).toMatch(/missing required columns: Mutation, Count/);
    expect(error.message).toMatch(/Found: Position, WildType/);
  });

  it("uses the singular for a single missing column", () => {
    const error = parseError(() => readTable("a\n1\n", "f.csv", ["a", "b"]));
    expect(error.message).toMatch(/missing required column: b/);
  });

  it("rejects a required column named twice, naming it, instead of letting the last one win", () => {
    const error = parseError(() =>
      readTable("Position,Count,Count\n1,5,9\n", "dup.csv", [
        "Position",
        "Count",
      ]),
    );
    expect(error.file).toBe("dup.csv");
    expect(error.message).toBe(
      "dup.csv repeats required column: Count, so which one holds the values is ambiguous. Found: Position, Count, Count.",
    );
  });

  it("names every repeated required column, after trimming header names", () => {
    const error = parseError(() =>
      readTable("a, b,a,b ,c\n1,2,3,4,5\n", "dup.csv", ["a", "b", "c"]),
    );
    expect(error.message).toMatch(/repeats required columns: a, b,/);
  });

  it("accepts a repeated column the file does not require", () => {
    const rows = readTable("a,extra,extra\n1,2,3\n", "ok.csv", ["a"]);
    expect(rows).toHaveLength(1);
    expect(rows[0].a).toBe("1");
  });

  it("rejects a ragged row and names its line in the file", () => {
    // Line 1 header, line 2 blank, line 3 fine, line 4 short.
    const error = parseError(() =>
      readTable("a,b,c\n\n1,2,3\n4,5\n", "ragged.csv", ["a"]),
    );
    expect(error.file).toBe("ragged.csv");
    expect(error.message).toContain("ragged.csv");
    expect(error.message).toMatch(/line 4/);
    expect(error.message).toMatch(/2 fields, expected 3/);
  });

  it("reports a syntax problem as a ResultsParseError naming the file", () => {
    const error = parseError(() =>
      readTable('a,b\n1,"open\n', "bad.csv", ["a"]),
    );
    expect(error.file).toBe("bad.csv");
    expect(error.message).toMatch(/unterminated/i);
  });

  it("keeps quoted commas in a cell", () => {
    const rows = readTable('a,b\n"x,y",2\n', "q.csv", ["a", "b"]);
    expect(rows[0]).toEqual({ a: "x,y", b: "2" });
  });
});

describe("readTableRows", () => {
  it("carries the physical line of each record", () => {
    const rows = readTableRows("a,b\n\n1,2\n3,4\n", "x.csv", ["a"]);
    expect(rows.map((row) => row.line)).toEqual([3, 4]);
  });

  it("counts a CRLF line break as one line", () => {
    const rows = readTableRows("a,b\r\n1,2\r\n\r\n3,4\r\n", "x.csv", ["a"]);
    expect(rows.map((row) => row.line)).toEqual([2, 4]);
  });

  it("counts lines inside a quoted field", () => {
    const rows = readTableRows('a,b\n"x\ny",1\n3,4\n', "x.csv", ["a"]);
    expect(rows.map((row) => row.line)).toEqual([2, 4]);
  });
});

describe("cell readers", () => {
  const [row] = readTableRows(
    "n,name,empty,bad,inf,frac\n7,abc,,xyz,Infinity,2.5\n",
    "cells.csv",
    ["n"],
  );

  it("reads a finite number", () => {
    expect(requireNumber(row, "n", "cells.csv")).toBe(7);
    expect(requireNumber(row, "frac", "cells.csv")).toBe(2.5);
  });

  it.each([
    ["a blank cell", "empty", '""'],
    ["a non-number", "bad", '"xyz"'],
    ["Infinity", "inf", '"Infinity"'],
    ["an absent column", "nope", '""'],
  ])("rejects %s, naming file, line and column", (_label, column, got) => {
    const error = parseError(() => requireNumber(row, column, "cells.csv"));
    expect(error.file).toBe("cells.csv");
    expect(error.message).toContain("cells.csv");
    expect(error.message).toMatch(/line 2/);
    expect(error.message).toContain(`"${column}"`);
    expect(error.message).toContain(got);
  });

  it("requires a whole number for an integer column", () => {
    expect(requireInteger(row, "n", "cells.csv")).toBe(7);
    const error = parseError(() => requireInteger(row, "frac", "cells.csv"));
    expect(error.message).toMatch(/whole number/);
    expect(error.message).toMatch(/line 2/);
  });

  it("returns null for an optional number that is absent, blank or not a number", () => {
    expect(optionalNumber(row, "n")).toBe(7);
    expect(optionalNumber(row, "nope")).toBeNull();
    expect(optionalNumber(row, "empty")).toBeNull();
    expect(optionalNumber(row, "bad")).toBeNull();
    expect(optionalNumber(row, "inf")).toBeNull();
  });

  it("requires non-blank text", () => {
    expect(requireText(row, "name", "cells.csv")).toBe("abc");
    const error = parseError(() => requireText(row, "empty", "cells.csv"));
    expect(error.message).toContain("cells.csv");
    expect(error.message).toMatch(/line 2/);
    expect(error.message).toContain('"empty"');
  });
});
