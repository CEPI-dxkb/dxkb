import { getResourceDefinition } from "@/lib/data-api/resources";
import { validateRql } from "@/lib/data-api/rql";

import { fluAdvancedFields } from "../advanced-fields";
import {
  advancedRowsClause,
  collectionDateClause,
  fluDateErrors,
  isValidFluDate,
  submissionDateClause,
} from "../dates";
import { defaultFluSearchState, type FluAdvancedRow, type FluSearchState } from "../types";

/** `encodeURIComponent` of the legacy `fullCollectionDatePattern` (alternatives expanded, no parentheses). */
const fullPattern =
  "%2F%5B0-9%5D%7B4%7D-0%5B1-9%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-3%5B01%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-3%5B01%5D%2F";
const monthPattern = "%2F%5B0-9%5D%7B4%7D-%5B0-9%5D%7B2%7D%2F";
const yearPattern = "%2F%5B0-9%5D%7B4%7D%2F";

/** The date clause of the live-verified ticket RQL (operator spike, section (c)), byte for byte. */
const ticketDateClause =
  "or(and(eq(collection_date,%2F%5B0-9%5D%7B4%7D-0%5B1-9%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-3%5B01%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-3%5B01%5D%2F),gt(collection_date,2024-01-01),lt(collection_date,2026-12-31)),and(eq(collection_date,%2F%5B0-9%5D%7B4%7D-%5B0-9%5D%7B2%7D%2F),gt(collection_date,2024-01),lt(collection_date,2026-12)),and(eq(collection_date,%2F%5B0-9%5D%7B4%7D%2F),gt(collection_date,2024),lt(collection_date,2026)))";

function fullBranch(lo?: string, hi?: string): string {
  return branch(fullPattern, lo, hi);
}

function monthBranch(lo?: string, hi?: string): string {
  return branch(monthPattern, lo, hi);
}

function yearBranch(lo?: string, hi?: string): string {
  return branch(yearPattern, lo, hi);
}

function branch(pattern: string, lo?: string, hi?: string): string {
  const parts = [`eq(collection_date,${pattern})`];
  if (lo !== undefined) parts.push(`gt(collection_date,${lo})`);
  if (hi !== undefined) parts.push(`lt(collection_date,${hi})`);
  return `and(${parts.join(",")})`;
}

/** A clause the builder emits: already the validator's canonical form. */
function canonical(clause: string | undefined): string {
  if (clause === undefined) throw new Error("expected a clause");
  expect(validateRql("genome", clause)).toBe(clause);
  return clause;
}

function errorsFor(patch: Partial<FluSearchState>): string[] {
  return fluDateErrors({ ...defaultFluSearchState, ...patch });
}

function row(patch: Partial<FluAdvancedRow> & Pick<FluAdvancedRow, "column" | "kind">): FluAdvancedRow {
  return { op: "AND", ...patch };
}

describe("isValidFluDate", () => {
  it("accepts a year, a month and a day", () => {
    for (const value of ["2024", "2024-02", "2024-02-29", "2000-02-29", "1999-12-31", "2023-04-30"]) {
      expect(isValidFluDate(value)).toBe(true);
    }
  });

  it("rejects anything that is not YYYY, YYYY-MM or a real YYYY-MM-DD", () => {
    for (const value of [
      "",
      "24",
      "20245",
      "2024-1",
      "2024-1-01",
      "2024-01-1",
      " 2024",
      "2024/01/01",
      "2024-01-01T00:00:00Z",
      "2024-00",
      "2024-13",
      "2024-01-00",
      "2024-01-32",
      "2024-04-31",
      "2023-02-29",
      "1900-02-29",
    ]) {
      expect(isValidFluDate(value)).toBe(false);
    }
  });
});

