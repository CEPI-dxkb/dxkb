"use client";

import { useRef, useState, type ReactNode } from "react";
import { CancelledError } from "@tanstack/react-query";
import {
  SearchActionBar,
  type SearchActionId,
} from "@/components/search/search-action-bar";
import type {
  DataTableColumn,
  DataTableRow,
} from "@/components/shared/data-table";
import {
  maxExportRows,
  serializeRql,
  type DataResource,
} from "@/lib/data-api";
import type {
  DownloadScope,
  ResolvedCollectionDownloadSpec,
} from "@/lib/data-api/downloads";
import type { FastaTypeFor } from "@/lib/data-api/fasta";
import type { DataSort } from "@/lib/data-api/types";
import { useCollectionDownload } from "@/hooks/views/use-collection-download";
import { navigateReservedTab } from "@/lib/reserved-tab-navigation";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { fastaUnavailableMessage } from "@/lib/data-api/fasta-messages";
import { fastaTypesOfRow } from "@/lib/feature-view/display";
import { formatInteger } from "@/lib/number-format";
import { genomeIdsFromStrains } from "@/lib/strain-view";
import { resourceSingularLabels } from "@/lib/views/resource-singular-labels";
import {
  idsFromRows,
  selectionFastaMaxIds,
  selectionGraphMaxRows,
} from "@/lib/views/collection-selection";
import {
  maxTaxonomyActionIds,
  normalizeTaxonIds,
  taxonomyActionLimitMessage,
  taxonomyFeaturesHref,
  taxonomyGenomesHref,
} from "@/lib/taxonomy-view";
import {
  biosetResultsHref,
  epitopeHref,
  epitopeIdFromRow,
  experimentHref,
  experimentIdFromRow,
  featureHref,
  featureIdFromRow,
  featureListHref,
  genomeHref,
  genomeIdFromRow,
  proteinStructureHref,
  taxonomyHref,
} from "@/lib/views/hrefs";
import {
  amrSelectionActionIds,
  copyAndServicesSelectionActionIds,
  featureCollectionSelectionActionIds,
  genomeSelectionActionIds,
  interactionSelectionActionIds,
  sequenceSelectionActionIds,
  servicesOnlySelectionActionIds,
  strainSelectionActionIds,
} from "./collection-selection-action-ids";
import { CollectionDownloadAction } from "./collection-download/collection-download-action";
import { CollectionSelectionActions } from "./collection-selection-actions";
import {
  LazyFastaViewerDialog,
  LazyTaxonomyServiceChooser,
  preloadCollectionDialog,
  useCollectionDialogPending,
} from "./lazy-collection-dialogs";
import { openMemberTab } from "./open-member-tab";
import type { SelectionServiceKind } from "./selection-service-chooser";
import {
  exceedsReadLimit,
  type MatchingRowsRead,
} from "./use-resource-collection-row-resolution";

const taxonomyActionIds = [
  "services",
  "taxonOverview",
  "genomes",
  "features",
] as const satisfies readonly SearchActionId[];

const enabledActionsByResource: Partial<
  Record<DataResource, readonly SearchActionId[]>
> = {
  taxonomy: taxonomyActionIds,
};

