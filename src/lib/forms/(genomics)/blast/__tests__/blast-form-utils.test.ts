import {
  getAvailableBlastDatabaseTypes,
  getCompatibleBlastDatabaseType,
  getDefaultBlastDatabaseType,
  transformBlastParams,
  resolveDbSource,
} from "../blast-form-utils";

describe("BLAST database type compatibility", () => {
  const databases = [
    "bacteria-archaea",
    "viral-reference",
    "selGenome",
    "selGroup",
    "selFeatureGroup",
    "selTaxon",
    "selFasta",
  ] as const;

  it.each([
    ["blastn", ["fna", "ffn"], ["fna", "ffn", "frn"], ["fna"]],
    ["blastp", ["faa"], ["faa"], ["faa"]],
    ["blastx", ["faa"], ["faa"], ["faa"]],
    ["tblastn", ["fna", "ffn"], ["fna", "ffn", "frn"], ["fna"]],
  ] as const)(
    "defines every database combination for %s",
    (program, precomputedTypes, selectedTypes, fastaTypes) => {
      for (const database of databases) {
        const expected =
          database === "selFasta"
            ? fastaTypes
            : database === "bacteria-archaea" || database === "viral-reference"
              ? precomputedTypes
              : selectedTypes;
        expect(
          getAvailableBlastDatabaseTypes(program, database).map(
            (type) => type.value,
          ),
          `${program}/${database}`,
        ).toEqual(expected);
        expect(getDefaultBlastDatabaseType(program, database)).toBe(
          expected[0],
        );
      }
    },
  );

  it("preserves every compatible non-default type", () => {
    expect(getCompatibleBlastDatabaseType("ffn", "blastn", "selGenome")).toBe(
      "ffn",
    );
    expect(getCompatibleBlastDatabaseType("frn", "blastn", "selGenome")).toBe(
      "frn",
    );
    expect(
      getCompatibleBlastDatabaseType("ffn", "tblastn", "viral-reference"),
    ).toBe("ffn");
  });

  it("normalizes every incompatible type to the configured default", () => {
    expect(getCompatibleBlastDatabaseType("fna", "blastp", "selGenome")).toBe(
      "faa",
    );
    expect(getCompatibleBlastDatabaseType("faa", "blastn", "selGenome")).toBe(
      "fna",
    );
    expect(getCompatibleBlastDatabaseType("frn", "blastn", "selFasta")).toBe(
      "fna",
    );
  });

  it.each([
    ["unknown", "selGenome"],
    ["blastn", "unknown"],
    ["unknown", "unknown"],
  ])("throws for an unconfigured %s/%s combination", (program, database) => {
    expect(() => getAvailableBlastDatabaseTypes(program, database)).toThrow(
      `No BLAST database types configured for program "${program}" and database "${database}"`,
    );
    expect(() =>
      getCompatibleBlastDatabaseType("fna", program, database),
    ).toThrow();
  });
});

