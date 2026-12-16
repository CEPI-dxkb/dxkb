"use client";

import { useState, type ReactNode } from "react";
import type { RowSelectionState, SortingState } from "@tanstack/react-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { GridCard } from "@/components/shared/grid/grid-card";
import { ResourceFilterBar } from "@/components/views/resource-filter-bar";
import { ResourceWorkspace } from "@/components/views/resource-workspace";
import type { BlastHitDetail } from "@/lib/blast/hit-details";
import { selectedFeatureIds } from "@/lib/blast/hit-selection";
import type { BlastHit } from "@/lib/blast/types";
import { BlastAlignmentDialog } from "./blast-alignment-dialog";
import { BlastHitDetailPanel } from "./blast-hit-detail-panel";
import {
  filterHitRows,
  hitFacetDefinitions,
  hitFacets,
  lookedUpFacetFields,
  normalizeKeyword,
  type HitFilters,
} from "./blast-hit-filters";
import { BlastHitsRail } from "./blast-hits-rail";
import {
  BlastHitsTable,
  blastTableRows,
  defaultBlastSorting,
  hitTableLayoutKey,
  useHitTableLayout,
} from "./blast-hits-table";

const noFilters: HitFilters = {};

interface BlastHitsWorkspaceProps {
  /** The job's hits with the Data API lookup applied (`applyHitDetails`). */
  hits: BlastHit[];
  /** The lookup's answers, for the feature each `fig|` subject names. */
  details: Map<string, BlastHitDetail>;
  detailsLoading: boolean;
  /** The lookup's failure (null or undefined when none), whose message `alerts` shows; here it only blocks the id actions. */
  detailsError: unknown;
  /** The job's output name, which downloaded files are named after. */
  outputFile: string;
  /** Notes shown under the toolbar, over the table (a failed lookup with its Retry, queries without hits). */
  alerts?: ReactNode;
}

/**
 * Owns sorting, selection, keyword and filters, so the rail and panel see the selected hits in table order, plus the
 * one alignment dialog a row and the panel both open. The parent must give it a definite height (docs/architecture.md
 * → Job page and result views).
 */
export function BlastHitsWorkspace({
  hits,
  details,
  detailsLoading,
  detailsError,
  outputFile,
  alerts,
}: BlastHitsWorkspaceProps) {
  const [sorting, setSorting] = useState<SortingState>(defaultBlastSorting);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [alignmentKey, setAlignmentKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [filters, setFilters] = useState<HitFilters>(noFilters);
  const tableLayout = useHitTableLayout();

  const rows = blastTableRows(hits, details, detailsLoading, sorting);
  const shownRows = filterHitRows(rows, keyword, filters);
  const narrowed =
    normalizeKeyword(keyword) !== "" || Object.keys(filters).length > 0;
  // A row is selected when its own key holds `true`, as TanStack's `isRowSelected` reads the state (`RowSelectionState`
  // is `Record<string, true>`, so `=== true` alone is a lint error); `in` would also match inherited keys.
  const selectedRows = shownRows.filter(
    (row) => Object.hasOwn(rowSelection, row.key) && rowSelection[row.key],
  );
  const featureIds = selectedFeatureIds(selectedRows);
  // Only a selected `fig|` hit the lookup has not answered yet is worth waiting for: a custom-database hit
  // never gets a feature id, however long the lookup for the other hits runs.
  const lookupPending = selectedRows.some((row) => row.isPending);
  const hitByKey = new Map(hits.map((hit) => [hit.key, hit]));
  const alignmentHit =
    alignmentKey === null ? null : (hitByKey.get(alignmentKey) ?? null);

  const toolbar = (
    <ResourceFilterBar
      layoutKey={hitTableLayoutKey}
      keyword={keyword}
      filters={filters}
      facets={hitFacets(rows, keyword, filters)}
      facetStatuses={Object.fromEntries(
        hitFacetDefinitions.map(({ field }) => [
          field,
          detailsLoading && lookedUpFacetFields.has(field)
            ? "loading"
            : "ready",
        ]),
      )}
      // The facets are counted from the loaded hits on every render, so there is nothing to fetch or prefetch.
      onFacetsWanted={() => undefined}
      onPrefetchFacets={() => undefined}
      definitions={hitFacetDefinitions}
      keywordPlaceholder="Search keywords…"
      columns={tableLayout.columns}
      setColumns={tableLayout.setColumns}
      resetColumns={tableLayout.resetColumns}
      onChange={(update) => {
        // As a collection's loaded-keyword search does: a new keyword or filter starts a new selection.
        setRowSelection({});
        setKeyword(update.keyword ?? "");
        setFilters(update.filters);
      }}
    />
  );
  const alertStrip =
    alerts || actionError ? (
      <div className="flex shrink-0 flex-col gap-1.5 border-b p-1.5">
        {alerts}
        {actionError ? (
          <Alert variant="destructive">
            <AlertTitle>Could not complete action</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    ) : null;

  return (
    <>
      <ResourceWorkspace
        actionBar={
          <BlastHitsRail
            selectedRows={selectedRows}
            shownRows={shownRows}
            hitByKey={hitByKey}
            details={details}
            visibleColumnIds={tableLayout.visibleColumnIds}
            columnVisibility={tableLayout.visibility}
            featureIds={featureIds}
            detailsLoading={detailsLoading}
            lookupPending={lookupPending}
            lookupFailed={detailsError != null}
            outputFile={outputFile}
            onError={setActionError}
          />
        }
        sidePanel={
          <BlastHitDetailPanel
            selectedHits={selectedRows}
            featureCount={featureIds.length}
            onOpenAlignment={setAlignmentKey}
          />
        }
        hasSidePanel={selectedRows.length > 0}
        emptySelectionMessage="Select a hit to view details"
      >
        <GridCard toolbar={toolbar} alert={alertStrip}>
          <BlastHitsTable
            rows={shownRows}
            sorting={sorting}
            onSortingChange={setSorting}
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
            onOpenAlignment={setAlignmentKey}
            tableLayout={tableLayout}
            narrowed={narrowed}
          />
        </GridCard>
      </ResourceWorkspace>
      <BlastAlignmentDialog
        hit={alignmentHit}
        onClose={() => {
          setAlignmentKey(null);
        }}
      />
    </>
  );
}
