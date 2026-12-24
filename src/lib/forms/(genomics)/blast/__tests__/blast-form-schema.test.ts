import {
  completeFormSchema,
  defaultBlastFormValues,
} from "../blast-form-schema";

describe("blast completeFormSchema", () => {
  const valid = {
    ...defaultBlastFormValues,
    output_path: "/e2e-test-user@patricbrc.org/home",
    output_file: "blast-1",
    input_fasta_data: ">seq\nACGT\n",
  };

  it("checks View results by default", () => {
    expect(defaultBlastFormValues.viewResults).toBe(true);
  });

  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = completeFormSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("safeParse fails when output_file is empty", () => {
    const result = completeFormSchema.safeParse({ ...valid, output_file: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path.join("."))).toContain(
        "output_file",
      );
    }
  });

  it("safeParse fails when input_source=fasta_data has empty input_fasta_data", () => {
    const result = completeFormSchema.safeParse({
      ...valid,
      input_fasta_data: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse adds a custom issue for selGenome with no genomes selected", () => {
    const result = completeFormSchema.safeParse({
      ...valid,
      db_precomputed_database: "selGenome",
      db_genome_list: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path.join("."))).toContain(
        "db_genome_list",
      );
    }
  });
  describe("database source requirements", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = completeFormSchema.safeParse({ ...valid, ...overrides });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    it.each([
      ["selGroup", "db_genome_group", "Genome group is required"],
      ["selFeatureGroup", "db_feature_group", "Feature group is required"],
      ["selFasta", "db_fasta_file", "FASTA file is required"],
    ] as const)("requires a path for %s", (database, field, message) => {
      expect(
        issues({ db_precomputed_database: database, [field]: "  " }),
      ).toEqual([{ path: [field], message }]);
      expect(
        issues({ db_precomputed_database: database, [field]: "/ws/x" }),
      ).toEqual([]);
    });

    it("requires a taxon for the taxon list database", () => {
      expect(
        issues({ db_precomputed_database: "selTaxon", db_taxon_list: [] }),
      ).toEqual([
        {
          path: ["db_taxon_list"],
          message: "At least one taxon must be selected",
        },
      ]);
      expect(
        issues({ db_precomputed_database: "selTaxon", db_taxon_list: ["562"] }),
      ).toEqual([]);
    });
  });

  describe("pasted FASTA", () => {
    function fastaIssues(overrides: Record<string, unknown>) {
      const result = completeFormSchema.safeParse({ ...valid, ...overrides });
      return (result.error?.issues ?? [])
        .filter((issue) => issue.path[0] === "input_fasta_data")
        .map((issue) => issue.message);
    }

    it("names a sequence the program cannot read in the hint's own words", () => {
      expect(fastaIssues({ input_fasta_data: ">seq\nMEFLQ\n" })).toEqual([
        "BLASTN requires nucleotide sequences. Invalid nucleotide letters on line 2.",
      ]);
    });

    it("checks the sequence against the chosen program", () => {
      expect(
        fastaIssues({ blast_program: "blastp", input_fasta_data: ">seq\nMEFLQ\n" }),
      ).toEqual([]);
    });

    it("refuses a header with no sequence", () => {
      expect(fastaIssues({ input_fasta_data: ">seq1" })).toEqual([
        'A fasta record is at least two lines and starts with ">".',
      ]);
    });

    it("treats whitespace as a missing sequence", () => {
      expect(fastaIssues({ input_fasta_data: "  \n " })).toEqual([
        "FASTA sequence is required",
      ]);
    });

    it("reports whitespace-only text once, as required", () => {
      expect(fastaIssues({ input_fasta_data: " \t\n\n" })).toEqual([
        "FASTA sequence is required",
      ]);
    });

    it("checks the length of the text as typed, trailing newline included", () => {
      const header = ">seq\n";
      const atLimit = header + "A".repeat(63995);
      expect(atLimit).toHaveLength(64000);

      expect(fastaIssues({ input_fasta_data: atLimit })).toEqual([]);
      expect(fastaIssues({ input_fasta_data: `${atLimit}\n` })).toEqual([
        "The text input is too large. Save the data to a file.",
      ]);
    });

    it("reports the length issue on input_fasta_data", () => {
      const result = completeFormSchema.safeParse({
        ...valid,
        input_fasta_data: ">seq\n" + "A".repeat(63995) + "\n",
      });
      expect(result.success).toBe(false);
      expect(
        (result.error?.issues ?? []).map((issue) => issue.path.join(".")),
      ).toEqual(["input_fasta_data"]);
    });

    it("does not check pasted text while another input source is chosen", () => {
      expect(
        fastaIssues({
          input_source: "fasta_file",
          input_fasta_file: "/ws/query.fa",
          input_fasta_data: ">seq\nMEFLQ\n",
        }),
      ).toEqual([]);
    });
  });
});
