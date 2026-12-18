import {
  getSequenceTypeLabel,
  transformGeneProteinTreeParams,
} from "../gene-protein-tree-form-utils";

describe("getSequenceTypeLabel", () => {
  it("returns 'Feature Group' for feature_group type", () => {
    expect(getSequenceTypeLabel("feature_group", "DNA")).toBe("Feature Group");
  });

  it.each([
    {
      name: "aligned DNA FASTA label",
      type: "aligned_dna_fasta" as const,
      sequenceType: "DNA" as const,
      expected: "DNA Aligned FASTA",
    },
    {
      name: "aligned Protein FASTA label",
      type: "aligned_protein_fasta" as const,
      sequenceType: "Protein" as const,
      expected: "Protein Aligned FASTA",
    },
    {
      name: "unaligned DNA FASTA label for feature_dna_fasta",
      type: "feature_dna_fasta" as const,
      sequenceType: "DNA" as const,
      expected: "DNA Unaligned FASTA",
    },
    {
      name: "unaligned Protein FASTA label for feature_protein_fasta",
      type: "feature_protein_fasta" as const,
      sequenceType: "Protein" as const,
      expected: "Protein Unaligned FASTA",
    },
  ])("returns $name", ({ type, sequenceType, expected }) => {
    expect(getSequenceTypeLabel(type, sequenceType)).toBe(expected);
  });
});

describe("transformGeneProteinTreeParams", () => {
  const baseFormData = {
    alphabet: "DNA" as const,
    recipe: "RAxML" as const,
    substitution_model: "GTR",
    trim_threshold: "0.5",
    gap_threshold: "0.3",
    sequences: [
      { filename: "/path/seq1.fasta", type: "aligned_dna_fasta" as const },
    ],
    metadata_fields: ["genome_name", "species"],
    output_path: "/output",
    output_file: "  tree_result  ",
  };

  it("includes all expected top-level fields", () => {
    const result = transformGeneProteinTreeParams(baseFormData);

    expect(result).toEqual(
      expect.objectContaining({
        alphabet: "DNA",
        tree_type: "gene",
        recipe: "RAxML",
        substitution_model: "GTR",
        trim_threshold: 0.5,
        gap_threshold: 0.3,
        output_path: "/output",
        output_file: "tree_result",
      }),
    );
  });

  it("maps sequences to filename and type objects", () => {
    const result = transformGeneProteinTreeParams(baseFormData);

    expect(result.sequences).toEqual([
      { filename: "/path/seq1.fasta", type: "aligned_dna_fasta" },
    ]);
  });

  it("sends every metadata field as a genome field and leaves the gene fields to the app", () => {
    const result = transformGeneProteinTreeParams({
      ...baseFormData,
      metadata_fields: ["genome_name", "taxon_id", "host_name"],
    });

    expect(result.genome_metadata_fields).toEqual([
      "genome_name",
      "taxon_id",
      "host_name",
    ]);
    expect(result).not.toHaveProperty("feature_metadata_fields");
  });

  it("omits metadata keys when no metadata fields are provided", () => {
    const data = { ...baseFormData, metadata_fields: [] };
    const result = transformGeneProteinTreeParams(data);

    expect(result).not.toHaveProperty("genome_metadata_fields");
    expect(result).not.toHaveProperty("feature_metadata_fields");
  });

  it("omits metadata keys when metadata_fields is undefined", () => {
    const data = { ...baseFormData, metadata_fields: undefined };
    const result = transformGeneProteinTreeParams(data);

    expect(result).not.toHaveProperty("genome_metadata_fields");
    expect(result).not.toHaveProperty("feature_metadata_fields");
  });
});
