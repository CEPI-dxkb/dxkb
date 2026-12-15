"use client";

import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InfoPanel } from "@/components/detail-panel/info-panel";
import { QueryRetryButton } from "./query-retry-button";
import { useCollectionToolbarLayout } from "./collection-filters/toolbar-layout";
import { ResourceFilterBar } from "./resource-filter-bar";
import { useRetryKeepingError } from "./use-retry-keeping-error";
import { ResourceWorkspace } from "./resource-workspace";
import { useDownloadNameScope } from "./download-name-scope";
import { useResourceCollectionActions } from "./resource-collection-actions";
import { useResourceCollectionRowResolution } from "./use-resource-collection-row-resolution";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRow,
} from "@/components/shared/data-table";
import { useResourceCollection } from "@/hooks/views/use-resource-collection";
import { useTableLayout } from "@/hooks/use-table-layout";
import { dataSort, type CollectionState } from "@/lib/views/collection-state";
import {
  collectionFieldLabeler,
  describeRql,
} from "@/lib/views/describe-rql";
import { rqlKeyword } from "@/lib/views/rql";
import {
  applyBooleanOverrides,
  applyColumnOrder,
  diffBooleanOverrides,
  sameOrder,
} from "@/lib/table-layout";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { resourceCollectionPageSize } from "@/hooks/views/collection-state";
import type { DataRepository, DataResource, DataSort } from "@/lib/data-api";
import {
  resolveCollectionDownloadSpec,
  type CollectionDownloadSpec,
  type DownloadScope,
} from "@/lib/data-api/downloads";
import { collectionDownloadFileNameBase } from "@/lib/views/download-name";

export interface ResourceCollectionFacet {
  field: string;
  label: string;
  initiallyVisible?: boolean;
}

export interface ResourceCollectionProfile<Row extends DataTableRow> {
  resource: DataResource;
  label: string;
  idField: string;
  columns: readonly DataTableColumn[];
  detailFields?: readonly string[];
  basePredicate?: string;
  buildStructuralRql?: (state: CollectionState) => string | undefined;
  facets?: readonly ResourceCollectionFacet[];
  /**
   * URL filters that are not facets: `buildStructuralRql` reads them from
   * `state.filters`, but nothing counts them and the filter menu has no entry of
   * its own for one. A child table feeds them to `childCollectionOptions`, so
   * they survive a write by the table.
   */
  extraFilters?: readonly string[];
  /** Pill and menu labels for a filter in `state.filters` that `facets` does not define. */
  filterLabels?: Readonly<Record<string, string>>;
  rowHref?: (row: Row) => string | undefined;
  rowLinkField?: string;
  rowLinkFields?: readonly string[];
  serverKeywordMode?: "exact" | "prefix";
  unsortedOrder?: DataSort;
  exportFileName?: string;
  download?:
    | CollectionDownloadSpec
    | ((state: CollectionState) => CollectionDownloadSpec);
  /**
   * Where the table's saved column layout (visibility, order, widths) lives
   * when it is not `collection:<resource>`. A scope that gives a column a
   * different default than the same resource has elsewhere needs its own key:
   * `diffBooleanOverrides` rewrites the whole visibility record against the
   * writer's defaults, so two default sets under one key erase each other. The
   * toolbar's favorite facets stay on `collection:<resource>`, since the facet
   * set does not change with scope.
   */
  layoutKey?: string;
}

const valueHrefPlaceholderPattern = /\{([^}]+)\}/g;

/**
 * Row fields read by `rowHref` or selection actions even when their own column
 * is hidden. `valueHref` template placeholders (`{genome_id}`, `{feature_id_a}`,
 * …) are extracted directly from each visible column.
 */
const rowHrefRequiredFields: Partial<Record<DataResource, readonly string[]>> =
  {
    protein_feature: ["feature_id", "patric_id"],
    serology: ["sample_identifier", "test_type"],
    surveillance: ["sample_identifier", "pathogen_test_type"],
  };

