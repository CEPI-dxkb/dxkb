import Link from "next/link";
import { memo } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/services/workspace/helpers";
import { encodePathSegment } from "@/lib/url";
import { formatRunDuration, runElapsedSeconds } from "@/lib/vaxpipe/format";
import {
  isActiveRunState,
  isTerminalRunState,
  type VaxpipeRunListItem,
} from "@/lib/vaxpipe/gowe-types";

import { shortRunId, vaxpipeRunsPath } from "./run-page-utils";
import { RunStateBadge } from "./run-state-badge";

const columns = ["State", "Sample", "Created", "Duration", "Run id"] as const;

/**
 * A finished run's wall time, an active run's time since creation with "so
 * far" ("just started" for its first second, instead of "0s so far"), and a
 * dash for a state this page does not know (nothing is polling it, so a time
 * that grew from creation would be stale on screen).
 */
function durationLabel(run: VaxpipeRunListItem, now: number | null): string {
  const active = isActiveRunState(run.state);
  if (!active && !isTerminalRunState(run.state)) return "—";
  // A finished run's time comes from its timestamps; only an active run gets a clock.
  const seconds = runElapsedSeconds({ ...run, wallSeconds: null }, now ?? 0);
  if (active && seconds !== null && seconds < 1) return "just started";
  const elapsed = formatRunDuration(seconds);
  return active && elapsed !== "—" ? `${elapsed} so far` : elapsed;
}

function RunsTableHead() {
  return (
    <TableHeader>
      <TableRow>
        {columns.map((column) => (
          <TableHead key={column}>{column}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

/**
 * Memoized so that a tick of the clock re-renders only the rows that read it:
 * `now` is `null` for a run that is not going, and its `run` is the same
 * object between polls that did not change it.
 */
const RunRow = memo(function RunRow({
  run,
  now,
}: {
  run: VaxpipeRunListItem;
  now: number | null;
}) {
  const sample = run.sample ?? "Vaxpipe run";
  return (
    <TableRow variant="static-striped">
      <TableCell>
        <RunStateBadge state={run.state} />
      </TableCell>
      <TableCell variant="wrap">
        {/* Runs of one sample share a name, and a links list shows no row: the id tells them apart. The name starts with the visible text. */}
        <Link
          href={`${vaxpipeRunsPath}/${encodePathSegment(run.id)}`}
          aria-label={`${sample} (${shortRunId(run.id)})`}
          className="font-medium text-link underline-offset-4 hover:underline dark:hover:text-foreground"
        >
          {sample}
        </Link>
      </TableCell>
      <TableCell>{run.createdAt ? formatDate(run.createdAt) : "—"}</TableCell>
      <TableCell>
        <span className="tabular-nums">{durationLabel(run, now)}</span>
      </TableCell>
      <TableCell variant="code">{run.id}</TableCell>
    </TableRow>
  );
});

interface RunsTableProps {
  /** Newest first, as the route sends them: the table does not sort. */
  runs: VaxpipeRunListItem[];
  /** The current time in epoch ms, for the duration of a run that is still going. */
  now: number;
  caption?: string;
}

/** Plain table of runs: a sample is a real link to its run page. */
export function RunsTable({ runs, now, caption }: RunsTableProps) {
  return (
    <Table aria-label="Vaxpipe runs">
      {caption && <TableCaption>{caption}</TableCaption>}
      <RunsTableHead />
      <TableBody>
        {runs.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            now={isActiveRunState(run.state) ? now : null}
          />
        ))}
      </TableBody>
    </Table>
  );
}

const skeletonRowCount = 5;
const skeletonRows = Array.from({ length: skeletonRowCount }, (_, row) => row);

/** Placeholder rows under the real header while the first read is under way. */
export function RunsTableSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading your runs…</span>
      <div aria-hidden="true">
        <Table>
          <RunsTableHead />
          <TableBody>
            {skeletonRows.map((row) => (
              <TableRow key={row} variant="static-striped">
                <TableCell>
                  <Skeleton className="h-5 w-20" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-32" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-28" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-16" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-48" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
