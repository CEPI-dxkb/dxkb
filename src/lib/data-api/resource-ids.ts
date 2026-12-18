import type { DataResource } from "./types";

export const resourceIds: Record<DataResource, string> = {
  taxonomy: "taxon_id",
  genome: "genome_id",
  genome_amr: "id",
  genome_feature: "feature_id",
  epitope: "epitope_id",
  epitope_assay: "assay_id",
  surveillance: "id",
  serology: "id",
  strain: "id",
  protein_feature: "id",
  protein_structure: "pdb_id",
  experiment: "exp_id",
  bioset: "bioset_id",
  genome_sequence: "sequence_id",
  sequence_feature: "id",
  ppi: "id",
  sp_gene: "id",
};