describe("collectionDateClause", () => {
  it("matches the live-verified legacy clause for the ticket range, byte for byte", () => {
    expect(canonical(collectionDateClause("2024-01-01", "2026-12-31", false))).toBe(ticketDateClause);
  });

  it("returns nothing when both bounds are empty and Full collection dates only is off", () => {
    expect(collectionDateClause("", "", false)).toBeUndefined();
  });

  it("keeps only full dates when Full collection dates only is on without dates", () => {
    expect(canonical(collectionDateClause("", "", true))).toBe(`eq(collection_date,${fullPattern})`);
  });

  it("keeps only the full-date branch when Full collection dates only is on with dates", () => {
    expect(canonical(collectionDateClause("2024-01-01", "2026-12-31", true))).toBe(
      fullBranch("2024-01-01", "2026-12-31"),
    );
  });

  it("leaves a missing bound open in every branch", () => {
    expect(canonical(collectionDateClause("2024-01-01", "", false))).toBe(
      `or(${fullBranch("2024-01-01")},${monthBranch("2024-01")},${yearBranch("2024")})`,
    );
    expect(canonical(collectionDateClause("", "2026-12-31", false))).toBe(
      `or(${fullBranch(undefined, "2026-12-31")},${monthBranch(undefined, "2026-12")},${yearBranch(undefined, "2026")})`,
    );
  });

  it("rounds a mid-month range inward for the month and year branches", () => {
    expect(canonical(collectionDateClause("2024-01-15", "2026-06-10", false))).toBe(
      `or(${fullBranch("2024-01-15", "2026-06-10")},${monthBranch("2024-02", "2026-05")},${yearBranch("2025", "2025")})`,
    );
  });

  it("expands partial dates to the first and last day", () => {
    expect(canonical(collectionDateClause("2024-02", "2024-02", false))).toBe(
      `or(${fullBranch("2024-02-01", "2024-02-29")},${monthBranch("2024-02", "2024-02")})`,
    );
    expect(canonical(collectionDateClause("2024", "2024", false))).toBe(
      `or(${fullBranch("2024-01-01", "2024-12-31")},${monthBranch("2024-01", "2024-12")},${yearBranch("2024", "2024")})`,
    );
    expect(canonical(collectionDateClause("2023-02", "", true))).toBe(fullBranch("2023-02-01"));
  });

  it("drops a year branch that rounds to an empty interval", () => {
    expect(canonical(collectionDateClause("2024-03-01", "2024-10-31", false))).toBe(
      `or(${fullBranch("2024-03-01", "2024-10-31")},${monthBranch("2024-03", "2024-10")})`,
    );
  });

  it("writes a lone remaining branch without or()", () => {
    expect(canonical(collectionDateClause("2024-01-15", "2024-01-20", false))).toBe(
      fullBranch("2024-01-15", "2024-01-20"),
    );
  });

  it("knows the last day of February in leap and common years", () => {
    expect(collectionDateClause("", "2023-02", true)).toBe(fullBranch(undefined, "2023-02-28"));
    expect(collectionDateClause("", "2024-02", true)).toBe(fullBranch(undefined, "2024-02-29"));
    expect(collectionDateClause("", "2000-02", true)).toBe(fullBranch(undefined, "2000-02-29"));
    expect(collectionDateClause("", "1900-02", true)).toBe(fullBranch(undefined, "1900-02-28"));
    // The 28th ends February only in a common year.
    expect(collectionDateClause("", "2023-02-28", false)).toContain(monthBranch(undefined, "2023-02"));
    expect(collectionDateClause("", "2024-02-28", false)).toContain(monthBranch(undefined, "2024-01"));
    expect(collectionDateClause("", "2024-02-29", false)).toContain(monthBranch(undefined, "2024-02"));
  });

  it("rolls the month branch over a year boundary", () => {
    expect(collectionDateClause("2024-12-15", "", false)).toBe(
      `or(${fullBranch("2024-12-15")},${monthBranch("2025-01")},${yearBranch("2025")})`,
    );
    expect(collectionDateClause("", "2024-01-10", false)).toBe(
      `or(${fullBranch(undefined, "2024-01-10")},${monthBranch(undefined, "2023-12")},${yearBranch(undefined, "2023")})`,
    );
  });

  it("parses with the genome resource for every shape", () => {
    for (const [from, to] of [
      ["2024", ""],
      ["", "2024-06"],
      ["2020-02-29", "2024-02-29"],
      ["1999-12-31", "2000-01-01"],
    ]) {
      canonical(collectionDateClause(from, to, false));
      canonical(collectionDateClause(from, to, true));
    }
  });
});

