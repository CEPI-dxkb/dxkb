import type { BlastFormData } from "./blast-form-schema";

export const defaultBlastFormValues = {
  input_type: "dna" as const,
  input_source: "fasta_data" as const,
  input_fasta_data: "",
  db_type: "fna" as const,
  db_source: "precomputed_database" as const,
  blast_program: "blastn" as const,
  output_file: "",
  output_path: "",
  blast_max_hits: 10,
  blast_evalue_cutoff: 0.0001,
  // DXKB is virus-focused, so BLAST searches the viral reference genomes unless the user picks otherwise.
  db_precomputed_database: "viral-reference" as const,
  viewResults: true,
} satisfies BlastFormData;
