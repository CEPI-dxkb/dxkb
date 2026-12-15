"use client";

import type { FacetView } from "@/components/views/collection-filters/active-filter-pill";
import { useFiltersMenuState } from "@/components/views/collection-filters/filters-menu-trigger";
import {
  LazyActiveFilterPill,
  preloadActiveFilterPill,
} from "@/components/views/collection-filters/lazy-active-filter-pill";
import { LazyFiltersPopover } from "@/components/views/collection-filters/lazy-filters-popover";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { workspaceTypeName } from "@/lib/services/workspace/type-names";

const fieldLabel = "Type";
const menuFields = ["type"] as const;

/** How many of the loaded items each Type holds. */
export function countItemTypes(
  items: readonly WorkspaceItem[],
): Record<string, number> {
  // No prototype, so a type id like "constructor" is not an inherited key.
  const counts = Object.create(null) as Record<string, number>;
  for (const item of items) {
    counts[item.type] = (counts[item.type] ?? 0) + 1;
  }
  return counts;
}

/**
 * The Type options' labels, by type id: the grid's Type column names, so the filter and the list
 * say the same thing. Ids that share a name ("doc" and "docx" are both "Word document") add the
 * id in parentheses, so no two options read the same.
 */
export function typeOptionLabels(
  types: readonly string[],
): Record<string, string> {
  const idsByName = new Map<string, number>();
  for (const type of types) {
    const name = workspaceTypeName(type);
    idsByName.set(name, (idsByName.get(name) ?? 0) + 1);
  }
  const labels: Record<string, string> = {};
  for (const type of types) {
    const name = workspaceTypeName(type);
    labels[type] = (idsByName.get(name) ?? 0) > 1 ? `${name} (${type})` : name;
  }
  return labels;
}

function typeView(
  typeFilter: string,
  typeCounts: Readonly<Record<string, number>>,
): FacetView {
  const values = typeFilter === "all" ? [] : [typeFilter];
  const types = Object.keys(typeCounts);
  // A pick the folder no longer holds (after a refresh) stays listed, so it can be cleared.
  const listed = values.every((value) => types.includes(value))
    ? types
    : [...values, ...types];
  const labels = typeOptionLabels(listed);
  return {
    field: "type",
    label: fieldLabel,
    values,
    status: "ready",
    notCounted: false,
    options: listed
      .map((type) => ({
        value: type,
        label: labels[type],
        count: typeCounts[type] ?? 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

interface WorkspaceFiltersProps {
  /** "all", or the one item type shown. */
  typeFilter: string;
  onTypeFilterChange: (type: string) => void;
  /** Counted from the loaded items, whatever the filters hide. */
  typeCounts: Readonly<Record<string, number>>;
  /** Off, with the id of the element that says why (job results show every output). */
  disabled?: boolean;
  describedBy?: string;
}

/**
 * The Workspace's Filters menu, the Jobs list's own shape (`LazyFiltersPopover`): one
 * single-value field, Type. The popup loads on the first open, preloaded with the Type pill a pick
 * draws when the pointer or the focus reaches the trigger, so their code stays out of the page's
 * first load.
 */
export function WorkspaceFilters({
  typeFilter,
  onTypeFilterChange,
  typeCounts,
  disabled = false,
  describedBy,
}: WorkspaceFiltersProps) {
  const menu = useFiltersMenuState(menuFields, "type");
  const filters = { type: typeFilter === "all" ? [] : [typeFilter] };
  const view = typeView(typeFilter, typeCounts);

  return (
    <LazyFiltersPopover
      menu={menu}
      activeCount={filters.type.length}
      onPrefetch={preloadActiveFilterPill}
      disabled={disabled}
      describedBy={describedBy}
      menuFields={menuFields}
      viewOf={() => view}
      labelFor={() => fieldLabel}
      filters={filters}
      toggleValue={(_field, value) => {
        onTypeFilterChange(value === typeFilter ? "all" : value);
      }}
      setFieldValues={(_field, values) => {
        onTypeFilterChange(values.at(0) ?? "all");
      }}
      isSingleValue={() => true}
    />
  );
}

/**
 * The Type pick as a pill beside Filters; nothing while the type is "all". The type starts at
 * "all" on every folder, so the pill is never on the first paint; its code loads on first use.
 */
export function WorkspaceTypePill({
  typeFilter,
  onTypeFilterChange,
  typeCounts,
}: Omit<WorkspaceFiltersProps, "disabled" | "describedBy">) {
  if (typeFilter === "all") return null;
  return (
    <LazyActiveFilterPill
      view={typeView(typeFilter, typeCounts)}
      refreshing={false}
      unavailable={false}
      onToggle={(value) => {
        onTypeFilterChange(value === typeFilter ? "all" : value);
      }}
      onClear={() => {
        onTypeFilterChange("all");
      }}
      onOpenChange={() => undefined}
    />
  );
}