describe("submissionDateClause", () => {
  it("returns nothing when both bounds are empty", () => {
    expect(submissionDateClause("", "")).toBeUndefined();
  });

  it("writes ISO instants on completion_date, colons encoded", () => {
    expect(canonical(submissionDateClause("2024-01-01", ""))).toBe(
      "gt(completion_date,2024-01-01T00%3A00%3A00Z)",
    );
    expect(canonical(submissionDateClause("", "2024-12-31"))).toBe(
      "lt(completion_date,2024-12-31T23%3A59%3A59Z)",
    );
    expect(canonical(submissionDateClause("2024-01-01", "2024-12-31"))).toBe(
      "and(gt(completion_date,2024-01-01T00%3A00%3A00Z),lt(completion_date,2024-12-31T23%3A59%3A59Z))",
    );
  });

  it("expands partial dates to the start and end of the period", () => {
    expect(canonical(submissionDateClause("2024", "2024-02"))).toBe(
      "and(gt(completion_date,2024-01-01T00%3A00%3A00Z),lt(completion_date,2024-02-29T23%3A59%3A59Z))",
    );
    expect(canonical(submissionDateClause("2023-02", "2023"))).toBe(
      "and(gt(completion_date,2023-02-01T00%3A00%3A00Z),lt(completion_date,2023-12-31T23%3A59%3A59Z))",
    );
  });

  it("never writes a bare date, which the Data API answers with HTTP 400", () => {
    for (const [from, to] of [
      ["2024", ""],
      ["", "2024"],
      ["2024-05", "2025-07"],
      ["2024-05-17", "2024-05-17"],
    ]) {
      const clause = canonical(submissionDateClause(from, to));
      const bounds = [...clause.matchAll(/(gt|lt)\(completion_date,([^)]*)\)/g)];
      expect(bounds.length).toBeGreaterThan(0);
      for (const [, operator, value] of bounds) {
        expect(value).toMatch(
          operator === "gt" ? /^\d{4}-\d{2}-\d{2}T00%3A00%3A00Z$/ : /^\d{4}-\d{2}-\d{2}T23%3A59%3A59Z$/,
        );
      }
    }
  });
});

