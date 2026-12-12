"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { RowSelectionState, SortingState } from "@tanstack/react-table";
import { dataSort, type CollectionState } from "@/lib/views/collection-state";
import {
  collectionQueryOptions,
  type DataRepository,
  type DataResource,
  type DataSort,
  memberQueryOptions,
} from "@/lib/data-api";
import { noop } from "@/lib/utils";
import { useSettledValue } from "@/hooks/use-settled-value";
import { resourceCollectionPageSize } from "./collection-state";
import { useFacetCounts } from "./use-facet-counts";
export type { FacetStatus, ResourceFacets } from "./use-facet-counts";
export type ResourceRow = Record<string, unknown>;

export interface UseResourceCollectionOptions {
  repository: DataRepository;
  resource: DataResource;
  idField: string;
  fields: readonly string[];
  detailFields?: readonly string[];
  facetFields?: readonly string[];
  prefetchNextPage: boolean;
  structuralRql?: string;
  /** `ResourceCollection` leaves the field's own filter out (multi-select faceting); omitted uses `structuralRql`. */
  facetStructuralRql?: (field: string) => string | undefined;
  serverKeywordMode?: "exact" | "prefix";
  /** Row order while no column is sorted; not shown as a column sort. */
  unsortedOrder?: DataSort;
  state: CollectionState;
  onStateChange: (state: CollectionState) => void;
}

function combineRql(...parts: (string | undefined)[]) {
  const predicates = parts.filter((part): part is string => part !== undefined);
  if (predicates.length === 0) return undefined;
  if (predicates.length === 1) return predicates[0];
  return `and(${predicates.join(",")})`;
}

export function useResourceCollection<Row extends ResourceRow>({
  repository,
  resource,
  idField,
  fields,
  detailFields = fields,
  facetFields = [],
  prefetchNextPage,
  structuralRql,
  facetStructuralRql,
  serverKeywordMode,
  unsortedOrder,
  state,
  onStateChange,
}: UseResourceCollectionOptions) {
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [isAllPagesSelected, setIsAllPagesSelected] = useState(false);
  const rql = combineRql(structuralRql, state.rql);
  const queryIdentity = JSON.stringify([
    resource,
    structuralRql,
    state.rql,
    state.keyword,
    state.filters,
  ]);
  const [previousQueryIdentity, setPreviousQueryIdentity] =
    useState(queryIdentity);
  if (previousQueryIdentity !== queryIdentity) {
    setPreviousQueryIdentity(queryIdentity);
    setSelection({});
    setIsAllPagesSelected(false);
  }
  const fieldsKey = fields.join("\0");
  const request = useMemo(
    () => ({
      rql,
      keyword: state.keyword,
      keywordMode: serverKeywordMode,
      page: state.page,
      pageSize: resourceCollectionPageSize,
      sort: dataSort(state.sort) ?? unsortedOrder,
      fields: fieldsKey ? fieldsKey.split("\0") : [],
    }),
    [
      fieldsKey,
      rql,
      serverKeywordMode,
      state.keyword,
      state.page,
      state.sort,
      unsortedOrder,
    ],
  );
  const query = useQuery(
    collectionQueryOptions<Row>(repository, resource, request),
  );
  const facetCounts = useFacetCounts({
    repository,
    resource,
    idField,
    facetFields,
    rqlFor: (field) =>
      combineRql(
        facetStructuralRql ? facetStructuralRql(field) : structuralRql,
        state.rql,
      ),
    keyword: state.keyword,
    keywordMode: serverKeywordMode,
  });
  const total = query.data?.total ?? 0;
  useEffect(() => {
    if (!prefetchNextPage || query.isPlaceholderData) return;
    if (state.page * resourceCollectionPageSize >= total) return;
    const nextRequest = { ...request, page: state.page + 1 };
    void queryClient
      .query({
        ...collectionQueryOptions(repository, resource, nextRequest),
        staleTime: 5 * 60 * 1000,
      })
      .catch(noop);
  }, [
    prefetchNextPage,
    query.isPlaceholderData,
    queryClient,
    repository,
    request,
    resource,
    state.page,
    total,
  ]);
  const rows = query.data?.rows;
  const visibleRows = rows ?? [];
  const selectedIds = Object.keys(selection);
  const activeId =
    !isAllPagesSelected && selectedIds.length === 1 ? selectedIds[0] : null;

  // The member read waits until the selection has rested for 200 ms, so arrowing
  // through rows never fires a read per row. Until then the panel shows the
  // row's page record, never the previous row's member record or its error.
  const settledId = useSettledValue(activeId, 200);
  const detailSettled = activeId !== null && settledId === activeId;
  const detailQuery = useQuery({
    ...memberQueryOptions<Row>(repository, resource, {
      id: settledId ?? "",
      idField,
      fields: [...detailFields],
    }),
    enabled: detailSettled,
  });
  const pageRow =
    activeId === null
      ? undefined
      : visibleRows.find((row) => String(row[idField]) === activeId);
  const fieldSet = new Set(fields);
  const hasCompletePageRow =
    pageRow !== undefined &&
    (fields.length === 0 ||
      (detailFields.length > 0 &&
        detailFields.every((field) => fieldSet.has(field))));
  const activeSort = dataSort(state.sort);
  const sorting: SortingState = activeSort
    ? [{ id: activeSort.field, desc: activeSort.direction === "desc" }]
    : [];

  return {
    ...facetCounts,
    activeId,
    /** Rejects with `CancelledError` when the query is replaced before the read lands. */
    currentTotal: async () =>
      (
        await queryClient.query({
          ...collectionQueryOptions<Row>(repository, resource, request),
          staleTime: "static",
        })
      ).total,
    detail: (detailSettled ? detailQuery.data?.row : undefined) ?? pageRow ?? null,
    detailError: detailSettled ? detailQuery.error : null,
    isAllPagesSelected,
    isDetailLoading: detailSettled
      ? detailQuery.isLoading && !hasCompletePageRow
      : activeId !== null && pageRow === undefined,
    isInitialLoading: query.isLoading,
    isRefreshing: query.isFetching && !query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    // A page that was not prefetched shows the skeleton, not rows the user paged away from; a same-page change keeps them.
    isPageLoading: query.isPlaceholderData && query.data.page !== state.page,
    error: query.error,
    refetch: query.refetch,
    rows: visibleRows,
    selection,
    selectedIds,
    sorting,
    total,
    setIsAllPagesSelected,
    setSelection,
    setPageIndex: (pageIndex: number) => {
      onStateChange({ ...state, page: pageIndex + 1 });
    },
    setSorting: (next: SortingState) => {
      const primary = next[0];
      onStateChange({
        ...state,
        page: 1,
        sort: `${primary.id}:${primary.desc ? "desc" : "asc"}`,
      });
    },
  };
}
