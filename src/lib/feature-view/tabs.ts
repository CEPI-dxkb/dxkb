import type { EntityViewTab } from "@/components/views/entity-view-shell";
import { guideUrls } from "@/lib/guides/guide-urls";
import {
  featureBrowserFocus,
  type GenomeBrowserFocus,
} from "@/lib/genome-browser/contract";
import { featureProteinStructureRql } from "@/lib/protein-structure-view/scope";
import {
  compareRegionAvailability,
  type CompareRegionAvailability,
} from "./compare-region-peg";
import type { FeatureViewRecord } from "./schema";

export const featureTabKeys = [
  "overview",
  "genome-browser",
  "compare-region",
  "structures",
  "domains",
  "interactions",
] as const;
export type FeatureTab = (typeof featureTabKeys)[number];

const legacyFeatureTabs: Partial<Record<string, FeatureTab>> = {
  genomeBrowser: "genome-browser",
  compareRegionViewer: "compare-region",
};

export function parseFeatureTab(
  value: string | string[] | undefined,
): FeatureTab {
  const raw = Array.isArray(value) ? value[0] : value;
  const tab = raw === undefined ? undefined : (legacyFeatureTabs[raw] ?? raw);
  return featureTabKeys.includes(tab as FeatureTab)
    ? (tab as FeatureTab)
    : "overview";
}

/** The Genome Browser tab's focus, or null without a genome or sequence location; shared by `enabled` and the panel. */
export function featureGenomeBrowserTarget(
  feature: FeatureViewRecord,
): { genomeId: string; focus: GenomeBrowserFocus } | null {
  const focus = featureBrowserFocus(feature);
  return feature.genome_id && focus
    ? { genomeId: feature.genome_id, focus }
    : null;
}

export function buildFeatureTabs(
  feature: FeatureViewRecord,
  compare: CompareRegionAvailability = compareRegionAvailability(feature),
): readonly EntityViewTab<FeatureTab>[] {
  const hasInteractionId = Boolean(feature.feature_id);
  const browsable = featureGenomeBrowserTarget(feature) !== null;
  return [
    // Overview names no guide: the page's Features guide covers it.
    { key: "overview", label: "Overview" },
    {
      key: "genome-browser",
      label: "Genome Browser",
      guideUrl: guideUrls.genomeBrowser,
      enabled: browsable,
      disabledReason: browsable
        ? undefined
        : "This feature has no sequence location to show.",
    },
    {
      key: "compare-region",
      label: "Compare Region Viewer",
      guideUrl: guideUrls.compareRegion,
      enabled: compare.peg !== null,
      disabledReason: compare.reason,
    },
    {
      key: "structures",
      label: "Protein Structures",
      guideUrl: guideUrls.proteinStructures,
      enabled: Boolean(featureProteinStructureRql(feature)),
      disabledReason: featureProteinStructureRql(feature)
        ? undefined
        : "No protein structure identifiers are available for this feature.",
    },
    {
      key: "domains",
      label: "Domains and Motifs",
      guideUrl: guideUrls.domainsAndMotifs,
    },
    {
      key: "interactions",
      label: "Interactions",
      guideUrl: guideUrls.interactions,
      // Defensive: `featureViewRecordSchema` requires a non-empty
      // `feature_id`, so a parsed record always enables this tab.
      enabled: hasInteractionId,
      disabledReason: hasInteractionId
        ? undefined
        : "Interactions need a feature ID, which this record does not have.",
    },
  ];
}

export function canonicalFeatureTab(
  requested: string | string[] | undefined,
  feature: FeatureViewRecord,
  compare: CompareRegionAvailability = compareRegionAvailability(feature),
): FeatureTab {
  const tab = parseFeatureTab(requested);
  return buildFeatureTabs(feature, compare).find((item) => item.key === tab)
    ?.enabled === false
    ? "overview"
    : tab;
}