describe("fluAdvancedFields", () => {
  const genomeFields = getResourceDefinition("genome").fields;

  it("offers no section headers, no collection_date_dr, no season and no boolean field", () => {
    const names = fluAdvancedFields.map((field) => field.name);
    for (const field of fluAdvancedFields) {
      expect(field.name.startsWith("-----"), field.name).toBe(false);
      expect(field.label.startsWith("-----"), field.label).toBe(false);
      expect(field.name).toMatch(/^[a-z0-9_]+$/);
    }
    expect(names).not.toContain("collection_date_dr");
    expect(names).not.toContain("season");
    expect(names).not.toContain("public");
    expect(new Set(names).size).toBe(names.length);
  });

  it("offers the genome fields with their kinds", () => {
    const byName = new Map(fluAdvancedFields.map((field) => [field.name, field]));
    expect(byName.get("genome_name")).toMatchObject({ label: "Genome Name", kind: "str" });
    expect(byName.get("h1_clade_global")).toMatchObject({ kind: "str" });
    expect(byName.get("genome_length")).toMatchObject({ kind: "numeric" });
    expect(byName.get("gc_content")).toMatchObject({ kind: "numeric" });
    expect(byName.get("collection_year")).toMatchObject({ kind: "numeric" });
    expect(byName.get("completion_date")).toMatchObject({ kind: "date" });
    expect(byName.get("collection_date")).toMatchObject({ kind: "date" });
    expect(byName.get("date_inserted")).toMatchObject({ kind: "date" });
    expect(byName.get("genome_name")).not.toHaveProperty("numberType");
  });

  it("classifies every numeric field as integer or decimal, as checked on the live API", () => {
    // `gt(<field>,1.5)` is HTTP 400 on an integer field; a new numeric field must be checked the same way.
    expect(
      fluAdvancedFields
        .filter((field) => field.kind === "numeric")
        .map((field) => [field.name, field.numberType]),
    ).toEqual([
      ["taxon_id", "integer"],
      ["contigs", "integer"],
      ["genome_length", "integer"],
      ["gc_content", "decimal"],
      ["collection_year", "integer"],
    ]);
  });

  it("leaves out the fields resources.ts types as numbers but Solr stores as text", () => {
    const names = fluAdvancedFields.map((field) => field.name);
    expect(names).not.toContain("host_age");
    expect(names).not.toContain("sequencing_depth");
  });

  it("offers only fields the genome resource knows, with a kind its operators allow", () => {
    for (const field of fluAdvancedFields) {
      expect(Object.hasOwn(genomeFields, field.name)).toBe(true);
      const operators: readonly string[] = genomeFields[field.name].operators;
      if (field.kind === "str") expect(operators).toContain("eq");
      else expect(operators).toEqual(expect.arrayContaining(["gt", "lt"]));
    }
  });

  it("gives every offered field a clause the validator accepts, plain and negated", () => {
    const samples: Record<FluAdvancedRow["kind"], Partial<FluAdvancedRow>> = {
      str: { value: "Sample value" },
      numeric: { from: "1", to: "2" },
      date: { from: "2024", to: "2025-06-15" },
    };
    for (const field of fluAdvancedFields) {
      const sample = row({
        column: field.name,
        kind: field.kind,
        ...(field.numberType === "decimal" ? { from: "1.5", to: "2.5" } : samples[field.kind]),
      });
      expect(fluDateErrors({ ...defaultFluSearchState, advanced: [sample] })).toEqual([]);
      const clause = advancedRowsClause([sample]);
      expect(clause, field.name).toBeDefined();
      expect(() => validateRql("genome", clause ?? "")).not.toThrow();
      const negated = advancedRowsClause([sample, { ...sample, op: "NOT" }]);
      expect(() => validateRql("genome", negated ?? "")).not.toThrow();
    }
  });
});