const selectionActionsConfigByResource = {
  strain: {
    searchType: "strain",
    actionIds: strainSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "genome_ids",
    idKind: "genome",
    singularLabel: resourceSingularLabels.strain,
    hasSelectableServices: true,
  },
  genome: {
    searchType: "genome",
    actionIds: genomeSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "genome_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.genome,
    hasSelectableServices: true,
  },
  genome_feature: {
    searchType: "genome_feature",
    actionIds: featureCollectionSelectionActionIds,
    // Here and not in `featureSelectionActionIds`, which the BLAST hits rail
    // also uses and which keeps FASTA coming soon there.
    extraEnabledActionIds: ["fasta"],
    idField: "feature_id",
    idKind: "feature",
    genomeIdField: "genome_id",
    singularLabel: resourceSingularLabels.genome_feature,
    hasSelectableServices: true,
  },
  genome_sequence: {
    searchType: "genome_sequence",
    actionIds: sequenceSelectionActionIds,
    extraEnabledActionIds: ["features"],
    idField: "genome_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.genome_sequence,
    hasSelectableServices: true,
  },
  genome_amr: {
    searchType: "genome_amr",
    // Legacy AMRPanelGridContainer's GROUP adds the rows' genomes to a Genome Group.
    actionIds: amrSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "genome_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.genome_amr,
    hasSelectableServices: false,
  },
  protein_feature: {
    searchType: "protein_feature",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "genome_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.protein_feature,
    hasSelectableServices: false,
  },
  protein_structure: {
    searchType: "protein_structure",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "genome_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.protein_structure,
    hasSelectableServices: false,
  },
  sequence_feature: {
    searchType: "sequence_feature",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.sequence_feature,
    hasSelectableServices: false,
  },
  epitope: {
    searchType: "epitope",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "epitope_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.epitope,
    hasSelectableServices: false,
  },
  serology: {
    searchType: "serology",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.serology,
    hasSelectableServices: false,
  },
  surveillance: {
    searchType: "surveillance",
    actionIds: copyAndServicesSelectionActionIds,
    extraEnabledActionIds: [],
    idField: "id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.surveillance,
    hasSelectableServices: false,
  },
  ppi: {
    searchType: "ppi",
    actionIds: interactionSelectionActionIds,
    extraEnabledActionIds: [],
    idField: ["feature_id_a", "feature_id_b"],
    idKind: "feature",
    singularLabel: resourceSingularLabels.ppi,
    hasSelectableServices: false,
  },
  experiment: {
    searchType: "experiment",
    actionIds: servicesOnlySelectionActionIds,
    extraEnabledActionIds: [],
    idField: "exp_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.experiment,
    hasSelectableServices: false,
  },
  bioset: {
    searchType: "bioset",
    actionIds: servicesOnlySelectionActionIds,
    extraEnabledActionIds: ["biosets"],
    idField: "bioset_id",
    idKind: "genome",
    singularLabel: resourceSingularLabels.bioset,
    hasSelectableServices: false,
  },
} as const satisfies Partial<
  Record<
    DataResource,
    {
      searchType:
        | "strain"
        | "genome"
        | "genome_feature"
        | "genome_sequence"
        | "genome_amr"
        | "protein_feature"
        | "protein_structure"
        | "sequence_feature"
        | "epitope"
        | "serology"
        | "surveillance"
        | "ppi"
        | "experiment"
        | "bioset";
      actionIds: readonly SearchActionId[];
      extraEnabledActionIds: readonly SearchActionId[];
      idField: string | readonly string[];
      idKind: SelectionServiceKind;
      genomeIdField?: string | readonly string[];
      singularLabel: string;
      hasSelectableServices: boolean;
    }
  >
>;

function taxonomyResultsHref(
  actionId: SearchActionId,
  ids: readonly string[],
): string | null {
  if (actionId === "taxonOverview" && ids.length === 1) {
    return taxonomyHref(ids[0]);
  }
  if (actionId === "genomes") return taxonomyGenomesHref(ids);
  if (actionId === "features" && ids.length === 1) {
    return taxonomyFeaturesHref(ids);
  }
  return null;
}

function biosetExperimentIds(rows: readonly DataTableRow[]): string[] {
  return rows.flatMap((row) => {
    const experimentId = experimentIdFromRow(row);
    return experimentId ? [experimentId] : [];
  });
}

function missingExperimentsMessage(experimentCount: number): string {
  return experimentCount === 0
    ? "No experiments are associated with this selection."
    : "Some selected Biosets are not associated with experiments.";
}

async function readBiosetExperimentIds({
  matchingTotal,
  resolveAllMatchingRows,
  limitMessage,
}: {
  matchingTotal: () => Promise<number>;
  resolveAllMatchingRows: (
    fields: readonly string[],
  ) => Promise<MatchingRowsRead>;
  limitMessage: (count: number) => string;
}) {
  const total = await matchingTotal();
  if (total > maxExportRows) throw new Error(limitMessage(total));
  const read = await resolveAllMatchingRows(["exp_id"]);
  if (exceedsReadLimit(read, maxExportRows)) {
    throw new Error(limitMessage(read.total));
  }
  return {
    experimentIds: biosetExperimentIds(read.rows),
    rowCount: read.rows.length,
  };
}

