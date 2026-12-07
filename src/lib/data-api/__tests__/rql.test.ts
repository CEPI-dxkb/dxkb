import { describe, expect, it } from "vitest";
import {
  eq,
  keywordClauses,
  maxRqlInValues,
  maxRqlLength,
  parseRql,
  serializeRql,
  taxonomyKeywordClause,
  upstreamRql,
  validateRql,
} from "../rql";
import type { RqlIn } from "../rql";

describe("typed RQL", () => {
  it("round-trips structural predicates and field types", () => {
    expect(
      parseRql("genome", "and(eq(genome_id,83332.12),ge(genome_length,1000))"),
    ).toEqual({
      operator: "and",
      operands: [
        { operator: "eq", field: "genome_id", value: "83332.12" },
        { operator: "ge", field: "genome_length", value: 1000 },
      ],
    });
  });

  it("quotes tokenized phrase fields and safely encodes delimiters", () => {
    expect(eq("strain", "strain", "A/B, isolate (one)")).toBe(
      "eq(strain,\"A%2FB%2C%20isolate%20%28one%29\")",
    );
    expect(eq("surveillance", "pathogen_test_type", "RAT/antigen")).toBe(
      "eq(pathogen_test_type,\"RAT%2Fantigen\")",
    );
    expect(eq("serology", "test_type", "neutralizing antibody")).toBe(
      "eq(test_type,neutralizing%20antibody)",
    );
  });

  it("quotes a string value with a colon, which Solr reads as a field separator", () => {
    // Unquoted, the Data API builds `culture_collection:FDA:FDAARGOS_855` and
    // answers HTTP 400; quoted, it matches the value.
    expect(eq("genome", "culture_collection", "FDA:FDAARGOS_855")).toBe(
      'eq(culture_collection,"FDA%3AFDAARGOS_855")',
    );
    expect(
      validateRql("genome", 'eq(culture_collection,"FDA%3AFDAARGOS_855")'),
    ).toBe('eq(culture_collection,"FDA%3AFDAARGOS_855")');
    expect(
      serializeRql("genome", {
        operator: "in",
        field: "culture_collection",
        values: ["ATCC:VR-1679", "FDA:FDAARGOS_855"],
      }),
    ).toBe(
      'in(culture_collection,("ATCC%3AVR-1679","FDA%3AFDAARGOS_855"))',
    );
    // Even on a field that is never quoted: quoting changes what Serology's
    // `test_type` matches (unquoted "HI/H5" 6,147 rows, quoted 4,169), so its
    // whitespace stays bare, but a bare colon is always HTTP 400.
    expect(eq("serology", "test_type", "HI:H5")).toBe(
      'eq(test_type,"HI%3AH5")',
    );
    expect(eq("serology", "test_type", "HI/H5 titer")).toBe(
      "eq(test_type,HI%2FH5%20titer)",
    );
    // A date keeps its unquoted form; only string values change.
    expect(
      serializeRql("genome", {
        operator: "gt",
        field: "completion_date",
        value: "2020-01-01T00:00:00Z",
      }),
    ).toBe("gt(completion_date,2020-01-01T00%3A00%3A00Z)");
  });

  it("serializes nested expressions", () => {
    expect(
      serializeRql("epitope", {
        operator: "or",
        operands: [
          { operator: "eq", field: "epitope_type", value: "Linear peptide" },
          { operator: "keyword", value: "influenza" },
        ],
      }),
    ).toBe('or(eq(epitope_type,"Linear%20peptide"),keyword(influenza))');
  });

  it.each([
    "genome_amr",
    "genome_feature",
    "genome_sequence",
    "protein_feature",
    "protein_structure",
  ] as const)("validates Genome relationship predicates for %s", (resource) => {
    const rql =
      "genome(and(gt(completion_date,NOW-1YEARS),ne(genome_status,Deprecated)))";

    expect(validateRql(resource, rql)).toBe(rql);
  });

  it("validates the PPI Genome relationship target", () => {
    const rql =
      "genome(to(genome_id_a),and(eq(taxon_lineage_ids,561),ne(genome_status,Deprecated)))";

    expect(validateRql("ppi", rql)).toBe(rql);
    expect(() =>
      validateRql("ppi", "genome(to(genome_id_b),eq(taxon_lineage_ids,561))"),
    ).toThrow(/genome_id_a/);
  });

  it("validates the Strain Genome relationship target", () => {
    expect(
      validateRql(
        "strain",
        "and(eq(genome_ids,*),genome(to(genome_ids),eq(taxon_lineage_ids,561)))",
      ),
    ).toBe(
      "and(eq(genome_ids,%2A),genome(to(genome_ids),eq(taxon_lineage_ids,561)))",
    );
    expect(() =>
      validateRql("strain", "genome(eq(taxon_lineage_ids,561))"),
    ).toThrow(/strain genome requires to\(genome_ids\)/);
    expect(() =>
      serializeRql("strain", {
        operator: "genome",
        operand: { operator: "eq", field: "genus", value: "Influenza" },
      }),
    ).toThrow(/strain genome requires target genome_ids/);
  });

  it("rejects Genome relationships for unsupported resources and fields", () => {
    expect(() =>
      validateRql("epitope", "genome(eq(genome_status,Complete))"),
    ).toThrow(/Unsupported RQL operator: genome/);
    expect(() =>
      validateRql("genome_feature", "genome(eq(secret,value))"),
    ).toThrow(/Field secret is not allowed for genome/);
  });

  it.each([
    "select(genome_id)",
    "sort(+genome_id)",
    "limit(200)",
    "facet(genus)",
  ])("rejects transport operator %s", (rql) => {
    expect(() => validateRql("genome", rql)).toThrow(/not allowed/);
  });

  it("accepts wildcard equality for numeric fields", () => {
    expect(validateRql("taxonomy", "eq(taxon_id,*)")).toBe(
      "eq(taxon_id,%2A)",
    );
    expect(() => validateRql("taxonomy", "gt(taxon_id,*)")).toThrow(
      /numeric value is invalid/i,
    );
  });

  it("enforces each field's allowed operators", () => {
    expect(() => validateRql("genome", "gt(genome_id,1.1)")).toThrow(
      /Operator gt is not allowed/,
    );
    expect(validateRql("genome", "ge(genome_length,1000)")).toBe(
      "ge(genome_length,1000)",
    );
    expect(validateRql("genome_feature", "gt(na_length,100)")).toBe(
      "gt(na_length,100)",
    );
    expect(
      validateRql("protein_structure", "ge(date_inserted,2020-01-01)"),
    ).toBe("ge(date_inserted,2020-01-01)");
  });

  it("rejects unknown fields, malformed input, and excessive nesting", () => {
    expect(() => validateRql("genome", "eq(secret,x)")).toThrow(/not allowed/);
    expect(() => validateRql("genome", "eq(genome_id,x")).toThrow(/Malformed/);
    const nested = `${"not(".repeat(14)}eq(genome_id,x)${")".repeat(14)}`;
    expect(() => validateRql("genome", nested)).toThrow(/too deep/);
  });

  describe("in(...) argument-list validation", () => {
    it("accepts a single value", () => {
      expect(parseRql("genome", "in(genome_id,(83332.12))")).toEqual({
        operator: "in",
        field: "genome_id",
        values: ["83332.12"],
      });
    });

    it(`accepts the ${maxRqlInValues.toLocaleString()}-value boundary`, () => {
      const values = Array.from({ length: maxRqlInValues }, (_, i) =>
        String(i),
      );
      const rql = `in(genome_id,(${values.join(",")}))`;
      const parsed = parseRql("genome", rql) as RqlIn;
      expect(parsed.values).toHaveLength(maxRqlInValues);
      expect(parsed.values[0]).toBe("0");
      expect(parsed.values.at(-1)).toBe(String(maxRqlInValues - 1));
    });

    it(`rejects ${(maxRqlInValues + 1).toLocaleString()} values`, () => {
      const values = Array.from({ length: maxRqlInValues + 1 }, (_, i) =>
        String(i),
      );
      const rql = `in(genome_id,(${values.join(",")}))`;
      expect(() => parseRql("genome", rql)).toThrow(/1 to 500 values/);
    });

    // `splitArguments("")` returns [""], so an empty in(...) must not pass the
    // "at least one value" check with a phantom empty value.
    it("rejects an empty argument list on a string field", () => {
      expect(() => parseRql("genome", "in(genome_id,())")).toThrow(
        /1 to 500 values/,
      );
    });

    it("rejects a whitespace-only argument list", () => {
      expect(() => parseRql("genome", "in(genome_id,(   ))")).toThrow(
        /1 to 500 values/,
      );
    });

    // A blank slot between commas survives splitArguments as an unquoted ""
    // element, so the length check alone cannot catch it.
    it("rejects an embedded blank element on a string field", () => {
      expect(() => parseRql("genome", "in(genome_id,(1.1,,2.2))")).toThrow(
        /1 to 500 values/,
      );
    });

    it("rejects an embedded blank element on a numeric field", () => {
      expect(() => parseRql("genome", "in(genome_length,(1,,3))")).toThrow(
        /1 to 500 values/,
      );
    });

    it("rejects a leading stray comma", () => {
      expect(() => parseRql("genome", "in(genome_id,(,1,2))")).toThrow(
        /1 to 500 values/,
      );
    });

    it("rejects a trailing stray comma", () => {
      expect(() => parseRql("genome", "in(genome_id,(1,2,))")).toThrow(
        /1 to 500 values/,
      );
    });

    it("round-trips explicit empty and mixed string values", () => {
      for (const expression of [
        { operator: "in", field: "genome_id", values: [""] },
        { operator: "in", field: "genome_id", values: ["1.1", "", "2.2"] },
      ] satisfies RqlIn[]) {
        const serialized = serializeRql("genome", expression);
        expect(parseRql("genome", serialized)).toEqual(expression);
        expect(validateRql("genome", serialized)).toBe(serialized);
      }
    });

    it("writes an empty value as \"\" even for a field that is never quoted", () => {
      // "" has no unquoted form: the Data API answers `eq(test_type,)` with
      // HTTP 400 and `eq(test_type,"")` with the records whose value is
      // empty, a facet's "(empty)" bucket. A non-empty value stays unquoted.
      for (const expression of [
        { operator: "in", field: "test_type", values: [""] },
        { operator: "in", field: "test_type", values: ["ELISA", ""] },
      ] satisfies RqlIn[]) {
        const serialized = serializeRql("serology", expression);
        expect(parseRql("serology", serialized)).toEqual(expression);
        expect(validateRql("serology", serialized)).toBe(serialized);
      }
      expect(eq("serology", "test_type", "")).toBe('eq(test_type,"")');
      expect(eq("serology", "test_type", "ELISA/NP")).toBe(
        "eq(test_type,ELISA%2FNP)",
      );
    });
  });
});

