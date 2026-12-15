import { parseRql, validateRql } from "@/lib/data-api/rql";
import { featureListHref, genomeListHref } from "@/lib/views/hrefs";

import { buildInfluenzaSearch, eqClause, type FluSearchResult } from "../build-query";
import { applyFluChange } from "../normalize";
import { fluPresets } from "../options";
import { defaultFluSearchState, type FluSearchState } from "../types";

/** The live-verified ticket RQL (operator spike, section (c)): 16,063 genomes on alpha.bv-brc.org. */
const ticketRql =
  "and(eq(taxon_lineage_ids,2955291),eq(subtype,H5N1),eq(genome_status,Complete),ne(genome_status,Deprecated),or(and(eq(collection_date,%2F%5B0-9%5D%7B4%7D-0%5B1-9%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-0%5B1-9%5D-3%5B01%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-0%5B1-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-%5B12%5D%5B0-9%5D%7C%5B0-9%5D%7B4%7D-1%5B0-2%5D-3%5B01%5D%2F),gt(collection_date,2024-01-01),lt(collection_date,2026-12-31)),and(eq(collection_date,%2F%5B0-9%5D%7B4%7D-%5B0-9%5D%7B2%7D%2F),gt(collection_date,2024-01),lt(collection_date,2026-12)),and(eq(collection_date,%2F%5B0-9%5D%7B4%7D%2F),gt(collection_date,2024),lt(collection_date,2026))))";

/** Its collection-date clause. */
const ticketDateClause = ticketRql.slice(ticketRql.indexOf("or(and(eq(collection_date,"), -1);

/** The "H5N1 Outbreak 2024" preset applied to the default state: the ticket's own search. */
function ticketState(): FluSearchState {
  const preset = fluPresets.find((entry) => entry.id === "h5n1_2024");
  if (!preset) throw new Error("missing preset h5n1_2024");
  return applyFluChange(defaultFluSearchState, preset.apply);
}

/** The top-level operands of an `and(...)`, serialized, so two orders of the same clauses compare equal. */
function topLevelClauses(rql: string): string[] {
  const expression = parseRql("genome", rql);
  if (expression.operator !== "and") throw new Error(`expected and(), got ${expression.operator}`);
  return expression.operands.map((operand) => JSON.stringify(operand)).sort();
}

type OkResult = Extract<FluSearchResult, { ok: true }>;

function build(patch: Partial<FluSearchState> = {}): FluSearchResult {
  return buildInfluenzaSearch({ ...defaultFluSearchState, ...patch });
}

/** A successful build: its RQL is already the validator's canonical form and its href opens the list. */
function buildOk(patch: Partial<FluSearchState> = {}): OkResult {
  const result = build(patch);
  if (!result.ok) throw new Error(`expected ok, got: ${result.errors.join(" | ")}`);
  expect(validateRql("genome", result.rql)).toBe(result.rql);
  expect(result.href).toBe(genomeListHref({ rql: result.rql }));
  return result;
}

function buildErrors(patch: Partial<FluSearchState>): string[] {
  const result = build(patch);
  if (result.ok) throw new Error(`expected errors, got: ${result.rql}`);
  return result.errors;
}

describe("eqClause", () => {
  it("writes one eq clause, trimming the value", () => {
    expect(eqClause("host_group", "Human")).toBe("eq(host_group,Human)");
    expect(eqClause("host_group", "  Human ")).toBe("eq(host_group,Human)");
  });

  it("writes nothing for a blank value", () => {
    expect(eqClause("host_group", "")).toBeUndefined();
    expect(eqClause("host_group", " \t ")).toBeUndefined();
  });

  it("encodes a space, comma, parenthesis, percent or quote, and leaves * for the callers that reject it", () => {
    expect(eqClause("f", "Bar-headed Goose")).toBe("eq(f,Bar-headed%20Goose)");
    expect(eqClause("f", "A,B")).toBe("eq(f,A%2CB)");
    expect(eqClause("f", "(x)")).toBe("eq(f,%28x%29)");
    expect(eqClause("f", "50%")).toBe("eq(f,50%25)");
    expect(eqClause("f", '"q"')).toBe("eq(f,%22q%22)");
    expect(eqClause("f", "a*b")).toBe("eq(f,a*b)");
  });
});

