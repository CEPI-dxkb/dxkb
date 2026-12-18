import {
  asRecord,
  asString,
  asTimestamp,
  sampleOf,
  type VaxpipeRunListItem,
} from "./gowe-types";
import { wsLocationToPath } from "./results/ws-location";
import { lastSegment } from "@/lib/services/workspace/path-utils";

/** "user@patricbrc.org" and "User" are the same person: GoWe and BV-BRC disagree on the realm. */
function bareName(name: string): string {
  return (name.split("@")[0] ?? "").toLowerCase();
}

/** The last segment of the row's `output_destination` folder: the output name the user typed. */
function outputNameOf(row: Record<string, unknown>): string | null {
  const path = wsLocationToPath(row.output_destination);
  return path ? lastSegment(path) || null : null;
}

function createdMs(item: VaxpipeRunListItem): number | null {
  return item.createdAt === null ? null : Date.parse(item.createdAt);
}

/**
 * The runs list from `GET /submissions?search=vaxpipe` rows: Vaxpipe workflows
 * only (the search also matches ids), the user's own runs only (a GoWe admin
 * sees everyone's), each run once (the first row of its id), newest first with
 * undated runs last.
 */
export function buildRunList(
  rows: readonly unknown[],
  user: { userId: string },
): VaxpipeRunListItem[] {
  const owner = bareName(user.userId);
  const items: VaxpipeRunListItem[] = [];
  // A GoWe that honours `limit` but not `offset` answers the same rows for
  // every page; the first of a run's rows is the one kept, in the order read.
  const seen = new Set<string>();
  for (const raw of rows) {
    const row = asRecord(raw);
    const id = asString(row?.id);
    if (!row || !id) continue;
    const workflowName = asString(row.workflow_name);
    if (!workflowName?.toLowerCase().startsWith("vaxpipe")) continue;
    const submittedBy = asString(row.submitted_by);
    if (submittedBy !== null && bareName(submittedBy) !== owner) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      state: asString(row.state) ?? "UNKNOWN",
      sample: sampleOf(row),
      outputName: outputNameOf(row),
      workflowName,
      createdAt: asTimestamp(row.created_at),
      completedAt: asTimestamp(row.completed_at),
    });
  }
  return items.sort((a, b) => {
    const aMs = createdMs(a);
    const bMs = createdMs(b);
    if (aMs === null || bMs === null) {
      return aMs === null ? (bMs === null ? 0 : 1) : -1;
    }
    return bMs - aMs;
  });
}
