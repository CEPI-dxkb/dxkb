import {
  getSequenceTypeLabel,
  transformViralGenomeTreeParams,
} from "../viral-genome-tree-form-utils";

describe("getSequenceTypeLabel", () => {
  it("returns 'Genome Group' for genome_group type", () => {
    expect(getSequenceTypeLabel("genome_group")).toBe("Genome Group");
  });

  it("returns 'Aligned DNA FASTA' for aligned_dna_fasta type", () => {
    expect(getSequenceTypeLabel("aligned_dna_fasta")).toBe("Aligned DNA FASTA");
  });

  it("returns 'Unaligned DNA FASTA' for unaligned types", () => {
    expect(getSequenceTypeLabel("feature_dna_fasta")).toBe(
      "Unaligned DNA FASTA",
    );
  });
});

describe("transformViralGenomeTreeParams", () => {
  const baseFormData = {
    recipe: "RAxML" as const,
    substitution_model: "GTR",
    trim_threshold: "0.5",
    gap_threshold: "0.3",
    sequences: [
      { filename: "/path/seq1.fasta", type: "aligned_dna_fasta" as const },
    ],
    metadata_fields: ["genome_name"],
    output_path: "/output",
    output_file: "  viral_result  ",
  };

  it("includes all expected top-level fields", () => {
    const result = transformViralGenomeTreeParams(baseFormData);

    expect(result).toEqual(
      expect.objectContaining({
        alphabet: "DNA",
        tree_type: "viral_genome",
        recipe: "RAxML",
        substitution_model: "GTR",
        trim_threshold: 0.5,
        gap_threshold: 0.3,
        output_path: "/output",
        output_file: "viral_result",
      }),
    );
  });

  it("maps sequences to filename and type objects", () => {
    const result = transformViralGenomeTreeParams(baseFormData);

    expect(result.sequences).toEqual([
      { filename: "/path/seq1.fasta", type: "aligned_dna_fasta" },
    ]);
  });

  it("includes genome_metadata_fields when metadata_fields are provided", () => {
    const result = transformViralGenomeTreeParams(baseFormData);

    expect(result.genome_metadata_fields).toEqual(["genome_name"]);
  });

  it("omits genome_metadata_fields when metadata_fields is empty", () => {
    const data = { ...baseFormData, metadata_fields: [] };
    const result = transformViralGenomeTreeParams(data);

    expect(result).not.toHaveProperty("genome_metadata_fields");
  });

  it("omits genome_metadata_fields when metadata_fields is undefined", () => {
    const data = { ...baseFormData, metadata_fields: undefined };
    const result = transformViralGenomeTreeParams(data);

    expect(result).not.toHaveProperty("genome_metadata_fields");
  });
});
