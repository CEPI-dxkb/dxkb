import type { ComponentType, ReactNode } from "react";

export type OrganismViewKey =
  | "overview"
  | "phylogeny"
  | "taxa-tree"
  | "genomes"
  | "amr-phenotypes"
  | "sequences"
  | "features"
  | "protein-structures"
  | "domains-and-motifs"
  | "epitopes"
  | "experiments"
  | "interactions"
  | "strains"
  | "surveillance"
  | "serology"
  | "sfvt";

export interface OrganismLandingView {
  key: OrganismViewKey;
  label: string;
  icon: ReactNode;
  Component: ComponentType;
  /** When false, the tab renders disabled (greyed, non-clickable). Defaults to enabled. */
  enabled?: boolean;
  /** Tooltip/title shown when the tab is disabled. */
  disabledReason?: string;
  /** How the shell frames the content region: "scroll" (default) or "fill", a bounded box the view fills (table views own their scroll). */
  layout?: "scroll" | "fill";
  /** BV-BRC quick reference the header's help icon opens while this view is active. */
  guideUrl?: string;
}

export interface OrganismLandingNavItem<Key extends string = OrganismViewKey> {
  key: Key;
  label: string;
  icon: ReactNode;
  enabled?: boolean;
  disabledReason?: string;
  /** Shown at the item's end (Global Search's matches per data type). */
  count?: string;
  /** BV-BRC quick reference the header's help icon opens while this view is active. */
  guideUrl?: string;
}

export interface OrganismLandingConfig {
  displayName: string;
  taxonId: number;
  accent: "bacteria" | "viruses" | "fungi" | "all";
  metadataFields: string[];
  showAmr?: boolean;
  defaultView?: OrganismViewKey;
}

// Sentinel that can be placed in metadataFields to position the Taxonomic
// Distribution chart within the grid. Without it the chart renders last.
export const taxonomicDistributionSentinel = "_taxonomic_distribution";
