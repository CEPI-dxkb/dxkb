import type { EntityViewTab } from "@/components/views/entity-view-shell";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { GenomeViewRecord } from "./schema";

export const genomeTabKeys = [
  "overview",
  "amr",
  "sequences",
  "genome-browser",
  "circular-viewer",
  "features",
  "proteins",
  "structures",
  "domains",
  "experiments",
  "interactions",
] as const;
export type GenomeTab = (typeof genomeTabKeys)[number];

const legacyGenomeTabs: Partial<Record<string, GenomeTab>> = {
  browser: "genome-browser",
  circular: "circular-viewer",
};

export function parseGenomeTab(
  value: string | string[] | undefined,
): GenomeTab {
  const raw = Array.isArray(value) ? value[0] : value;
  const tab = raw === undefined ? undefined : (legacyGenomeTabs[raw] ?? raw);
  return genomeTabKeys.includes(tab as GenomeTab)
    ? (tab as GenomeTab)
    : "overview";
}

function lineageList(
  value: string | number | readonly (string | number)[] | undefined,
): readonly string[] {
  if (value === undefined) return [];
  const list = Array.isArray(value) ? value : String(value).split(",");
  return list.map((entry) => String(entry).trim());
}

function lineageNames(genome: GenomeViewRecord): readonly string[] {
  return lineageList(genome.taxon_lineage_names);
}

function lineageIds(genome: GenomeViewRecord): readonly string[] {
  return lineageList(genome.taxon_lineage_ids);
}

/** Legacy `Genome.js` removed the Circular Viewer tab for viruses and eukaryotic host genomes (lineage `2759`); lineage ids, names and `superkingdom` each exclude on their own so a `"null"` kingdom cannot hide the lineage. */
export function supportsCircularViewer(genome: GenomeViewRecord): boolean {
  const ids = lineageIds(genome);
  if (ids.includes("10239") || ids.includes("2759")) return false;
  const names = lineageNames(genome);
  if (names.includes("Viruses") || names.includes("Eukaryota")) return false;
  const kingdom = genome.superkingdom?.toLowerCase();
  return kingdom !== "viruses" && kingdom !== "eukaryota";
}

/** Legacy `Genome.js` removed the AMR Phenotypes tab for viruses only (eukaryotic and archaeal genomes keep it); lineage ids, names and `superkingdom` each exclude on their own so a `"null"` kingdom cannot hide the lineage. */
export function supportsAmrPhenotypes(genome: GenomeViewRecord): boolean {
  if (lineageIds(genome).includes("10239")) return false;
  if (lineageNames(genome).includes("Viruses")) return false;
  return genome.superkingdom?.toLowerCase() !== "viruses";
}

export function buildGenomeTabs(
  genome: GenomeViewRecord,
): readonly EntityViewTab<GenomeTab>[] {
  const circular = supportsCircularViewer(genome);
  const amr = supportsAmrPhenotypes(genome);
  return [
    { key: "overview", label: "Overview", guideUrl: guideUrls.genomeOverview },
    {
      key: "amr",
      label: "AMR Phenotypes",
      guideUrl: guideUrls.amrPhenotypes,
      enabled: amr,
      disabledReason: amr
        ? undefined
        : "AMR phenotypes do not apply to viral genomes.",
    },
    { key: "sequences", label: "Sequences", guideUrl: guideUrls.sequences },
    {
      key: "genome-browser",
      label: "Genome Browser",
      guideUrl: guideUrls.genomeBrowser,
    },
    {
      key: "circular-viewer",
      label: "Circular Viewer",
      guideUrl: guideUrls.circularViewer,
      enabled: circular,
      disabledReason: circular
        ? undefined
        : "The Circular Viewer is available for bacterial and archaeal genomes only.",
    },
    { key: "features", label: "Features", guideUrl: guideUrls.features },
    // A genome_feature table, so it shares the Feature profile's guide.
    { key: "proteins", label: "Proteins", guideUrl: guideUrls.features },
    {
      key: "structures",
      label: "Protein Structures",
      guideUrl: guideUrls.proteinStructures,
      enabled: Boolean(genome.genome_id),
    },
    {
      key: "domains",
      label: "Domains and Motifs",
      guideUrl: guideUrls.domainsAndMotifs,
    },
    {
      key: "experiments",
      label: "Experiments",
      guideUrl: guideUrls.experiments,
      enabled: Boolean(genome.genome_id),
    },
    // Open for every genome; one with no interaction records shows the empty state.
    {
      key: "interactions",
      label: "Interactions",
      guideUrl: guideUrls.interactions,
    },
  ];
}

export function canonicalGenomeTab(
  requested: string | string[] | undefined,
  genome: GenomeViewRecord,
): GenomeTab {
  const tab = parseGenomeTab(requested);
  return buildGenomeTabs(genome).find((item) => item.key === tab)?.enabled ===
    false
    ? "overview"
    : tab;
}