const selectionRequiredFields: Partial<
  Record<DataResource, readonly string[]>
> = {
  bioset: ["exp_id"],
  genome_amr: ["genome_id"],
  genome_feature: ["genome_id"],
  genome_sequence: ["genome_id"],
  protein_feature: ["genome_id", "feature_id"],
  // protein_structure has no feature_id; the Feature action reads patric_id.
  protein_structure: ["genome_id", "patric_id"],
  strain: ["genome_ids"],
};

const columnFieldDependencies: Partial<
  Record<DataResource, Readonly<Record<string, readonly string[]>>>
> = {
  genome_feature: { product: ["feature_type"] },
  protein_feature: { patric_id: ["feature_id"] },
};

/**
 * Projects a collection read to the id field, currently visible columns, any
 * `{field}` placeholders in visible column links, and any hidden fields read by
 * cell renderers, row links, or selection actions.
 */
export function projectedCollectionFields<Row extends DataTableRow>(
  profile: Pick<
    ResourceCollectionProfile<Row>,
    "resource" | "idField" | "columns" | "rowHref"
  >,
  columnVisibility: Readonly<Record<string, boolean>>,
): string[] {
  const fields = new Set<string>([profile.idField]);
  const columnDeps = columnFieldDependencies[profile.resource];
  for (const column of profile.columns) {
    if (!columnVisibility[column.id]) continue;
    fields.add(column.id);
    if (column.valueHref) {
      for (const match of column.valueHref.matchAll(
        valueHrefPlaceholderPattern,
      )) {
        const placeholder = match[1];
        if (placeholder && placeholder !== "value") fields.add(placeholder);
      }
    }
    const deps = columnDeps?.[column.id];
    if (deps) {
      for (const dep of deps) fields.add(dep);
    }
  }
  const selectionFields = selectionRequiredFields[profile.resource];
  if (selectionFields) {
    for (const field of selectionFields) fields.add(field);
  }
  if (profile.rowHref) {
    const hrefFields = rowHrefRequiredFields[profile.resource];
    if (hrefFields) {
      for (const field of hrefFields) fields.add(field);
    }
  }
  return [...fields];
}

function combinePredicates(...predicates: (string | undefined)[]) {
  const active = predicates.filter((predicate): predicate is string =>
    Boolean(predicate),
  );
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  return `and(${active.join(",")})`;
}

function matchesLoadedKeyword(row: DataTableRow, keyword: string) {
  return Object.values(row).some((value) => {
    const values = Array.isArray(value) ? value : [value];
    return values.some((item) =>
      String(item ?? "")
        .toLowerCase()
        .includes(keyword),
    );
  });
}

const genericCollectionErrorMessage =
  "The requested records could not be loaded. Please try again.";

// The table's own line under a failed read; the upstream message is shown once,
// in the Alert above it.
const tableErrorMessage = "Results could not be loaded.";

const genericFacetErrorMessage =
  "The filter values could not be loaded. Please try again.";

export interface ResourceCollectionProps<Row extends DataTableRow> {
  profile: ResourceCollectionProfile<Row>;
  repository: DataRepository;
  state: CollectionState;
  /**
   * `change.clearAll` removes the rql and every filter, a view's defaults
   * included. A pick on a filter listed in `filtersBesideRql` (every wrapper
   * lists them all, a default's included) keeps the rql and narrows it. Any
   * other change that drops the rql (a pick on an unlisted filter, or one made
   * before a Clear all reaches the URL) leaves the defaults for the caller to
   * restore.
   */
  onStateChange: (
    state: CollectionState,
    change?: { clearAll?: boolean },
  ) => void;
  baseRql?: string;
  facetState?: CollectionState;
  filtersBesideRql?: readonly string[];
  enableRowLinks?: boolean;
  keywordMode?: "server" | "loaded" | "refine";
  loadedKeywordValue?: string;
  onLoadedKeywordChange?: (value: string) => void;
  keywordPlaceholder?: string;
  prefetchNextPage?: boolean;
  /**
   * Offers SHOW IN GRAPH on an Interactions table with a Graph beside it (the
   * taxon Interactions tab); called with the selected row ids.
   */
  onShowInGraph?: (ids: string[]) => void;
}

