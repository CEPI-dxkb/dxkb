"use client";

import { useState } from "react";
import { Popover } from "@/components/ui/popover";
import type { FacetView } from "@/components/views/collection-filters/active-filter-pill";
import {
  FiltersMenuTrigger,
  useFiltersMenuState,
} from "@/components/views/collection-filters/filters-menu-trigger";
import {
  LazyFiltersMenuContent,
  preloadFiltersMenuContent,
} from "@/components/views/collection-filters/lazy-filters-menu";
import { sumStatusCounts } from "@/lib/jobs/constants";
import {
  canonicalStatusGroups,
  isJobStatusGroup,
  jobStatusGroups,
  rawStatusesFor,
  type JobStatusGroup,
} from "@/lib/jobs/status-groups";
import { serviceDisplayName } from "@/lib/services/service-names";

const statusGroupLabels: Record<JobStatusGroup, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
};

const fieldLabels = { status: "Status", service: "Service" } as const;

type JobsFilterField = keyof typeof fieldLabels;

const menuFields: readonly JobsFilterField[] = ["status", "service"];

/**
 * A Status filter change as a function of the live pick. The URL write it ends in renders later
 * (Next applies a History API write in a transition), so a second toggle made before then must
 * build on the first one's pick, not on the `statuses` this render holds.
 */
export type JobStatusesUpdate = (
  current: readonly JobStatusGroup[],
) => JobStatusGroup[];

interface JobsFiltersProps {
  /** The Status filter's groups, in canonical order; empty for every status. */
  statuses: readonly JobStatusGroup[];
  /** Apply `update` to the live pick (`useJobsUrlState`'s function patch), not to `statuses`. */
  onStatusesChange: (update: JobStatusesUpdate) => void;
  /** "all", or the backend app id of the one service shown. */
  service: string;
  onServiceChange: (service: string) => void;
  /** The service choices, by backend app id. */
  services: readonly string[];
  statusSummary?: Readonly<Record<string, number | undefined>>;
  appSummary?: Readonly<Record<string, number>>;
  /** Already condensed for display: why the counts and the service list could not be read. */
  summaryError?: string;
}

/**
 * The Jobs list's Filters menu, the collections' own: Status picks a set of groups, and Service
 * one service at a time. Jobs keep no favorite filters, so the menu offers no stars. The trigger
 * is drawn here and the popup loads on the first open (preloaded when the pointer or the focus
 * reaches the trigger), so the menu's code is not in the page's first load.
 */
export function JobsFilters({
  statuses,
  onStatusesChange,
  service,
  onServiceChange,
  services,
  statusSummary,
  appSummary,
  summaryError,
}: JobsFiltersProps) {
  const filters: Record<JobsFilterField, readonly string[]> = {
    status: statuses,
    service: service === "all" ? [] : [service],
  };
  const activeFields = menuFields.filter((field) => filters[field].length > 0);
  // Opens on the first filter with a pick, else on Status.
  const menu = useFiltersMenuState(menuFields, activeFields.at(0) ?? "status");
  // Mounted on the first open and kept, so a close still plays the popup's exit.
  const [contentMounted, setContentMounted] = useState(false);
  const summaryLoaded = statusSummary !== undefined;

  const viewOf = (field: string): FacetView => {
    const values = field === "status" || field === "service" ? filters[field] : [];
    const options =
      field === "status"
        ? jobStatusGroups.map((group) => ({
            value: group,
            label: statusGroupLabels[group],
            count: summaryLoaded
              ? sumStatusCounts(statusSummary, rawStatusesFor([group]))
              : undefined,
          }))
        : services.map((app) => ({
            value: app,
            label: serviceDisplayName(app),
            count: appSummary?.[app],
          }));
    return {
      field,
      label: labelFor(field),
      values,
      status: summaryLoaded || summaryError ? "ready" : "loading",
      notCounted: false,
      options,
    };
  };

  const setFieldValues = (field: string, values: string[]) => {
    if (field === "status") {
      const picked = canonicalStatusGroups(values.filter(isJobStatusGroup));
      onStatusesChange(() => picked);
    } else if (field === "service") {
      onServiceChange(values.at(0) ?? "all");
    }
  };

  const toggleValue = (field: string, value: string) => {
    if (field !== "status" || !isJobStatusGroup(value)) return;
    onStatusesChange((current) => toggleStatusGroup(current, value));
  };

  return (
    <Popover
      open={menu.open}
      onOpenChange={(open) => {
        if (open) setContentMounted(true);
        menu.setOpen(open);
      }}
    >
      <FiltersMenuTrigger
        menu={menu}
        activeCount={activeFields.length}
        onPrefetch={preloadFiltersMenuContent}
      />
      {(contentMounted || menu.open) && (
        <LazyFiltersMenuContent
          menu={menu}
          menuFields={menuFields}
          groupOf={() => "other"}
          viewOf={viewOf}
          isDefined={() => false}
          labelFor={labelFor}
          filters={filters}
          favoriteFields={noFavorites}
          onToggleFavorite={() => undefined}
          refreshing={false}
          toggleValue={toggleValue}
          setFieldValues={setFieldValues}
          isSingleValue={(field) => field === "service"}
          facetsError={summaryError}
          facetsUnavailable={false}
        />
      )}
    </Popover>
  );
}

/** Adds a status group to the set, or removes it when it is already picked; the order stays canonical. */
export function toggleStatusGroup(
  current: readonly JobStatusGroup[],
  group: JobStatusGroup,
): JobStatusGroup[] {
  return current.includes(group)
    ? current.filter((picked) => picked !== group)
    : canonicalStatusGroups([...current, group]);
}

const noFavorites: ReadonlySet<string> = new Set();

function labelFor(field: string): string {
  return field === "status" || field === "service" ? fieldLabels[field] : field;
}
