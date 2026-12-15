import { CircleCheck, CirclePlay, Clock, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  GridFooter,
  GridFooterSummary,
  GridPager,
  GridPageSizeSelect,
  GridSelectionCount,
} from "@/components/shared/grid/grid-footer";
import {
  GridStatusChips,
  type GridStatusChipItem,
} from "@/components/shared/grid/grid-status-chips";
import { GridUpdatedButton } from "@/components/shared/grid/grid-updated-button";
import { pageSizeOptions, sumStatusCounts } from "@/lib/jobs/constants";
import {
  jobStatusGroups,
  rawStatusesFor,
  type JobStatusGroup,
  type StatusReadCap,
} from "@/lib/jobs/status-groups";
import { jobGroupTones } from "@/lib/jobs/status-tone";
import type { GridLiveStatus } from "@/lib/grid/live-message";
import { formatInteger } from "@/lib/number-format";
import { CirclePlaySpinner } from "@/lib/jobs/icons";

const jobsNoun = { one: "job", many: "jobs" };

/**
 * What an empty list reads, in the table's one row and the footer alike: with a search or a
 * Status, Service or date filter set, the filters matched nothing.
 */
export function noJobsText(filtered: boolean): string {
  return filtered ? "No jobs match your filters" : "No jobs found";
}

interface JobsFooterProps {
  /** The list's state, as the live line reads it: until it is `ready`, the total is a placeholder 0. */
  status: GridLiveStatus;
  offset: number;
  limit: number;
  /**
   * Another read's rows stand in while this page loads (`isPlaceholderData`): they are not this
   * page's, so the range says it is loading rather than add their count to this page's offset.
   * The pager stays.
   */
  pending?: boolean;
  totalOnPage: number;
  /** The list's length, which the range and the page count come from (BV-BRC's jobs and the merged-in runs). */
  totalTasks: number;
  /** A search or a filter is set: an empty page reads `noJobsText(true)`, as the table's row does. */
  filtered: boolean;
  /**
   * A Status filter's read cap (`readCapFor`): the pages stop at its rows, and a longer list says so,
   * with the cap's advice, in place of the range.
   */
  readCap?: Pick<StatusReadCap, "rows" | "footerAdvice">;
  statuses: readonly JobStatusGroup[];
  statusSummary: Readonly<Record<string, number | undefined>> | undefined;
  /** Already condensed: shown in place of the chips, or beside them when a later refresh failed. */
  summaryError?: string;
  updatedAt: number | undefined;
  /** The list or the Vaxpipe runs are being read: the Updated button spins and refuses a second read. */
  refreshing: boolean;
  /** How often the list reads itself, for the Updated button's tooltip. */
  pollSeconds: number;
  onToggleStatus: (group: JobStatusGroup) => void;
  onRefresh: () => void;
  onPage: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** The selected jobs the list shows, read out beside the range with a way to clear them. */
  selection?: { count: number; onClear: () => void };
}

function chipItems(
  summary: Readonly<Record<string, number | undefined>>,
): GridStatusChipItem<JobStatusGroup>[] {
  return jobStatusGroups.map((group) => {
    const count = sumStatusCounts(summary, rawStatusesFor([group]));
    switch (group) {
      case "queued":
        return {
          value: group,
          label: group,
          count,
          tone: jobGroupTones[group],
          icon: Clock,
        };
      case "running":
        return {
          value: group,
          label: group,
          count,
          tone: jobGroupTones[group],
          icon: count > 0 ? CirclePlaySpinner : CirclePlay,
        };
      case "completed":
        return {
          value: group,
          label: group,
          count,
          tone: jobGroupTones[group],
          icon: CircleCheck,
        };
      case "failed":
        return {
          value: group,
          label: group,
          count,
          tone: jobGroupTones[group],
          icon: XCircle,
        };
    }
  });
}

