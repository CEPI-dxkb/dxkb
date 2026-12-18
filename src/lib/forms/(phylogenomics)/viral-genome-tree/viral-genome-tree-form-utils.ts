import type {
  ViralGenomeTreeFormData,
  ViralGenomeSequenceItem,
} from "./viral-genome-tree-form-schema";

export function getSequenceTypeLabel(
  type: ViralGenomeSequenceItem["type"],
): string {
  if (type === "genome_group") return "Genome Group";
  if (type === "aligned_dna_fasta") {
    return "Aligned DNA FASTA";
  }
  return "Unaligned DNA FASTA";
}

export function transformViralGenomeTreeParams(
  data: ViralGenomeTreeFormData,
): Record<string, unknown> {
  const metadataFields = data.metadata_fields || [];

  return {
    alphabet: "DNA",
    tree_type: "viral_genome",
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
