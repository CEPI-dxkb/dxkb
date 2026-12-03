import Link from "next/link";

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
  isTerminalRunState,
  normalizeRunState,
  type VaxpipeRunListItem,
} from "@/lib/vaxpipe/gowe-types";

import { vaxpipeRunsPath } from "./run-page-utils";
import { RunStateBadge } from "./run-state-badge";

const columns = ["State", "Sample", "Created", "Duration", "Run id"] as const;

/** PENDING or RUNNING: the runs the list polls for, and whose duration is still growing. */
export function isActiveRun(run: Pick<VaxpipeRunListItem, "state">): boolean {
  const state = normalizeRunState(run.state);
  return state === "PENDING" || state === "RUNNING";
}

/**
 * A finished run's wall time, an active run's time since creation with "so
 * far", and a dash for a state this page does not know (nothing is polling it,
 * so a time that grew from creation would be stale on screen).
 */
function durationLabel(run: VaxpipeRunListItem, now: number): string {
  const active = isActiveRun(run);
  if (!active && !isTerminalRunState(run.state)) return "—";
  const elapsed = formatRunDuration(
    runElapsedSeconds({ ...run, wallSeconds: null }, now),
  );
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

function RunRow({ run, now }: { run: VaxpipeRunListItem; now: number }) {
  return (
    <TableRow variant="static-striped">
      <TableCell>
        <RunStateBadge state={run.state} />
      </TableCell>
      <TableCell variant="wrap">
        <Link
          href={`${vaxpipeRunsPath}/${encodePathSegment(run.id)}`}
          className="font-medium text-link underline-offset-4 hover:underline dark:hover:text-foreground"
        >
          {run.sample ?? "Vaxpipe run"}
        </Link>
      </TableCell>
      <TableCell>{run.createdAt ? formatDate(run.createdAt) : "—"}</TableCell>
      <TableCell>
        <span className="tabular-nums">{durationLabel(run, now)}</span>
      </TableCell>
      <TableCell variant="code">{run.id}</TableCell>
    </TableRow>
  );
}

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
          <RunRow key={run.id} run={run} now={now} />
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
