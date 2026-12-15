import { validateRql } from "@/lib/data-api/rql";
import { genomeListHref } from "@/lib/views/hrefs";

import { buildInfluenzaSearch, type FluSearchResult } from "../build-query";
import { defaultFluSearchState, type FluSearchState } from "../types";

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
      expect(buildErrors({ strainName: "*" })).toEqual(["Strain name cannot contain '*'."]);
      expect(buildErrors({ strainName: "A/swine*" })).toEqual(["Strain name cannot contain '*'."]);
    });

    it("reports a * in the BioProject instead of searching with a wildcard", () => {
      expect(buildErrors({ bioproject: "PRJNA*" })).toEqual(["BioProject cannot contain '*'."]);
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
      expect(buildErrors({ accessions: "CY1*" })).toEqual(["Accessions cannot contain '*'."]);
      expect(buildErrors({ accessions: "CY098641, *" })).toEqual([
        "Accessions cannot contain '*'.",
      ]);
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

    it("does not build a protein search yet", () => {
      expect(build({ dataType: "protein" })).toEqual({
        ok: false,
        errors: ["Protein search is not implemented yet."],
      });
    });
  });
});
