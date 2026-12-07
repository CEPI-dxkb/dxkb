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
  type LucideIcon,
} from "lucide-react";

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

export interface SearchActionConfig {
  /**
   * Four ids appear more than once with disjoint validSearchTypes (`copyRows`,
   * `group` and `genomes` twice, `features` three times); React keys come from
   * configKey instead.
   */
  id: SearchActionId;
  configKey?: string;
  label: string;
  labelClassName?: string;
  icon?: LucideIcon;
  letter?: string;
  validSearchTypes: string[] | "*";
  requiresSelection?: boolean;
  /** Hidden below this many selected rows. */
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
    label: "TAXON\nOVERVIEW",
    labelClassName: "text-[9px]",
    icon: Eye,
    validSearchTypes: ["taxonomy"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "copyRows",
    configKey: "copyRows:rows",
    label: "COPY ROWS",
    labelClassName: "text-[9px]",
    icon: Copy,
    validSearchTypes: ["genome_sequence", "sequence_feature"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "copyRows",
    label: "COPY",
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
    label: "SERVICES",
    icon: Settings,
    validSearchTypes: "*",
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "feature",
    label: "FEATURE",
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
    label: "FEATURES",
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
    label: "VARIANT\nTYPES",
    icon: AlignJustify,
    validSearchTypes: ["sequence_feature"],
    requiresSelection: true,
    maxSelection: 1,
    disabledWithTooltip: notReady,
  },
  {
    id: "genome",
    label: "GENOME",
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
    label: "GENOMES",
    labelClassName: "text-[10px]",
    letter: "G",
    validSearchTypes: ["strain", "taxonomy"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "genomes",
    configKey: "genomes:rows",
    label: "GENOMES",
    labelClassName: "text-[10px]",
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
    label: "FEATURES",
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
    label: "FEATURES",
    letter: "F",
    validSearchTypes: ["ppi"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "showInGraph",
    label: "SHOW IN\nGRAPH",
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
    label: "GROUP",
    icon: Group,
    validSearchTypes: ["genome_sequence"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "idMap",
    label: "ID MAP",
    icon: ArrowRightLeft,
    validSearchTypes: ["genome_feature"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "group",
    label: "GROUP",
    icon: Group,
    validSearchTypes: ["genome", "strain", "genome_feature", "genome_amr", "ppi"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "epitope",
    label: "EPITOPE",
    letter: "E",
    validSearchTypes: ["epitope"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "structure",
    label: "STRUCTURE",
    labelClassName: "text-[10px]",
    letter: "S",
    validSearchTypes: ["protein_structure"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "surveillance",
    label: "SRVLNCE",
    letter: "S",
    validSearchTypes: ["surveillance"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "map",
    label: "MAP",
    icon: Map,
    validSearchTypes: ["surveillance"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "serology",
    label: "SEROLOGY",
    labelClassName: "text-[10px]",
    letter: "S",
    validSearchTypes: ["serology"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "features",
    label: "FEATURES",
    letter: "F",
    validSearchTypes: ["taxonomy"],
    requiresSelection: true,
    maxSelection: 1,
    disabledWithTooltip: notReady,
  },
  {
    id: "experiment",
    label: "EXPRMNT",
    labelClassName: "text-[10px]",
    letter: "E",
    validSearchTypes: ["experiment"],
    requiresSelection: true,
    maxSelection: 1,
  },
  {
    id: "biosets",
    label: "BIOSETS",
    icon: List,
    validSearchTypes: ["experiment", "bioset"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
  {
    id: "browser",
    label: "BROWSER",
    icon: PanelsTopLeft,
    validSearchTypes: ["genome_sequence"],
    requiresSelection: true,
    disabledWithTooltip: notReady,
  },
];

export interface SearchActionVisibility {
  searchType: string;
  selectedCount: number;
  /** Admits the `optIn` actions it lists; nothing else here reads it. */
  enabledActions?: readonly SearchActionId[];
}

/** An action outside this list is absent from the DOM, not present-and-disabled. */
export function visibleSearchActions({
  searchType,
  selectedCount,
  enabledActions,
}: SearchActionVisibility): SearchActionConfig[] {
  return searchActionConfig.filter((action) => {
    if (
      action.validSearchTypes !== "*" &&
      !action.validSearchTypes.includes(searchType)
    ) {
      return false;
    }
    if (action.optIn && !enabledActions?.includes(action.id)) {
      return false;
    }
    if (action.requiresSelection && selectedCount === 0) {
      return false;
    }
    if (
      action.minSelection !== undefined &&
      selectedCount < action.minSelection
    ) {
      return false;
    }
    if (
      action.maxSelection !== undefined &&
      selectedCount > action.maxSelection
    ) {
      return false;
    }
    return true;
  });
}

export interface SearchActionEnablement {
  disabledActions?: Partial<Record<SearchActionId, string>>;
  enabledActions?: readonly SearchActionId[];
  loadingActionIds?: readonly SearchActionId[];
}

/**
 * A disabled action stays in the DOM, unlike one outside
 * `visibleSearchActions`.
 */
export function isSearchActionDisabled(
  action: SearchActionConfig,
  { disabledActions, enabledActions, loadingActionIds }: SearchActionEnablement,
): boolean {
  return (
    Boolean(disabledActions?.[action.id]) ||
    (!enabledActions?.includes(action.id) &&
      Boolean(action.disabledWithTooltip)) ||
    (loadingActionIds?.includes(action.id) ?? false)
  );
}
