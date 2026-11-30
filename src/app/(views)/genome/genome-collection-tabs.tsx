import type { EntityViewTab } from "@/components/views";
import { viewIcons } from "@/components/views/view-icons";

export type GenomeCollectionTab =
  | "overview"
  | "strains"
  | "genomes"
  | "amr"
  | "sequences"
  | "features"
  | "proteins"
  | "structures"
  | "domains"
  | "epitopes"
  | "surveillance"
  | "serology";

export const genomeCollectionTabs: readonly EntityViewTab<GenomeCollectionTab>[] = [
  { key: "overview", label: "Overview", icon: viewIcons.overview },
  { key: "strains", label: "Strains", icon: viewIcons.strains },
  { key: "genomes", label: "Genomes", icon: viewIcons.genomes },
  { key: "amr", label: "AMR Phenotypes", icon: viewIcons.amrPhenotypes },
  { key: "sequences", label: "Sequences", icon: viewIcons.sequences },
  { key: "features", label: "Features", icon: viewIcons.features },
  { key: "proteins", label: "Proteins", icon: viewIcons.proteins },
  {
    key: "structures",
    label: "Protein Structures",
    icon: viewIcons.proteinStructures,
  },
  {
    key: "domains",
    label: "Domains and Motifs",
    icon: viewIcons.domainsAndMotifs,
  },
  { key: "epitopes", label: "Epitopes", icon: viewIcons.epitopes },
  { key: "surveillance", label: "Surveillance", icon: viewIcons.surveillance },
  { key: "serology", label: "Serology", icon: viewIcons.serology },
];
