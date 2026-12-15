import {
  AlignJustify,
  Copy,
  Settings,
  Group,
  Binary,
  ArrowRightLeft,
  Map,
  Eye,
  List,
  Network,
  PanelsTopLeft,
} from "lucide-react";

import type { RailTileGlyph } from "@/components/shared/grid/action-rail";

/**
 * Pure policy and config table shared by `SearchActionBar` and its test fake,
 * so the fake cannot offer an action the real bar hides.
 */

export type SearchActionId =
  | "copyRows"
  | "services"
  | "genome"
  | "genomes"
  | "group"
  | "feature"
  | "fasta"
  | "idMap"
  | "epitope"
  | "structure"
  | "variantTypes"
  | "surveillance"
  | "map"
  | "serology"
  | "taxonOverview"
  | "features"
  | "ppiFeatures"
  | "showInGraph"
  | "experiment"
  | "biosets"
  | "browser";

interface SearchActionBase {
  /**
   * Four ids appear more than once with disjoint validSearchTypes (`copyRows`,
   * `group` and `genomes` twice, `features` three times); React keys come from
   * configKey instead.
   */
  id: SearchActionId;
  configKey?: string;
  label: string;
  /**
   * The label with a soft hyphen (U+00AD) where it may break, for a single word
   * wider than the 60 px tile; see `RailTile`. The rail e2e check fails on a
   * label that does not fit.
   */
  labelBreak?: string;
  validSearchTypes: string[] | "*";
  requiresSelection?: boolean;
  /** Blocked below this many selected rows. */
  minSelection?: number;
  maxSelection?: number;
  disabledWithTooltip?: string;
  /**
   * Shown only where the consumer lists it in `enabledActions`: an action only
   * some tables of a search type can run (Show in Graph needs a Graph beside the
   * table), so the rest neither show it nor need to hide it.
   */
  optIn?: boolean;
}

/** An entry draws an icon or a letter, so a tile always has a glyph. */
export type SearchActionConfig = SearchActionBase & RailTileGlyph;

export const notReady = "Coming soon, still under construction";

/**
 * The SERVICES tooltip where no service accepts the selection, so the button is
 * disabled instead of opening an empty chooser.
 */
export function noServicesReason(
  singularLabel: string,
  pluralLabel: string,
  selectedCount: number,
): string {
  return selectedCount === 1
    ? `No services available for this ${singularLabel}`
    : `No services available for these ${pluralLabel}`;
}

