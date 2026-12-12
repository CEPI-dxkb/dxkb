"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlexRender, type Row } from "@tanstack/react-table";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TableCell, TableRow } from "@/components/ui/table";
import { useKillJob } from "@/hooks/services/workspace/use-workspace";
import { useJobsData } from "@/hooks/services/jobs/use-jobs-data";
import { useJobsSummary } from "@/hooks/services/jobs/use-jobs-summary";
import { useJobsUrlState } from "@/hooks/services/jobs/use-jobs-url-state";
import { useCancelVaxpipeRunById } from "@/hooks/services/vaxpipe/use-cancel-vaxpipe-run";
import { useVaxpipeRunJobs } from "@/hooks/services/vaxpipe/use-vaxpipe-run-jobs";
import { isGoweNotConfigured } from "@/lib/vaxpipe/gowe-types";
import { useDebouncedDraft } from "@/hooks/use-debounced-draft";
import {
  FileTable,
  FileTableSpacer,
  type FileTableFeatures,
  type FileTableSort,
  useFileTableBody,
  useFileTableWindow,
} from "@/components/shared/file-table";
import { orderedCells } from "@/components/shared/file-table-utils";
import { useTableKeyboardNavigation } from "@/hooks/use-table-keyboard-navigation";
import { useJobsColumns } from "./jobs-table-columns";
import type { JobStatusesUpdate } from "./jobs-filters";
import { JobsToolbar } from "./jobs-toolbar";
import { JobsActionBar } from "./jobs-action-bar";
import { JobsPagination, type JobsListStatus } from "./jobs-pagination";
import { JobDetailsPanel } from "./jobs-detail-panel";
import { JobsShell } from "./jobs-shell";
import { DetailPanel } from "@/components/detail-panel";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useKeptQueryError } from "@/hooks/services/jobs/use-kept-query-error";
import type { JobListItem } from "@/types/workspace";
import { encodeWorkspaceSegment } from "@/lib/services/workspace/path-utils";
import { getJobViewHref } from "@/lib/jobs/job-view-href";
import { serviceDisplayName } from "@/lib/services/service-names";
import { rerunJob } from "@/lib/rerun-utility";
import {
  defaultJobsColumnOrder,
  activeJobStatuses,
} from "@/lib/jobs/constants";
import {
  rawStatusesFor,
  readCapFor,
  type JobStatusGroup,
} from "@/lib/jobs/status-groups";
import {
  addExternalRunCounts,
  compareJobsBy,
  filterExternalRuns,
  jobsWindow,
  mergeExternalRuns,
  type MergedJobs,
} from "@/lib/jobs/external-runs";
import {
  fromLocalDateParam,
  toLocalDateParam,
} from "@/lib/jobs/jobs-url-state";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { clsx } from "cn";

const jobsErrorFallback = "The job list could not be loaded. Please try again.";

const summaryErrorFallback = "The job summary could not be loaded.";

const runsErrorFallback = "The Vaxpipe runs could not be loaded.";

function JobsLoadError({
  error,
  retrying,
  onRetry,
}: {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="px-gutter">
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>Could not load jobs</AlertTitle>
        <AlertDescription>
          <p>{formatUserFacingErrorMessage(error, jobsErrorFallback)}</p>
          <QueryRetryButton retrying={retrying} onRetry={onRetry} />
        </AlertDescription>
      </Alert>
    </div>
  );
}

function JobsRefreshError({
  error,
  retrying,
  onRetry,
}: {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert size="sm" role="status">
      <TriangleAlert />
      <AlertTitle>Could not refresh jobs</AlertTitle>
      <AlertDescription>
        <p>
          {formatUserFacingErrorMessage(error, jobsErrorFallback)} The list
          shows the last update.
        </p>
        <QueryRetryButton retrying={retrying} onRetry={onRetry} />
      </AlertDescription>
    </Alert>
  );
}

