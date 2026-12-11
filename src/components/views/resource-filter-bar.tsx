"use client";

import {
  useImperativeHandle,
  useOptimistic,
  useTransition,
  type Ref,
} from "react";
import { useDebouncedDraft } from "@/hooks/use-debounced-draft";
import { useTableLayout } from "@/hooks/use-table-layout";
import type {
  FacetStatus,
  ResourceFacets,
} from "@/hooks/views/use-resource-collection";
import {
  diffBooleanOverrides,
  resolveFavoriteFacets,
} from "@/lib/table-layout";
import type { CollectionState } from "@/lib/views/collection-state";
import { CollectionToolbar } from "./collection-filters/collection-toolbar";
import type {
  CollectionColumnControls,
  ExplicitRqlView,
} from "./collection-filters/types";
import type { ResourceCollectionFacet } from "./resource-collection";

/** What the owner of a bar can ask of it besides props. */
export interface ResourceFilterBarControl {
  /** The toolbar's Clear all: the filters, and the keyword draft with its pending timer. */
  clearAll: () => void;
}

export interface ResourceFilterBarProps extends CollectionColumnControls {
  layoutKey: string;
  keyword?: string;
  filters: CollectionState["filters"];
  facets: ResourceFacets;
  facetStatuses: Partial<Record<string, FacetStatus>>;
  facetsError?: string;
  onRetryFacets?: () => void;
  facetsRetrying?: boolean;
  facetsUnavailable?: boolean;
  onFacetsWanted: () => void;
  onPrefetchFacets: () => void;
  definitions: readonly ResourceCollectionFacet[];
  /** Labels for a filter `definitions` does not define (a pill reads "Protein", not `interactor`). */
  filterLabels?: Readonly<Record<string, string>>;
  explicitRql?: ExplicitRqlView;
  filtersBesideRql?: readonly string[];
  keywordPlaceholder?: string;
  /** Commit a keyword still in its debounce when the bar unmounts (a bar in a tab that unmounts when hidden). */
  flushKeywordOnUnmount?: boolean;
  onChange: (update: {
    keyword?: string;
    filters: CollectionState["filters"];
    clearRql?: boolean;
    clearAll?: boolean;
  }) => void;
  /** Lets the owner run the toolbar's Clear all (the empty state's Clear filters does). */
  controlRef?: Ref<ResourceFilterBarControl>;
}

export function ResourceFilterBar({
  layoutKey,
  keyword,
  filters,
  facets,
  facetStatuses,
  facetsError,
  onRetryFacets,
  facetsRetrying = false,
  facetsUnavailable = false,
  onFacetsWanted,
  onPrefetchFacets,
  definitions,
  filterLabels,
  explicitRql,
  filtersBesideRql = [],
  keywordPlaceholder,
  flushKeywordOnUnmount = false,
  onChange,
  controlRef,
  columns,
  setColumns,
  resetColumns,
  density,
  onDensityChange,
}: ResourceFilterBarProps) {
  const hasExplicitRql = explicitRql !== undefined;
  // A pick is shown at once and kept while its write is in flight: `onChange`
  // runs in a transition, and `router.push` (a navigation that commits only
  // when the server answers) joins it. When the transition settles, the
  // overlay gives way to the page's filters in the same commit, so a slow
  // navigation keeps the pick and a pick the page dropped reverts then.
  const [, startTransition] = useTransition();
  const [pending, setPending] = useOptimistic<{
    filters: CollectionState["filters"];
    clearRql: boolean;
  } | null>(null);
  // `filters` itself, not a copy, when nothing is pending: loaded keyword mode
  // tells a keyword-only write apart by identity.
  const shownFilters = pending ? pending.filters : filters;

  const [keywordDraft, setKeywordDraft] = useDebouncedDraft(
    keyword ?? "",
    (value) => {
      onChange({
        keyword: value || undefined,
        filters: shownFilters,
        clearRql: pending?.clearRql,
      });
    },
    {
      normalize: (value) => value.trim(),
      flushOnUnmount: flushKeywordOnUnmount,
    },
  );
  const [layout, updateLayout] = useTableLayout(layoutKey);
  const { defaults: noFavorites, favorites: favoriteState } =
    resolveFavoriteFacets(definitions, layout.facets);
  const favoriteFields = new Set(
    Object.keys(favoriteState).filter((field) => favoriteState[field]),
  );

  const setFieldValues = (field: string, values: string[]) => {
    const next = { ...shownFilters };
    if (values.length > 0) next[field] = values;
    else Reflect.deleteProperty(next, field);
    const clearRql =
      Boolean(pending?.clearRql) ||
      (hasExplicitRql && !filtersBesideRql.includes(field));
    startTransition(() => {
      setPending({ filters: next, clearRql });
      onChange({ keyword, filters: next, clearRql });
    });
  };

  const clearExplicitRql = () => {
    startTransition(() => {
      setPending({ filters: shownFilters, clearRql: true });
      onChange({ keyword, filters: shownFilters, clearRql: true });
    });
  };

  const clearAll = () => {
    // The explicit rql has its own control (the chip's ×), so Clear all
    // leaves it alone; it only carries on a replacement a pick started.
    const clearRql = Boolean(pending?.clearRql);
    // Also cancels a keyword still in its debounce, which would otherwise
    // commit after the clear and undo it.
    setKeywordDraft("");
    startTransition(() => {
      setPending({ filters: {}, clearRql });
      onChange({
        keyword: undefined,
        filters: {},
        clearRql,
        clearAll: true,
      });
    });
  };
  useImperativeHandle(controlRef, () => ({ clearAll }));

  return (
    <CollectionToolbar
      keyword={keywordDraft}
      onKeywordChange={setKeywordDraft}
      keywordPlaceholder={keywordPlaceholder}
      definitions={definitions}
      filterLabels={filterLabels}
      favoriteFields={favoriteFields}
      setFieldFavorite={(field, favorite) => {
        updateLayout({
          facets: diffBooleanOverrides(noFavorites, {
            ...favoriteState,
            [field]: favorite,
          }),
        });
      }}
      facets={facets}
      facetStatus={(field) => facetStatuses[field] ?? "loading"}
      facetsError={facetsError}
      onRetryFacets={onRetryFacets}
      facetsRetrying={facetsRetrying}
      facetsUnavailable={facetsUnavailable}
      onFacetsWanted={onFacetsWanted}
      onPrefetchFacets={onPrefetchFacets}
      filters={shownFilters}
      toggleValue={(field, value) => {
        const current = shownFilters[field] ?? [];
        setFieldValues(
          field,
          current.includes(value)
            ? current.filter((item) => item !== value)
            : [...current, value],
        );
      }}
      setFieldValues={setFieldValues}
      clearAll={clearAll}
      canClear={
        Boolean(keywordDraft) || Object.keys(shownFilters).length > 0
      }
      explicitRql={explicitRql}
      clearExplicitRql={clearExplicitRql}
      columns={columns}
      setColumns={setColumns}
      resetColumns={resetColumns}
      density={density}
      onDensityChange={onDensityChange}
    />
  );
}
