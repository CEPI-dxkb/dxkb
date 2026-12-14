"use client";

import type { FacetView } from "@/components/views/collection-filters/active-filter-pill";
import { useFiltersMenuState } from "@/components/views/collection-filters/filters-menu-trigger";
import { LazyFiltersPopover } from "@/components/views/collection-filters/lazy-filters-popover";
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
 * one service at a time. Jobs keep no favorite filters, so the menu offers no stars. Its popup
 * loads on the first open (`LazyFiltersPopover`), so the menu's code is not in the page's first
 * load.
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
    <LazyFiltersPopover
      menu={menu}
      activeCount={activeFields.length}
      menuFields={menuFields}
      viewOf={viewOf}
      labelFor={labelFor}
      filters={filters}
      toggleValue={toggleValue}
      setFieldValues={setFieldValues}
      isSingleValue={(field) => field === "service"}
      facetsError={summaryError}
    />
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

function labelFor(field: string): string {
  return field === "status" || field === "service" ? fieldLabels[field] : field;
}
