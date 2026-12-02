import {
  asRecord,
  asString,
  asTimestamp,
  sampleOf,
  type VaxpipeRunListItem,
} from "./gowe-types";

/** "user@patricbrc.org" and "User" are the same person: GoWe and BV-BRC disagree on the realm. */
function bareName(name: string): string {
  return (name.split("@")[0] ?? "").toLowerCase();
}

function createdMs(item: VaxpipeRunListItem): number | null {
  return item.createdAt === null ? null : Date.parse(item.createdAt);
}

/**
 * The runs list from `GET /submissions?search=vaxpipe` rows: Vaxpipe workflows
 * only (the search also matches ids), the user's own runs only (a GoWe admin
 * sees everyone's), newest first with undated runs last.
 */
export function buildRunList(
  rows: readonly unknown[],
  user: { userId: string },
): VaxpipeRunListItem[] {
  const owner = bareName(user.userId);
  const items: VaxpipeRunListItem[] = [];
  for (const raw of rows) {
    const row = asRecord(raw);
    const id = asString(row?.id);
    if (!row || !id) continue;
    const workflowName = asString(row.workflow_name);
    if (!workflowName?.toLowerCase().startsWith("vaxpipe")) continue;
    const submittedBy = asString(row.submitted_by);
    if (submittedBy !== null && bareName(submittedBy) !== owner) continue;
    items.push({
      id,
      state: asString(row.state) ?? "UNKNOWN",
      sample: sampleOf(row),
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
