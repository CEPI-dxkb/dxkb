"use client";

import { useRef, useState, type CSSProperties } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  GridSearchInput,
  GridToolbar,
} from "@/components/shared/grid/grid-toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { QueryRetryButton } from "../query-retry-button";
import {
  ActiveFilterPill,
  MorePillFace,
  PillFace,
  usePillOverflow,
  type FacetView,
} from "./active-filter-pill";
import { LazyColumnsMenu } from "./lazy-columns-menu";
import { ExplicitRqlChip } from "./explicit-rql-chip";
import { facetValueOptions } from "./facet-values";
import {
  FiltersMenu,
  useFiltersMenuState,
  type FacetGroup,
} from "./filters-menu";
import { useCollectionToolbarLayout } from "./toolbar-layout";
import type { CollectionToolbarProps } from "./types";

export function CollectionToolbar(props: CollectionToolbarProps) {
  const {
    keyword,
    onKeywordChange,
    keywordPlaceholder,
    definitions,
    filterLabels,
    favoriteFields,
    setFieldFavorite,
    facets,
    facetStatus,
    facetsError,
    onRetryFacets,
    facetsRetrying,
    facetsUnavailable,
    onFacetsWanted,
    onPrefetchFacets,
    filters,
    toggleValue,
    setFieldValues,
    clearAll,
    canClear,
    explicitRql,
    clearExplicitRql,
    columns,
    setColumns,
    resetColumns,
    density,
    onDensityChange,
  } = props;
  const layout = useCollectionToolbarLayout();

  const definedFields = definitions.map((definition) => definition.field);
  const isDefined = (field: string) => definedFields.includes(field);
  const labelFor = (field: string) =>
    definitions.find((definition) => definition.field === field)?.label ??
    filterLabels?.[field] ??
    field;
  const hasFilter = (field: string) => (filters[field]?.length ?? 0) > 0;
  const [heldField, setHeldField] = useState<string | null>(null);
  const linkFields = new Set(
    [...Object.keys(filters).filter(hasFilter), heldField].filter(
      (field): field is string => field !== null && !isDefined(field),
    ),
  );
  const menuFields = [...definedFields, ...linkFields];
  const activeFields = menuFields.filter(hasFilter);

  const rowFields = menuFields.filter(
    (field) => hasFilter(field) || field === heldField,
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const { overflow, measured, minTrackWidth } = usePillOverflow(
    trackRef,
    measureRef,
  );
  const shownPills = rowFields.filter((field) => !overflow.has(field));
  const hiddenPills = rowFields.filter((field) => overflow.has(field));
  const hiddenPillLabels = hiddenPills.map(labelFor).join(", ");

  // Opens on the first filter with a pick, else the first favorite, else the
  // first filter.
  const menu = useFiltersMenuState(
    menuFields,
    activeFields.at(0) ??
      definedFields.find((field) => favoriteFields.has(field)) ??
      definedFields.at(0) ??
      null,
  );
  // A star moves a filter between Favorites and All filters at once; a pick
  // never moves one, since a filter with a pick is only drawn in orange.
  const groupOf = (field: string): FacetGroup =>
    favoriteFields.has(field) ? "favorite" : "other";

  const toggleFavorite = (field: string) => {
    if (!isDefined(field)) return;
    setFieldFavorite(field, !favoriteFields.has(field));
  };

  const viewOf = (field: string): FacetView => {
    const values = filters[field] ?? [];
    return {
      field,
      label: labelFor(field),
      values,
      status: facetStatus(field),
      notCounted: !isDefined(field),
      options: facetValueOptions(facets[field], values),
    };
  };

  const refreshing = definedFields.some(
    (field) => facetStatus(field) === "stale",
  );

  const facetsErrorMessage =
    facetsError && `Could not load filter values: ${facetsError}`;

  const pills = (
    <>
      {/* With a pill, the track keeps room for "+N" alone (its `overflow-hidden` would
          cut it off), so the chips after it wrap to the next line instead. Until "+N" is
          measured, `min-w-14` holds that room, so the first paint already wraps. */}
      <div
        ref={trackRef}
        style={
          {
            "--pill-track-min": `${String(minTrackWidth)}px`,
          } as CSSProperties
        }
        className={cn(
          "relative flex h-8 flex-1 items-center gap-1.5 overflow-hidden px-1 transition-opacity duration-100",
          rowFields.length === 0
            ? "min-w-0"
            : minTrackWidth > 0
              ? "min-w-(--pill-track-min)"
              : "min-w-14",
          !measured && "opacity-0",
        )}
      >
        {rowFields.length > 0 && (
          <span
            aria-hidden="true"
            className="mr-0.5 h-5 w-px shrink-0 bg-border"
          />
        )}
        {shownPills.map((field) => (
          <ActiveFilterPill
            key={field}
            view={viewOf(field)}
            refreshing={refreshing}
            error={facetsError}
            unavailable={facetsUnavailable}
            onToggle={(value) => {
              toggleValue(field, value);
            }}
            onClear={() => {
              setFieldValues(field, []);
            }}
            onOpenChange={(open) => {
              if (open) {
                setHeldField(field);
                onFacetsWanted();
              } else {
                setHeldField((current) => (current === field ? null : current));
              }
            }}
          />
        ))}
        {hiddenPills.length > 0 && (
          <button
            type="button"
            aria-label={`${String(hiddenPills.length)} more filters: ${hiddenPillLabels}. Open in the Filters menu`}
            title={hiddenPillLabels}
            onClick={() => {
              onFacetsWanted();
              menu.openAt(hiddenPills[0]);
            }}
            className="shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <MorePillFace count={hiddenPills.length} />
          </button>
        )}
        {/* Every pill's full width, out of the flow, for the overflow count. */}
        <div
          ref={measureRef}
          inert
          aria-hidden="true"
          className="invisible absolute inset-x-0 top-0 flex h-0 gap-1.5 overflow-hidden"
        >
          {rowFields.map((field) => (
            <div
              key={field}
              data-measure-field={field}
              data-measure-held={field === heldField || undefined}
              className="shrink-0"
            >
              <PillFace label={labelFor(field)} values={filters[field] ?? []} />
            </div>
          ))}
          {/* At least as wide as any count the row can show. */}
          <div data-measure-more className="shrink-0">
            <MorePillFace count={Math.max(9, rowFields.length)} />
          </div>
        </div>
      </div>

      {facetsErrorMessage && (
        <div className="flex shrink-0 items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  role="alert"
                  tabIndex={0}
                  className="flex max-w-56 items-center gap-1 rounded-sm text-xs text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              }
            >
              <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{facetsErrorMessage}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom">{facetsErrorMessage}</TooltipContent>
          </Tooltip>
          {onRetryFacets && (
            <QueryRetryButton
              size="toolbar"
              retrying={facetsRetrying}
              onRetry={onRetryFacets}
            />
          )}
        </div>
      )}

      {explicitRql && (
        <ExplicitRqlChip query={explicitRql} onClear={clearExplicitRql} />
      )}

      {canClear && (
        <Button type="button" variant="ghost" size="toolbar" onClick={clearAll}>
          Clear all
        </Button>
      )}
    </>
  );

  // The kit's row: search, Filters, the pills and their notes, then Columns at the end.
  return (
    <GridToolbar
      label="Filters"
      besideViewSwitch={layout.besideViewSwitch}
      search={
        <GridSearchInput
          value={keyword}
          onChange={onKeywordChange}
          placeholder={keywordPlaceholder ?? "Search keywords…"}
          label="Search keywords"
        />
      }
      filters={
        definitions.length > 0 && (
          <FiltersMenu
            menu={{
              ...menu,
              setOpen: (next) => {
                if (next) onFacetsWanted();
                menu.setOpen(next);
              },
            }}
            menuFields={menuFields}
            groupOf={groupOf}
            viewOf={viewOf}
            isDefined={isDefined}
            labelFor={labelFor}
            filters={filters}
            favoriteFields={favoriteFields}
            onToggleFavorite={toggleFavorite}
            refreshing={refreshing}
            activeCount={activeFields.length}
            toggleValue={toggleValue}
            setFieldValues={setFieldValues}
            facetsError={facetsError}
            facetsUnavailable={facetsUnavailable}
            onPrefetchFacets={onPrefetchFacets}
          />
        )
      }
      pills={pills}
      end={
        columns.length > 0 && (
          <LazyColumnsMenu
            columns={columns}
            setColumns={setColumns}
            resetColumns={resetColumns}
            density={density}
            onDensityChange={onDensityChange}
          />
        )
      }
    />
  );
}