describe("keywordClauses", () => {
  it("sends one clause per word, as legacy BV-BRC's search box does", () => {
    expect(keywordClauses(" coli  Salmonella ", "exact")).toEqual([
      "keyword(coli)",
      "keyword(Salmonella)",
    ]);
    expect(keywordClauses("influenza virus")).toEqual([
      "keyword(influenza%2A)",
      "keyword(virus%2A)",
    ]);
    expect(keywordClauses("  ", "exact")).toEqual([]);
  });

  it("keeps a quoted word's quotes through RQL validation", () => {
    expect(keywordClauses('"Rv0001"', "exact")).toEqual([
      "keyword(%22Rv0001%22)",
    ]);
    expect(validateRql("genome", "keyword(%22Rv0001%22)")).toBe(
      "keyword(%22Rv0001%22)",
    );
  });

  it.each([
    ["a quoted phrase", '"DNA polymerase"', "exact", ["keyword(%22DNA%20polymerase%22)"]],
    [
      "a quoted phrase beside a word, which alone takes the prefix",
      '"DNA polymerase" coli',
      "prefix",
      ["keyword(%22DNA%20polymerase%22)", "keyword(coli%2A)"],
    ],
    ["a quoted word, without a prefix", '"Rv0001"', "prefix", ["keyword(%22Rv0001%22)"]],
    [
      "a quote left open, closed at the end of the text",
      'coli "DNA polymerase',
      "exact",
      ["keyword(coli)", "keyword(%22DNA%20polymerase%22)"],
    ],
    [
      "a phrase's surrounding and repeated spaces",
      '"  DNA   polymerase "',
      "exact",
      ["keyword(%22DNA%20polymerase%22)"],
    ],
    ["empty quotes", '"" coli " "', "exact", ["keyword(coli)"]],
    [
      "a quote that opens inside a word",
      'Rv0001"DNA polymerase"',
      "exact",
      ["keyword(Rv0001)", "keyword(%22DNA%20polymerase%22)"],
    ],
  ] as const)("keeps %s as one clause", (_label, keyword, mode, expected) => {
    expect(keywordClauses(keyword, mode)).toEqual(expected);
  });

  it.each([
    [
      "Solr's NOT",
      "kinase NOT hypothetical",
      "exact",
      ["keyword(kinase)", "not(keyword(hypothetical))"],
    ],
    [
      "Solr's OR, each term prefixed",
      "coli OR Salm",
      "prefix",
      ["or(keyword(coli%2A),keyword(Salm%2A))"],
    ],
    ["a trailing operator", "coli AND", "exact", ["keyword(coli)"]],
    [
      "a field-like word",
      "GO:0003677",
      "exact",
      ["keyword(GO)", "keyword(0003677)"],
    ],
    ["a lone slash", "/", "exact", []],
  ] as const)("reads %s", (_label, keyword, mode, expected) => {
    expect(keywordClauses(keyword, mode)).toEqual(expected);
  });
});