describe("transformBlastParams", () => {
  const baseData = {
    input_type: "dna",
    input_source: "fasta_data",
    db_type: "fna",
    db_source: "precomputed_database",
    db_precomputed_database: "bacteria-archaea",
    blast_program: "blastn",
    output_file: "output.json",
    output_path: "/workspace/user/",
    blast_max_hits: 10,
    blast_evalue_cutoff: 0.001,
    input_fasta_data: ">seq\nACGT",
  };

  it("throws instead of submitting an incompatible database type", () => {
    expect(() =>
      transformBlastParams({
        ...baseData,
        blast_program: "blastp",
        db_type: "fna",
      }),
    ).toThrow(
      'BLAST database type "fna" is incompatible with program "blastp" and database "bacteria-archaea"',
    );
  });

  it("throws instead of submitting an unknown program or database", () => {
    expect(() =>
      transformBlastParams({ ...baseData, blast_program: "unknown" }),
    ).toThrow("No BLAST database types configured");
    expect(() =>
      transformBlastParams({
        ...baseData,
        db_precomputed_database: "unknown",
      }),
    ).toThrow("No BLAST database types configured");
  });

  it("maps all basic fields correctly", () => {
    const result = transformBlastParams(baseData);
    expect(result).toEqual(
      expect.objectContaining({
        input_type: "dna",
        input_source: "fasta_data",
        db_type: "fna",
        db_source: "precomputed_database",
        db_precomputed_database: "bacteria-archaea",
        blast_program: "blastn",
        output_file: "output.json",
        output_path: "/workspace/user/",
        blast_max_hits: 10,
      }),
    );
  });

  it("converts blast_evalue_cutoff to string", () => {
    const result = transformBlastParams(baseData);
    expect(result.blast_evalue_cutoff).toBe("0.001");
  });

  it.each([
    {
      inputSource: "fasta_data",
      field: "input_fasta_data",
      value: ">seq\nACGT",
      absent: ["input_fasta_file", "input_feature_group"],
    },
    {
      inputSource: "fasta_file",
      field: "input_fasta_file",
      value: "/path/to/file.fasta",
      absent: ["input_fasta_data"],
    },
    {
      inputSource: "feature_group",
      field: "input_feature_group",
      value: "/my/feature/group",
      absent: ["input_fasta_data"],
    },
  ])(
    "includes $field when input_source is $inputSource",
    ({ inputSource, field, value, absent }) => {
      const result = transformBlastParams({
        ...baseData,
        input_source: inputSource,
        [field]: value,
      });
      expect(result[field]).toBe(value);
      for (const property of absent) {
        expect(result).not.toHaveProperty(property);
      }
    },
  );

  it.each([
    {
      database: "selGenome",
      field: "db_genome_list",
      value: ["genome1", "genome2"],
    },
    {
      database: "selGroup",
      field: "db_genome_group",
      value: "/my/genome/group",
    },
    {
      database: "selFeatureGroup",
      field: "db_feature_group",
      value: "/my/feature/group",
    },
    { database: "selTaxon", field: "db_taxon_list", value: ["234", "10239"] },
    {
      database: "selFasta",
      field: "db_fasta_file",
      value: "/path/to/db.fasta",
    },
  ])(
    "includes $field when db_precomputed_database is $database",
    ({ database, field, value }) => {
      const result = transformBlastParams({
        ...baseData,
        db_precomputed_database: database,
        [field]: value,
      });
      expect(result[field]).toEqual(value);
    },
  );

  it("does not include conditional db fields for precomputed databases", () => {
    const result = transformBlastParams(baseData);
    expect(result).not.toHaveProperty("db_genome_list");
    expect(result).not.toHaveProperty("db_genome_group");
    expect(result).not.toHaveProperty("db_feature_group");
    expect(result).not.toHaveProperty("db_taxon_list");
    expect(result).not.toHaveProperty("db_fasta_file");
  });

  it.each([true, false])(
    "never sends the UI-only View results choice (%s) to the job service",
    (viewResults) => {
      const result = transformBlastParams({ ...baseData, viewResults });
      expect(
        Object.keys(result).filter((key) => /view.?results|live.?job/i.test(key)),
      ).toEqual([]);
      expect(result).not.toHaveProperty("viewResults");
    },
  );
});

describe("resolveDbSource", () => {
  it.each([
    { database: "bacteria-archaea", source: "precomputed_database" },
    { database: "viral-reference", source: "precomputed_database" },
    { database: "selGenome", source: "genome_list" },
    { database: "selGroup", source: "genome_group" },
    { database: "selFeatureGroup", source: "feature_group" },
    { database: "selTaxon", source: "taxon_list" },
    { database: "selFasta", source: "fasta_file" },
  ] as const)("returns $source for $database", ({ database, source }) => {
    expect(resolveDbSource(database)).toBe(source);
  });

  it("defaults to precomputed_database when undefined", () => {
    expect(resolveDbSource(undefined)).toBe("precomputed_database");
  });
});
