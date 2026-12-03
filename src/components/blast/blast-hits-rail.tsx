"use client";

import { toast } from "sonner";
import type { SearchActionId } from "@/components/search/search-action-bar";
import { CollectionDownloadAction } from "@/components/views/collection-download/collection-download-action";
import { featureSelectionActionIds } from "@/components/views/collection-selection-action-ids";
import { CollectionSelectionActions } from "@/components/views/collection-selection-actions";
import { openMemberTab } from "@/components/views/open-member-tab";
import { useCollectionDownload } from "@/hooks/views/use-collection-download";
import type { BlastHitDetail } from "@/lib/blast/hit-details";
import { hitTableFile } from "@/lib/blast/hit-file";
import {
  blastActionRows,
  featureActionBlockedReason,
  hasUnresolvedFeatures,
  selectedFeatureIds,
} from "@/lib/blast/hit-selection";
import type { BlastHit } from "@/lib/blast/types";
import {
  downloadFileName,
  isSequenceDownloadFormat,
  resolveCollectionDownloadSpec,
  type DownloadRequest,
  type ResolvedCollectionDownloadSpec,
} from "@/lib/data-api/downloads";
import { downloadBlob, formatUserFacingErrorMessage } from "@/lib/utils";
import {
  idsFromRows,
  selectionFeaturesMaxRows,
  selectionListMaxIds,
  selectionListMaxUrlLength,
} from "@/lib/views/collection-selection";
import {
  featureHref,
  featuresHrefFromIds,
  genomeHref,
} from "@/lib/views/hrefs";
import { blastCopyColumns, type BlastTableRow } from "./blast-hits-table";

/** The BLAST service's quick reference in the BV-BRC docs, as legacy's GUIDE opens it. */
const blastGuideUrl =
  "https://www.bv-brc.org/docs/quick_references/services/blast.html";

const extraEnabledActionIds = ["features"] as const;

/**
 * The Download tile's formats. Text and CSV are the hit table, written here from the loaded hits (`hitTableFile`);
 * Excel needs the data service's writer, which knows nothing of a BLAST file, so it is left out. The FASTA formats
 * are the feature collection's, fetched through the shared collection download.
 */
const hitDownloadSpec: ResolvedCollectionDownloadSpec = {
  tableFormats: ["tsv", "csv"],
  sequenceFormats: resolveCollectionDownloadSpec("genome_feature")
    .sequenceFormats,
  enabled: true,
  sequenceNote:
    "The hits' subject features, once each; a subject that is not a BV-BRC feature has none",
};

const notAFeatureReason = "This subject is not a BV-BRC feature";

const featuresListAdvice = "Narrow the selection or create a Feature Group.";

const noSequencesMessage =
  "None of these hits has a BV-BRC feature as its subject, so there are no sequences to download.";

/** The lookup that finds the features failed for some hits, so a missing feature id says nothing about the subject. */
const lookupFailedSequencesMessage =
  "The hits' feature details could not be loaded, so their sequences cannot be downloaded yet. Retry the lookup from the alert above the table.";

/**
 * Rows for `CollectionSelectionActions`, which asks asynchronously; the hits
 * are already here, so the answer (or the limit error) is immediate.
 */
function resolveBlastActionRows(
  selectedRows: readonly BlastTableRow[],
  fields: readonly string[],
  maxRows: number,
  actionLabel: string,
): Promise<Record<string, unknown>[]> {
  return Promise.resolve().then(() =>
    blastActionRows({ selectedRows, fields, maxRows, actionLabel }),
  );
}

/**
 * The selection's unique feature ids as a features list link, after the same
 * checks the collections apply (500 ids, then the 8,000-character link), or the
 * message that says which one failed.
 */
function featuresListHref(
  selectedRows: readonly BlastTableRow[],
): { href: string } | { error: string } {
  let ids: string[];
  try {
    ids = idsFromRows(
      blastActionRows({
        selectedRows,
        fields: ["feature_id"],
        maxRows: selectionFeaturesMaxRows,
        actionLabel: "Features",
      }),
      "feature_id",
    );
  } catch (error) {
    return {
      error: formatUserFacingErrorMessage(
        error,
        "The selected features could not be listed.",
      ),
    };
  }
  if (ids.length === 0) {
    return { error: "No features are associated with this selection." };
  }
  if (ids.length > selectionListMaxIds) {
    return {
      error: `This selection resolves to ${ids.length.toLocaleString()} feature IDs; Features supports at most ${selectionListMaxIds.toLocaleString()}. ${featuresListAdvice}`,
    };
  }
  const href = featuresHrefFromIds(ids);
  if (!href || href.length > selectionListMaxUrlLength) {
    return {
      error: `This selection contains too many feature IDs to open safely. ${featuresListAdvice}`,
    };
  }
  return { href };
}

