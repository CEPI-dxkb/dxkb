import type { DataResource } from "@/lib/data-api/types";

/**
 * One record of each Data API resource as the UI names it: the selection
 * rail's no-services reason and the search details panel's title kicker. A
 * plain module, so server code and client modules read the values, not a
 * client reference.
 */
export const resourceSingularLabels: Readonly<Record<DataResource, string>> = {
  taxonomy: "Taxon",
  genome: "Genome",
  genome_amr: "AMR Phenotype",
  genome_feature: "Feature",
  epitope: "Epitope",
  epitope_assay: "Epitope Assay",
  surveillance: "Surveillance",
  serology: "Serology",
  strain: "Strain",
  protein_feature: "Domain or Motif",
  protein_structure: "Protein Structure",
  experiment: "Experiment",
  bioset: "Bioset",
  genome_sequence: "Sequence",
  sequence_feature: "Sequence Feature",
  ppi: "Interaction",
  sp_gene: "Specialty Gene",
};