describe("advancedRowsClause", () => {
  const human = row({ column: "host_group", kind: "str", value: "Human" });
  const h5n1 = row({ column: "subtype", kind: "str", value: "H5N1" });
  const usa = row({ column: "isolation_country", kind: "str", value: "USA" });

  it("returns nothing without rows or when every row is empty", () => {
    expect(advancedRowsClause([])).toBeUndefined();
    expect(
      advancedRowsClause([
        row({ column: "subtype", kind: "str", value: "  " }),
        row({ column: "genome_length", kind: "numeric", from: "", to: " " }),
        row({ column: "completion_date", kind: "date" }),
      ]),
    ).toBeUndefined();
  });

  it("writes a text row as an encoded equality", () => {
    expect(advancedRowsClause([human])).toBe("eq(host_group,Human)");
    expect(advancedRowsClause([row({ column: "host_name", kind: "str", value: " Sus scrofa, (wild) " })])).toBe(
      "eq(host_name,Sus%20scrofa%2C%20%28wild%29)",
    );
  });

  it("writes a numeric row as an inclusive range, one-sided when a bound is empty", () => {
    expect(advancedRowsClause([row({ column: "genome_length", kind: "numeric", from: "1000", to: "2000" })])).toBe(
      "and(gt(genome_length,1000),lt(genome_length,2000))",
    );
    expect(advancedRowsClause([row({ column: "gc_content", kind: "numeric", from: " 40.5 " })])).toBe(
      "gt(gc_content,40.5)",
    );
    expect(advancedRowsClause([row({ column: "collection_year", kind: "numeric", to: "2020" })])).toBe(
      "lt(collection_year,2020)",
    );
  });

  it("writes a date row as ISO instants", () => {
    expect(advancedRowsClause([row({ column: "date_inserted", kind: "date", from: "2024", to: "2024-02" })])).toBe(
      "and(gt(date_inserted,2024-01-01T00%3A00%3A00Z),lt(date_inserted,2024-02-29T23%3A59%3A59Z))",
    );
    expect(advancedRowsClause([row({ column: "completion_date", kind: "date", to: "2025-06-15" })])).toBe(
      "lt(completion_date,2025-06-15T23%3A59%3A59Z)",
    );
  });

  it("matches a collection date row at the record's own precision, like the main form", () => {
    expect(
      advancedRowsClause([row({ column: "collection_date", kind: "date", from: "2024-01-01", to: "2026-12-31" })]),
    ).toBe(ticketDateClause);
  });

  it("negates the first filled row when it is NOT, like every other NOT row", () => {
    expect(advancedRowsClause([{ ...human, op: "NOT" }])).toBe("not(eq(host_group,Human))");
    expect(advancedRowsClause([{ ...human, op: "NOT" }, h5n1])).toBe(
      "and(not(eq(host_group,Human)),eq(subtype,H5N1))",
    );
    expect(advancedRowsClause([{ ...human, op: "NOT" }, { ...h5n1, op: "OR" }])).toBe(
      "or(not(eq(host_group,Human)),eq(subtype,H5N1))",
    );
    // The same negation the later rows get.
    expect(advancedRowsClause([h5n1, { ...human, op: "NOT" }])).toBe(
      "and(eq(subtype,H5N1),not(eq(host_group,Human)))",
    );
  });

  it("negates the first filled row when empty rows come before it", () => {
    const empty = row({ op: "AND", column: "subtype", kind: "str", value: "" });
    expect(advancedRowsClause([empty, { ...human, op: "NOT" }])).toBe("not(eq(host_group,Human))");
    expect(advancedRowsClause([empty, { ...human, op: "NOT" }, { ...h5n1, op: "OR" }])).toBe(
      "or(not(eq(host_group,Human)),eq(subtype,H5N1))",
    );
  });

  it("gives the first filled row's AND or OR nothing to join, so it changes nothing", () => {
    expect(advancedRowsClause([{ ...human, op: "OR" }])).toBe("eq(host_group,Human)");
    expect(advancedRowsClause([{ ...human, op: "OR" }, h5n1])).toBe("and(eq(host_group,Human),eq(subtype,H5N1))");
    expect(advancedRowsClause([{ ...human, op: "AND" }, h5n1])).toBe("and(eq(host_group,Human),eq(subtype,H5N1))");
  });

  it("makes OR a real two-operand or()", () => {
    const clause = advancedRowsClause([human, { ...h5n1, op: "OR" }]);
    expect(clause).toBe("or(eq(host_group,Human),eq(subtype,H5N1))");
    expect(validateRql("genome", clause ?? "")).toBe(clause);
  });

  it("makes NOT an AND with the negated row", () => {
    expect(advancedRowsClause([human, { ...h5n1, op: "NOT" }])).toBe(
      "and(eq(host_group,Human),not(eq(subtype,H5N1)))",
    );
    expect(
      advancedRowsClause([human, row({ op: "NOT", column: "genome_length", kind: "numeric", from: "1", to: "9" })]),
    ).toBe("and(eq(host_group,Human),not(and(gt(genome_length,1),lt(genome_length,9))))");
  });

  it("combines strictly left to right", () => {
    expect(advancedRowsClause([human, { ...h5n1, op: "OR" }, { ...usa, op: "AND" }])).toBe(
      "and(or(eq(host_group,Human),eq(subtype,H5N1)),eq(isolation_country,USA))",
    );
    expect(advancedRowsClause([human, { ...h5n1, op: "AND" }, { ...usa, op: "OR" }])).toBe(
      "or(and(eq(host_group,Human),eq(subtype,H5N1)),eq(isolation_country,USA))",
    );
    expect(advancedRowsClause([human, { ...h5n1, op: "OR" }, { ...usa, op: "NOT" }])).toBe(
      "and(or(eq(host_group,Human),eq(subtype,H5N1)),not(eq(isolation_country,USA)))",
    );
  });

  it("flattens a run of the same operator, which reads the same and nests less", () => {
    expect(advancedRowsClause([human, { ...h5n1, op: "AND" }, { ...usa, op: "NOT" }])).toBe(
      "and(eq(host_group,Human),eq(subtype,H5N1),not(eq(isolation_country,USA)))",
    );
    expect(advancedRowsClause([human, { ...h5n1, op: "OR" }, { ...usa, op: "OR" }])).toBe(
      "or(eq(host_group,Human),eq(subtype,H5N1),eq(isolation_country,USA))",
    );
  });

  it("skips empty rows wherever they are", () => {
    const empty = row({ op: "OR", column: "subtype", kind: "str", value: "" });
    expect(advancedRowsClause([empty, human, empty, { ...h5n1, op: "OR" }])).toBe(
      "or(eq(host_group,Human),eq(subtype,H5N1))",
    );
  });
});

