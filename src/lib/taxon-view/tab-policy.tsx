import type { ComponentType } from "react";

import { makePlaceholderView } from "@/components/organisms/shared/make-placeholder-view";
import { viewIcons } from "@/components/views/view-icons";
import { guideUrls } from "@/lib/guides/guide-urls";
import {
  defaultViewDescriptors,
  type DefaultViewDescriptor,
} from "@/components/organisms/shared/default-nav-items";
import type { OrganismLandingView, OrganismViewKey } from "@/components/organisms/types";

import {
  hasBacterialOrViralPhylogeny,
  hasSerology,
  hasSfvt,
  hasStrains,
  hasSurveillance,
  isBacteria,
} from "./predicates";
import type { TabAvailability, TabContext } from "./tab-context";

const extraViewDescriptors: readonly DefaultViewDescriptor[] = [
  { key: "strains", label: "Strains", icon: viewIcons.strains },
  { key: "amr-phenotypes", label: "AMR Phenotypes", icon: viewIcons.amrPhenotypes },
  { key: "surveillance", label: "Surveillance", icon: viewIcons.surveillance },
  { key: "serology", label: "Serology", icon: viewIcons.serology },
  { key: "sfvt", label: "SFVT", icon: viewIcons.sfvt },
];

const descriptorByKey = new Map<OrganismViewKey, DefaultViewDescriptor>(
  [...defaultViewDescriptors, ...extraViewDescriptors].map((d) => [d.key, d]),
);

const taxonTabOrder: readonly OrganismViewKey[] = [
  "overview", "phylogeny", "taxa-tree", "strains", "genomes",
  "amr-phenotypes", "sequences", "features", "protein-structures",
  "domains-and-motifs", "sfvt", "epitopes", "experiments",
  "surveillance", "serology", "interactions",
];

// Typed on the full key set, so a new view key fails to compile until it names
// its quick reference (the header's help icon opens it).
const guideUrlByKey: Record<OrganismViewKey, string> = {
  overview: guideUrls.taxonOverview,
  phylogeny: guideUrls.taxonPhylogeny,
  "taxa-tree": guideUrls.taxonomy,
  genomes: guideUrls.genomes,
  "amr-phenotypes": guideUrls.amrPhenotypes,
  sequences: guideUrls.sequences,
  features: guideUrls.features,
  "protein-structures": guideUrls.proteinStructures,
  "domains-and-motifs": guideUrls.domainsAndMotifs,
  epitopes: guideUrls.epitopes,
  experiments: guideUrls.experiments,
  interactions: guideUrls.interactions,
  strains: guideUrls.strains,
  surveillance: guideUrls.surveillance,
  serology: guideUrls.serology,
  sfvt: guideUrls.sfvt,
};

interface Gate {
  enabled: (ctx: TabContext) => boolean;
  disabledReason: string;
}

// Only conditional tabs appear here; absent keys are always enabled.
const gatesByKey: Partial<Record<OrganismViewKey, Gate>> = {
  phylogeny: { enabled: hasBacterialOrViralPhylogeny, disabledReason: "No phylogenetic tree available for this taxon." },
  "amr-phenotypes": { enabled: isBacteria, disabledReason: "AMR phenotypes apply to bacterial taxa." },
  interactions: { enabled: isBacteria, disabledReason: "Interaction data applies to bacterial taxa." },
  strains: { enabled: hasStrains, disabledReason: "Strains apply to segmented-genome viruses." },
  surveillance: { enabled: hasSurveillance, disabledReason: "No surveillance data for this pathogen." },
  serology: { enabled: hasSerology, disabledReason: "No serology data for this pathogen." },
  sfvt: { enabled: hasSfvt, disabledReason: "Sequence Feature Variant Types are not curated for this taxon." },
};

export type TabPolicyOverride =
  | { Component: ComponentType; layout?: OrganismLandingView["layout"] }
  | { description?: string };

export type TabPolicyOverrides = Partial<Record<OrganismViewKey, TabPolicyOverride>>;

function resolveComponent(
  descriptor: DefaultViewDescriptor,
  override: TabPolicyOverride | undefined,
): ComponentType {
  if (override && "Component" in override) return override.Component;
  const description =
    override && "description" in override ? override.description : descriptor.description;
  return makePlaceholderView(descriptor.label, description);
}

/** All 16 tabs in fixed order; a conditional tab whose gate fails is `enabled: false` with a `disabledReason`. */
export function resolveTabs(
  ctx: TabContext,
  overrides: TabPolicyOverrides = {},
): OrganismLandingView[] {
  return taxonTabOrder.map((key): OrganismLandingView => {
    const descriptor = descriptorByKey.get(key);
    if (!descriptor) {
      throw new Error(`tab-policy: no descriptor registered for view key "${key}"`);
    }
    const gate = gatesByKey[key];
    const enabled = gate ? gate.enabled(ctx) : true;
    const override = overrides[key];
    const view: OrganismLandingView = {
      key,
      label: descriptor.label,
      icon: descriptor.icon,
      Component: resolveComponent(descriptor, override),
      enabled,
      guideUrl: guideUrlByKey[key],
    };
    if (!enabled && gate) view.disabledReason = gate.disabledReason;
    if (override && "layout" in override && override.layout) {
      view.layout = override.layout;
    }
    return view;
  });
}

// Reasons for a tab whose data check came back definitely empty. A tab absent
// here has no data gate: Genomes (a signed-in user's private genomes are not in
// the anonymous count) and the genome-joined tabs (too slow to count).
const dataGateReasons: Partial<Record<OrganismViewKey, string>> = {
  epitopes: "No epitopes for this taxon.",
  experiments: "No experiments for this taxon.",
  strains: "No strains for this taxon.",
  surveillance: "No surveillance data for this taxon.",
  serology: "No serology data for this taxon.",
};

/**
 * Layers the data check over resolved tabs. A tab a policy gate already
 * disabled keeps that gate's reason; only a definite `absent` disables a tab,
 * so `unknown` and a failed read (`null`) leave it enabled.
 */
export function applyTabAvailability(
  views: readonly OrganismLandingView[],
  availability: TabAvailability | null,
): OrganismLandingView[] {
  if (!availability) return [...views];
  return views.map((view) => {
    const reason = dataGateReasons[view.key];
    if (
      !reason ||
      view.enabled === false ||
      availability[view.key] !== "absent"
    ) {
      return view;
    }
    return { ...view, enabled: false, disabledReason: reason };
  });
}