/**
 * Fallback wording for `formatUserFacingErrorMessage`; it may not be blank,
 * since an empty string is falsy and suppresses the shell's `{actionError &&
 * (...)}` guard.
 */
const genericActionErrorMessage =
  "The requested action could not be completed. Please try again.";

const incompleteBiosetSelectionReason =
  "Some selected Biosets are not associated with experiments";

/**
 * Show in Graph reads the rows by id, so it needs them listed, and the Graph
 * draws at most `selectionGraphMaxRows`.
 */
function showInGraphDisabledReason(
  selection: Pick<
    ResourceCollectionActionsSelection<DataTableRow>,
    "count" | "isAllPagesSelected"
  >,
): string | undefined {
  if (selection.isAllPagesSelected) {
    return "Select specific rows (not all pages) to show them in the graph.";
  }
  if (selection.count > selectionGraphMaxRows) {
    return `Show in Graph supports at most ${selectionGraphMaxRows.toLocaleString()} interactions. Narrow the selection.`;
  }
  return undefined;
}

type FeatureFastaType = FastaTypeFor<"genome_feature">;

const featureFastaTypeOrder = [
  "dna",
  "protein",
] as const satisfies readonly FeatureFastaType[];

/** What a feature row needs read to know which FASTA types it can produce (`fastaTypesOfRow`). */
const featureFastaRowFields = [
  "feature_id",
  "na_length",
  "aa_length",
  "na_sequence_md5",
  "aa_sequence_md5",
];

const featureFastaLimitReason = `View up to ${formatInteger(selectionFastaMaxIds)} features at once; use Download for more.`;

/** A selection's FASTA, snapshotted when FASTA is pressed, so the open dialog does not follow later selection changes. */
interface FeatureFastaView {
  idsByType: Record<FeatureFastaType, string[]>;
  types: FeatureFastaType[];
  featureCount: number;
}

/**
 * The FASTA types a feature table offers: those of its sequence downloads, so a
 * table that narrows them (Proteins: protein only) narrows the viewer too; a
 * table that lists none offers both.
 */
function featureFastaTypesOffered(
  download: ResourceCollectionDownloadOptions | undefined,
): FeatureFastaType[] {
  const formats: readonly string[] = download?.spec.sequenceFormats ?? [];
  const offered = featureFastaTypeOrder.filter((type) =>
    formats.includes(`${type}-fasta`),
  );
  return offered.length > 0 ? offered : [...featureFastaTypeOrder];
}

/**
 * Reads the selection's sequence fields and files each feature under the types
 * it can produce. Protein for a feature without a translation returns a
 * header-only record, and a request where no feature has one hangs until the
 * upstream gives up, so those features are left out of that type's request.
 */
async function readFeatureFastaView(
  resolveActionRows: ResourceCollectionActionsOptions<DataTableRow>["resolveActionRows"],
  types: readonly FeatureFastaType[],
): Promise<FeatureFastaView> {
  const rows = await resolveActionRows(
    featureFastaRowFields,
    selectionFastaMaxIds,
    "FASTA",
  );
  const idsByType: Record<FeatureFastaType, string[]> = { dna: [], protein: [] };
  const seen = new Set<string>();
  for (const row of rows) {
    const id = idsFromRows([row], "feature_id").at(0);
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    for (const type of fastaTypesOfRow(row)) idsByType[type].push(id);
  }
  if (types.every((type) => idsByType[type].length === 0)) {
    throw new Error(fastaUnavailableMessage("genome_feature", types));
  }
  return { idsByType, types: [...types], featureCount: seen.size };
}

/** The FASTA dialog's title: "FASTA of 1 selected Feature", "FASTA of 2 selected Proteins". */
export function fastaSelectionTitle(count: number, label: string): string {
  const noun = count === 1 ? label.replace(/s$/, "") : label;
  return `FASTA of ${formatInteger(count)} selected ${noun}`;
}