export const searchActionConfig: SearchActionConfig[] = [
  {
    id: "taxonOverview",
    label: "Taxon overview",
    icon: Eye,
    validSearchTypes: ["taxonomy"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "copyRows",
    configKey: "copyRows:rows",
    label: "Copy rows",
    icon: Copy,
    validSearchTypes: ["genome_sequence", "sequence_feature"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "copyRows",
    label: "Copy",
    icon: Copy,
    validSearchTypes: [
      "genome",
      "strain",
      "genome_feature",
      "genome_amr",
      "protein_feature",
      "epitope",
      "protein_structure",
      "surveillance",
      "serology",
      "ppi",
    ],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "services",
    label: "Services",
    icon: Settings,
    validSearchTypes: "*",
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "feature",
    label: "Feature",
    letter: "F",
    validSearchTypes: [
      "genome_feature",
      "protein_feature",
      "protein_structure",
    ],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "features",
    configKey: "features:genome_feature",
    label: "Features",
    letter: "F",
    validSearchTypes: ["genome_feature"],
    requiresSelection: true,
    // Opens the selection as a features list. The Features collection is
    // already that list, so only a consumer showing feature hits elsewhere
    // lists it in `enabledActions`.
    optIn: true,
  },
  {
    id: "variantTypes",
    label: "Variant types",
    icon: AlignJustify,
    validSearchTypes: ["sequence_feature"],
    requiresSelection: true,
    maxSelection: 1,
    disabledWithTooltip: notReady,
  },
  {
    id: "genome",
    label: "Genome",
    letter: "G",
    validSearchTypes: [
      "genome",
      "genome_sequence",
      "genome_feature",
      "genome_amr",
      "protein_feature",
      "protein_structure",
    ],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "genomes",
    label: "Genomes",
    letter: "G",
    validSearchTypes: ["strain", "taxonomy"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "genomes",
    configKey: "genomes:rows",
    label: "Genomes",
    letter: "G",
    validSearchTypes: ["genome", "genome_sequence", "genome_feature"],
    requiresSelection: true,
    // Below two rows the per-row GENOME tile already opens the one genome;
    // BV-BRC's `ViewGenomeItems` is also `min: 2`.
    minSelection: 2,
    // Shown only where a consumer lists it in `enabledActions`. The BLAST hits
    // rail shares the `genome_feature` search type with its own action
    // handling and passes no `genomeIdField`, so a tile there would send
    // feature ids to `/genome`.
    optIn: true,
  },
  {
    id: "features",
    configKey: "features:genome_sequence",
    label: "Features",
    letter: "F",
    validSearchTypes: ["genome_sequence"],
    requiresSelection: true,
    // Dispatched from the displayed detail row's `sequence_id`, so it only has
    // an answer for a single-row selection.
    maxSelection: 1,
    disabledWithTooltip: notReady,
  },
  {
    id: "ppiFeatures",
    label: "Features",
    letter: "F",
    validSearchTypes: ["ppi"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "showInGraph",
    label: "Show in graph",
    icon: Network,
    validSearchTypes: ["ppi"],
    requiresSelection: true,
    optIn: true,
  },
  {
    id: "fasta",
    label: "FASTA",
    icon: Binary,
    validSearchTypes: ["genome_sequence", "genome_feature", "ppi"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "group",
    configKey: "group:genome_sequence",
    label: "Group",
    icon: Group,
    validSearchTypes: ["genome_sequence"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "idMap",
    label: "ID map",
    icon: ArrowRightLeft,
    validSearchTypes: ["genome_feature"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "group",
    label: "Group",
    icon: Group,
    validSearchTypes: ["genome", "strain", "genome_feature", "genome_amr", "ppi"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "epitope",
    label: "Epitope",
    letter: "E",
    validSearchTypes: ["epitope"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "structure",
    label: "Structure",
    letter: "S",
    validSearchTypes: ["protein_structure"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "surveillance",
    label: "Surveillance",
    labelBreak: "Surveil\u00ADlance",
    letter: "S",
    validSearchTypes: ["surveillance"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "map",
    label: "Map",
    icon: Map,
    validSearchTypes: ["surveillance"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "serology",
    label: "Serology",
    letter: "S",
    validSearchTypes: ["serology"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "features",
    label: "Features",
    letter: "F",
    validSearchTypes: ["taxonomy"],
    requiresSelection: true,
    maxSelection: 1,
    disabledWithTooltip: notReady,
  },
  {
    id: "experiment",
    label: "Experiment",
    labelBreak: "Experi\u00ADment",
    letter: "E",
    validSearchTypes: ["experiment"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "biosets",
    label: "Biosets",
    icon: List,
    validSearchTypes: ["experiment", "bioset"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "browser",
    label: "Browser",
    icon: PanelsTopLeft,
    validSearchTypes: ["genome_sequence"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
];

export interface SearchActionVisibility {
  searchType: string;
  /** Admits the `optIn` actions it lists; nothing else here reads it. */
  enabledActions?: readonly SearchActionId[];
}

/**
 * An action outside this list is absent from the DOM (wrong search type, or an
 * opt-in nobody enabled). One that only needs a different selection stays
 * listed; `searchActionBlockedReason` says why it cannot run.
 */
export function visibleSearchActions({
  searchType,
  enabledActions,
}: SearchActionVisibility): SearchActionConfig[] {
  return searchActionConfig.filter((action) => {
    if (
      action.validSearchTypes !== "*" &&
      !action.validSearchTypes.includes(searchType)
    ) {
      return false;
    }
    return !action.optIn || (enabledActions?.includes(action.id) ?? false);
  });
}

/** Why the selection keeps an action from running, or `null` when it fits. */
export function searchActionBlockedReason(
  action: SearchActionConfig,
  selectedCount: number,
): string | null {
  if (action.requiresSelection && selectedCount === 0) {
    return "Select rows first";
  }
  if (
    action.minSelection !== undefined &&
    selectedCount < action.minSelection
  ) {
    return `Select at least ${String(action.minSelection)} rows`;
  }
  if (
    action.maxSelection !== undefined &&
    selectedCount > action.maxSelection
  ) {
    return `Select at most ${String(action.maxSelection)} ${action.maxSelection === 1 ? "row" : "rows"}`;
  }
  return null;
}

export interface SearchActionEnablement {
  selectedCount: number;
  /** A consumer's reason an action cannot run here. */
  disabledActions?: Partial<Record<SearchActionId, string>>;
  /** Opts in the `optIn` and "coming soon" actions it lists. */
  enabledActions?: readonly SearchActionId[];
}

/**
 * Why a listed tile cannot run, or `null` when it can. A "coming soon" tile
 * nobody has enabled is blocked whatever the selection, with the consumer's
 * own reason first. Otherwise the selection (which the user can fix) comes
 * before the consumer's reason. A mid-flight action is not blocked here; the
 * tile shows it as `loading`.
 */
export function searchActionDisabledReason(
  action: SearchActionConfig,
  { selectedCount, disabledActions, enabledActions }: SearchActionEnablement,
): string | null {
  if (action.disabledWithTooltip && !enabledActions?.includes(action.id)) {
    return disabledActions?.[action.id] ?? action.disabledWithTooltip;
  }
  return (
    searchActionBlockedReason(action, selectedCount) ??
    disabledActions?.[action.id] ??
    null
  );
}
