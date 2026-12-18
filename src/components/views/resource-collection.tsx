"use client";

import { useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InfoPanel } from "@/components/detail-panel/info-panel";
import { CollectionErrorPanel } from "./collection-error-panel";
import { QueryRetryButton } from "./query-retry-button";
import { ScopeTooBroadPanel } from "./scope-too-broad-panel";
import { useCollectionToolbarLayout } from "./collection-filters/toolbar-layout";
import {
  ResourceFilterBar,
  type ResourceFilterBarControl,
} from "./resource-filter-bar";
import { useRetryKeepingError } from "./use-retry-keeping-error";
import { ResourceWorkspace } from "./resource-workspace";
import { useDownloadNameScope } from "./download-name-scope";
import { useResourceCollectionActions } from "./resource-collection-actions";
import { useResourceCollectionRowResolution } from "./use-resource-collection-row-resolution";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRow,
  type VirtualizerApi,
} from "@/components/shared/data-table";
import { GridCard } from "@/components/shared/grid/grid-card";
import { GridLiveRegion } from "@/components/shared/grid/grid-live-region";
import {
  GridFooter,
  GridFooterSummary,
  GridPager,
  GridSelectAllButton,
  GridSelectionCount,
  gridTableErrorMessage,
} from "@/components/shared/grid/grid-footer";
import { applyGridKey } from "@/lib/grid/cursor";
import type { GridKeyAction } from "@/lib/grid/keyboard";
import { useResourceCollection } from "@/hooks/views/use-resource-collection";
import { useTableLayout } from "@/hooks/use-table-layout";
import { useGridDensity } from "@/components/shared/grid/use-grid-density";
import { dataSort, type CollectionState } from "@/lib/views/collection-state";
import {
  collectionFieldLabeler,
  describeRql,
} from "@/lib/views/describe-rql";
import { rqlKeyword } from "@/lib/views/rql";
import {
  applyBooleanOverrides,
  applyColumnOrder,
  columnLayoutPatch,
} from "@/lib/table-layout";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { resourceCollectionPageSize } from "@/hooks/views/collection-state";
import {
  DataRepositoryError,
  type DataRepository,
  type DataResource,
  type DataSort,
} from "@/lib/data-api";
import { joinTooBroadCode } from "@/lib/data-api/join-too-broad";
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
   * Where the saved column layout lives when it is not `collection:<resource>`;
   * favorite facets stay there. A scope whose column defaults differ from the
   * resource's elsewhere needs its own key: `diffBooleanOverrides` rewrites the
   * whole visibility record against the writer's defaults, so two default sets
   * under one key erase each other.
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

/** The footer's "a-b": the rows on screen, or the page they will fill while it loads. */
function footerRange(
  pageStart: number,
  pageSize: number,
  total: number,
  rowCount: number,
  isLoading: boolean,
) {
  if (total === 0) return { from: 0, to: 0 };
  const from = pageStart + 1;
  if (isLoading) return { from, to: Math.min(pageStart + pageSize, total) };
  return {
    from,
    to: rowCount > 0 ? Math.min(pageStart + rowCount, total) : 0,
  };
}

const genericCollectionErrorMessage =
  "The requested records could not be loaded. Please try again.";

const scopeTooBroadTableMessage = "Narrow the scope to see results.";

const genericFacetErrorMessage =
  "The filter values could not be loaded. Please try again.";