/** Adds only the reasons that are set: consumers assert a reason-less key is absent. */
function withDisabledReasons(
  base: Partial<Record<SearchActionId, string>> | undefined,
  reasons: Partial<Record<SearchActionId, string | undefined>>,
): Partial<Record<SearchActionId, string>> | undefined {
  const added: Partial<Record<SearchActionId, string>> = {};
  for (const id of Object.keys(reasons) as SearchActionId[]) {
    const reason = reasons[id];
    if (reason) added[id] = reason;
  }
  return Object.keys(added).length === 0 ? base : { ...base, ...added };
}

export interface ResourceCollectionActionsProfile<Row extends DataTableRow> {
  resource: DataResource;
  label: string;
  columns: readonly DataTableColumn[];
  rowHref?: (row: Row) => string | undefined;
}

export interface ResourceCollectionActionsSelection<Row extends DataTableRow> {
  count: number;
  /**
   * Only the Bioset experiment lookup reads this; every other action uses
   * `displayedIds`.
   */
  ids: readonly string[];
  displayedIds: readonly string[];
  isAllPagesSelected: boolean;
  total: number;
  isPlaceholderData: boolean;
  currentTotal: () => Promise<number>;
  rowById: (id: string) => Row | undefined;
}

interface ResourceCollectionActionTargets {
  selectedGenomeId: string | null;
  knownSingleStrainHasNoGenomes: boolean;
  selectedFeatureId: string | null;
  selectedSequenceId: string;
  selectedEpitopeId: string | null;
  selectedExperimentId: string | null;
  selectedStructureHref: string | undefined;
  selectedMemberHref: string | undefined;
  selectedBiosetExperimentIds: string[];
  hasBiosetSelection: boolean;
  hasIncompleteBiosetSelection: boolean;
}

function resolveActionTargets<Row extends DataTableRow>({
  profile,
  selection,
  detail,
  activeId,
}: {
  profile: ResourceCollectionActionsProfile<Row>;
  selection: ResourceCollectionActionsSelection<Row>;
  detail: Row | null;
  activeId: string | null;
}): ResourceCollectionActionTargets {
  const sequenceId = detail?.sequence_id;
  const selectedPdbId = detail?.pdb_id;
  const selectedBiosetExperimentIds = selection.ids.flatMap((id) => {
    const experimentId = experimentIdFromRow(selection.rowById(id) ?? null);
    return experimentId ? [experimentId] : [];
  });
  const hasCompleteBiosetSelection =
    selectedBiosetExperimentIds.length > 0 &&
    selectedBiosetExperimentIds.length === selection.ids.length;

  return {
    selectedGenomeId:
      profile.resource === "genome" ? activeId : genomeIdFromRow(detail),
    knownSingleStrainHasNoGenomes:
      profile.resource === "strain" &&
      selection.displayedIds.length === 1 &&
      detail !== null &&
      genomeIdsFromStrains([detail]).length === 0,
    selectedFeatureId: featureIdFromRow(detail),
    selectedSequenceId:
      profile.resource === "genome_sequence" &&
      (typeof sequenceId === "string" || typeof sequenceId === "number")
        ? String(sequenceId)
        : "",
    selectedEpitopeId: epitopeIdFromRow(detail),
    selectedExperimentId: experimentIdFromRow(detail),
    selectedStructureHref:
      profile.resource === "protein_structure" &&
      (typeof selectedPdbId === "string" || typeof selectedPdbId === "number")
        ? proteinStructureHref(selectedPdbId)
        : undefined,
    selectedMemberHref: detail ? profile.rowHref?.(detail) : undefined,
    selectedBiosetExperimentIds,
    hasBiosetSelection:
      profile.resource === "bioset" &&
      (selection.isAllPagesSelected || hasCompleteBiosetSelection),
    hasIncompleteBiosetSelection:
      profile.resource === "bioset" &&
      !selection.isAllPagesSelected &&
      selection.ids.length > 0 &&
      !hasCompleteBiosetSelection,
  };
}

function resolveDisabledActions(
  resource: DataResource,
  targets: ResourceCollectionActionTargets,
): Partial<Record<SearchActionId, string>> | undefined {
  if (resource === "protein_structure") {
    return {
      genome: targets.selectedGenomeId
        ? undefined
        : "No genome is associated with this structure",
      feature: targets.selectedFeatureId
        ? undefined
        : "No feature is associated with this structure",
      structure: targets.selectedStructureHref
        ? undefined
        : "A structure accession is required",
    };
  }
  if (targets.hasIncompleteBiosetSelection) {
    return { biosets: incompleteBiosetSelectionReason };
  }
  return undefined;
}

