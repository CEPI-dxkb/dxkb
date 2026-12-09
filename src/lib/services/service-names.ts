/**
 * The one display name of every service, keyed by the backend app id a job
 * records (`job.app`, `app.id` in a job result's metadata, a service
 * definition's `serviceName`). The Services menu, the jobs list, its filter,
 * the header job pill, the job details panel, the workspace job-result card and
 * the submit toast all read it, so a service is called the same everywhere
 * (DXKBCORE-409). The names are the Services menu labels. A service page's
 * heading (`serviceCatalog`) may add detail ("Genome Alignment (Mauve)").
 *
 * Never show the backend's own `app.label` / `app_spec.label` instead: those
 * are descriptions ("Perform homology searches"), not names.
 */
export const serviceDisplayNames = {
  // Genomics
  Homology: "BLAST",
  GenomeAlignment: "Genome Alignment",
  GenomeAnnotation: "Genome Annotation",
  GenomeAssembly2: "Genome Assembly",
  GenomeAssembly: "Genome Assembly",
  PrimerDesign: "Primer Design",
  SimilarGenomeFinder: "Similar Genome Finder",
  Variation: "Variation Analysis",
  // Protein tools (GeneTree is in `geneTreeDisplayNames`)
  MSA: "MSA and SNP Analysis",
  MetaCATS: "Meta-CATS",
  GenomeComparison: "Proteome Comparison",
  ProteomeComparison: "Proteome Comparison",
  Vaxpipe: "Vaxpipe",
  // Structure prediction (PredictStructure is native; the rest still open legacy app pages)
  PredictStructure: "Protein Structure Prediction",
  StabiliNNator: "StabiliNNator",
  FrustraMPNN: "FrustraMPNN",
  StructureSequencePrediction: "Structure Sequence Prediction",
  StabilityPrediction: "Stability Prediction",
  // Utilities
  FastqUtils: "FastQ Utilities",
  // Metagenomics
  MetagenomeBinning: "Metagenomic Binning",
  MetagenomicReadMapping: "Metagenomic Read Mapping",
  TaxonomicClassification: "Taxonomic Classification",
  MobileElementDetection: "Mobile Element Detection",
  // Viral tools
  HASubtypeNumberingConversion: "Influenza HA Subtype Conversion",
  ComprehensiveSARS2Analysis: "SARS-CoV-2 Genome Analysis",
  SARS2Wastewater: "SARS-CoV-2 Wastewater Analysis",
  SubspeciesClassification: "Subspecies Classification",
  ViralAssembly: "Viral Assembly",
  // Not in the menu, but older jobs in a workspace may have run them.
  ComprehensiveGenomeAnalysis: "Comprehensive Genome Analysis",
  CodonTree: "Codon Tree",
  CoreGenomeMLST: "Core Genome MLST",
  WholeGenomeSNPAnalysis: "Whole Genome SNP Analysis",
  ComparativeSystems: "Comparative Systems",
  Docking: "Docking",
  Genomad: "geNomad",
  RNASeq: "RNA-Seq",
} as const satisfies Record<string, string>;

/**
 * Viral Genome Tree and Gene/Protein Tree both submit the `GeneTree` app; only
 * `parameters.tree_type` tells them apart (as `rerunJob` does).
 */
export const geneTreeDisplayNames = {
  viralGenome: "Viral Genome Tree",
  geneProtein: "Gene/Protein Tree",
  /** A `GeneTree` label with no job to look at, such as a filter covering both. */
  either: "Gene/Protein or Viral Genome Tree",
} as const;

const knownNames = new Map<string, string>(Object.entries(serviceDisplayNames));

/**
 * The display name for a backend app id. Pass the job's parameters when there
 * is a job: they pick the `GeneTree` variant. An id missing from the table is
 * split at its capitals ("SomeNewService" → "Some New Service") as a last
 * resort; add the service to `serviceDisplayNames` instead of relying on it.
 */
export function serviceDisplayName(
  appId: string,
  parameters?: Readonly<Record<string, unknown>>,
): string {
  if (!appId) return "";
  if (appId === "GeneTree") {
    if (!parameters) return geneTreeDisplayNames.either;
    return parameters.tree_type === "viral_genome"
      ? geneTreeDisplayNames.viralGenome
      : geneTreeDisplayNames.geneProtein;
  }
  return (
    knownNames.get(appId) ??
    appId
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
  );
}
