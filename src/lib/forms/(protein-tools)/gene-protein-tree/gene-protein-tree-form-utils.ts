import type {
  GeneProteinTreeFormData,
  SequenceItem,
} from "./gene-protein-tree-form-schema";

export type Alphabet = "DNA" | "Protein";

export function getSequenceTypeLabel(
  type: SequenceItem["type"],
  alphabet: Alphabet,
): string {
  if (type === "feature_group") return "Feature Group";
  if (type === "aligned_dna_fasta" || type === "aligned_protein_fasta") {
    return `${alphabet} Aligned FASTA`;
  }
  return `${alphabet} Unaligned FASTA`;
}

export function transformGeneProteinTreeParams(
  data: GeneProteinTreeFormData,
): Record<string, unknown> {
  // Metadata Options offers genome fields only; feature_metadata_fields stays unset so the app keeps its gene labels.
  const metadataFields = data.metadata_fields || [];

  return {
    alphabet: data.alphabet, // API expects "DNA" or "Protein" (uppercase)
    tree_type: "gene",
    recipe: data.recipe,
    substitution_model: data.substitution_model,
    trim_threshold: parseFloat(data.trim_threshold) || 0,
    gap_threshold: parseFloat(data.gap_threshold) || 0,
    sequences: data.sequences.map((seq) => ({
      filename: seq.filename,
      type: seq.type,
    })),
    ...(metadataFields.length > 0 && {
      genome_metadata_fields: metadataFields,
    }),
    output_path: data.output_path,
    output_file: data.output_file.trim(),
  };
}