export interface ResourceCollectionDownloadOptions {
  spec: ResolvedCollectionDownloadSpec;
  allResults: { scope: DownloadScope; total: number };
  sort?: DataSort;
  visibleColumnIds: readonly string[];
  fileNameBase: string;
  selectedFileNameBase?: string;
  queryLabel?: string;
}

export interface ResourceCollectionActionsOptions<Row extends DataTableRow> {
  profile: ResourceCollectionActionsProfile<Row>;
  selection: ResourceCollectionActionsSelection<Row>;
  detail: Row | null;
  activeId: string | null;
  columnVisibility: Record<string, boolean>;
  resolveActionRows: (
    fields: readonly string[],
    maxRows: number,
    actionLabel: string,
  ) => Promise<Record<string, unknown>[]>;
  resolveAllMatchingRows: (
    fields: readonly string[],
  ) => Promise<MatchingRowsRead>;
  download?: ResourceCollectionDownloadOptions;
  onError: (message: string | null) => void;
  /**
   * Offers SHOW IN GRAPH on an Interactions table that has a Graph beside it;
   * called with the selected row ids.
   */
  onShowInGraph?: (ids: string[]) => void;
}

/**
 * A hook returning two slots, not a component: a collection error drops the
 * action bar, so the Taxonomy chooser (which resolves IDs over the network)
 * must live in the shell's instance and render as `actionDialogs` beside the
 * workspace.
 */
