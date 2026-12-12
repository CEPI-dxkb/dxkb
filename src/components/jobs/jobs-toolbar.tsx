"use client";

import { Archive } from "lucide-react";
import {
  GridSearchInput,
  GridToolbar,
} from "@/components/shared/grid/grid-toolbar";
import { Label } from "@/components/ui/label";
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
  // The grid card's top strip: the search, Filters, then the date range and Archived.
  return (
    <GridToolbar
      search={
        <GridSearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search by name, ID, or service..."
          label="Search jobs"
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
          <div className="flex items-center gap-2">
            <Switch
              id="include-archived"
              size="sm"
              checked={includeArchived}
              onCheckedChange={(checked) => {
                onIncludeArchivedChange(checked);
              }}
            />
            <Label
              htmlFor="include-archived"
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
        </>
      }
    />
  );
}