export interface ResourceCollectionProps<Row extends DataTableRow> {
  profile: ResourceCollectionProfile<Row>;
  repository: DataRepository;
  state: CollectionState;
  /**
   * `change.clearAll` keeps the rql and clears the keyword and every filter,
   * defaults included, so the caller must not restore them. Any other change
   * that drops the rql (a pick on a filter outside `filtersBesideRql`, or one
   * made before a Clear all lands) leaves the defaults to the caller.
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
  scopeNarrowing?: { tab: string };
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
  scopeNarrowing,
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
  const [density, setDensity] = useGridDensity();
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
  const [facetsWanted, setFacetsWanted] = useState(false);
  // Every facet the profile defines is counted, in one read, once the user
  // reaches for the filters.
  const facetFieldList = (profile.facets ?? []).map((facet) => facet.field);
  const shownFacetFields = facetsWanted ? facetFieldList : [];
  const defaultColumnOrder = profile.columns.map((column) => column.id);
  // What a Columns menu or header change is diffed against (`columnLayoutPatch`).
  const columnDefaults = {
    visibility: defaultColumnVisibility,
    order: defaultColumnOrder,
  };
  // The header hands over every column's visibility, so it goes over none.
  const setColumnVisibility = (next: Record<string, boolean>) => {
    updateTableLayout(columnLayoutPatch(columnDefaults, {}, { visibility: next }));
  };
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
  const scopeRefusal =
    collectionError instanceof DataRepositoryError &&
    collectionError.code === joinTooBroadCode
      ? collectionError.details
      : undefined;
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
  // rows too: its filters merge with the table's own (the table's wins) and the
  // name lists them in field-name order; its keyword and query flag apply only
  // when the table has none.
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

  // The keyboard cursor is the surface's own state, apart from the selection
  // and the detail target; the anchor is where a Shift range starts.
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [virtualizer, setVirtualizer] = useState<VirtualizerApi | null>(null);
  // Bumped by Enter: the shell opens the panel and moves focus to its heading
  // once it is drawn, waiting for a record still loading (`ActionPanelShell`).
  const [panelOpenRequest, setPanelOpenRequest] = useState(0);
  const filterBarControl = useRef<ResourceFilterBarControl>(null);
  const pageIds = displayedRows.map((row) => String(row[profile.idField]));
  const shownCursorId =
    cursorId !== null && pageIds.includes(cursorId) ? cursorId : null;

  const writeSelection = (ids: readonly string[]) => {
    const next = Object.fromEntries(ids.map((id) => [id, true as const]));
    if (collection.isAllPagesSelected) collection.setIsAllPagesSelected(false);
    collection.setSelection(next);
    rememberSelectedRows(next);
  };

  const onKeyAction = (action: GridKeyAction, keyCursorId: string | null) => {
    // Every result is already selected; the page alone would narrow it.
    if (action.kind === "selectAll" && collection.isAllPagesSelected) return;
    // While the next page loads, `pageIds` still lists the previous page's
    // rows (drawn as skeletons): keys that target a row would act on a row
    // nobody sees. Escape and the search shortcut do not target one.
    if (
      collection.isPageLoading &&
      action.kind !== "clear" &&
      action.kind !== "focusSearch"
    ) {
      return;
    }
    const effect = applyGridKey(action, {
      pageIds,
      cursorId: keyCursorId,
      anchorId,
      selectedIds: displayedSelectedIds,
    });
    if (!effect) return;
    setCursorId(effect.cursorId);
    setAnchorId(effect.anchorId);
    if (effect.selection) writeSelection(effect.selection);
    if (effect.cursorId !== null) {
      virtualizer?.scrollToIndex(pageIds.indexOf(effect.cursorId));
    }
    if (effect.open) setPanelOpenRequest((count) => count + 1);
  };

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

  const toolbarKeyword =
    keywordMode === "server"
      ? state.keyword
      : keywordMode === "refine"
        ? state.refine
        : loadedKeyword;

  // The toolbar's changes, and the empty state's Clear filters, which sends
  // exactly what the toolbar's Clear all does.
  const applyToolbarChange = ({
    keyword,
    filters,
    clearRql,
    clearAll,
  }: {
    keyword?: string;
    filters: CollectionState["filters"];
    clearRql?: boolean;
    clearAll?: boolean;
  }) => {
    if (keywordMode === "loaded") {
      const nextLoadedKeyword = keyword ?? "";
      if (nextLoadedKeyword !== loadedKeyword) {
        collection.setSelection({});
        collection.setIsAllPagesSelected(false);
        setCursorId(null);
        setAnchorId(null);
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
  };

  const toolbar = (
    <ResourceFilterBar
      layoutKey={canonicalLayoutKey}
      keyword={toolbarKeyword}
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
      setColumns={(change) => {
        updateTableLayout(
          columnLayoutPatch(columnDefaults, columnVisibility, change),
        );
      }}
      resetColumns={() => {
        updateTableLayout({ visibility: undefined, order: undefined });
      }}
      density={density}
      onDensityChange={setDensity}
      definitions={profile.facets ?? []}
      filterLabels={profile.filterLabels}
      explicitRql={explicitRql}
      filtersBesideRql={filtersBesideRql}
      keywordPlaceholder={keywordPlaceholder}
      onChange={applyToolbarChange}
      controlRef={filterBarControl}
    />
  );

  // Under no results, the toolbar's Clear all again, offered when it is (a
  // keyword or a filter; a hand-written query keeps its chip).
  const emptyAction =
    toolbarKeyword || Object.keys(state.filters).length > 0 ? (
      <Button
        variant="link"
        size="text"
        onClick={() => {
          // The bar's own Clear all, which also drops its keyword draft.
          filterBarControl.current?.clearAll();
        }}
      >
        Clear filters
      </Button>
    ) : undefined;

  // Leads the collection, or follows its toolbar where a view switch is pinned over the page's
  // top-left (`toolbar-layout.tsx`).
  const actionAlert = actionError && (
    <Alert variant="destructive">
      <AlertTitle>Could not complete action</AlertTitle>
      <AlertDescription>{actionError}</AlertDescription>
    </Alert>
  );

  const isTableLoading = collection.isInitialLoading || collection.isPageLoading;
  const isAllPagesSelected = hasLoadedKeyword
    ? false
    : collection.isAllPagesSelected;
  const pageStart = hasLoadedKeyword
    ? 0
    : (state.page - 1) * resourceCollectionPageSize;
  const { from, to } = footerRange(
    pageStart,
    resourceCollectionPageSize,
    displayedTotal,
    displayedRows.length,
    isTableLoading,
  );
  // A failed read with no rows held says so; a failed refetch keeps the rows it
  // holds, and their count, under the Alert.
  const footerState =
    collectionError && displayedRows.length === 0
      ? "error"
      : isTableLoading && displayedTotal === 0
        ? "loading"
        : "ready";
  const selectedCount = isAllPagesSelected
    ? collection.total
    : displayedSelectedIds.length;
  const isPageSelected =
    pageIds.length > 0 && pageIds.every((id) => id in displayedSelection);

  const footer = (
    <GridFooter
      summary={
        <GridFooterSummary
          state={footerState}
          from={from}
          to={to}
          total={displayedTotal}
          noun={{ one: "result", many: "results" }}
        />
      }
      selection={
        !collectionError && selectedCount > 0 ? (
          <GridSelectionCount
            count={isAllPagesSelected ? null : selectedCount}
          >
            {/* Across pages once the whole page is picked, as the banner
               over the table offered it. Loaded-keyword rows are one page. */}
            {!hasLoadedKeyword && (isAllPagesSelected || isPageSelected) && (
              <GridSelectAllButton
                pageCount={displayedRows.length}
                total={collection.total}
                allSelected={isAllPagesSelected}
                noun="results"
                onSelectAll={() => {
                  collection.setIsAllPagesSelected(true);
                  collection.setSelection({});
                }}
                onClear={() => {
                  collection.setIsAllPagesSelected(false);
                  collection.setSelection({});
                }}
              />
            )}
          </GridSelectionCount>
        ) : undefined
      }
      pager={
        <GridPager
          page={hasLoadedKeyword ? 1 : state.page}
          pageCount={Math.ceil(displayedTotal / resourceCollectionPageSize)}
          onPage={(page) => {
            collection.setPageIndex(page - 1);
          }}
          label={`${profile.resource} results pagination`}
        />
      }
    />
  );

  const errorPanel = collectionError ? (
    scopeRefusal ? (
      <ScopeTooBroadPanel
        message={formatUserFacingErrorMessage(
          collectionError,
          genericCollectionErrorMessage,
        )}
        details={scopeRefusal}
        error={collectionError}
        tab={scopeNarrowing?.tab}
      />
    ) : (
      <CollectionErrorPanel
        title={`Could not load ${profile.label.toLowerCase()}`}
        message={formatUserFacingErrorMessage(
          collectionError,
          genericCollectionErrorMessage,
        )}
        error={collectionError}
        busy={rowsRetrying}
      >
        <QueryRetryButton retrying={rowsRetrying} onRetry={rowsRetry.retry} />
      </CollectionErrorPanel>
    )
  ) : null;
  // With no rows held the error fills the table body, so nothing around the
  // table moves; rows held after a failed refetch keep their count under it.
  const errorInTable = Boolean(collectionError) && displayedRows.length === 0;
  const collectionAlert = errorInTable ? null : errorPanel;
  const belowToolbarAction = toolbarLayout.actionErrorBelowToolbar
    ? actionAlert
    : null;

  return (
    <section
      aria-label={profile.label}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <GridLiveRegion
        status={
          collectionError
            ? "error"
            : collection.isInitialLoading
              ? "loading"
              : "ready"
        }
        retrying={rowsRetrying}
        refreshing={collection.isRefreshing}
        total={displayedTotal}
        searchMatches={undefined}
      />

      {!toolbarLayout.actionErrorBelowToolbar && actionAlert}

      {/* One workspace and one card whether or not the rows failed, so the
         toolbar is never remounted by a failure or its Retry. */}
      <ResourceWorkspace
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
        openRequest={panelOpenRequest}
      >
        <GridCard
          toolbar={toolbar}
          alert={
            (belowToolbarAction || collectionAlert) && (
              <div className="flex shrink-0 flex-col gap-1.5 border-b p-1.5">
                {belowToolbarAction}
                {collectionAlert}
              </div>
            )
          }
          footer={footer}
        >
          {/* The table stays under a failed read: rows TanStack still holds
             remain, and with none its header and the footer stay in place. */}
          <DataTable
            id={`${profile.resource}-collection`}
            density={density}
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
            isAllPagesSelected={isAllPagesSelected}
            onAllPagesSelectionChange={(selected) => {
              collection.setIsAllPagesSelected(selected);
              if (selected) collection.setSelection({});
            }}
            totalSelectedCount={selectedCount}
            onPageChange={collection.setPageIndex}
            onSortingChange={collection.setSorting}
            onRowSelectionChange={(selection) => {
              collection.setSelection(selection);
              rememberSelectedRows(selection);
            }}
            // One anchor for Shift-click and Shift+arrow: a click or a checkbox
            // toggle (an uncheck too) moves the cursor and the anchor to its
            // row, and a Shift-click ranges from the anchor and moves the
            // cursor, keeping the anchor.
            anchorRowId={anchorId}
            onAnchorChange={(id) => {
              setCursorId(id);
              setAnchorId(id);
            }}
            onRangeSelect={setCursorId}
            showExportControls={false}
            hideColumnControls
            columnOrder={["__select__", ...orderedColumnIds]}
            onColumnOrderChange={(order) => {
              const ids = order.filter((id) => id !== "__select__");
              updateTableLayout(
                columnLayoutPatch(columnDefaults, {}, { order: ids }),
              );
            }}
            scrollRegionLabel={`${profile.label} results table`}
            isLoading={isTableLoading}
            isRefreshing={collection.isPlaceholderData}
            errorMessage={
              collectionError
                ? scopeRefusal
                  ? scopeTooBroadTableMessage
                  : gridTableErrorMessage
                : undefined
            }
            errorContent={errorInTable ? errorPanel : undefined}
            emptyAction={emptyAction}
            cursorRowId={shownCursorId}
            onKeyAction={onKeyAction}
            onVirtualizerReady={setVirtualizer}
            stickyFirstColumn
            hideFooter
            hideSelectionBanner
            bare
          />
        </GridCard>
      </ResourceWorkspace>
      {actionDialogs}
    </section>
  );
}