function JobsRunsNote({
  title,
  message,
  retry,
}: {
  title: string;
  message: string;
  /** Left out when there is nothing to retry. */
  retry?: { retrying: boolean; onRetry: () => void };
}) {
  return (
    <Alert size="sm" role="status">
      <TriangleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {retry ? (
          <QueryRetryButton retrying={retry.retrying} onRetry={retry.onRetry} />
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

interface JobDataRowProps {
  row: Row<FileTableFeatures, JobListItem>;
  // See orderedCells: the compiled row caches its cells on `row`, which a column reorder does not
  // replace.
  columnOrder: string[];
  isSelected: boolean;
  onSelect: (job: JobListItem, modifiers?: { ctrlOrMeta: boolean }) => void;
  onDoubleClick: (job: JobListItem) => void;
}

function JobDataRow({
  row,
  columnOrder,
  isSelected,
  onSelect,
  onDoubleClick,
}: JobDataRowProps) {
  return (
    <TableRow
      className="cursor-pointer"
      selectionIndicator
      data-state={isSelected ? "selected" : undefined}
      onClick={(e) => {
        onSelect(row.original, {
          ctrlOrMeta: e.ctrlKey || e.metaKey,
        });
      }}
      onDoubleClick={() => {
        onDoubleClick(row.original);
      }}
      onMouseDown={(e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
      }}
      aria-selected={isSelected}
    >
      {orderedCells(row, columnOrder).map((cell, cellIndex) => {
        // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
        const metaCls = cell.column.columnDef.meta?.className;
        const className = clsx(
          cellIndex === 0 ? "pl-6" : "pl-2",
          // One row height: the table's virtualizer places rows by it.
          "h-(--grid-row-h) overflow-hidden py-0",
          metaCls ?? "",
        );
        return (
          <TableCell key={cell.id} className={className}>
            <FlexRender cell={cell} />
          </TableCell>
        );
      })}
    </TableRow>
  );
}

function JobsTableBody({
  selectedIds,
  searchQuery,
  statuses,
  serviceFilter,
  onSelect,
  onDoubleClick,
}: {
  selectedIds: Set<string>;
  searchQuery: string;
  statuses: readonly JobStatusGroup[];
  serviceFilter: string;
  onSelect: JobDataRowProps["onSelect"];
  onDoubleClick: JobDataRowProps["onDoubleClick"];
}) {
  const { rows, colSpan, columnOrder } = useFileTableBody<JobListItem>();
  const { virtualRows } = useFileTableWindow();

  if (rows.length === 0) {
    return (
      <TableRow>
        <TableCell
          colSpan={colSpan}
          className="py-12 pl-6 text-center"
        >
          <span className="text-muted-foreground">
            {searchQuery || statuses.length > 0 || serviceFilter !== "all"
              ? "No jobs match your filters"
              : "No jobs found"}
          </span>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <>
      <FileTableSpacer edge="top" />
      {virtualRows.map((virtualRow) => {
        const row = rows[virtualRow.index];
        return (
          <JobDataRow
            key={row.id}
            row={row}
            columnOrder={columnOrder}
            isSelected={selectedIds.has(row.original.id)}
            onSelect={onSelect}
            onDoubleClick={onDoubleClick}
          />
        );
      })}
      <FileTableSpacer edge="bottom" />
    </>
  );
}

function useJobsBrowser() {
  const router = useRouter();

  const [listState, setListState] = useJobsUrlState();
  const {
    statuses,
    service: serviceFilter,
    includeArchived,
    sort,
    page: requestedPage,
    pageSize,
  } = listState;
  // The server filters BV-BRC's jobs by these statuses, and the runs are filtered here by the same
  // ones. A filter spanning several backend statuses pages only through its cap's rows, so a page
  // past them (a typed address) shows the cap's last page instead of the route's refusal; the
  // address keeps the page it asked for, as it does for any page past the total.
  const rawStatuses = rawStatusesFor(statuses);
  const readCap = readCapFor(rawStatuses);
  const page = readCap
    ? Math.min(requestedPage, Math.ceil(readCap.rows / pageSize))
    : requestedPage;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showJobNotFound, setShowJobNotFound] = useState(false);

  // The search box shows a draft: Next applies URL writes inside a transition, which a controlled
  // text input cannot follow.
  const [searchQuery, setSearchQuery] = useDebouncedDraft(
    listState.search,
    (value) => {
      setListState({ search: value }, { history: "coalesce" });
    },
  );

  const offset = (page - 1) * pageSize;
  const dateFrom = listState.dateFrom
    ? fromLocalDateParam(listState.dateFrom)
    : undefined;
  const dateTo = listState.dateTo
    ? fromLocalDateParam(listState.dateTo)
    : undefined;
  const startTime = listState.dateFrom;
  let endTime: string | undefined;
  if (dateTo) {
    const inclusive = new Date(dateTo);
    inclusive.setDate(inclusive.getDate() + 1);
    endTime = toLocalDateParam(inclusive);
  }
  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  // Vaxpipe runs are GoWe's, not BV-BRC jobs: they are read apart and merged into the rows and the
  // counts below.
  const {
    runs: externalRuns,
    hasMore: runsHasMore,
    query: runsQuery,
  } = useVaxpipeRunJobs();
  const runsHasData = runsQuery.data !== undefined;
  const runsError = useKeptQueryError(
    { error: runsQuery.error, hasData: runsHasData },
    "vaxpipe-runs",
  );
  const runsRetry = useRetryKeepingError(
    {
      error: runsError,
      isFetching: runsQuery.isFetching,
      refetch: runsQuery.refetch,
    },
    "vaxpipe-runs",
  );
  // A deployment without GoWe has no Vaxpipe runs, and nobody reading this can fix that.
  const runsNote = isGoweNotConfigured(runsRetry.error) ? null : runsRetry.error;

  const summaryQuery = useJobsSummary(includeArchived);
  const summaryData = summaryQuery.data
    ? addExternalRunCounts(summaryQuery.data, externalRuns)
    : undefined;
  const summaryError = useKeptQueryError(
    { error: summaryQuery.error, hasData: summaryData !== undefined },
    String(includeArchived),
  );
  const statusSummary = summaryData?.taskSummary;
  const appSummary = summaryData?.appSummary;

  // Only BV-BRC's own jobs set how often its list is read; the runs list polls itself while a run
  // is going.
  const bvbrcStatusSummary = summaryQuery.data?.taskSummary;
  const hasActiveJobs = activeJobStatuses.some(
    (s) => (bvbrcStatusSummary?.[s] ?? 0) > 0,
  );
  // The runs are filtered here by the local date they were submitted on, while BV-BRC applies the
  // bare dates on its server (in its own time zone, unverified).
  const pageRuns = filterExternalRuns(externalRuns, {
    service: serviceFilter,
    statuses: rawStatuses,
    startTime,
    endTime,
  });
  // The page is cut from BV-BRC's rows and the runs merged, so it reads the BV-BRC rows that can be
  // on it and the ones before it that say how many runs came first (`jobsWindow`).
  const bvbrcRead = jobsWindow(offset, pageSize, pageRuns.length);
  const {
    data: jobsResult,
    isPlaceholderData,
    isFetching,
    error,
    refetch,
    dataUpdatedAt,
  } = useJobsData({
    offset: bvbrcRead.offset,
    limit: bvbrcRead.limit,
    includeArchived,
    sortField: sort.field,
    sortOrder: sort.direction,
    app: serviceFilter !== "all" ? serviceFilter : undefined,
    startTime,
    endTime,
    statuses,
    refetchInterval: hasActiveJobs ? 10_000 : 30_000,
  });

  const listIdentity = JSON.stringify([
    offset,
    pageSize,
    includeArchived,
    sort.field,
    sort.direction,
    serviceFilter,
    statuses,
    startTime,
    endTime,
  ]);
  // Rows kept from the previous page (`keepPreviousData`) may stand in while loading, never next to
  // a failure.
  const hasListData = jobsResult !== undefined && !isPlaceholderData;
  const keptListError = useKeptQueryError(
    { error, hasData: hasListData },
    listIdentity,
  );
  const listRetry = useRetryKeepingError(
    { error: keptListError, isFetching, refetch },
    listIdentity,
  );
  const listError = listRetry.error;
  const listStatus: JobsListStatus =
    listError && !hasListData ? "error" : jobsResult ? "ready" : "loading";
  const compare = compareJobsBy(sort);
  let merged: MergedJobs = { jobs: [], total: 0 };
  if (listStatus === "ready" && jobsResult) {
    merged = isPlaceholderData
      ? // Another read's rows stand in while this one loads (`keepPreviousData`): its last page's
        // worth as they are, since the runs were placed for another window.
        {
          jobs: jobsResult.jobs.slice(-pageSize),
          total: jobsResult.totalTasks + pageRuns.length,
        }
      : mergeExternalRuns({
          jobs: jobsResult.jobs,
          windowStart: bvbrcRead.offset,
          offset,
          limit: pageSize,
          totalTasks: jobsResult.totalTasks,
          runs: pageRuns,
          compare,
        });
  } else if (listStatus === "error") {
    // BV-BRC's list failed, but the runs did not: they are still listed (paged on their own), so a
    // run can be opened or cancelled.
    merged = mergeExternalRuns({
      jobs: [],
      windowStart: offset,
      offset,
      limit: pageSize,
      totalTasks: 0,
      runs: pageRuns,
      compare,
    });
  }
  const jobs = merged.jobs;

  // The toolbar skips noting a failed summary when the list's own alert already gives the same
  // reason.
  const summaryErrorMessage = summaryError
    ? formatUserFacingErrorMessage(summaryError, summaryErrorFallback)
    : undefined;
  const toolbarSummaryError =
    summaryErrorMessage &&
    !(
      listError != null &&
      formatUserFacingErrorMessage(listError, "") === summaryErrorMessage
    )
      ? summaryErrorMessage
      : undefined;

  const killMutation = useKillJob();
  const cancelRunMutation = useCancelVaxpipeRunById();

  // Keep the selected service in the list so the filter still names it when the summary failed.
  const availableServices = Object.keys(appSummary ?? {});
  if (serviceFilter !== "all" && !availableServices.includes(serviceFilter)) {
    availableServices.push(serviceFilter);
  }
  availableServices.sort();

  const filteredJobs = jobs.filter((job) => {
    if (!job.id || !job.app) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const outputName =
        job.output_file ??
        (job.parameters.output_file as string | undefined) ??
        "";
      const matches =
        job.id.toLowerCase().includes(q) ||
        job.app.toLowerCase().includes(q) ||
        serviceDisplayName(job.app, job.parameters).toLowerCase().includes(q) ||
        outputName.toLowerCase().includes(q);
      if (!matches) return false;
    }

    return true;
  });

  const selectedJobs = filteredJobs.filter((job) => selectedIds.has(job.id));

  const handleSelect = (
    job: JobListItem,
    modifiers?: { ctrlOrMeta: boolean },
  ) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (modifiers?.ctrlOrMeta) {
        if (next.has(job.id)) next.delete(job.id);
        else next.add(job.id);
      } else {
        next.clear();
        next.add(job.id);
      }
      return next;
    });
  };

  const handleSortChange = (next: FileTableSort) => {
    setListState({ sort: next, page: 1 });
  };
  const { columns, handleSort } = useJobsColumns(sort, handleSortChange);

  const handlePrevious = () => {
    setListState({ page: Math.max(1, page - 1) });
    clearSelection();
  };

  const handleNext = () => {
    setListState({ page: page + 1 });
    clearSelection();
  };

  const handlePageChange = (nextPage: number) => {
    setListState({ page: nextPage });
    clearSelection();
  };

  const handleStatusesChange = (update: JobStatusesUpdate) => {
    // Applied to the live URL, so a second toggle before the first renders keeps the first.
    setListState((live) => ({ statuses: update(live.statuses), page: 1 }));
    clearSelection();
  };

  const handleServiceFilterChange = (value: string) => {
    setListState({ service: value, page: 1 });
    clearSelection();
  };

  const handleArchivedChange = (value: boolean) => {
    setListState({ includeArchived: value, page: 1 });
    clearSelection();
  };

  const handlePageSizeChange = (size: number) => {
    setListState({ pageSize: size, page: 1 });
    clearSelection();
  };

  const handleDateFilterChange = (
    from: Date | undefined,
    to: Date | undefined,
  ) => {
    setListState({
      dateFrom: from ? toLocalDateParam(from) : undefined,
      dateTo: to ? toLocalDateParam(to) : undefined,
      page: 1,
    });
    clearSelection();
  };

  const handleDoubleClick = (job: JobListItem) => {
    // A run is followed on its own page at any stage, not only once it has output.
    if (job.externalRun) {
      router.push(job.externalRun.href);
      return;
    }
    const viewHref = getJobViewHref(job);
    if (viewHref) {
      router.push(viewHref);
    } else {
      setShowJobNotFound(true);
    }
  };

  const handleAction = (actionId: string, selection: JobListItem[]) => {
    if (selection.length === 0) return;
    const job = selection[0];
    switch (actionId) {
      case "view":
        handleDoubleClick(job);
        break;
      case "rerun": {
        // `rerunJob` reports nothing itself, so the toast covers every failure (a pop-up blocker,
        // an unsupported service).
        const launch = rerunJob(job.parameters, job.app);
        if (launch.status !== "opened") toast.error(launch.message);
        break;
      }
      case "show":
        if (job.output_path) {
          const segments = job.output_path
            .replace(/^\/+/, "")
            .split("/")
            .filter(Boolean);
          const encoded = segments.map(encodeWorkspaceSegment).join("/");
          router.push(`/workspace/${encoded}`);
        }
        break;
      case "kill":
        for (const selectedJob of selection) {
          if (selectedJob.externalRun) cancelRunMutation.mutate(selectedJob.id);
          else killMutation.mutate(selectedJob.id);
        }
        break;
    }
  };

  const getFocusedIndex = () => {
    const selectedArray = Array.from(selectedIds);
    if (selectedArray.length === 0) return -1;
    const focusId = selectedArray[selectedArray.length - 1];
    return filteredJobs.findIndex((job) => job.id === focusId);
  };

  const { handleKeyDown } = useTableKeyboardNavigation<JobListItem>({
    items: filteredJobs,
    getFocusedIndex,
    onSelect: handleSelect,
    onEnter: handleDoubleClick,
  });

  const detailsPanel =
    selectedJobs.length === 1 ? (
      <JobDetailsPanel job={selectedJobs[0]} />
    ) : selectedJobs.length > 1 ? (
      <DetailPanel.EmptyState
        message={`${String(selectedJobs.length)} jobs selected`}
      />
    ) : (
      <DetailPanel.EmptyState message="Select a job to view details" />
    );

  return (
    <JobsShell
      actionBar={
        <JobsActionBar
          selection={selectedJobs}
          loadingActionIds={
            killMutation.isPending || cancelRunMutation.isPending ? ["kill"] : []
          }
          onAction={handleAction}
        />
      }
      detailsPanel={detailsPanel}
    >
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="min-w-0 shrink-0 space-y-flow overflow-hidden px-gutter py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-foreground">Jobs</h1>
          </div>

          {listError && hasListData ? (
            <JobsRefreshError
              error={listError}
              retrying={listRetry.retrying}
              onRetry={listRetry.retry}
            />
          ) : null}

          {runsNote ? (
            <JobsRunsNote
              title="Could not load Vaxpipe runs"
              message={`${formatUserFacingErrorMessage(runsNote, runsErrorFallback)} ${
                runsHasData
                  ? "The list shows the last update of your Vaxpipe runs."
                  : "Your Vaxpipe runs are not in this list."
              }`}
              retry={{ retrying: runsRetry.retrying, onRetry: runsRetry.retry }}
            />
          ) : null}
          {runsHasMore && !runsNote ? (
            <JobsRunsNote
              title="Some Vaxpipe runs are not listed"
              message="Only your newest Vaxpipe runs are read, so older ones are not in this list."
            />
          ) : null}

          <JobsToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            statuses={statuses}
            onStatusesChange={handleStatusesChange}
            serviceFilter={serviceFilter}
            onServiceFilterChange={handleServiceFilterChange}
            availableServices={availableServices}
            appSummary={appSummary}
            includeArchived={includeArchived}
            onIncludeArchivedChange={handleArchivedChange}
            onRefresh={() => {
              listRetry.retry();
              // The runs list stops polling once no run is going, so Refresh reads it too.
              runsRetry.retry();
            }}
            isRefreshing={isFetching}
            statusSummary={statusSummary}
            summaryError={toolbarSummaryError}
            filtersSummaryError={summaryErrorMessage}
            dataUpdatedAt={dataUpdatedAt}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFilterChange={handleDateFilterChange}
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-flow">
          {listStatus === "error" ? (
            <JobsLoadError
              error={listError}
              retrying={listRetry.retrying}
              onRetry={listRetry.retry}
            />
          ) : null}
          {listStatus !== "error" || jobs.length > 0 ? (
            <div className="min-h-0 flex-1">
              <FileTable<JobListItem>
                data={filteredJobs}
                columns={columns}
                defaultColumnOrder={defaultJobsColumnOrder}
                layoutKey="jobs"
                isLoading={listStatus === "loading"}
                getRowId={(row) => row.id}
                sort={sort}
                onSort={handleSort}
                dndId="jobs-table-dnd"
                onKeyDown={handleKeyDown}
                cursorIndex={getFocusedIndex()}
                ariaLabel="Jobs list"
                tabIndex={0}
              >
                <JobsTableBody
                  selectedIds={selectedIds}
                  searchQuery={searchQuery}
                  statuses={statuses}
                  serviceFilter={serviceFilter}
                  onSelect={handleSelect}
                  onDoubleClick={handleDoubleClick}
                />
              </FileTable>
            </div>
          ) : null}
        </div>

        <div className="shrink-0 border-t">
          <JobsPagination
            status={listStatus}
            offset={offset}
            limit={pageSize}
            totalOnPage={filteredJobs.length}
            totalTasks={merged.total}
            readCap={readCap}
            onPrevious={handlePrevious}
            onNext={handleNext}
            onPageSizeChange={handlePageSizeChange}
            onPageChange={handlePageChange}
          />
        </div>
      </div>
      <AlertDialog open={showJobNotFound} onOpenChange={setShowJobNotFound}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlert className="text-muted-foreground" />
            </AlertDialogMedia>
            <AlertDialogTitle>Job not found</AlertDialogTitle>
            <AlertDialogDescription>
              This job was deleted, or it recorded no output folder.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              onClick={() => {
                setShowJobNotFound(false);
              }}
            >
              OK
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </JobsShell>
  );
}

export function JobsBrowser() {
  return useJobsBrowser();
}
