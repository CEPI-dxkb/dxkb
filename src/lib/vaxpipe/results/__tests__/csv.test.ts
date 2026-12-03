import {
  optionalNumber,
  parseCsv,
  readTable,
  readTableRows,
  requireCount,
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

  describe("text after a closing quote", () => {
    it("rejects it instead of appending it to the field", () => {
      expect(() => parseCsv('"5"0')).toThrow(
        "unexpected text after a closing quote on line 1",
      );
      expect(() => parseCsv('a,b\n1,"K"junk\n')).toThrow(
        "unexpected text after a closing quote on line 2",
      );
    });

    it("rejects a space between a closing quote and the comma (RFC 4180 allows none)", () => {
      expect(() => parseCsv('"a" ,b\n')).toThrow(
        "unexpected text after a closing quote on line 1",
      );
    });

    it("still reads quoted fields ended by a comma, a line end or the text's end", () => {
      expect(parseCsv('"a","b"\r\n"c","d"')).toEqual([
        ["a", "b"],
        ["c", "d"],
      ]);
      expect(parseCsv('"a""b",c\n')).toEqual([['a"b', "c"]]);
      expect(parseCsv('"",x\n"y"\n')).toEqual([["", "x"], ["y"]]);
    });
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

  it("rejects an optional column named twice, naming it, just as a required one", () => {
    const error = parseError(() =>
      readTable("a,q,q\n1,2,3\n", "dup.csv", ["a"], ["q", "r"]),
    );
    expect(error.file).toBe("dup.csv");
    expect(error.message).toBe(
      "dup.csv repeats optional column: q, so which one holds the values is ambiguous. Found: a, q, q.",
    );
  });

  it("names a repeated required and a repeated optional column together", () => {
    const error = parseError(() =>
      readTable("a,a,q,q\n1,2,3,4\n", "dup.csv", ["a"], ["q"]),
    );
    expect(error.message).toBe(
      "dup.csv repeats columns: a, q, so which one holds the values is ambiguous. Found: a, a, q, q.",
    );
  });

  it("accepts an optional column that is absent or named once", () => {
    expect(readTable("a\n1\n", "ok.csv", ["a"], ["q"])).toHaveLength(1);
    expect(readTable("a,q\n1,2\n", "ok.csv", ["a"], ["q"])).toHaveLength(1);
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

  it("reports text after a closing quote as a ResultsParseError naming the file and line", () => {
    const error = parseError(() =>
      readTableRows('Position,Count\n2,"5"0\n', "freq.csv", ["Count"]),
    );
    expect(error.file).toBe("freq.csv");
    expect(error.message).toBe(
      "freq.csv: unexpected text after a closing quote on line 2.",
    );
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

  describe("strict decimal numbers", () => {
    const [odd] = readTableRows(
      [
        "hex,bin,oct,exp,expSmall,whole,wholeZero,signed,neg,lead,dot,space,huge,under",
        "0x10,0b1,0o7,1e1,1.5e-05,12,3.0,+4,-2.5,.5,5.,1 2,1e999,1_000",
      ].join("\n"),
      "odd.csv",
      ["hex"],
    );

    it.each(["hex", "bin", "oct", "space", "huge", "under"])(
      "rejects %s as a number",
      (column) => {
        const error = parseError(() => requireNumber(odd, column, "odd.csv"));
        expect(error.message).toBe(
          `odd.csv line 2: column "${column}" is not a finite number (got "${odd.cells[column]}").`,
        );
      },
    );

    it("still reads the decimal forms pandas writes, exponent included", () => {
      expect(requireNumber(odd, "exp", "odd.csv")).toBe(10);
      expect(requireNumber(odd, "expSmall", "odd.csv")).toBe(0.000015);
      expect(requireNumber(odd, "signed", "odd.csv")).toBe(4);
      expect(requireNumber(odd, "neg", "odd.csv")).toBe(-2.5);
      expect(requireNumber(odd, "lead", "odd.csv")).toBe(0.5);
      expect(requireNumber(odd, "dot", "odd.csv")).toBe(5);
    });

    it("rejects 0x10 and 0b1 as whole numbers, as numbers that are not decimal", () => {
      expect(
        parseError(() => requireInteger(odd, "hex", "odd.csv")).message,
      ).toBe(
        'odd.csv line 2: column "hex" is not a finite number (got "0x10").',
      );
      expect(
        parseError(() => requireInteger(odd, "bin", "odd.csv")).message,
      ).toBe(
        'odd.csv line 2: column "bin" is not a finite number (got "0b1").',
      );
    });

    it("rejects 1e1 and 1.5e-05 as whole numbers", () => {
      expect(
        parseError(() => requireInteger(odd, "exp", "odd.csv")).message,
      ).toBe('odd.csv line 2: column "exp" is not a whole number (got "1e1").');
      expect(
        parseError(() => requireInteger(odd, "expSmall", "odd.csv")).message,
      ).toBe(
        'odd.csv line 2: column "expSmall" is not a whole number (got "1.5e-05").',
      );
    });

    it("reads a whole number with or without a sign or an all-zero fraction", () => {
      expect(requireInteger(odd, "whole", "odd.csv")).toBe(12);
      expect(requireInteger(odd, "wholeZero", "odd.csv")).toBe(3);
      expect(requireInteger(odd, "signed", "odd.csv")).toBe(4);
    });

    it("reads an optional number only when it is a decimal one", () => {
      expect(optionalNumber(odd, "hex")).toBeNull();
      expect(optionalNumber(odd, "bin")).toBeNull();
      expect(optionalNumber(odd, "huge")).toBeNull();
      expect(optionalNumber(odd, "exp")).toBe(10);
      expect(optionalNumber(odd, "neg")).toBe(-2.5);
    });
  });

  describe("requireCount", () => {
    const [counts] = readTableRows(
      "zero,five,neg,frac,hex,blank\n0,5,-3,2.5,0x10,\n",
      "counts.csv",
      ["zero"],
    );

    it("reads 0 and a positive whole number", () => {
      expect(requireCount(counts, "zero", "counts.csv")).toBe(0);
      expect(requireCount(counts, "five", "counts.csv")).toBe(5);
    });

    it("rejects a negative count, naming file, line, column and value", () => {
      const error = parseError(() => requireCount(counts, "neg", "counts.csv"));
      expect(error.file).toBe("counts.csv");
      expect(error.message).toBe(
        'counts.csv line 2: column "neg" must not be negative (got "-3").',
      );
    });

    it("still rejects what is not a whole number", () => {
      expect(
        parseError(() => requireCount(counts, "frac", "counts.csv")).message,
      ).toMatch(/is not a whole number/);
      expect(
        parseError(() => requireCount(counts, "hex", "counts.csv")).message,
      ).toMatch(/is not a finite number/);
      expect(
        parseError(() => requireCount(counts, "blank", "counts.csv")).message,
      ).toMatch(/is not a finite number/);
    });
  });

  it("requires non-blank text", () => {
    expect(requireText(row, "name", "cells.csv")).toBe("abc");
    const error = parseError(() => requireText(row, "empty", "cells.csv"));
    expect(error.message).toContain("cells.csv");
    expect(error.message).toMatch(/line 2/);
    expect(error.message).toContain('"empty"');
  });
});
