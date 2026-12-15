"use client";

import { memo, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Row } from "@tanstack/react-table";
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
  type FileTableHandle,
  type FileTableSort,
  useFileTableBody,
  useFileTableWindow,
} from "@/components/shared/file-table";
import { orderedCells } from "@/components/shared/file-table-utils";
import { GridSelectCheckbox } from "@/components/shared/grid/grid-select-checkbox";
import { useStableRowHandlers } from "@/components/shared/grid/use-stable-row-handlers";
import { useTableKeyboardNavigation } from "@/hooks/use-table-keyboard-navigation";
import { gridTableErrorMessage } from "@/components/shared/grid/grid-footer";
import { gridKeyHint } from "@/lib/grid/key-hint";
import { gridRowAttributes } from "@/lib/grid/row-attributes";
import {
  headerCheckboxNext,
  pageCheckState,
  rangeIds,
  toggleId,
} from "@/lib/grid/selection";
import { jobsSelectColumnId, useJobsColumns } from "./jobs-table-columns";
import { renderJobCell } from "./jobs-table-cells";
import { toggleStatusGroup, type JobStatusesUpdate } from "./jobs-filters";
import { JobsToolbar } from "./jobs-toolbar";
import { JobsActionBar, type JobsActionId } from "./jobs-action-bar";
import { JobsFooter, noJobsText, type JobsListStatus } from "./jobs-footer";
import {
  LazyJobDetailsPanel,
  LazyKillJobsDialog,
  preloadJobDetailsPanel,
  preloadKillJobsDialog,
  useKillJobsDialogPending,
} from "./lazy-jobs-parts";
import { DetailEmptyState } from "@/components/detail-panel/detail-empty-state";
import { PageHeader } from "@/components/headers/page-header";
import {
  ActionPanelShell,
  useStackedLayout,
} from "@/components/shared/grid/action-panel-shell";
import { GridCard } from "@/components/shared/grid/grid-card";
import { jobsPanelIds } from "@/constants/jobs-panels";
import { useUiPreference } from "@/lib/ui-preferences/provider";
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
import { nothingToKillText, recheckKillJobs } from "@/lib/jobs/kill-recheck";
import { formatInteger } from "@/lib/number-format";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { clsx } from "cn";

const jobsErrorFallback = "The job list could not be loaded. Please try again.";

const summaryErrorFallback = "The job summary could not be loaded.";

const runsErrorFallback = "The Vaxpipe runs could not be loaded.";

/**
 * Below `md` the details panel stacks under the list, full width, as on the Workspace and the
 * collections (the Workspace's stacked sizes). Its own panel id gives the library's layout cache a
 * key of its own, so the stacked split never strands the side-by-side one, and it is never saved
 * (the group is not resizable there).
 */
const stackedPanel = {
  id: "jobs-details-stacked",
  bounds: { defaultSize: "45%", minSize: "25%", maxSize: "60%" },
};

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
    <Alert variant="destructive">
      <AlertCircle />
      <AlertTitle>Could not load jobs</AlertTitle>
      <AlertDescription>
        <p>{formatUserFacingErrorMessage(error, jobsErrorFallback)}</p>
        <QueryRetryButton retrying={retrying} onRetry={onRetry} />
      </AlertDescription>
    </Alert>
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

/**
 * The visually hidden line a screen reader hears as the list changes (a status chip, a filter, a
 * page; plan §8.5), as on the collection pages: a new read says it is loading, then its count. A
 * background poll keeps the text, so it says nothing; a failed read leaves the Alert to say what
 * failed. Its own component: formatting the count inside `useJobsBrowser` would let the React
 * Compiler treat the call as a possible change to the merged list, which drops the memoization of
 * everything the hook builds after it.
 */
function resultCount(count: number, suffix: string): string {
  return `${formatInteger(count)} ${count === 1 ? "result" : "results"}${suffix}`;
}

function JobsLiveRegion({
  status,
  retrying,
  refreshing,
  total,
  searchMatches,
}: {
  status: JobsListStatus;
  retrying: boolean;
  /** Another read's rows stand in while this one loads. */
  refreshing: boolean;
  total: number;
  /** The rows a search leaves on this page (it reads only the loaded page); unset without a search. */
  searchMatches: number | undefined;
}) {
  const message =
    status === "error"
      ? retrying
        ? "Retrying…"
        : ""
      : status === "loading"
        ? "Loading results…"
        : refreshing
          ? "Refreshing results…"
          : searchMatches === undefined
            ? resultCount(total, "")
            : resultCount(searchMatches, " on this page");
  return (
    <span className="sr-only" aria-live="polite">
      {message}
    </span>
  );
}