describe("taxonomyKeywordClause", () => {
  // Taxonomy's keyword field holds `taxon_name` but not `other_names`, where
  // abbreviations such as "SARS-CoV-2" live.
  it.each([
    [
      "a hyphenated abbreviation",
      "SARS-CoV-2",
      "or(and(keyword(SARS),keyword(CoV),keyword(2)),eq(other_names,%22SARS%20CoV%202%22))",
    ],
    [
      "the search page's normalized form, whose quoted digit is one word",
      'SARS CoV "2"',
      "or(and(keyword(SARS),keyword(CoV),keyword(%222%22)),eq(other_names,%22SARS%20CoV%202%22))",
    ],
    [
      "an abbreviation ending in a digit",
      "HIV-1",
      "or(and(keyword(HIV),keyword(1)),eq(other_names,%22HIV%201%22))",
    ],
    [
      "one word",
      "influenza",
      "or(keyword(influenza),eq(other_names,%22influenza%22))",
    ],
    [
      "words with repeated spaces",
      "  Ebola   virus ",
      "or(and(keyword(Ebola),keyword(virus)),eq(other_names,%22Ebola%20virus%22))",
    ],
    [
      "lowercase operator words, which Solr reads as words",
      "a or b",
      "or(and(keyword(a),keyword(or),keyword(b)),eq(other_names,%22a%20or%20b%22))",
    ],
  ])("also matches other_names for %s", (_label, keyword, expected) => {
    expect(taxonomyKeywordClause(keyword, "exact")).toBe(expected);
  });

  it("keeps the keyword mode for the keyword words, not for the other_names phrase", () => {
    expect(taxonomyKeywordClause("influenza virus")).toBe(
      "or(and(keyword(influenza%2A),keyword(virus%2A)),eq(other_names,%22influenza%20virus%22))",
    );
  });

  it.each([
    ["a negated word", "coli -Salmonella", "and(keyword(coli),not(keyword(Salmonella)))"],
    ["NOT", "kinase NOT hypothetical", "and(keyword(kinase),not(keyword(hypothetical)))"],
    ["a quoted phrase", '"quoted phrase"', "keyword(%22quoted%20phrase%22)"],
    ["OR", "a OR b", "or(keyword(a),keyword(b))"],
    ["AND", "a AND b", "and(keyword(a),keyword(b))"],
    ["a wildcard", "E*", "keyword(E%2A)"],
    ["a single-character wildcard", "E?", "keyword(E%3F)"],
    ["a pipe", "fig|83332", "keyword(fig%7C83332)"],
  ])("leaves the keyword clause unchanged for %s", (_label, keyword, expected) => {
    expect(taxonomyKeywordClause(keyword, "exact")).toBe(expected);
    const clauses = keywordClauses(keyword, "exact");
    expect(expected).toBe(
      clauses.length === 1 ? clauses[0] : `and(${clauses.join(",")})`,
    );
  });

  it.each(["", "  ", '""', "OR"])(
    "builds nothing from text without terms (%j)",
    (keyword) => {
      expect(taxonomyKeywordClause(keyword, "exact")).toBeUndefined();
    },
  );

  it("parses as taxonomy RQL and carries the phrase quotes as %22", () => {
    const clause = taxonomyKeywordClause("SARS-CoV-2", "exact") ?? "";
    // The Data API rejects a raw `"` in a POSTed multi-query ("Illegal
    // character in query string") and misreads one in a GET, so the phrase
    // travels as `%22`, as a keyword phrase does.
    expect(clause).not.toContain('"');
    expect(parseRql("taxonomy", clause)).toEqual({
      operator: "or",
      operands: [
        {
          operator: "and",
          operands: [
            { operator: "keyword", value: "SARS" },
            { operator: "keyword", value: "CoV" },
            { operator: "keyword", value: "2" },
          ],
        },
        { operator: "eq", field: "other_names", value: '"SARS CoV 2"' },
      ],
    });
    expect(upstreamRql(clause)).toBe(clause);
  });
});

