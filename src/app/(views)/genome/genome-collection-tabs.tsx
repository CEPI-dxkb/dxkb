import type { EntityViewTab } from "@/components/views/entity-view-shell";
import { viewIcons } from "@/components/views/view-icons";
import { guideUrls } from "@/lib/guides/guide-urls";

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
  // The list overview draws the taxon Overview's sections, so it shares that guide.
  {
    key: "overview",
    label: "Overview",
    icon: viewIcons.overview,
    guideUrl: guideUrls.taxonOverview,
  },
  {
    key: "strains",
    label: "Strains",
    icon: viewIcons.strains,
    guideUrl: guideUrls.strains,
  },
  {
    key: "genomes",
    label: "Genomes",
    icon: viewIcons.genomes,
    guideUrl: guideUrls.genomes,
  },
  {
    key: "amr",
    label: "AMR Phenotypes",
    icon: viewIcons.amrPhenotypes,
    guideUrl: guideUrls.amrPhenotypes,
  },
  {
    key: "sequences",
    label: "Sequences",
    icon: viewIcons.sequences,
    guideUrl: guideUrls.sequences,
  },
  {
    key: "features",
    label: "Features",
    icon: viewIcons.features,
    guideUrl: guideUrls.features,
  },
  // A genome_feature table, so it shares the Feature profile's guide.
  {
    key: "proteins",
    label: "Proteins",
    icon: viewIcons.proteins,
    guideUrl: guideUrls.features,
  },
  {
    key: "structures",
    label: "Protein Structures",
    icon: viewIcons.proteinStructures,
    guideUrl: guideUrls.proteinStructures,
  },
  {
    key: "domains",
    label: "Domains and Motifs",
    icon: viewIcons.domainsAndMotifs,
    guideUrl: guideUrls.domainsAndMotifs,
  },
  {
    key: "epitopes",
    label: "Epitopes",
    icon: viewIcons.epitopes,
    guideUrl: guideUrls.epitopes,
  },
  {
    key: "surveillance",
    label: "Surveillance",
    icon: viewIcons.surveillance,
    guideUrl: guideUrls.surveillance,
  },
  {
    key: "serology",
    label: "Serology",
    icon: viewIcons.serology,
    guideUrl: guideUrls.serology,
  },
];