/**
 * The actions `CollectionSelectionActions` hands back: GENOME and FEATURE for
 * one hit, FEATURES for any selection. Each opens a new tab, as legacy does,
 * so the job page stays where it is.
 */
function runBlastAction(
  actionId: SearchActionId,
  selectedRows: readonly BlastTableRow[],
  onError: (message: string | null) => void,
): void {
  onError(null);
  const [single] = selectedRows;
  if (actionId === "features") {
    const list = featuresListHref(selectedRows);
    if ("error" in list) onError(list.error);
    else openMemberTab(list.href, "Features", onError);
  } else if (selectedRows.length !== 1 || !single.isFeatureId) {
    return;
  } else if (actionId === "genome" && single.genomeId !== null) {
    openMemberTab(genomeHref(single.genomeId), "Genome", onError);
  } else if (actionId === "feature") {
    // The feature page resolves a `fig|` id as well as a feature_id.
    openMemberTab(
      featureHref(single.featureId ?? single.subjectId),
      "Feature",
      onError,
    );
  }
}

/**
 * Why each action cannot run, or nothing: the id actions share one reason
 * (`featureActionBlockedReason`), COPY waits only while the lookup runs (its
 * Genome, Product, Gene and RefSeq locus tag cells would be blank, as the
 * Download tile is held for the same lookup), and FEATURE and GENOME need
 * a BV-BRC subject.
 */
function blastDisabledActions(
  selectedRows: readonly BlastTableRow[],
  blockedReason: string | null,
  lookupPending: boolean,
): Partial<Record<SearchActionId, string>> | undefined {
  const reasons: Partial<Record<SearchActionId, string>> = {};
  if (blockedReason !== null) {
    reasons.services = blockedReason;
    reasons.group = blockedReason;
    reasons.features = blockedReason;
    // `blockedReason` is the loading reason whenever the lookup is pending.
    if (lookupPending) reasons.copyRows = blockedReason;
  }
  if (selectedRows.length === 1 && !selectedRows[0].isFeatureId) {
    reasons.feature = notAFeatureReason;
    reasons.genome = notAFeatureReason;
  }
  return Object.keys(reasons).length > 0 ? reasons : undefined;
}

/** The hits a download request names (by row key), in table order; "All" is every hit the table shows. */
function requestedRows(
  request: DownloadRequest,
  shownRows: readonly BlastTableRow[],
): BlastTableRow[] {
  if (request.scope.kind !== "selected") return [...shownRows];
  const keys = new Set(request.scope.ids);
  return shownRows.filter((row) => keys.has(row.key));
}

interface BlastHitsRailProps {
  /** The selected hits the keyword and filters keep, in table order. */
  selectedRows: BlastTableRow[];
  /** Every hit the keyword and filters keep, in table order: the Download tile's "All". */
  shownRows: BlastTableRow[];
  /** Every hit by key, with the lookup's names applied: what a hit table file is written from. */
  hitByKey: ReadonlyMap<string, BlastHit>;
  /** The lookup's answers by subject id: the file's gene and RefSeq locus tag columns come only from here. */
  details: ReadonlyMap<string, BlastHitDetail>;
  /** The table's visible columns, in order: the Download tile's "Visible columns". */
  visibleColumnIds: readonly string[];
  /** The table's column visibility: COPY writes the shown columns, as on a collection. */
  columnVisibility: Record<string, boolean>;
  /** The selected hits' unique BV-BRC feature ids (`selectedFeatureIds`). */
  featureIds: string[];
  /** The Data API lookup is still running: a hit table written now would have its names blank. */
  detailsLoading: boolean;
  /** A selected `fig|` hit still waits for the lookup that finds its feature id. */
  lookupPending: boolean;
  /**
   * A lookup request failed. A selected (or downloaded) `fig|` hit it left without a feature id then blocks the id
   * actions and the FASTA files (`hasUnresolvedFeatures`), even when the other hits have theirs.
   */
  lookupFailed: boolean;
  /** The job's output name, which the downloaded file is named after. */
  outputFile: string;
  /** Shows (or, with null, clears) the toolbar's "Could not complete action" alert. */
  onError: (message: string | null) => void;
}