interface JobRowHandlers {
  onRowClick: (
    job: JobListItem,
    modifiers: { ctrlOrMeta: boolean; shift: boolean },
  ) => void;
  /** The row's checkbox, or its cell around it, was pressed. */
  onCheck: (job: JobListItem, shiftKey: boolean) => void;
  onDoubleClick: (job: JobListItem) => void;
}

interface JobDataRowProps extends JobRowHandlers {
  row: Row<FileTableFeatures, JobListItem>;
  /** The row's place in the list, for its stripe. */
  index: number;
  /** Its place in the whole list, header first (`JobsTableBody`'s `firstRowIndex` + `index`). */
  ariaRowIndex: number | undefined;
  // See orderedCells: the compiled row caches its cells on `row`, which a column reorder does not
  // replace.
  columnOrder: string[];
  isSelected: boolean;
  /** The keyboard cursor is on this row (the marker on its checkbox cell). */
  isActive: boolean;
}

/**
 * A row redraws only when its job object, its place (on the page or in the whole list), its
 * selection, the cursor on it or the visible columns change, so a poll that brought no change
 * redraws no cell (structural sharing keeps an unchanged job's object, and `useVaxpipeRunJobs` an
 * unchanged run's row). It ignores `row`, a new object whenever the table gets new data (every
 * poll), whose cells the job and `columnOrder` already decide (`renderJobCell`; widths live on the
 * header row), and the handlers, which `JobsTableBody` keeps for its life while they call the
 * latest ones.
 */
function areJobRowPropsEqual(
  previous: JobDataRowProps,
  next: JobDataRowProps,
) {
  return (
    previous.row.original === next.row.original &&
    previous.index === next.index &&
    previous.ariaRowIndex === next.ariaRowIndex &&
    previous.isSelected === next.isSelected &&
    previous.isActive === next.isActive &&
    previous.columnOrder === next.columnOrder
  );
}

const JobDataRow = memo(function JobDataRow({
  row,
  index,
  ariaRowIndex,
  columnOrder,
  isSelected,
  isActive,
  onRowClick,
  onCheck,
  onDoubleClick,
}: JobDataRowProps) {
  const job = row.original;
  return (
    <TableRow
      variant="grid"
      {...gridRowAttributes({ index, selected: isSelected, active: isActive })}
      aria-rowindex={ariaRowIndex}
      className="cursor-pointer"
      onClick={(e) => {
        onRowClick(job, {
          ctrlOrMeta: e.ctrlKey || e.metaKey,
          shift: e.shiftKey,
        });
      }}
      onDoubleClick={() => {
        onDoubleClick(job);
      }}
      onMouseDown={(e) => {
        // A modified click picks rows: no text selection, and the list keeps the keyboard.
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          e.preventDefault();
          e.currentTarget
            .closest<HTMLElement>('[role="region"]')
            ?.focus({ preventScroll: true });
        }
      }}
      aria-selected={isSelected}
    >
      {orderedCells(row, columnOrder).map((cell) => {
        if (cell.column.id === jobsSelectColumnId) {
          return (
            <TableCell
              key={cell.id}
              variant="sticky-select"
              className="sticky left-0 z-1 h-(--grid-row-h) p-0"
              // The cell around the box toggles it too, and a double-click
              // there picks rows rather than opening the job.
              onClick={(e) => {
                e.stopPropagation();
                onCheck(job, e.shiftKey);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
              }}
            >
              <div className="flex items-center justify-center">
                <GridSelectCheckbox
                  label={`Select row ${job.id}`}
                  checked={isSelected}
                  onToggle={(shiftKey) => {
                    onCheck(job, shiftKey);
                  }}
                />
              </div>
            </TableCell>
          );
        }
        // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
        const metaCls = cell.column.columnDef.meta?.className;
        const className = clsx(
          // One row height: the table's virtualizer places rows by it.
          "h-(--grid-row-h) overflow-hidden py-0 pl-2",
          metaCls ?? "",
        );
        return (
          <TableCell key={cell.id} variant="grid" className={className}>
            {renderJobCell(job, cell.column.id)}
          </TableCell>
        );
      })}
    </TableRow>
  );
}, areJobRowPropsEqual);