describe("fluDateErrors", () => {
  it("finds nothing in the default state or valid dates", () => {
    expect(errorsFor({})).toEqual([]);
    expect(
      errorsFor({
        collectionDateFrom: "2024",
        collectionDateTo: "2024-03",
        submissionDateFrom: "2024-05-17",
        submissionDateTo: "2024-05-17",
      }),
    ).toEqual([]);
  });

  it("names each malformed date field", () => {
    expect(errorsFor({ collectionDateFrom: "2024-13" })).toEqual([
      "Collected From must be YYYY, YYYY-MM or YYYY-MM-DD.",
    ]);
    expect(errorsFor({ collectionDateTo: "2023-02-29" })).toEqual([
      "Collected To must be YYYY, YYYY-MM or YYYY-MM-DD.",
    ]);
    expect(errorsFor({ submissionDateFrom: "01/01/2024" })).toEqual([
      "Submitted From must be YYYY, YYYY-MM or YYYY-MM-DD.",
    ]);
    expect(errorsFor({ submissionDateTo: "2024-1" })).toEqual([
      "Submitted To must be YYYY, YYYY-MM or YYYY-MM-DD.",
    ]);
  });

  it("trims before checking", () => {
    expect(errorsFor({ collectionDateFrom: " 2024-01-01 ", submissionDateTo: "  " })).toEqual([]);
  });

  it("reports From later than To, comparing the expanded bounds", () => {
    expect(errorsFor({ collectionDateFrom: "2026-01-01", collectionDateTo: "2024-12-31" })).toEqual([
      "Collected From must not be later than Collected To.",
    ]);
    expect(errorsFor({ collectionDateFrom: "2024-06", collectionDateTo: "2024-05-31" })).toEqual([
      "Collected From must not be later than Collected To.",
    ]);
    expect(errorsFor({ submissionDateFrom: "2025", submissionDateTo: "2024" })).toEqual([
      "Submitted From must not be later than Submitted To.",
    ]);
    expect(errorsFor({ collectionDateFrom: "2024-05", collectionDateTo: "2024-05" })).toEqual([]);
  });

  it("does not compare a bound that is malformed", () => {
    expect(errorsFor({ collectionDateFrom: "2026-01-01", collectionDateTo: "20" })).toEqual([
      "Collected To must be YYYY, YYYY-MM or YYYY-MM-DD.",
    ]);
  });

  describe("additional criteria rows", () => {
    function rowErrors(...rows: FluAdvancedRow[]): string[] {
      return errorsFor({ advanced: rows });
    }

    it("reports an unknown field and a wrong kind by row number", () => {
      expect(rowErrors(row({ column: "nope", kind: "str", value: "x" }))).toEqual([
        "Additional criteria row 1: nope is not a field you can search.",
      ]);
      expect(
        rowErrors(
          row({ column: "subtype", kind: "str", value: "H5N1" }),
          row({ column: "genome_length", kind: "str", value: "1000" }),
        ),
      ).toEqual(["Additional criteria row 2: Size is searched by a number range."]);
      expect(rowErrors(row({ column: "subtype", kind: "date", from: "2024" }))).toEqual([
        "Additional criteria row 1: Subtype is searched by text.",
      ]);
      expect(rowErrors(row({ column: "collection_date_dr", kind: "date", from: "2024" }))).toEqual([
        "Additional criteria row 1: collection_date_dr is not a field you can search.",
      ]);
    });

    it("ignores empty rows, whatever their field", () => {
      expect(rowErrors(row({ column: "nope", kind: "str", value: "" }), row({ column: "nope", kind: "numeric" }))).toEqual([]);
    });

    it("reports a numeric bound that is not a number, and From greater than To", () => {
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "1e3" }))).toEqual([
        "Additional criteria row 1: Size From must be a whole number.",
      ]);
      expect(rowErrors(row({ column: "gc_content", kind: "numeric", from: "1", to: "abc" }))).toEqual([
        "Additional criteria row 1: GC Content To must be a number.",
      ]);
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "20", to: "3" }))).toEqual([
        "Additional criteria row 1: Size From must not be greater than To.",
      ]);
      expect(rowErrors(row({ column: "gc_content", kind: "numeric", from: "-1.5", to: "-1.5" }))).toEqual([]);
    });

    it("takes only whole numbers for an integer field, which the Data API rejects decimals on", () => {
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "1000.5" }))).toEqual([
        "Additional criteria row 1: Size From must be a whole number.",
      ]);
      expect(rowErrors(row({ column: "collection_year", kind: "numeric", from: "2020", to: "2020.5" }))).toEqual([
        "Additional criteria row 1: Collection Year To must be a whole number.",
      ]);
      expect(rowErrors(row({ column: "taxon_id", kind: "numeric", from: "11320", to: "11320" }))).toEqual([]);
      expect(rowErrors(row({ column: "gc_content", kind: "numeric", from: "40.5", to: "45" }))).toEqual([]);
    });

    it("takes a whole number up to the largest the Data API reads exactly, and no bigger", () => {
      const range = "a whole number between -9,007,199,254,740,991 and 9,007,199,254,740,991";
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "123456789012345" }))).toEqual([]);
      expect(
        rowErrors(row({ column: "genome_length", kind: "numeric", from: "9007199254740991", to: "9007199254740991" })),
      ).toEqual([]);
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "-9007199254740991" }))).toEqual([]);
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "9007199254740992" }))).toEqual([
        `Additional criteria row 1: Size From must be ${range}.`,
      ]);
      expect(rowErrors(row({ column: "taxon_id", kind: "numeric", from: "12345678901234567890" }))).toEqual([
        `Additional criteria row 1: NCBI Taxon ID From must be ${range}.`,
      ]);
      // 22 digits would be written as 1e+21, which the Data API rejects.
      expect(
        rowErrors(row({ column: "genome_length", kind: "numeric", from: "1", to: "1000000000000000000000" })),
      ).toEqual([`Additional criteria row 1: Size To must be ${range}.`]);
      expect(rowErrors(row({ column: "genome_length", kind: "numeric", from: "-9007199254740992" }))).toEqual([
        `Additional criteria row 1: Size From must be ${range}.`,
      ]);
    });

    it("reports a malformed date bound, and From later than To", () => {
      expect(rowErrors(row({ column: "completion_date", kind: "date", to: "2024-02-30" }))).toEqual([
        "Additional criteria row 1: Completion Date To must be YYYY, YYYY-MM or YYYY-MM-DD.",
      ]);
      expect(rowErrors(row({ column: "collection_date", kind: "date", from: "2025", to: "2024-12" }))).toEqual([
        "Additional criteria row 1: Collection Date From must not be later than To.",
      ]);
    });
  });
});