export function useResourceCollectionActions<Row extends DataTableRow>({
  profile,
  selection,
  detail,
  activeId,
  columnVisibility,
  resolveActionRows,
  resolveAllMatchingRows,
  download,
  onError,
  onShowInGraph,
}: ResourceCollectionActionsOptions<Row>): {
  actionBar: ReactNode;
  actionDialogs: ReactNode;
} {
  const [taxonomyServiceIds, setTaxonomyServiceIds] = useState<string[]>([]);
  const [isTaxonomyServiceOpen, setIsTaxonomyServiceOpen] = useState(false);
  // Each dialog mounts from its first open on, so it keeps its close animation.
  const [hasOpenedTaxonomyServices, setHasOpenedTaxonomyServices] =
    useState(false);
  // Redundant with `fastaView`; kept to match the other three gates.
  const [hasOpenedFasta, setHasOpenedFasta] = useState(false);
  const pendingTaxonomyActionRef = useRef<SearchActionId | null>(null);
  /** SERVICES, which takes focus back when the Taxonomy chooser closes. */
  const taxonomyServicesButtonRef = useRef<HTMLButtonElement>(null);
  const pendingBiosetActionRef = useRef(false);
  /** FASTA, which takes focus back when the FASTA dialog closes. */
  const fastaButtonRef = useRef<HTMLButtonElement>(null);
  const pendingFastaActionRef = useRef(false);
  const [fastaView, setFastaView] = useState<FeatureFastaView | null>(null);
  const [isFastaOpen, setIsFastaOpen] = useState(false);
  const [loadingActionIds, setLoadingActionIds] = useState<SearchActionId[]>(
    [],
  );
  // A dialog opened before its chunk is in: its tile spins until the dialog mounts.
  const fastaPending = useCollectionDialogPending("fasta", isFastaOpen);
  const taxonomyServicesPending = useCollectionDialogPending(
    "taxonomyServices",
    isTaxonomyServiceOpen,
  );

  const targets = resolveActionTargets({
    profile,
    selection,
    detail,
    activeId,
  });
  const selectionActionsConfig =
    profile.resource in selectionActionsConfigByResource
      ? selectionActionsConfigByResource[
          profile.resource as keyof typeof selectionActionsConfigByResource
        ]
      : undefined;

  const offersShowInGraph =
    profile.resource === "ppi" && onShowInGraph !== undefined;
  const showInGraphReason = offersShowInGraph
    ? showInGraphDisabledReason(selection)
    : undefined;
  const offersFasta = profile.resource === "genome_feature";
  const fastaTypes = featureFastaTypesOffered(download);
  const fastaReason =
    offersFasta && selection.count > selectionFastaMaxIds
      ? featureFastaLimitReason
      : undefined;
  const resourceDisabledActions = resolveDisabledActions(
    profile.resource,
    targets,
  );
  const disabledActions = withDisabledReasons(resourceDisabledActions, {
    showInGraph: showInGraphReason,
    fasta: fastaReason,
  });

  const matchingTotal = async () =>
    selection.isPlaceholderData ? selection.currentTotal() : selection.total;

  const resolveSelectedTaxonIds = async (): Promise<string[]> => {
    if (!selection.isAllPagesSelected) {
      return normalizeTaxonIds(selection.displayedIds);
    }
    if ((await matchingTotal()) > maxTaxonomyActionIds) {
      throw new Error(taxonomyActionLimitMessage());
    }
    const { rows } = await resolveAllMatchingRows(["taxon_id"]);
    return normalizeTaxonIds(rows.map((row) => row.taxon_id));
  };

  const runTaxonomyAction = async (actionId: SearchActionId) => {
    // SERVICES while its chooser is open (its code still on its way) is a no-op: the tile spins.
    if (actionId === "services" && isTaxonomyServiceOpen) return;
    onError(null);
    if (pendingTaxonomyActionRef.current) return;
    if (actionId === "services") {
      pendingTaxonomyActionRef.current = actionId;
      setLoadingActionIds([actionId]);
      preloadCollectionDialog("taxonomyServices");
      try {
        setTaxonomyServiceIds(await resolveSelectedTaxonIds());
        setHasOpenedTaxonomyServices(true);
        setIsTaxonomyServiceOpen(true);
      } catch (error) {
        if (!(error instanceof CancelledError)) {
          onError(
            formatUserFacingErrorMessage(error, genericActionErrorMessage),
          );
        }
      }
      pendingTaxonomyActionRef.current = null;
      setLoadingActionIds([]);
      return;
    }
    // Reserve the tab inside the click: after a network round-trip browsers no
    // longer treat `window.open` as user-initiated.
    const resultsWindow = window.open("about:blank", "_blank");
    if (!resultsWindow) {
      onError(`Allow pop-ups to open the selected ${profile.label}.`);
      return;
    }
    resultsWindow.opener = null;
    pendingTaxonomyActionRef.current = actionId;
    setLoadingActionIds([actionId]);
    try {
      const ids = await resolveSelectedTaxonIds();
      const href = taxonomyResultsHref(actionId, ids);
      if (href) {
        navigateReservedTab(resultsWindow, href);
      } else {
        resultsWindow.close();
      }
    } catch (error) {
      resultsWindow.close();
      if (!(error instanceof CancelledError)) {
        onError(formatUserFacingErrorMessage(error, genericActionErrorMessage));
      }
    }
    pendingTaxonomyActionRef.current = null;
    setLoadingActionIds([]);
  };

  const openBiosetResults = async () => {
    onError(null);
    if (!selection.isAllPagesSelected) {
      // Reserved like the other paths: `noopener` makes `window.open` return
      // null, so a null check cannot tell a blocked pop-up from an allowed one.
      const resultsWindow = window.open("about:blank", "_blank");
      if (!resultsWindow) {
        onError("Allow pop-ups to open the selected Bioset results.");
        return;
      }
      resultsWindow.opener = null;
      navigateReservedTab(
        resultsWindow,
        biosetResultsHref(targets.selectedBiosetExperimentIds),
      );
      return;
    }
    if (pendingBiosetActionRef.current) return;
    const limitMessage = (count: number) =>
      `This selection contains ${count.toLocaleString()} Biosets. Narrow the results to ${maxExportRows.toLocaleString()} or fewer and try again.`;
    if (!selection.isPlaceholderData && selection.total > maxExportRows) {
      onError(limitMessage(selection.total));
      return;
    }
    const resultsWindow = window.open("about:blank", "_blank");
    if (!resultsWindow) {
      onError("Allow pop-ups to open the selected Bioset results.");
      return;
    }
    resultsWindow.opener = null;
    pendingBiosetActionRef.current = true;
    setLoadingActionIds(["biosets"]);
    try {
      const { experimentIds, rowCount } = await readBiosetExperimentIds({
        matchingTotal,
        resolveAllMatchingRows,
        limitMessage,
      });
      if (experimentIds.length === rowCount) {
        navigateReservedTab(resultsWindow, biosetResultsHref(experimentIds));
      } else {
        resultsWindow.close();
        onError(missingExperimentsMessage(experimentIds.length));
      }
    } catch (error) {
      resultsWindow.close();
      // Through the shared formatter: an `Error("")` message is falsy and the
      // shell's guard would render nothing.
      if (!(error instanceof CancelledError)) {
        onError(
          formatUserFacingErrorMessage(
            error,
            "The selected Bioset results could not be loaded.",
          ),
        );
      }
    }
    pendingBiosetActionRef.current = false;
    setLoadingActionIds([]);
  };

  const openFastaViewer = async () => {
    // FASTA while its dialog is open (its code still on its way) is a no-op: the tile spins.
    if (isFastaOpen) return;
    onError(null);
    if (pendingFastaActionRef.current) return;
    pendingFastaActionRef.current = true;
    setLoadingActionIds(["fasta"]);
    preloadCollectionDialog("fasta");
    try {
      const view = await readFeatureFastaView(resolveActionRows, fastaTypes);
      setFastaView(view);
      setHasOpenedFasta(true);
      setIsFastaOpen(true);
    } catch (error) {
      if (!(error instanceof CancelledError)) {
        onError(formatUserFacingErrorMessage(error, genericActionErrorMessage));
      }
    }
    pendingFastaActionRef.current = false;
    setLoadingActionIds([]);
  };

  const dispatchAction = (actionId: SearchActionId) => {
    if (
      profile.resource === "taxonomy" &&
      taxonomyActionIds.includes(actionId as (typeof taxonomyActionIds)[number])
    ) {
      void runTaxonomyAction(actionId);
    } else if (
      actionId === "showInGraph" &&
      offersShowInGraph &&
      !showInGraphReason
    ) {
      onError(null);
      onShowInGraph([...selection.displayedIds]);
    } else if (actionId === "fasta" && offersFasta && !fastaReason) {
      void openFastaViewer();
    } else if (actionId === "biosets" && targets.hasBiosetSelection) {
      void openBiosetResults();
    } else if (actionId === "genome" && targets.selectedGenomeId) {
      openMemberTab(genomeHref(targets.selectedGenomeId), "Genome", onError);
    } else if (actionId === "feature" && targets.selectedFeatureId) {
      openMemberTab(featureHref(targets.selectedFeatureId), "Feature", onError);
    } else if (actionId === "features" && targets.selectedSequenceId) {
      openMemberTab(
        featureListHref({
          rql: serializeRql("genome_feature", {
            operator: "and",
            operands: [
              {
                operator: "eq",
                field: "sequence_id",
                value: targets.selectedSequenceId,
              },
              { operator: "eq", field: "annotation", value: "PATRIC" },
              { operator: "eq", field: "feature_type", value: "CDS" },
            ],
          }),
        }),
        "Features",
        onError,
      );
    } else if (actionId === "structure" && targets.selectedStructureHref) {
      openMemberTab(targets.selectedStructureHref, "Protein Structure", onError);
    } else if (actionId === "epitope" && targets.selectedEpitopeId) {
      openMemberTab(epitopeHref(targets.selectedEpitopeId), "Epitope", onError);
    } else if (actionId === "experiment" && targets.selectedExperimentId) {
      openMemberTab(
        experimentHref(targets.selectedExperimentId),
        "Experiment",
        onError,
      );
    } else if (
      (actionId === "surveillance" || actionId === "serology") &&
      targets.selectedMemberHref
    ) {
      openMemberTab(
        targets.selectedMemberHref,
        actionId === "surveillance" ? "Surveillance record" : "Serology record",
        onError,
      );
    }
  };

  const collectionDownload = useCollectionDownload();
  const withDownloadTile = (actions: ReactNode) =>
    download?.spec.enabled ? (
      <div className="flex flex-col gap-1 max-md:flex-row">
        <CollectionDownloadAction
          label={profile.label}
          spec={download.spec}
          selection={{
            count: selection.count,
            ids: selection.displayedIds,
            isAllPagesSelected: selection.isAllPagesSelected,
          }}
          allResults={download.allResults}
          sort={download.sort}
          isPlaceholderData={selection.isPlaceholderData}
          visibleColumnIds={download.visibleColumnIds}
          fileNameBase={download.fileNameBase}
          selectedFileNameBase={download.selectedFileNameBase}
          queryLabel={download.queryLabel}
          pending={collectionDownload.pending}
          onDownload={(request, options) => {
            collectionDownload.download(profile.resource, request, options);
          }}
        />
        {actions}
      </div>
    ) : (
      actions
    );

  const bar = selectionActionsConfig ? (
    <CollectionSelectionActions
      searchType={selectionActionsConfig.searchType}
      label={profile.label}
      singularLabel={selectionActionsConfig.singularLabel}
      actionIds={selectionActionsConfig.actionIds}
      extraEnabledActionIds={
        offersShowInGraph
          ? [...selectionActionsConfig.extraEnabledActionIds, "showInGraph"]
          : selectionActionsConfig.extraEnabledActionIds
      }
      idField={selectionActionsConfig.idField}
      idKind={selectionActionsConfig.idKind}
      genomeIdField={
        "genomeIdField" in selectionActionsConfig
          ? selectionActionsConfig.genomeIdField
          : undefined
      }
      selectedCount={selection.count}
      hasNoAssociatedGenomes={targets.knownSingleStrainHasNoGenomes}
      disabledActions={disabledActions}
      externalLoadingActionIds={loadingActionIds}
      externalBusyActionIds={fastaPending ? ["fasta"] : []}
      actionRefs={{ fasta: fastaButtonRef }}
      hasSelectableServices={selectionActionsConfig.hasSelectableServices}
      columns={profile.columns}
      columnVisibility={columnVisibility}
      resolveActionRows={resolveActionRows}
      onError={onError}
      onOtherAction={dispatchAction}
      onOtherActionIntent={(actionId) => {
        if (actionId === "fasta" && offersFasta) {
          preloadCollectionDialog("fasta");
        }
      }}
    />
  ) : (
    // Reached only for resources with no `selectionActionsConfigByResource`
    // entry (Taxonomy), so no Bioset fallbacks are needed.
    <SearchActionBar
      selectedCount={selection.count}
      searchType={profile.resource}
      enabledActions={enabledActionsByResource[profile.resource]}
      loadingActionIds={loadingActionIds}
      busyActionIds={taxonomyServicesPending ? ["services"] : []}
      actionRefs={{ services: taxonomyServicesButtonRef }}
      onAction={dispatchAction}
      onActionIntent={(actionId) => {
        if (profile.resource === "taxonomy" && actionId === "services") {
          preloadCollectionDialog("taxonomyServices");
        }
      }}
    />
  );

  // Here, not in the action bar: a failed background refetch drops the bar,
  // which would take an open dialog with it.
  const fastaDialog =
    offersFasta && hasOpenedFasta && fastaView ? (
      <LazyFastaViewerDialog
        open={isFastaOpen}
        onOpenChange={setIsFastaOpen}
        resource="genome_feature"
        ids={fastaView.idsByType}
        types={fastaView.types}
        title={fastaSelectionTitle(fastaView.featureCount, profile.label)}
        fileNameBase={`${download?.selectedFileNameBase ?? download?.fileNameBase ?? profile.resource}-selected`}
        finalFocus={fastaButtonRef}
        selectedCount={fastaView.featureCount}
      />
    ) : null;

  return {
    actionBar: withDownloadTile(bar),
    actionDialogs:
      profile.resource === "taxonomy" ? (
        hasOpenedTaxonomyServices ? (
          <LazyTaxonomyServiceChooser
            open={isTaxonomyServiceOpen}
            onOpenChange={setIsTaxonomyServiceOpen}
            taxonIds={taxonomyServiceIds}
            finalFocus={taxonomyServicesButtonRef}
          />
        ) : null
      ) : (
        fastaDialog
      ),
  };
}
