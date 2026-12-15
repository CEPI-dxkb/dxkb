"use client";

import { Archive } from "lucide-react";
import {
  GridSearchInput,
  GridToolbar,
  GridToolbarFoldable,
} from "@/components/shared/grid/grid-toolbar";
import { GridToolbarOverflowButton } from "@/components/shared/grid/grid-toolbar-overflow-button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { JobStatusGroup } from "@/lib/jobs/status-groups";
import { JobsDateFilter } from "./jobs-date-filter";
import { JobsFilters, type JobStatusesUpdate } from "./jobs-filters";

interface JobsToolbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statuses: readonly JobStatusGroup[];
  onStatusesChange: (update: JobStatusesUpdate) => void;
  serviceFilter: string;
  onServiceFilterChange: (value: string) => void;
  availableServices: string[];
  appSummary?: Record<string, number>;
  includeArchived: boolean;
  onIncludeArchivedChange: (value: boolean) => void;
  statusSummary?: Record<string, number | undefined>;
  /**
   * The summary's failure for the Filters menu, condensed: kept even when the list's alert gives the
   * same reason, since the open menu covers that alert.
   */
  filtersSummaryError?: string;
  dateFrom: Date | undefined;
  dateTo: Date | undefined;
  onDateFilterChange: (from: Date | undefined, to: Date | undefined) => void;
}

export function JobsToolbar({
  searchQuery,
  onSearchChange,
  statuses,
  onStatusesChange,
  serviceFilter,
  onServiceFilterChange,
  availableServices,
  appSummary,
  includeArchived,
  onIncludeArchivedChange,
  statusSummary,
  filtersSummaryError,
  dateFrom,
  dateTo,
  onDateFilterChange,
}: JobsToolbarProps) {
  // The grid card's top strip: the search, Filters, then the date range and Archived. One line at
  // every width, so opening the details panel never moves the rows: under @xl Filters and the date
  // range show their icons alone, and under @sm the Archived switch moves into "More filters",
  // whose trigger is marked while it is on.
  return (
    <GridToolbar
      oneLine
      overflowBelow="sm"
      search={
        <GridSearchInput
          value={searchQuery}
          onChange={onSearchChange}
          // The label's words, short enough for a narrow box (they fit from a 231px toolbar; a
          // 320px phone's is 302px). What the search matches is its description: it filters the
          // loaded page, as the live line's "on this page" says.
          placeholder="Search jobs"
          label="Search jobs"
          hint="Matches a job's name, ID or service on this page"
        />
      }
      filters={
        <JobsFilters
          statuses={statuses}
          onStatusesChange={onStatusesChange}
          service={serviceFilter}
          onServiceChange={onServiceFilterChange}
          services={availableServices}
          statusSummary={statusSummary}
          appSummary={appSummary}
          summaryError={filtersSummaryError}
        />
      }
      extras={
        <>
          <JobsDateFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onFilterChange={onDateFilterChange}
          />
          <GridToolbarFoldable>
            <ArchivedSwitch
              id="include-archived"
              checked={includeArchived}
              onCheckedChange={onIncludeArchivedChange}
            />
          </GridToolbarFoldable>
        </>
      }
      end={
        // A popover holding the same switch, not a menu: Popover is already in /jobs' first load
        // (Filters, the date range), and a menu library would add about 20 KB for one control.
        <Popover>
          <PopoverTrigger
            render={
              <GridToolbarOverflowButton
                label="More filters"
                activeCount={includeArchived ? 1 : 0}
              />
            }
          />
          <PopoverContent align="end" className="w-auto" aria-label="More filters">
            <ArchivedSwitch
              id="include-archived-more"
              checked={includeArchived}
              onCheckedChange={onIncludeArchivedChange}
            />
          </PopoverContent>
        </Popover>
      }
    />
  );
}

/** The Archived switch, drawn in the row and, under @sm, in the More filters popover. */
function ArchivedSwitch({
  id,
  checked,
  onCheckedChange,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Switch
        id={id}
        size="sm"
        checked={checked}
        onCheckedChange={(value) => {
          onCheckedChange(value);
        }}
      />
      <Label
        htmlFor={id}
        variant="option"
        leading="normal"
        className="cursor-pointer"
      >
        {/* The inner span sets the icon gap (the label's own gap is wider). */}
        <span className="flex items-center gap-1">
          <Archive className="size-3.5" />
          Archived
        </span>
      </Label>
    </div>
  );
}