function JobsRange({
  status,
  offset,
  totalOnPage,
  totalTasks,
  filtered,
  readCap,
}: Pick<
  JobsFooterProps,
  "status" | "offset" | "totalOnPage" | "totalTasks" | "filtered" | "readCap"
>) {
  if (status !== "ready") {
    return (
      <GridFooterSummary
        state={status}
        from={0}
        to={0}
        total={0}
        noun={jobsNoun}
      />
    );
  }
  // An empty page says what the table's row says, also when the search (which reads only the
  // loaded page) hides every row of a longer list.
  if (totalTasks === 0 || totalOnPage === 0) {
    return <span>{noJobsText(filtered)}</span>;
  }
  if (readCap !== undefined && totalTasks > readCap.rows) {
    return (
      <span className="tabular-nums">
        Showing the first {formatInteger(readCap.rows)} of{" "}
        {formatInteger(totalTasks)} jobs. {readCap.footerAdvice}
      </span>
    );
  }
  return (
    <GridFooterSummary
      state="ready"
      from={offset + 1}
      to={offset + totalOnPage}
      total={totalTasks}
      noun={jobsNoun}
    />
  );
}

function JobsSelection({
  selection,
}: Pick<JobsFooterProps, "selection">) {
  if (!selection || selection.count === 0) return null;
  return (
    <GridSelectionCount count={selection.count}>
      <Button variant="grid-link" size="text" onClick={selection.onClear}>
        Clear selection
      </Button>
    </GridSelectionCount>
  );
}

/**
 * The Jobs list's footer on the shared `GridFooter`: the range, the selection, the status chips
 * (which set the Status filter) and the Updated button on the left, the page size and pager on
 * the right.
 */
export function JobsFooter({
  status,
  offset,
  limit,
  pending = false,
  totalOnPage,
  totalTasks,
  filtered,
  readCap,
  statuses,
  statusSummary,
  summaryError,
  updatedAt,
  refreshing,
  pollSeconds,
  onToggleStatus,
  onRefresh,
  onPage,
  onPageSizeChange,
  selection,
}: JobsFooterProps) {
  const page = Math.floor(offset / limit) + 1;
  const pageable =
    readCap === undefined ? totalTasks : Math.min(totalTasks, readCap.rows);
  const pageCount = Math.max(1, Math.ceil(pageable / limit));
  // The pager shows while a page can be reached: one before this, or more rows than a page holds
  // (on a failed list, the Vaxpipe runs it still lists), whatever the range says. A loaded list
  // keeps it on its one page too.
  const showPager =
    status !== "loading" &&
    (offset > 0 || pageable > (status === "ready" ? 0 : limit));
  const chips =
    statusSummary || summaryError ? (
      <GridStatusChips
        label="Job status"
        items={statusSummary ? chipItems(statusSummary) : []}
        active={new Set<JobStatusGroup>(statuses)}
        onToggle={onToggleStatus}
        error={statusSummary ? undefined : summaryError}
        staleError={statusSummary ? summaryError : undefined}
      />
    ) : null;
  return (
    <GridFooter
      summary={
        <JobsRange
          status={pending && status === "ready" ? "loading" : status}
          offset={offset}
          totalOnPage={totalOnPage}
          totalTasks={totalTasks}
          filtered={filtered}
          readCap={readCap}
        />
      }
      selection={<JobsSelection selection={selection} />}
      start={chips}
      end={
        <>
          <GridUpdatedButton
            updatedAt={updatedAt}
            refreshing={refreshing}
            disabled={refreshing}
            onRefresh={onRefresh}
            pollSeconds={pollSeconds}
          />
          <GridPageSizeSelect
            value={limit}
            options={pageSizeOptions}
            onChange={onPageSizeChange}
          />
        </>
      }
      pager={
        showPager ? (
          <GridPager page={page} pageCount={pageCount} onPage={onPage} />
        ) : undefined
      }
    />
  );
}