describe("validateRql keyword values", () => {
  // Validation must keep keyword text as written, not re-quote or unquote it.
  it.each([
    ["unquoted words", "keyword(coli Salmonella)", "keyword(coli%20Salmonella)"],
    [
      "encoded unquoted words",
      "keyword(coli%20Salmonella)",
      "keyword(coli%20Salmonella)",
    ],
    ["a quoted word", 'keyword("Rv0001")', "keyword(%22Rv0001%22)"],
    [
      "a quoted phrase",
      'keyword("DNA polymerase")',
      "keyword(%22DNA%20polymerase%22)",
    ],
    [
      "an encoded quoted phrase",
      "keyword(%22DNA%20polymerase%22)",
      "keyword(%22DNA%20polymerase%22)",
    ],
    [
      "a quoted word beside a bare one",
      'keyword("Rv0001" coli)',
      "keyword(%22Rv0001%22%20coli)",
    ],
    ["a prefix", "keyword(Dnak*)", "keyword(Dnak%2A)"],
  ])("keeps %s as written", (_label, rql, expected) => {
    expect(validateRql("genome", rql)).toBe(expected);
    expect(validateRql("genome", expected)).toBe(expected);
  });

  it("still quotes a field value with whitespace", () => {
    expect(
      validateRql("genome", "and(keyword(coli Salmonella),eq(genome_name,E coli))"),
    ).toBe('and(keyword(coli%20Salmonella),eq(genome_name,"E%20coli"))');
  });

  it("rejects malformed percent encoding in a keyword", () => {
    expect(() => validateRql("genome", "keyword(%E0%A4%A)")).toThrow(
      "RQL contains invalid percent encoding.",
    );
  });
});