export function ResourceCollection<Row extends DataTableRow>({
  profile,
  repository,
  state,
  onStateChange,
  baseRql,
  facetState,
  filtersBesideRql = [],
  enableRowLinks = true,
  keywordMode = "server",
  loadedKeywordValue,
  onLoadedKeywordChange,
  keywordPlaceholder,
  prefetchNextPage = false,
  onShowInGraph,
}: ResourceCollectionProps<Row>) {
  const [actionError, setActionError] = useState<string | null>(null);
  const toolbarLayout = useCollectionToolbarLayout();
  const { subject: downloadSubject, outer: outerDownloadScope } =
    useDownloadNameScope();
  const [internalLoadedKeyword, setInternalLoadedKeyword] = useState("");
  const loadedKeyword = loadedKeywordValue ?? internalLoadedKeyword;
  const normalizedLoadedKeyword = loadedKeyword.trim().toLowerCase();
  const hasLoadedKeyword =
    keywordMode === "loaded" && Boolean(normalizedLoadedKeyword);
  const refinementRql =
    keywordMode === "refine" && state.refine
      ? rqlKeyword(state.refine)
      : undefined;
  const canonicalLayoutKey = `collection:${profile.resource}`;
  const [tableLayout, updateTableLayout] = useTableLayout(
    profile.layoutKey ?? canonicalLayoutKey,
  );
  const defaultColumnVisibility = Object.fromEntries(
    profile.columns.map((column) => [column.id, column.visible !== false]),
  );
  const columnVisibility = applyBooleanOverrides(
    defaultColumnVisibility,
    tableLayout.visibility,
  );
  const setColumnVisibility = (next: Record<string, boolean>) => {
    updateTableLayout({
      visibility: diffBooleanOverrides(defaultColumnVisibility, next),
    });
  };
  const [facetsWanted, setFacetsWanted] = useState(false);
  // Every facet the profile defines is counted, in one read, once the user
  // reaches for the filters.
  const facetFieldList = (profile.facets ?? []).map((facet) => facet.field);
  const shownFacetFields = facetsWanted ? facetFieldList : [];
  const defaultColumnOrder = profile.columns.map((column) => column.id);
  const orderedColumnIds = applyColumnOrder(
    defaultColumnOrder,
    tableLayout.order,
  );
  const columnById = new Map(
    profile.columns.map((column) => [column.id, column]),
  );
  const explicitRql = state.rql
    ? {
        raw: state.rql,
        clauses: describeRql(
          profile.resource,
          state.rql,
          collectionFieldLabeler(profile),
        ),
      }
    : undefined;
  const structuralRql = combinePredicates(
    baseRql,
    profile.buildStructuralRql?.(state) ?? profile.basePredicate,
    refinementRql,
  );
  const effectiveRql = combinePredicates(structuralRql, state.rql);
  // A field's counts leave its own filter out so a facet lists every value a
  // pick could add; legacy includes it, which makes a second value unpickable.
  const countState = facetState ?? state;
  const facetStructuralRql = (field: string) => {
    const filters = Object.fromEntries(
      Object.entries(countState.filters).filter(([name]) => name !== field),
    );
    return combinePredicates(
      baseRql,
      profile.buildStructuralRql?.({ ...countState, filters }) ??
        profile.basePredicate,
      refinementRql,
    );
  };
  const allColumnsVisible = Object.fromEntries(
    profile.columns.map((column) => [column.id, true]),
  );
  // `keywordMode="loaded"` filters loaded row values client-side across every
  // column (including hidden columns such as `host_name`), so only server- and
  // refine-mode collections project down to currently visible columns.
  const collectionFields = projectedCollectionFields(
    profile,
    keywordMode === "loaded" ? allColumnsVisible : columnVisibility,
  );
  const requestState =
    keywordMode === "loaded" ? { ...state, keyword: undefined } : state;
  const collection = useResourceCollection({
    repository,
    resource: profile.resource,
    idField: profile.idField,
    fields: collectionFields,
    detailFields:
      profile.detailFields ?? profile.columns.map((column) => column.id),
    facetFields: shownFacetFields,
    prefetchNextPage,
    structuralRql,
    facetStructuralRql,
    serverKeywordMode: profile.serverKeywordMode,
    unsortedOrder: profile.unsortedOrder,
    state: requestState,
    onStateChange:
      keywordMode === "loaded"
        ? (nextState) => {
            onStateChange({ ...nextState, keyword: state.keyword });
          }
        : onStateChange,
  });
  const rowsRetry = useRetryKeepingError(
    {
      error: collection.error,
      isFetching: collection.isInitialLoading || collection.isRefreshing,
      refetch: () => {
        if (collection.facetsError) void collection.refetchFacets();
        return collection.refetch();
      },
    },
    JSON.stringify([
      effectiveRql,
      state.filters,
      requestState.keyword,
      state.page,
      state.sort,
    ]),
  );
  const facetsRetry = useRetryKeepingError(
    {
      error: collection.facetsError,
      isFetching: collection.isFacetsLoading || collection.isFacetsRefreshing,
      refetch: collection.refetchFacets,
    },
    JSON.stringify([
      facetState?.filters,
      effectiveRql,
      (facetState ?? state).filters,
      requestState.keyword,
      shownFacetFields,
    ]),
  );
  const collectionError = rowsRetry.error;
  const rowsRetrying =
    rowsRetry.retrying || (Boolean(collection.error) && collection.isRefreshing);
  const isTotalPending =
    collection.isPlaceholderData || collection.isInitialLoading;
  const rowLinkFields = new Set(
    profile.rowLinkFields ?? [profile.rowLinkField ?? profile.idField],
  );
  const columns = profile.columns.map((column) =>
    enableRowLinks &&
    rowLinkFields.has(column.id) &&
    profile.rowHref
      ? {
          ...column,
          href: profile.rowHref as (row: DataTableRow) => string | undefined,
        }
      : column,
  );
  const displayedRows = hasLoadedKeyword
    ? collection.rows.filter((row) =>
        matchesLoadedKeyword(row, normalizedLoadedKeyword),
      )
    : collection.rows;
  const displayedTotal = hasLoadedKeyword
    ? displayedRows.length
    : collection.total;
  const displayedIds = hasLoadedKeyword
    ? displayedRows.map((row) => String(row[profile.idField]))
    : undefined;
  const displayedIdSet = new Set(displayedIds);
  const displayedSelectedIds = hasLoadedKeyword
    ? collection.selectedIds.filter((id) => displayedIdSet.has(id))
    : collection.selectedIds;
  const displayedSelection = hasLoadedKeyword
    ? Object.fromEntries(displayedSelectedIds.map((id) => [id, true as const]))
    : collection.selection;
  const detail = collection.detail as Row | null;
  const isDetailDisplayed =
    !hasLoadedKeyword ||
    (collection.activeId !== null && displayedIdSet.has(collection.activeId));
  const displayedDetail = isDetailDisplayed ? detail : null;
  const selectedActionCount = hasLoadedKeyword
    ? displayedSelectedIds.length
    : collection.isAllPagesSelected
      ? collection.total
      : collection.selectedIds.length;

  const sort = dataSort(state.sort) ?? profile.unsortedOrder;
  const {
    rowById: selectedRowById,
    rememberSelectedRows,
    resolveActionRows,
    resolveAllMatchingRows,
  } = useResourceCollectionRowResolution({
    repository,
    resource: profile.resource,
    idField: profile.idField,
    label: profile.label,
    displayedRows: displayedRows as Row[],
    displayedSelectedIds,
    selectedActionCount,
    isAllPagesSelected: collection.isAllPagesSelected,
    hasLoadedKeyword,
    isPlaceholderData: isTotalPending,
    currentTotal: collection.currentTotal,
    rql: effectiveRql,
    keyword: requestState.keyword,
    keywordMode: profile.serverKeywordMode,
    sort,
  });
  const allResultsScope: DownloadScope = hasLoadedKeyword
    ? { kind: "selected", ids: displayedIds ?? [] }
    : {
        kind: "query",
        rql: effectiveRql,
        keyword: requestState.keyword,
        keywordMode: profile.serverKeywordMode,
      };
  const downloadSpec = resolveCollectionDownloadSpec(
    profile.resource,
    typeof profile.download === "function"
      ? profile.download(state)
      : profile.download,
  );
  // A refining table applies its keyword and its refinement together, so both
  // are shown and named.
  const shownKeyword =
    [state.keyword, keywordMode === "refine" ? state.refine : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  // One keyword for the tile's query label and the file name, so they cannot
  // drift; only the name falls back to an outer list's keyword (below).
  const nameKeyword = hasLoadedKeyword ? loadedKeyword.trim() : shownKeyword;
  const downloadQueryLabel = nameKeyword
    ? `keyword: ${nameKeyword}`
    : state.rql
      ? "custom query"
      : undefined;
  const nameLabel = profile.exportFileName ?? profile.label;
  // An outer list's query (the Genome list's, on its related tabs) scopes these
  // rows too: its filters are merged with this table's own (the table's value
  // wins on a shared field) and the name lists them all in field-name order;
  // its keyword and query flag apply only when this table has none of its own.
  const downloadNameBase = collectionDownloadFileNameBase({
    label: nameLabel,
    subject: downloadSubject,
    filters: {
      ...outerDownloadScope?.filters,
      ...(facetState ?? state).filters,
    },
    keyword: nameKeyword || outerDownloadScope?.keyword,
    customQuery: Boolean(state.rql) || Boolean(outerDownloadScope?.customQuery),
  });
  const selectedDownloadNameBase = collectionDownloadFileNameBase({
    label: nameLabel,
    subject: downloadSubject,
  });

  const { actionBar, actionDialogs } = useResourceCollectionActions({
    profile,
    selection: {
      count: selectedActionCount,
      ids: collection.selectedIds,
      displayedIds: displayedSelectedIds,
      isAllPagesSelected: collection.isAllPagesSelected,
      total: collection.total,
      isPlaceholderData: isTotalPending,
      currentTotal: collection.currentTotal,
      rowById: selectedRowById,
    },
    detail: displayedDetail,
    activeId: isDetailDisplayed ? collection.activeId : null,
    columnVisibility,
    resolveActionRows,
    resolveAllMatchingRows,
    download: {
      spec: downloadSpec,
      allResults: { scope: allResultsScope, total: displayedTotal },
      sort,
      visibleColumnIds: profile.columns
        .filter((column) => columnVisibility[column.id])
        .map((column) => column.id),
      fileNameBase: downloadNameBase,
      selectedFileNameBase: selectedDownloadNameBase,
      queryLabel: downloadQueryLabel,
    },
    onError: setActionError,
    onShowInGraph,
  });

  const detailContent = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto bg-background text-foreground shadow-md">
        {collection.detailError ? (
          <Alert variant="destructive" className="m-4">
            <AlertTitle>Could not load record details</AlertTitle>
            <AlertDescription>
              {collection.detailError instanceof Error
                ? collection.detailError.message
                : String(collection.detailError)}
            </AlertDescription>
          </Alert>
        ) : (
          <InfoPanel
            variant="search"
            activeTab={profile.resource}
            selectedIds={displayedSelectedIds}
            selectedRow={displayedDetail}
            isLoading={collection.isDetailLoading && isDetailDisplayed}
            isAllPagesSelected={
              hasLoadedKeyword ? false : collection.isAllPagesSelected
            }
            totalItems={displayedTotal}
          />
        )}
      </div>
    </div>
  );

  const toolbar = (
    <ResourceFilterBar
      layoutKey={canonicalLayoutKey}
      keyword={
        keywordMode === "server"
          ? state.keyword
          : keywordMode === "refine"
            ? state.refine
            : loadedKeyword
      }
      filters={state.filters}
      facets={collection.facets}
      facetStatuses={collection.facetStatuses}
      facetsError={
        facetsRetry.error && !collectionError
          ? formatUserFacingErrorMessage(
              facetsRetry.error,
              genericFacetErrorMessage,
            )
          : undefined
      }
      facetsUnavailable={Boolean(facetsRetry.error && collectionError)}
      facetsRetrying={facetsRetry.retrying}
      onRetryFacets={facetsRetry.retry}
      onFacetsWanted={() => {
        setFacetsWanted(true);
      }}
      onPrefetchFacets={() => {
        collection.prefetchFacets(facetFieldList);
      }}
      columns={orderedColumnIds.map((id) => ({
        id,
        label: columnById.get(id)?.label ?? id,
        visible: columnVisibility[id] ?? false,
        defaultVisible: defaultColumnVisibility[id] ?? false,
        defaultIndex: defaultColumnOrder.indexOf(id),
      }))}
      setColumns={({ visibility, order }) => {
        updateTableLayout({
          ...(visibility && {
            visibility: diffBooleanOverrides(defaultColumnVisibility, {
              ...columnVisibility,
              ...visibility,
            }),
          }),
          ...(order && {
            order: sameOrder(order, defaultColumnOrder) ? undefined : order,
          }),
        });
      }}
      resetColumns={() => {
        updateTableLayout({ visibility: undefined, order: undefined });
      }}
      definitions={profile.facets ?? []}
      filterLabels={profile.filterLabels}
      explicitRql={explicitRql}
      filtersBesideRql={filtersBesideRql}
      keywordPlaceholder={keywordPlaceholder}
      onChange={({ keyword, filters, clearRql, clearAll }) => {
        if (keywordMode === "loaded") {
          const nextLoadedKeyword = keyword ?? "";
          if (nextLoadedKeyword !== loadedKeyword) {
            collection.setSelection({});
            collection.setIsAllPagesSelected(false);
          }
          setInternalLoadedKeyword(nextLoadedKeyword);
          onLoadedKeywordChange?.(nextLoadedKeyword);
          if (filters === state.filters && !clearRql) return;
        }
        const next = {
          ...state,
          keyword: keywordMode === "server" ? keyword : state.keyword,
          refine: keywordMode === "refine" ? keyword : state.refine,
          filters:
            state.rql && !clearRql
              ? Object.fromEntries([
                  ...Object.entries(state.filters).filter(
                    ([name]) => !filtersBesideRql.includes(name),
                  ),
                  ...Object.entries(filters).filter(([name]) =>
                    filtersBesideRql.includes(name),
                  ),
                ])
              : filters,
          rql: clearRql ? undefined : state.rql,
          page: 1,
        };
        if (clearAll) onStateChange(next, { clearAll });
        else onStateChange(next);
      }}
    />
  );

  // Leads the collection, or follows its toolbar where a view switch is pinned over the page's
  // top-left (`toolbar-layout.tsx`).
  const actionAlert = actionError && (
    <Alert variant="destructive">
      <AlertTitle>Could not complete action</AlertTitle>
      <AlertDescription>{actionError}</AlertDescription>
    </Alert>
  );

  return (
    <section
      aria-label={profile.label}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <span className="sr-only" aria-live="polite">
        {collectionError
          ? rowsRetrying
            ? "Retrying…"
            : ""
          : collection.isInitialLoading
            ? "Loading results…"
            : collection.isRefreshing
              ? "Refreshing results..."
              : `${String(displayedTotal)} results`}
      </span>

      {!toolbarLayout.actionErrorBelowToolbar && actionAlert}

      {/* One workspace whether or not the rows failed, so the toolbar is
         never remounted by a failure or its Retry. */}
      <ResourceWorkspace
        toolbar={toolbar}
        hasActionRail={!collectionError}
        hasSidePanel={
          !collectionError &&
          (hasLoadedKeyword
            ? displayedSelectedIds.length > 0
            : collection.isAllPagesSelected ||
              collection.selectedIds.length > 0)
        }
        actionBar={actionBar}
        sidePanel={detailContent}
      >
        {toolbarLayout.actionErrorBelowToolbar && actionAlert}
        {/* The table stays under a failed read: rows TanStack still holds
           remain, and with none its header and pager frame stay in place. */}
        <div className="flex min-h-0 flex-1 flex-col gap-flow">
          {collectionError ? (
            <Alert variant="destructive" aria-busy={rowsRetrying || undefined}>
              <AlertTitle>
                Could not load {profile.label.toLowerCase()}
              </AlertTitle>
              <AlertDescription>
                <p>
                  {formatUserFacingErrorMessage(
                    collectionError,
                    genericCollectionErrorMessage,
                  )}
                </p>
                <QueryRetryButton
                  retrying={rowsRetrying}
                  onRetry={rowsRetry.retry}
                />
              </AlertDescription>
            </Alert>
          ) : null}
          <DataTable
            id={`${profile.resource}-collection`}
            resource={profile.resource}
            idField={profile.idField}
            data={displayedRows}
            columns={columns}
            totalItems={displayedTotal}
            pageIndex={hasLoadedKeyword ? 0 : state.page - 1}
            pageSize={resourceCollectionPageSize}
            sorting={collection.sorting}
            columnVisibility={columnVisibility}
            onColumnVisibilityChange={setColumnVisibility}
            savedColumnWidths={tableLayout.widths}
            onColumnWidthsCommit={(widths) => {
              updateTableLayout((current) => ({
                widths: { ...current.widths, ...widths },
              }));
            }}
            rowSelection={displayedSelection}
            selectedIds={displayedSelectedIds}
            isAllPagesSelected={
              hasLoadedKeyword ? false : collection.isAllPagesSelected
            }
            onAllPagesSelectionChange={(selected) => {
              collection.setIsAllPagesSelected(selected);
              if (selected) collection.setSelection({});
            }}
            totalSelectedCount={
              hasLoadedKeyword
                ? displayedSelectedIds.length
                : collection.isAllPagesSelected
                  ? collection.total
                  : collection.selectedIds.length
            }
            onPageChange={collection.setPageIndex}
            onSortingChange={collection.setSorting}
            onRowSelectionChange={(selection) => {
              collection.setSelection(selection);
              rememberSelectedRows(selection);
            }}
            showExportControls={false}
            hideColumnControls
            columnOrder={["__select__", ...orderedColumnIds]}
            onColumnOrderChange={(order) => {
              const ids = order.filter((id) => id !== "__select__");
              updateTableLayout({
                order: sameOrder(ids, defaultColumnOrder) ? undefined : ids,
              });
            }}
            scrollRegionLabel={`${profile.label} results table`}
            isLoading={collection.isInitialLoading || collection.isPageLoading}
            isRefreshing={collection.isPlaceholderData}
            errorMessage={collectionError ? tableErrorMessage : undefined}
          />
        </div>
      </ResourceWorkspace>
      {actionDialogs}
    </section>
  );
}