function JobsTableBody({
  selectedIds,
  cursorId,
  filtered,
  failed,
  firstRowIndex,
  onRowClick,
  onCheck,
  onDoubleClick,
}: JobRowHandlers & {
  selectedIds: Set<string>;
  cursorId: string | null;
  /** A search or a filter is set: an empty list reads as the footer does (`noJobsText`). */
  filtered: boolean;
  /** The list failed: an empty table says so, never "No jobs found". */
  failed: boolean;
  /** The first row's `aria-rowindex` in the whole list (plan §8.1); unset, rows carry none. */
  firstRowIndex: number | undefined;
}) {
  const { rows, colSpan, columnOrder } = useFileTableBody<JobListItem>();
  const { virtualRows } = useFileTableWindow();
  const handlers = useStableRowHandlers({ onRowClick, onCheck, onDoubleClick });

  if (rows.length === 0) {
    return (
      <TableRow>
        <TableCell
          colSpan={colSpan}
          className="py-12 pl-6 text-center"
        >
          {failed ? (
            <span className="text-destructive">{gridTableErrorMessage}</span>
          ) : (
            <span className="text-muted-foreground">
              {noJobsText(filtered)}
            </span>
          )}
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
            index={virtualRow.index}
            ariaRowIndex={
              firstRowIndex === undefined
                ? undefined
                : firstRowIndex + virtualRow.index
            }
            columnOrder={columnOrder}
            isSelected={selectedIds.has(row.original.id)}
            isActive={row.original.id === cursorId}
            onRowClick={handlers.onRowClick}
            onCheck={handlers.onCheck}
            onDoubleClick={handlers.onDoubleClick}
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
  // The keyboard cursor (its marker, and where the arrows move from) and the
  // anchor a Shift range runs from: the last row picked alone or toggled.
  const [cursorId, setCursorId] = useState<string | null>(null);
  const anchorIdRef = useRef<string | null>(null);
  const tableRef = useRef<FileTableHandle>(null);
  // Side by side, the panel opens by default and stays until the toggle (or a drag down to the
  // rail) closes it. Stacked below `md`, the shell's own rule runs instead: closed at mount, a
  // selection opens it and clearing the selection closes it; this state is left as it was.
  const [panelOpen, setPanelOpen] = useState(true);
  const stacked = useStackedLayout();
  const [panelLayout, setPanelLayout] = useUiPreference("jobsPanelLayout");
  const [showJobNotFound, setShowJobNotFound] = useState(false);
  // The jobs Kill asked about, kept while the dialog closes so its text does not change.
  // `stopped`: jobs it asked about before that a later read shows have stopped (`confirmKill`).
  const [killDialog, setKillDialog] = useState<{
    open: boolean;
    jobs: JobListItem[];
    stopped: JobListItem[];
  }>({ open: false, jobs: [], stopped: [] });
  // The dialog mounts on the first Kill press and stays, so it keeps its close animation.
  const [hasOpenedKill, setHasOpenedKill] = useState(false);
  // Where the dialog hands focus back when it closes.
  const killTileRef = useRef<HTMLButtonElement>(null);
  // Kill spins from the press until its dialog mounts (or its failure dialog opens).
  const killChunkLoading = useKillJobsDialogPending(killDialog.open);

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
    anchorIdRef.current = null;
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
  const pollSeconds = hasActiveJobs ? 10 : 30;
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
    refetchInterval: pollSeconds * 1000,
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

  // The footer's chips skip noting a failed summary when the list's own alert already gives the
  // same reason.
  const summaryErrorMessage = summaryError
    ? formatUserFacingErrorMessage(summaryError, summaryErrorFallback)
    : undefined;
  const footerSummaryError =
    summaryErrorMessage &&
    !(
      listError != null &&
      formatUserFacingErrorMessage(listError, "") === summaryErrorMessage
    )
      ? summaryErrorMessage
      : undefined;

  const killMutation = useKillJob();
  // Refresh waits while either list is being read: a second read would start beside the first.
  const listsReading = isFetching || runsQuery.isFetching;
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

  // An empty list then says the filters matched nothing, in the table and the footer alike.
  const filtered =
    searchQuery !== "" ||
    statuses.length > 0 ||
    serviceFilter !== "all" ||
    dateFrom !== undefined ||
    dateTo !== undefined;

  // Plan §8.1: the key hint the region names in `aria-describedby`, the table's row count and the
  // first row's index, header first. Left out while the skeleton, an empty row or another read's
  // rows (`isPlaceholderData`: placed for another page, not at this page's offset) stand in for
  // the rows; a total the page outruns (a list that grew since it was counted) is raised to the
  // rows drawn.
  const keyHintId = useId();
  const indexesRows =
    listStatus !== "loading" && !isPlaceholderData && filteredJobs.length > 0;
  const ariaRowCount = indexesRows
    ? Math.max(merged.total, offset + filteredJobs.length) + 1
    : undefined;
  const firstRowIndex = indexesRows ? offset + 2 : undefined;

  // Every count, range and action reads the selected jobs the list shows, never `selectedIds`.
  const selectedJobs = filteredJobs.filter((job) => selectedIds.has(job.id));
  const filteredIds = filteredJobs.map((job) => job.id);
  const cursorIndex = cursorId === null ? -1 : filteredIds.indexOf(cursorId);

  /** Selects one job alone and makes it the cursor and the anchor. */
  const selectAlone = (job: JobListItem) => {
    anchorIdRef.current = job.id;
    setCursorId(job.id);
    setSelectedIds(new Set([job.id]));
  };

  // A click picks the job alone, Ctrl/⌘ toggles it, and Shift picks the range from the anchor.
  const handleRowClick = (
    job: JobListItem,
    modifiers: { ctrlOrMeta: boolean; shift: boolean },
  ) => {
    const anchorId = anchorIdRef.current;
    if (modifiers.shift && anchorId !== null) {
      const range = rangeIds(filteredIds, anchorId, job.id);
      if (range.length > 0) {
        setSelectedIds(new Set(range));
        setCursorId(job.id);
        return;
      }
    }
    if (!modifiers.ctrlOrMeta) {
      selectAlone(job);
      return;
    }
    anchorIdRef.current = job.id;
    setCursorId(job.id);
    setSelectedIds((prev) => toggleId(prev, job.id));
  };

  // A checkbox toggles its job, and Shift adds the range from the anchor, as DataTable's do. The
  // Workspace table's Shift on a checkbox replaces the selection with the range instead (its
  // `handleCheck`, Workspace's own rule): the two grids differ here on purpose.
  const handleCheck = (job: JobListItem, shiftKey: boolean) => {
    const anchorId = anchorIdRef.current;
    if (shiftKey && anchorId !== null && anchorId !== job.id) {
      const range = rangeIds(filteredIds, anchorId, job.id);
      if (range.length > 0) {
        setSelectedIds((prev) => new Set([...prev, ...range]));
        setCursorId(job.id);
        return;
      }
    }
    anchorIdRef.current = job.id;
    setCursorId(job.id);
    setSelectedIds((prev) => toggleId(prev, job.id));
  };

  const pageState = pageCheckState(filteredIds, selectedIds);
  const headerCheckbox = (
    <GridSelectCheckbox
      label={
        pageState === "all"
          ? "Deselect all rows on this page"
          : "Select all rows on this page"
      }
      checked={pageState === "all"}
      indeterminate={pageState === "some"}
      disabled={filteredIds.length === 0}
      onToggle={() => {
        setSelectedIds(headerCheckboxNext(filteredIds, selectedIds));
      }}
    />
  );

  const handleSortChange = (next: FileTableSort) => {
    setListState({ sort: next, page: 1 });
  };
  const { columns, handleSort } = useJobsColumns(sort, handleSortChange);

  const handlePageChange = (nextPage: number) => {
    setListState({ page: nextPage });
    clearSelection();
  };

  const handleStatusesChange = (update: JobStatusesUpdate) => {
    // Applied to the live URL, so a second toggle before the first renders keeps the first.
    setListState((live) => ({ statuses: update(live.statuses), page: 1 }));
    clearSelection();
  };

  const handleToggleStatus = (group: JobStatusGroup) => {
    // Toggled against the live set, like the Filters menu, so two quick chip clicks both land.
    handleStatusesChange((current) => toggleStatusGroup(current, group));
  };

  const handleRefresh = () => {
    listRetry.retry();
    // The runs list stops polling once no run is going, so Refresh reads it too.
    runsRetry.retry();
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

  const handleAction = (actionId: JobsActionId, selection: JobListItem[]) => {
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
        // A kill cannot be undone, so Kill asks first (`KillJobsDialog`).
        void preloadKillJobsDialog();
        setHasOpenedKill(true);
        setKillDialog({ open: true, jobs: selection, stopped: [] });
        break;
    }
  };

  const confirmKill = () => {
    // A second press while the dialog closes would send every kill again.
    if (!killDialog.open) return;
    // A poll while the dialog was open may show a job has stopped: it is left out and the user
    // asked again about the rest, or told nothing was sent. The service still refuses a job
    // that stops after this check.
    const { active, stopped } = recheckKillJobs(killDialog.jobs, [
      ...externalRuns,
      ...jobs,
    ]);
    if (stopped.length > 0) {
      if (active.length > 0) {
        setKillDialog({ open: true, jobs: active, stopped });
      } else {
        toast.info(nothingToKillText(stopped));
        setKillDialog((current) => ({ ...current, open: false }));
      }
      return;
    }
    for (const job of killDialog.jobs) {
      if (job.externalRun) cancelRunMutation.mutate(job.id);
      else killMutation.mutate(job.id);
    }
    setKillDialog((current) => ({ ...current, open: false }));
  };

  const { handleKeyDown } = useTableKeyboardNavigation<JobListItem>({
    items: filteredJobs,
    cursorIndex,
    onSelect: selectAlone,
    onEnter: handleDoubleClick,
    onExtend: (job) => {
      const anchorId = anchorIdRef.current ?? cursorId ?? job.id;
      const range = rangeIds(filteredIds, anchorId, job.id);
      // An anchor the list no longer shows starts the range over at the job.
      anchorIdRef.current = range.length > 0 ? anchorId : job.id;
      setSelectedIds(new Set(range.length > 0 ? range : [job.id]));
      setCursorId(job.id);
    },
    setCursorIndex: (index) => {
      setCursorId(filteredIds[index] ?? null);
    },
    onToggle: (job) => {
      anchorIdRef.current = job.id;
      setSelectedIds((prev) => toggleId(prev, job.id));
    },
    onSelectAll: () => {
      setSelectedIds((prev) => new Set([...prev, ...filteredIds]));
    },
    onClearSelection: clearSelection,
    // The table scrolls the cursor into view after the arrows only.
    onEdge: (index) => {
      tableRef.current?.scrollToRow(index);
    },
  });

  // Several jobs selected say how many; the empty state is the shell's `emptyPanel`.
  const detailsPanel =
    selectedJobs.length === 1 ? (
      <LazyJobDetailsPanel job={selectedJobs[0]} />
    ) : (
      <DetailEmptyState
        message={`${String(selectedJobs.length)} jobs selected`}
      />
    );

  // The card's notices, above a table that stays mounted whatever failed: a failed list keeps its
  // header and says so in its one row (the Vaxpipe runs can still fill it), and rows a failed
  // refresh left stay drawn.
  const loadNotice =
    listStatus === "error" ? (
      <JobsLoadError
        error={listError}
        retrying={listRetry.retrying}
        onRetry={listRetry.retry}
      />
    ) : null;
  const refreshNotice =
    listError != null && hasListData ? (
      <JobsRefreshError
        error={listError}
        retrying={listRetry.retrying}
        onRetry={listRetry.retry}
      />
    ) : null;
  const runsErrorNotice = runsNote ? (
    <JobsRunsNote
      title="Could not load Vaxpipe runs"
      message={`${formatUserFacingErrorMessage(runsNote, runsErrorFallback)} ${
        runsHasData
          ? "The list shows the last update of your Vaxpipe runs."
          : "Your Vaxpipe runs are not in this list."
      }`}
      retry={{
        retrying: runsRetry.retrying,
        onRetry: runsRetry.retry,
      }}
    />
  ) : null;
  const runsCapNotice =
    runsHasMore && !runsNote ? (
      <JobsRunsNote
        title="Some Vaxpipe runs are not listed"
        message="Only your newest Vaxpipe runs are read, so older ones are not in this list."
      />
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-flow px-gutter py-flow">
      <JobsLiveRegion
        status={listStatus}
        retrying={listRetry.retrying}
        refreshing={isPlaceholderData}
        total={merged.total}
        searchMatches={searchQuery ? filteredJobs.length : undefined}
      />
      <PageHeader entityType="Jobs" title="Jobs" />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ActionPanelShell
          open={stacked ? undefined : panelOpen}
          onOpenChange={stacked ? undefined : setPanelOpen}
          panelHasContent={selectedJobs.length > 0}
          emptyPanel={<DetailEmptyState message="Select a job to view details" />}
          panel={detailsPanel}
          panelBounds={
            stacked
              ? stackedPanel.bounds
              : {
                  defaultSize: `${String(panelLayout[jobsPanelIds.details])}%`,
                  minSize: 190,
                  maxSize: 680,
                }
          }
          panelSize={{
            onCommit: ({ main, detail }) => {
              // Defensive: the stacked group is `disabled`, so no drag or key commits there.
              if (stacked) return;
              setPanelLayout({
                [jobsPanelIds.main]: main,
                [jobsPanelIds.details]: detail,
              });
            },
          }}
          mainPanelId={jobsPanelIds.main}
          mainMinSize={stacked ? undefined : "50%"}
          panelId={stacked ? stackedPanel.id : jobsPanelIds.details}
          narrowLayout={stacked ? "stack" : "none"}
          tiles={
            <JobsActionBar
              selection={selectedJobs}
              loadingActionIds={
                killMutation.isPending || cancelRunMutation.isPending
                  ? ["kill"]
                  : []
              }
              busyActionIds={killChunkLoading ? ["kill"] : []}
              onAction={handleAction}
              onActionIntent={(actionId) => {
                if (actionId === "kill") void preloadKillJobsDialog();
              }}
              killTileRef={killTileRef}
            />
          }
        >
          <GridCard
            toolbar={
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
                statusSummary={statusSummary}
                filtersSummaryError={summaryErrorMessage}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateFilterChange={handleDateFilterChange}
              />
            }
            alert={
              (loadNotice ?? refreshNotice ?? runsErrorNotice ?? runsCapNotice) && (
                <div className="flex shrink-0 flex-col gap-1.5 border-b p-1.5">
                  {loadNotice}
                  {refreshNotice}
                  {runsErrorNotice}
                  {runsCapNotice}
                </div>
              )
            }
            footer={
              <JobsFooter
                status={listStatus}
                offset={offset}
                limit={pageSize}
                pending={isPlaceholderData}
                totalOnPage={filteredJobs.length}
                totalTasks={merged.total}
                filtered={filtered}
                readCap={readCap}
                statuses={statuses}
                statusSummary={statusSummary}
                summaryError={footerSummaryError}
                updatedAt={dataUpdatedAt}
                refreshing={listsReading}
                pollSeconds={pollSeconds}
                onToggleStatus={handleToggleStatus}
                onRefresh={handleRefresh}
                onPage={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                selection={{
                  count: selectedJobs.length,
                  onClear: clearSelection,
                }}
              />
            }
          >
            {/* The details panel's chunk starts once the list is pointed at or focused, ahead of
                the first selection. */}
            <div
              className="min-h-0 flex-1"
              onPointerEnter={() => {
                void preloadJobDetailsPanel();
              }}
              onFocus={() => {
                void preloadJobDetailsPanel();
              }}
            >
              <FileTable<JobListItem>
                ref={tableRef}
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
                cursorIndex={cursorIndex}
                ariaLabel="Jobs list"
                tabIndex={0}
                ariaDescribedBy={keyHintId}
                ariaRowCount={ariaRowCount}
                selectColumn={{
                  id: jobsSelectColumnId,
                  header: headerCheckbox,
                }}
                bare
              >
                <JobsTableBody
                  selectedIds={selectedIds}
                  cursorId={cursorId}
                  filtered={filtered}
                  failed={listStatus === "error"}
                  firstRowIndex={firstRowIndex}
                  onRowClick={handleRowClick}
                  onCheck={handleCheck}
                  onDoubleClick={handleDoubleClick}
                />
              </FileTable>
              <span id={keyHintId} className="sr-only">
                {gridKeyHint}
              </span>
            </div>
          </GridCard>
        </ActionPanelShell>
      </div>
      {hasOpenedKill && (
        <LazyKillJobsDialog
          jobs={killDialog.jobs}
          stopped={killDialog.stopped}
          open={killDialog.open}
          onOpenChange={(open) => {
            setKillDialog((current) => ({ ...current, open }));
          }}
          onConfirm={confirmKill}
          finalFocus={killTileRef}
        />
      )}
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
    </div>
  );
}

export function JobsBrowser() {
  return useJobsBrowser();
}