describe("upstreamRql", () => {
  // The Data API decodes each value, re-encodes it with encodeURIComponent
  // (which leaves `! ' ( ) ~` raw), and parses again, so those characters fail
  // however DXKB encodes them. The single-character wildcard matches them.
  it("swaps the characters the Data API cannot round-trip for a wildcard", () => {
    expect(
      upstreamRql(
        eq("genome_feature", "feature_id", "PATRIC.1173523.10.JQ434005.5'UTR.1.384.fwd"),
      ),
    ).toBe("eq(feature_id,PATRIC.1173523.10.JQ434005.5%3FUTR.1.384.fwd)");
    expect(upstreamRql(eq("serology", "sample_identifier", "262(1)S"))).toBe(
      "eq(sample_identifier,262%3F1%3FS)",
    );
    expect(upstreamRql("eq(feature_id,a%21b%7ec)")).toBe(
      "eq(feature_id,a%3Fb%3Fc)",
    );
  });

  it("rewrites every value of an in() list and leaves structure alone", () => {
    expect(
      upstreamRql(
        serializeRql("genome_feature", {
          operator: "in",
          field: "feature_id",
          values: ["fig|1173523.10.5'UTR.1", "fig|83332.12.peg.1"],
        }),
      ),
    ).toBe("in(feature_id,(fig%7C1173523.10.5%3FUTR.1,fig%7C83332.12.peg.1))");
  });

  it("leaves a quoted value as written, where a wildcard is unreliable", () => {
    const rql = validateRql(
      "genome",
      "and(eq(genome_id,83332.12),eq(isolation_source,Johne's disease))",
    );
    expect(rql).toBe(
      'and(eq(genome_id,83332.12),eq(isolation_source,"Johne%27s%20disease"))',
    );
    expect(upstreamRql(rql)).toBe(rql);
  });

  it("leaves keyword phrases and clauses without those characters unchanged", () => {
    for (const rql of [
      "keyword(%22DNA%20polymerase%22)",
      "and(eq(genome_id,83332.12),keyword(coli%2A))",
      "eq(feature_type,CDS)",
    ])
      expect(upstreamRql(rql)).toBe(rql);
  });
});

describe("parseRql input bounds and boolean values", () => {
  const rqlOfLength = (length: number) => {
    const shell = "eq(genome_id,)";
    return `eq(genome_id,${"1".repeat(length - shell.length)})`;
  };
  const lengthMessage = `RQL must be between 1 and ${String(maxRqlLength)} characters.`;

  it("accepts RQL up to its length bound and refuses empty or longer RQL", () => {
    expect(parseRql("genome", rqlOfLength(maxRqlLength))).toMatchObject({
      operator: "eq",
      field: "genome_id",
    });
    expect(() => parseRql("genome", rqlOfLength(maxRqlLength + 1))).toThrow(
      lengthMessage,
    );
    expect(() => parseRql("genome", "")).toThrow(lengthMessage);
  });

  it.each([
    ["true", true],
    ["false", false],
  ])("reads public=%s as a boolean, not a string", (text, value) => {
    expect(parseRql("genome", `eq(public,${text})`)).toEqual({
      operator: "eq",
      field: "public",
      value,
    });
  });

  it.each(["yes", "1", "TRUE", "%22true%22"])(
    "refuses the boolean value %j",
    (text) => {
      expect(() => parseRql("genome", `eq(public,${text})`)).toThrow(
        "RQL boolean value must be true or false.",
      );
    },
  );
});