describe("buildInfluenzaSearch, genome target", () => {
  it("builds the default Flu A search", () => {
    const result = buildOk();
    expect(result).toMatchObject({ ok: true, target: "genome" });
    expect(result.rql).toContain("eq(taxon_lineage_ids,2955291)");
    expect(result.rql).toContain("ne(genome_status,Deprecated)");
    expect(result.rql).toBe("and(eq(taxon_lineage_ids,2955291),ne(genome_status,Deprecated))");
    expect(result.href).toBe(genomeListHref({ rql: result.rql }));
  });

  it("leaves a lone taxon clause unwrapped when deprecated genomes are kept", () => {
    expect(buildOk({ excludeDeprecated: false }).rql).toBe("eq(taxon_lineage_ids,2955291)");
  });

  it("matches each virus type on its species taxon id", () => {
    expect(buildOk({ virusTypes: ["B"], excludeDeprecated: false }).rql).toBe(
      "eq(taxon_lineage_ids,2955465)",
    );
    expect(buildOk({ virusTypes: ["C"], excludeDeprecated: false }).rql).toBe(
      "eq(taxon_lineage_ids,2955935)",
    );
    expect(buildOk({ virusTypes: ["D"], excludeDeprecated: false }).rql).toBe(
      "eq(taxon_lineage_ids,2955744)",
    );
  });

  it("uses in() for several virus types", () => {
    expect(buildOk({ virusTypes: ["A", "B"] }).rql).toContain(
      "in(taxon_lineage_ids,(2955291,2955465))",
    );
    expect(buildOk({ virusTypes: ["A", "B", "C", "D"] }).rql).toContain(
      "in(taxon_lineage_ids,(2955291,2955465,2955935,2955744))",
    );
  });

  it("reports a search with no virus type instead of searching", () => {
    expect(buildErrors({ virusTypes: [] })).toEqual(["Select at least one virus type."]);
  });

  describe("subtypes and clades", () => {
    it("full subtype wins over H/N", () => {
      const { rql } = buildOk({ fullSubtype: ["H5N1"], haSubtype: ["3"], naSubtype: ["2"] });
      expect(rql).toContain("eq(subtype,H5N1)");
      expect(rql).not.toContain("h_type");
      expect(rql).not.toContain("n_type");
    });

    it("ANDs H and N and ORs within each", () => {
      const { rql } = buildOk({ haSubtype: ["5", "3"], naSubtype: ["1"] });
      expect(rql).toContain("or(eq(h_type,5),eq(h_type,3))");
      expect(rql).toContain("eq(n_type,1)");
      expect(rql).not.toContain("subtype");
    });

    it("ignores H and N when influenza A is not selected", () => {
      const { rql } = buildOk({ virusTypes: ["B"], haSubtype: ["5"], naSubtype: ["1"] });
      expect(rql).not.toContain("h_type");
      expect(rql).not.toContain("n_type");
    });

    it("ORs several full subtypes", () => {
      expect(buildOk({ fullSubtype: ["H5N1", "H3N2"] }).rql).toContain(
        "or(eq(subtype,H5N1),eq(subtype,H3N2))",
      );
    });

    it("ORs A and B subtypes, ANDs the rest", () => {
      const { rql } = buildOk({
        virusTypes: ["A", "B"],
        fullSubtype: ["H5N1"],
        fluBSubtype: ["Victoria"],
        hostGroup: "Human",
      });
      expect(rql).toContain("or(eq(subtype,H5N1),eq(subtype,Victoria))");
      expect(rql).toContain("eq(host_group,Human)");
      expect(rql.startsWith("and(")).toBe(true);
    });

    it("searches a B subtype on its own", () => {
      expect(buildOk({ virusTypes: ["B"], fluBSubtype: ["Victoria"] }).rql).toContain(
        "eq(subtype,Victoria)",
      );
    });

    it("ignores a B subtype when influenza B is not selected", () => {
      expect(buildOk({ virusTypes: ["A"], fluBSubtype: ["Victoria"] }).rql).not.toContain(
        "Victoria",
      );
    });

    it("adds one equality clause per clade field", () => {
      const { rql } = buildOk({
        h1CladeGlobal: "1A.3.3.2",
        h1CladeUs: "alpha",
        h3Clade: "3C.2a1b",
        h5Clade: "2.3.4.4b",
        subclade: "J.2",
      });
      expect(rql).toContain("eq(h1_clade_global,1A.3.3.2)");
      expect(rql).toContain("eq(h1_clade_us,alpha)");
      expect(rql).toContain("eq(h3_clade,3C.2a1b)");
      expect(rql).toContain("eq(h5_clade,2.3.4.4b)");
      expect(rql).toContain("eq(subclade,J.2)");
    });
  });

  describe("host and place", () => {
    it("quotes multi-word single-select values", () => {
      const { rql } = buildOk({ geographicGroup: "North America", hostGroup: "Non-human Mammal" });
      expect(rql).toContain('eq(geographic_group,"North%20America")');
      expect(rql).toContain('eq(host_group,"Non-human%20Mammal")');
    });

    it("ORs host names, quoting names with spaces, apostrophes and parentheses", () => {
      const { rql } = buildOk({
        hostName: ["Human", "Sus scrofa", "Bird's nest", "Anas platyrhynchos (mallard)"],
      });
      expect(rql).toContain(
        'or(eq(host_common_name,Human),eq(host_common_name,"Sus%20scrofa"),eq(host_common_name,"Bird%27s%20nest"),eq(host_common_name,"Anas%20platyrhynchos%20%28mallard%29"))',
      );
    });

    it("writes a single host name as one clause", () => {
      expect(buildOk({ hostName: ["Human"] }).rql).toContain("eq(host_common_name,Human)");
    });

    it("ORs countries and adds the state", () => {
      const { rql } = buildOk({
        isolationCountry: ["USA", "Viet Nam"],
        stateProvince: "New York",
      });
      expect(rql).toContain('or(eq(isolation_country,USA),eq(isolation_country,"Viet%20Nam"))');
      expect(rql).toContain('eq(state_province,"New%20York")');
    });
  });

  describe("text filters", () => {
    it("adds season, bioproject, source and passage", () => {
      const { rql } = buildOk({
        season: "2023-24",
        bioproject: "PRJNA1",
        isolationSource: "Nasal swab",
        passage: "Egg",
      });
      expect(rql).toContain("eq(season,2023-24)");
      expect(rql).toContain("eq(bioproject_accession,PRJNA1)");
      expect(rql).toContain('eq(isolation_source,"Nasal%20swab")');
      expect(rql).toContain("eq(passage,Egg)");
    });

    it("encodes a strain name so a slash or a comma cannot break the clause", () => {
      const { rql } = buildOk({ strainName: "A/swine/Iowa/A02524810/2020" });
      expect(rql).toContain("eq(genome_name,A%2Fswine%2FIowa%2FA02524810%2F2020)");
      expect(buildOk({ isolationSource: "blood, serum" }).rql).toContain(
        'eq(isolation_source,"blood%2C%20serum")',
      );
    });

    it("keeps the characters the legacy page stripped, except *, as values", () => {
      expect(() => buildOk({ strainName: "A/x (H1N1) 100% [pool] a|b" })).not.toThrow();
      expect(buildOk({ strainName: "100%" }).rql).toContain("eq(genome_name,100%25)");
    });

    it("round-trips a value with a colon, which the validator quotes", () => {
      expect(buildOk({ isolationSource: "Feces:pooled" }).rql).toContain(
        'eq(isolation_source,"Feces%3Apooled")',
      );
    });

    it("reports a * in the strain name instead of searching with a wildcard", () => {
      expect(buildErrors({ strainName: "*" })).toEqual(["Strain name cannot contain '*' or '?'."]);
      expect(buildErrors({ strainName: "A/swine*" })).toEqual(["Strain name cannot contain '*' or '?'."]);
    });

    it("reports a ? in the strain name, which the Data API reads as a single-character wildcard", () => {
      expect(buildErrors({ strainName: "A?H5N1" })).toEqual(["Strain name cannot contain '*' or '?'."]);
      expect(buildErrors({ strainName: "?" })).toEqual(["Strain name cannot contain '*' or '?'."]);
    });

    it("reports a * in the BioProject instead of searching with a wildcard", () => {
      expect(buildErrors({ bioproject: "PRJNA*" })).toEqual(["BioProject cannot contain '*' or '?'."]);
    });

    it("reports a ? in the BioProject", () => {
      expect(buildErrors({ bioproject: "PRJNA?" })).toEqual(["BioProject cannot contain '*' or '?'."]);
    });

    it("trims values and skips empty ones", () => {
      const { rql } = buildOk({
        strainName: "   ",
        season: "  2023-24  ",
        hostName: ["", " "],
        passage: "",
      });
      expect(rql).toBe(
        "and(eq(taxon_lineage_ids,2955291),eq(season,2023-24),ne(genome_status,Deprecated))",
      );
    });
  });

  describe("accessions", () => {
    it("uses eq for one accession", () => {
      expect(buildOk({ accessions: "cy098641.1" }).rql).toContain(
        "eq(genbank_accessions,CY098641)",
      );
    });

    it("uses in() for several, unquoted, upper-cased and without versions", () => {
      expect(buildOk({ accessions: "cy098641.1, CY098642;cy098641\nPZ153794" }).rql).toContain(
        "in(genbank_accessions,(CY098641,CY098642,PZ153794))",
      );
    });

    it("reports a * in an accession instead of searching with a wildcard", () => {
      expect(buildErrors({ accessions: "CY1*" })).toEqual(["Accessions cannot contain '*' or '?'."]);
      expect(buildErrors({ accessions: "CY098641, *" })).toEqual([
        "Accessions cannot contain '*' or '?'.",
      ]);
    });

    it("reports a ? in an accession, which the Data API reads as a single-character wildcard", () => {
      expect(buildErrors({ accessions: "CY09864?" })).toEqual(["Accessions cannot contain '*' or '?'."]);
      expect(buildErrors({ accessions: "CY098641, ?" })).toEqual(["Accessions cannot contain '*' or '?'."]);
    });

    it("accepts exactly the most the validator allows", () => {
      const accessions = Array.from({ length: 500 }, (_, index) => `A${String(index)}`).join(",");
      expect(build({ accessions }).ok).toBe(true);
    });

    it("rejects more accessions than one in() takes", () => {
      const accessions = Array.from({ length: 600 }, (_, index) => `A${String(index)}`).join(",");
      const errors = buildErrors({ accessions });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("500");
      expect(errors[0]).toContain("600");
    });
  });

  describe("complete genome and length", () => {
    it("adds the Complete status", () => {
      expect(buildOk({ completeGenome: true }).rql).toContain("eq(genome_status,Complete)");
    });

    it("leaves the Complete status out otherwise", () => {
      expect(buildOk().rql).not.toContain("Complete");
    });

    it("adds an inclusive length range", () => {
      expect(buildOk({ lengthFrom: "1000", lengthTo: "2000" }).rql).toContain(
        "and(gt(genome_length,1000),lt(genome_length,2000))",
      );
    });

    it("adds a one-sided length range", () => {
      expect(buildOk({ lengthFrom: " 1000 " }).rql).toContain("gt(genome_length,1000)");
      expect(buildOk({ lengthTo: "2000" }).rql).toContain("lt(genome_length,2000)");
      expect(buildOk({ lengthTo: "2000" }).rql).not.toContain("gt(");
    });

    it("skips the length range, without an error, while Complete genome only is on", () => {
      const { rql } = buildOk({ completeGenome: true, lengthFrom: "1000", lengthTo: "abc" });
      expect(rql).toContain("eq(genome_status,Complete)");
      expect(rql).not.toContain("genome_length");
    });

    it("reports a length that is not a whole number instead of searching", () => {
      for (const lengthFrom of ["abc", "12.5", "-3", "1e3", "12abc"]) {
        const errors = buildErrors({ lengthFrom });
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("From");
      }
      expect(buildErrors({ lengthTo: "many" })[0]).toContain("To");
    });

    it("reports both bounds when both are invalid", () => {
      expect(buildErrors({ lengthFrom: "a", lengthTo: "b" })).toHaveLength(2);
    });

    it("reports From greater than To instead of searching", () => {
      expect(buildErrors({ lengthFrom: "2000", lengthTo: "1000" })).toEqual([
        "Genome length From must not be greater than To.",
      ]);
      expect(buildErrors({ lengthFrom: "10000", lengthTo: "9999" })).toHaveLength(1);
    });

    it("accepts equal length bounds", () => {
      expect(buildOk({ lengthFrom: "1000", lengthTo: "1000" }).rql).toContain(
        "and(gt(genome_length,1000),lt(genome_length,1000))",
      );
    });

    it("does not compare a bound that is invalid", () => {
      expect(buildErrors({ lengthFrom: "2000", lengthTo: "x" })).toEqual([
        "Genome length To must be a whole number.",
      ]);
    });

    it("ignores From greater than To while Complete genome only is on", () => {
      expect(buildOk({ completeGenome: true, lengthFrom: "2000", lengthTo: "1000" }).rql).not.toContain(
        "genome_length",
      );
    });
  });

  describe("segments", () => {
    it("adds one in() per selected segment, each with its name and number", () => {
      const { rql } = buildOk({ segments: ["HA", "NA"] });
      expect(rql).toContain("in(segment,(HA,4))");
      expect(rql).toContain("in(segment,(NA,6))");
    });

    it("adds no segment clause when none is selected", () => {
      expect(buildOk().rql).not.toContain("segment");
    });
  });

  it("ANDs the clauses in the legacy order", () => {
    const { rql } = buildOk({
      virusTypes: ["A", "B"],
      haSubtype: ["5"],
      naSubtype: ["1"],
      h5Clade: "2.3.4.4b",
      fluBSubtype: ["Victoria"],
      hostGroup: "Avian",
      hostName: ["Chicken"],
      geographicGroup: "Asia",
      isolationCountry: ["China"],
      stateProvince: "Hubei",
      season: "2023-24",
      strainName: "A/chicken/1",
      accessions: "CY1",
      bioproject: "PRJNA1",
      isolationSource: "Swab",
      passage: "Egg",
      completeGenome: true,
      segments: ["HA"],
    });
    const markers = [
      "taxon_lineage_ids",
      "h_type",
      "n_type",
      "h5_clade",
      "subtype,Victoria",
      "host_group",
      "host_common_name",
      "geographic_group",
      "isolation_country",
      "state_province",
      "season",
      "genome_status,Deprecated",
      "genome_name",
      "genbank_accessions",
      "bioproject_accession",
      "isolation_source",
      "passage",
      "genome_status,Complete",
      "segment",
    ];
    const positions = markers.map((marker) => rql.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("writes the five clades in the legacy order", () => {
    const { rql } = buildOk({
      subclade: "J.2",
      h5Clade: "2.3.4.4b",
      h3Clade: "3C.2a1b",
      h1CladeUs: "alpha",
      h1CladeGlobal: "1A.3.3.2",
    });
    const positions = ["h1_clade_global", "h1_clade_us", "h3_clade", "h5_clade", "subclade"].map(
      (field) => rql.indexOf(`eq(${field},`),
    );
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("puts the genome length before the segments", () => {
    const { rql } = buildOk({ lengthFrom: "1000", lengthTo: "2000", segments: ["HA"] });
    expect(rql.indexOf("genome_length")).toBeGreaterThan(rql.indexOf("genome_status,Deprecated"));
    expect(rql.indexOf("in(segment,")).toBeGreaterThan(rql.indexOf("lt(genome_length,"));
  });

  describe("the ticket search", () => {
    it("builds the live-verified legacy RQL for the H5N1 Outbreak 2024 preset", () => {
      const result = buildInfluenzaSearch(ticketState());
      if (!result.ok) throw new Error(result.errors.join(" | "));
      expect(validateRql("genome", result.rql)).toBe(result.rql);
      expect(ticketDateClause.startsWith("or(and(eq(collection_date,")).toBe(true);
      expect(result.rql).toContain(ticketDateClause);
      expect(result.rql).toContain("ne(genome_status,Deprecated)");
      expect(result.rql).toContain("eq(genome_status,Complete)");
      // The builder writes the clauses in the legacy form order, the spike string in another:
      // same clauses, same length, different order.
      expect(result.rql).toHaveLength(ticketRql.length);
      expect(topLevelClauses(result.rql)).toEqual(topLevelClauses(ticketRql));
    });
  });

  describe("dates", () => {
    it("adds the collection date between the state and the season", () => {
      const { rql } = buildOk({
        stateProvince: "Iowa",
        collectionDateFrom: " 2024 ",
        collectionDateTo: "2024",
        season: "2023-24",
      });
      expect(rql).toContain("gt(collection_date,2024-01-01),lt(collection_date,2024-12-31)");
      expect(rql.indexOf("collection_date")).toBeGreaterThan(rql.indexOf("state_province"));
      expect(rql.indexOf("season")).toBeGreaterThan(rql.lastIndexOf("collection_date"));
    });

    it("keeps only full collection dates when asked, with or without dates", () => {
      expect(buildOk({ fullCollectionDate: true }).rql).toContain("eq(collection_date,%2F%5B0-9%5D%7B4%7D-0%5B1-9%5D");
      expect(buildOk({ fullCollectionDate: true, collectionDateFrom: "2024" }).rql).not.toContain("or(");
    });

    it("adds the submission date as ISO instants between the BioProject and the source", () => {
      const { rql } = buildOk({
        bioproject: "PRJNA1",
        submissionDateFrom: "2025",
        submissionDateTo: "2025-06",
        isolationSource: "Swab",
      });
      expect(rql).toContain(
        "and(gt(completion_date,2025-01-01T00%3A00%3A00Z),lt(completion_date,2025-06-30T23%3A59%3A59Z))",
      );
      expect(rql.indexOf("completion_date")).toBeGreaterThan(rql.indexOf("bioproject_accession"));
      expect(rql.indexOf("isolation_source")).toBeGreaterThan(rql.indexOf("completion_date"));
    });

    it("reports a malformed date instead of searching", () => {
      expect(buildErrors({ collectionDateFrom: "2024-13-01" })).toEqual([
        "Collected From must be YYYY, YYYY-MM or YYYY-MM-DD.",
      ]);
      expect(buildErrors({ submissionDateTo: "yesterday" })).toEqual([
        "Submitted To must be YYYY, YYYY-MM or YYYY-MM-DD.",
      ]);
    });

    it("reports From later than To instead of searching", () => {
      expect(buildErrors({ collectionDateFrom: "2026", collectionDateTo: "2024" })).toEqual([
        "Collected From must not be later than Collected To.",
      ]);
      expect(buildErrors({ submissionDateFrom: "2025-02", submissionDateTo: "2025-01-31" })).toEqual([
        "Submitted From must not be later than Submitted To.",
      ]);
    });

    it("lists date errors together with the other errors", () => {
      expect(buildErrors({ collectionDateTo: "x", lengthFrom: "y" })).toEqual([
        "Collected To must be YYYY, YYYY-MM or YYYY-MM-DD.",
        "Genome length From must be a whole number.",
      ]);
    });
  });

  describe("additional criteria", () => {
    it("adds the rows after the segments, combined left to right, in canonical form", () => {
      const { rql } = buildOk({
        segments: ["HA"],
        advanced: [
          { op: "AND", column: "host_name", kind: "str", value: "Sus scrofa" },
          { op: "OR", column: "collection_year", kind: "numeric", from: "2020", to: "2021" },
          { op: "NOT", column: "date_inserted", kind: "date", from: "2025" },
        ],
      });
      expect(rql).toContain(
        'and(or(eq(host_name,"Sus%20scrofa"),and(gt(collection_year,2020),lt(collection_year,2021))),not(gt(date_inserted,2025-01-01T00%3A00%3A00Z)))',
      );
      expect(rql.indexOf("host_name")).toBeGreaterThan(rql.indexOf("in(segment,"));
    });

    it("skips empty rows", () => {
      expect(buildOk({ advanced: [{ op: "AND", column: "subtype", kind: "str", value: "" }] }).rql).toBe(
        buildOk().rql,
      );
    });

    it("negates a NOT row that is the first one filled, as it would any other", () => {
      const { rql } = buildOk({
        advanced: [
          { op: "AND", column: "subtype", kind: "str", value: "" },
          { op: "NOT", column: "host_group", kind: "str", value: "Human" },
        ],
      });
      expect(rql).toContain("not(eq(host_group,Human))");
      expect(rql).not.toMatch(/(?<!not\()eq\(host_group,Human\)/);
    });

    it("reports a row error instead of searching", () => {
      expect(
        buildErrors({ advanced: [{ op: "AND", column: "genome_length", kind: "numeric", from: "big" }] }),
      ).toEqual(["Additional criteria row 1: Size From must be a whole number."]);
    });

    it("reports a whole number too large to search exactly instead of rounding it", () => {
      expect(
        buildErrors({ advanced: [{ op: "AND", column: "genome_length", kind: "numeric", to: "12345678901234567890" }] }),
      ).toEqual([
        "Additional criteria row 1: Size To must be a whole number between -9,007,199,254,740,991 and 9,007,199,254,740,991.",
      ]);
    });

    describe("many rows", () => {
      const ops = ["AND", "OR"] as const;
      /** Rows whose operator changes every time, so each row nests the clause one level deeper. */
      function alternatingRows(count: number): FluSearchState["advanced"] {
        return Array.from({ length: count }, (_, index) => ({
          op: ops[index % 2],
          column: "subtype",
          kind: "str" as const,
          value: `H${String(index + 1)}N1`,
        }));
      }

      it("builds as many alternating rows as the validator nests", () => {
        expect(buildOk({ advanced: alternatingRows(12) }).rql).toContain("eq(subtype,H12N1)");
      });

      it("reports too many alternating rows instead of the validator's generic nesting error", () => {
        expect(buildErrors({ advanced: alternatingRows(13) })).toEqual([
          "Too many alternating AND/OR criteria rows; remove some, or put rows with the same operator next to each other.",
        ]);
      });

      it("counts the levels a collection date row adds", () => {
        // A first-row collection date is wrapped once per later row and is itself three levels deep.
        const collection = { op: "AND" as const, column: "collection_date", kind: "date" as const, from: "2024", to: "2025" };
        const withLaterRows = (count: number) => [collection, ...alternatingRows(count + 1).slice(1)];
        expect(buildOk({ advanced: withLaterRows(9) }).rql).toContain("gt(collection_date,2024-01-01)");
        expect(buildErrors({ advanced: withLaterRows(10) })).toEqual([
          "Too many alternating AND/OR criteria rows; remove some, or put rows with the same operator next to each other.",
        ]);
        // The same number of plain rows still nests within the limit.
        expect(build({ advanced: alternatingRows(11) }).ok).toBe(true);
      });

      it("reports a search the collection date rows make too long", () => {
        const advanced = Array.from({ length: 14 }, (_, index) => ({
          op: "AND" as const,
          column: "collection_date",
          kind: "date" as const,
          from: String(2000 + index),
          to: "2026-06-15",
        }));
        const errors = buildErrors({ advanced });
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("8,000");
        expect(errors[0]).toContain("Remove some filters");
      });
    });
  });

  describe("limits", () => {
    it("rejects a search whose RQL is longer than the limit", () => {
      const accessions = Array.from(
        { length: 500 },
        (_, index) => `ACCESSION${String(index).padStart(12, "0")}`,
      ).join(",");
      const errors = buildErrors({ accessions });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("8,000");
    });
  });

  describe("other data types", () => {
    it("does not build a segment search", () => {
      expect(build({ dataType: "segment" })).toEqual({
        ok: false,
        errors: ["Segment / sequence search is not available in DXKB yet."],
      });
    });

  });
});

/** A protein search as the form holds it: through `applyFluChange`, which empties what a protein search hides. */
function proteinState(patch: Partial<FluSearchState> = {}): FluSearchState {
  return applyFluChange(defaultFluSearchState, { ...patch, dataType: "protein" });
}

/** A successful protein build: canonical `genome_feature` RQL, opened as the feature list. */
function buildProteinOk(patch: Partial<FluSearchState> = {}): OkResult {
  const result = buildInfluenzaSearch(proteinState(patch));
  if (!result.ok) throw new Error(`expected ok, got: ${result.errors.join(" | ")}`);
  expect(result.target).toBe("feature");
  expect(validateRql("genome_feature", result.rql)).toBe(result.rql);
  expect(result.href).toBe(featureListHref({ rql: result.rql }));
  return result;
}

function buildProteinErrors(patch: Partial<FluSearchState>): string[] {
  const result = buildInfluenzaSearch(proteinState(patch));
  if (result.ok) throw new Error(`expected errors, got: ${result.rql}`);
  return result.errors;
}

/**
 * The text inside the one `genome(...)` join. Canonical values are
 * percent-encoded, so every parenthesis is RQL's own.
 */
function joinedRql(rql: string): string {
  expect(rql).toContain("genome(");
  const start = rql.indexOf("genome(") + "genome(".length;
  let depth = 1;
  let index = start;
  for (; depth > 0; index += 1) {
    if (rql[index] === "(") depth += 1;
    else if (rql[index] === ")") depth -= 1;
  }
  return rql.slice(start, index - 1);
}

/** The RQL with the join's contents cut out: what sits outside it. */
function outsideJoin(rql: string): string {
  return rql.replace(`genome(${joinedRql(rql)})`, "genome()");
}

/** The top-level operands of a feature search, named by operator and field. */
function topLevelOperands(rql: string): string[] {
  const expression = parseRql("genome_feature", rql);
  if (expression.operator !== "and") throw new Error(`expected and(), got ${expression.operator}`);
  return expression.operands.map((operand) =>
    "field" in operand ? `${operand.operator}(${operand.field})` : operand.operator,
  );
}

describe("buildInfluenzaSearch, protein target", () => {
  it("searches the CDS and mature peptide features of the default Flu A genomes", () => {
    const result = buildProteinOk();
    expect(result.rql).toBe(
      "and(in(feature_type,(CDS,mat_peptide)),genome(and(eq(taxon_lineage_ids,2955291),ne(genome_status,Deprecated))))",
    );
    expect(result.href).toBe(featureListHref({ rql: result.rql }));
    expect(result.href.startsWith("/feature?rql=")).toBe(true);
  });

  it("joins a lone genome clause without an inner and()", () => {
    expect(buildProteinOk({ excludeDeprecated: false }).rql).toBe(
      "and(in(feature_type,(CDS,mat_peptide)),genome(eq(taxon_lineage_ids,2955291)))",
    );
  });

  it("builds the ticket filters as one genome join that the feature validator accepts", () => {
    const result = buildInfluenzaSearch(applyFluChange(ticketState(), { dataType: "protein" }));
    if (!result.ok) throw new Error(result.errors.join(" | "));
    expect(validateRql("genome_feature", result.rql)).toBe(result.rql);
    expect(result.rql).toContain("genome(");
    expect(result.rql).toContain("in(feature_type,(CDS,mat_peptide))");
    expect(result.rql).toBe(
      `and(in(feature_type,(CDS,mat_peptide)),genome(and(eq(taxon_lineage_ids,2955291),eq(subtype,H5N1),${ticketDateClause},ne(genome_status,Deprecated))))`,
    );
    expect(result.href).toBe(featureListHref({ rql: result.rql }));
  });

  it("leaves Complete genome only and the segments out: switching to Protein empties them", () => {
    const state = applyFluChange(
      { ...defaultFluSearchState, completeGenome: true, segments: ["HA", "NA"] },
      { dataType: "protein" },
    );
    expect(state).toMatchObject({ completeGenome: false, segments: [] });
    const { rql } = buildProteinOk({ completeGenome: true, segments: ["HA", "NA"] });
    expect(rql).not.toContain("genome_status,Complete");
    expect(rql).not.toContain("segment");
  });

  it("puts gene and product on the feature, outside the genome join", () => {
    const { rql } = buildProteinOk({ gene: "HA", product: "hemagglutinin precursor" });
    expect(topLevelOperands(rql)).toEqual(["in(feature_type)", "genome", "eq(gene)", "eq(product)"]);
    expect(rql).toContain('eq(product,"hemagglutinin%20precursor")');
    expect(joinedRql(rql)).not.toContain("gene");
    expect(joinedRql(rql)).not.toContain("product");
  });

  it("puts every genome filter inside the one genome join", () => {
    const { rql } = buildProteinOk({
      virusTypes: ["A", "B"],
      haSubtype: ["5"],
      naSubtype: ["1"],
      h5Clade: "2.3.4.4b",
      fluBSubtype: ["Victoria"],
      hostGroup: "Avian",
      hostName: ["Chicken"],
      geographicGroup: "Asia",
      isolationCountry: ["China"],
      collectionDateFrom: "2024",
      season: "2023-24",
      strainName: "A/chicken/1",
      bioproject: "PRJNA1",
      submissionDateFrom: "2025",
      isolationSource: "Swab",
      passage: "Egg",
    });
    expect(topLevelOperands(rql)).toEqual(["in(feature_type)", "genome"]);
    const joined = joinedRql(rql);
    for (const field of [
      "taxon_lineage_ids",
      "h_type",
      "n_type",
      "h5_clade",
      "subtype,Victoria",
      "host_group",
      "host_common_name",
      "geographic_group",
      "isolation_country",
      "collection_date",
      "season",
      "genome_status,Deprecated",
      "genome_name",
      "bioproject_accession",
      "completion_date",
      "isolation_source",
      "passage",
    ])
      expect(joined, field).toContain(field);
  });

  describe("accessions", () => {
    it("matches the feature's own accession and the genome's", () => {
      const { rql } = buildProteinOk({ accessions: "cy098641.1" });
      expect(topLevelOperands(rql)).toEqual(["in(feature_type)", "eq(accession)", "genome"]);
      expect(outsideJoin(rql)).toContain("eq(accession,CY098641)");
      expect(joinedRql(rql)).toContain("eq(genbank_accessions,CY098641)");
    });

    it("uses in() for several", () => {
      const { rql } = buildProteinOk({ accessions: "CY098641, PZ153794" });
      expect(outsideJoin(rql)).toContain("in(accession,(CY098641,PZ153794))");
      expect(joinedRql(rql)).toContain("in(genbank_accessions,(CY098641,PZ153794))");
    });

    it("reports an accession error once", () => {
      expect(buildProteinErrors({ accessions: "CY1*" })).toEqual(["Accessions cannot contain '*' or '?'."]);
      expect(buildProteinErrors({ accessions: "CY1?" })).toEqual(["Accessions cannot contain '*' or '?'."]);
    });

    it("reports a search the doubled accession clauses make too long", () => {
      const accessions = Array.from(
        { length: 300 },
        (_, index) => `ACCESSION${String(index).padStart(12, "0")}`,
      ).join(",");
      // The genome search names them once and fits.
      expect(build({ accessions }).ok).toBe(true);
      const errors = buildProteinErrors({ accessions });
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("8,000");
    });
  });

  describe("protein length", () => {
    it("adds an inclusive aa_length range on the feature, not a genome length", () => {
      const { rql } = buildProteinOk({ lengthFrom: "500", lengthTo: "600" });
      expect(topLevelOperands(rql)).toEqual(["in(feature_type)", "genome", "gt(aa_length)", "lt(aa_length)"]);
      expect(rql).toContain("gt(aa_length,500),lt(aa_length,600)");
      expect(rql).not.toContain("genome_length");
    });

    it("adds a one-sided range", () => {
      expect(buildProteinOk({ lengthFrom: " 500 " }).rql).toMatch(/,gt\(aa_length,500\)\)$/);
      expect(buildProteinOk({ lengthTo: "600" }).rql).toMatch(/,lt\(aa_length,600\)\)$/);
    });

    it("reports a length that is not a whole number, or From greater than To, by its protein label", () => {
      expect(buildProteinErrors({ lengthFrom: "12.5" })).toEqual(["Protein length From must be a whole number."]);
      expect(buildProteinErrors({ lengthTo: "many" })).toEqual(["Protein length To must be a whole number."]);
      expect(buildProteinErrors({ lengthFrom: "600", lengthTo: "500" })).toEqual([
        "Protein length From must not be greater than To.",
      ]);
    });
  });

  it("writes the feature clauses in the legacy order", () => {
    const { rql } = buildProteinOk({
      accessions: "CY1",
      gene: "HA",
      product: "hemagglutinin",
      lengthFrom: "500",
      lengthTo: "600",
    });
    expect(topLevelOperands(rql)).toEqual([
      "in(feature_type)",
      "eq(accession)",
      "genome",
      "eq(gene)",
      "eq(product)",
      "gt(aa_length)",
      "lt(aa_length)",
    ]);
  });

  describe("additional criteria", () => {
    it("filters the genome, inside the join, NOT and date rows included", () => {
      const { rql } = buildProteinOk({
        gene: "HA",
        advanced: [
          { op: "AND", column: "host_name", kind: "str", value: "Sus scrofa" },
          { op: "NOT", column: "host_group", kind: "str", value: "Human" },
          { op: "AND", column: "date_inserted", kind: "date", from: "2025", to: "2025-06" },
        ],
      });
      expect(topLevelOperands(rql)).toEqual(["in(feature_type)", "genome", "eq(gene)"]);
      const joined = joinedRql(rql);
      expect(joined).toContain('eq(host_name,"Sus%20scrofa")');
      expect(joined).toContain("not(eq(host_group,Human))");
      expect(joined).toContain("gt(date_inserted,2025-01-01T00%3A00%3A00Z)");
      expect(joined).toContain("lt(date_inserted,2025-06-30T23%3A59%3A59Z)");
      expect(outsideJoin(rql)).not.toContain("host_");
      expect(outsideJoin(rql)).not.toContain("date_inserted");
    });

    it("reports a row error instead of searching", () => {
      expect(
        buildProteinErrors({ advanced: [{ op: "AND", column: "genome_length", kind: "numeric", from: "big" }] }),
      ).toEqual(["Additional criteria row 1: Size From must be a whole number."]);
    });

    describe("many rows", () => {
      const ops = ["AND", "OR"] as const;
      function alternatingRows(count: number): FluSearchState["advanced"] {
        return Array.from({ length: count }, (_, index) => ({
          op: ops[index % 2],
          column: "subtype",
          kind: "str" as const,
          value: `H${String(index + 1)}N1`,
        }));
      }

      it("builds as many alternating rows as the join leaves room for", () => {
        expect(joinedRql(buildProteinOk({ advanced: alternatingRows(10) }).rql)).toContain("eq(subtype,H10N1)");
      });

      it("reports too many alternating rows, two levels sooner than a genome search, instead of the validator's generic error", () => {
        expect(build({ advanced: alternatingRows(11) }).ok).toBe(true);
        expect(buildProteinErrors({ advanced: alternatingRows(11) })).toEqual([
          "Too many alternating AND/OR criteria rows; remove some, or put rows with the same operator next to each other.",
        ]);
      });
    });
  });

  it("lists date errors with the other errors", () => {
    expect(buildProteinErrors({ collectionDateTo: "x", lengthFrom: "y" })).toEqual([
      "Collected To must be YYYY, YYYY-MM or YYYY-MM-DD.",
      "Protein length From must be a whole number.",
    ]);
  });
});