/**
 * The BLAST results' action rail, beside `ResourceWorkspace`'s Hide toggle: one Download tile that is the whole
 * download story, as on a collection page (the shared `CollectionDownloadAction` over the hits themselves: Selected
 * n or All, where All is every hit the keyword and filters keep; Text and CSV write the hit table in the browser,
 * DNA and Protein FASTA fetch the hits' subject features through the shared collection download), then the Features
 * tab's selection actions (GUIDE, COPY, SERVICES, FEATURE, FEATURES, GENOME, FASTA, ID MAP, GROUP, as the policy
 * shows them for `genome_feature`). Hits are de-duplicated to features for every id action and for the FASTA files,
 * so a subject several queries found counts once; COPY and the hit table write every hit row.
 */
export function BlastHitsRail({
  selectedRows,
  shownRows,
  hitByKey,
  details,
  visibleColumnIds,
  columnVisibility,
  featureIds,
  detailsLoading,
  lookupPending,
  lookupFailed,
  outputFile,
  onError,
}: BlastHitsRailProps) {
  const collectionDownload = useCollectionDownload();
  const blockedReason = featureActionBlockedReason({
    selectedCount: selectedRows.length,
    featureCount: featureIds.length,
    lookupPending,
    selectionUnresolved: hasUnresolvedFeatures(selectedRows, lookupFailed),
  });

  const download = (
    request: DownloadRequest,
    options: { onSuccess: () => void },
  ) => {
    const rows = requestedRows(request, shownRows);
    if (isSequenceDownloadFormat(request.format)) {
      // A failed lookup leaves its `fig|` hits without a feature id: a file of the others alone would be silently short.
      if (hasUnresolvedFeatures(rows, lookupFailed)) {
        toast.error(lookupFailedSequencesMessage);
        return;
      }
      const ids = selectedFeatureIds(rows);
      if (ids.length === 0) {
        toast.error(noSequencesMessage);
        return;
      }
      collectionDownload.download(
        "genome_feature",
        {
          ...request,
          scope: { kind: "selected", ids },
          total: ids.length,
        },
        options,
      );
      return;
    }
    if (request.format !== "tsv" && request.format !== "csv") return;
    const hits = rows
      .map((row) => hitByKey.get(row.key))
      .filter((hit) => hit !== undefined);
    downloadBlob(
      hitTableFile(hits, details, request.format, request.fields),
      downloadFileName(request.fileNameBase, request.format),
    );
    options.onSuccess();
  };

  return (
    <div className="flex flex-col gap-1 max-md:flex-row">
      <CollectionDownloadAction
        label="BLAST hits"
        spec={hitDownloadSpec}
        selection={{
          count: selectedRows.length,
          ids: selectedRows.map((row) => row.key),
          isAllPagesSelected: false,
        }}
        // A query-backed scope, so "All" meets the all-results limits (a table file up to 2.5 million rows, a sequence
        // file 10,000) and not the 10,000-row selection cap: a search over several queries can pass 10,000 hits. The tile
        // sends `total`, and `download` below reads every shown hit from a scope that is not "selected".
        allResults={{ scope: { kind: "query" }, total: shownRows.length }}
        isPlaceholderData={false}
        visibleColumnIds={visibleColumnIds}
        fileNameBase={`${outputFile}-blast-hits`}
        // While the names load every format waits, with the tile's own spinner: a file written now would have the
        // genome, product, gene and locus tag cells blank.
        pending={detailsLoading ? "tsv" : collectionDownload.pending}
        onDownload={download}
      />
      <CollectionSelectionActions
        searchType="genome_feature"
        label="BLAST hits"
        singularLabel="BLAST hit"
        actionIds={featureSelectionActionIds}
        extraEnabledActionIds={extraEnabledActionIds}
        idField="feature_id"
        idKind="feature"
        selectedCount={selectedRows.length}
        guideUrl={blastGuideUrl}
        disabledActions={blastDisabledActions(
          selectedRows,
          blockedReason,
          lookupPending,
        )}
        columns={blastCopyColumns}
        columnVisibility={columnVisibility}
        resolveActionRows={(fields, maxRows, actionLabel) =>
          resolveBlastActionRows(selectedRows, fields, maxRows, actionLabel)
        }
        onError={onError}
        onOtherAction={(actionId) => {
          runBlastAction(actionId, selectedRows, onError);
        }}
      />
    </div>
  );
}
