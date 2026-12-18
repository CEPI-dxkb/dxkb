"use client";

import { useState, type CSSProperties } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatElapsedSeconds } from "@/lib/jobs/formatting";
import type { VaxpipeStepNode } from "@/lib/vaxpipe/gowe-types";

import { StepStateIcon, stepStateLabel } from "./step-state-icon";

interface StepRow {
  node: VaxpipeStepNode;
  /** A sub-workflow with rows beneath it; a non-leaf with none (its child is shown elsewhere) is a plain row. */
  expandable: boolean;
  /** Open by default: a step beneath it is running or failed. */
  openByDefault: boolean;
}

function needsAttention(node: VaxpipeStepNode): boolean {
  return (
    node.state === "RUNNING" ||
    node.state === "DISPATCHED" ||
    node.state === "FAILED"
  );
}

/** `steps` is depth-first, so a step's descendants are the deeper rows right after it. */
function buildStepRows(steps: readonly VaxpipeStepNode[]): StepRow[] {
  return steps.map((node, index) => {
    const end = steps.findIndex(
      (other, otherIndex) => otherIndex > index && other.depth <= node.depth,
    );
    const below = steps.slice(index + 1, end === -1 ? steps.length : end);
    return {
      node,
      expandable: !node.isLeaf && below.length > 0,
      openByDefault: below.some(needsAttention),
    };
  });
}

/** The rows not hidden under a collapsed ancestor. */
function visibleStepRows(
  rows: readonly StepRow[],
  isOpen: (row: StepRow) => boolean,
): StepRow[] {
  const visible: StepRow[] = [];
  let hiddenBelowDepth = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (row.node.depth > hiddenBelowDepth) continue;
    hiddenBelowDepth = Number.POSITIVE_INFINITY;
    visible.push(row);
    if (row.expandable && !isOpen(row)) hiddenBelowDepth = row.node.depth;
  }
  return visible;
}

function taskCountLabel(count: number): string {
  return `${String(count)} ${count === 1 ? "task" : "tasks"}`;
}

function StepRowItem({
  row,
  open,
  onToggle,
}: {
  row: StepRow;
  open: boolean;
  onToggle: () => void;
}) {
  const { node } = row;
  const indent = { "--indent": `${String(node.depth)}rem` } as CSSProperties;
  const label = stepStateLabel(node.state, node.rawState);

  return (
    <li className="border-b px-2 py-1.5 last:border-b-0">
      <div
        className="flex min-w-0 items-center gap-2 pl-(--indent)"
        style={indent}
      >
        {row.expandable ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${node.stepId}`}
            onClick={onToggle}
          >
            {open ? (
              <ChevronDown aria-hidden="true" />
            ) : (
              <ChevronRight aria-hidden="true" />
            )}
          </Button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden="true" />
        )}
        <StepStateIcon state={node.state} />
        <span
          className="min-w-0 flex-1 truncate font-mono text-xs"
          title={node.stepId}
        >
          {node.stepId}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
        <span className="min-w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {formatElapsedSeconds(node.wallSeconds)}
        </span>
        {/* Below `sm` the step name needs the room more than the count. */}
        <span className="hidden min-w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">
          {taskCountLabel(node.taskCount)}
        </span>
      </div>
    </li>
  );
}

/**
 * The workflow's steps as a flat, indented list. A sub-workflow collapses
 * its steps, open by default only while one of them is running or failed; a
 * step the user toggled keeps their choice across polls.
 */
export function RunStepsList({ steps }: { steps: readonly VaxpipeStepNode[] }) {
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const rows = buildStepRows(steps);
  const isOpen = (row: StepRow) => toggled[row.node.key] ?? row.openByDefault;
  const visible = visibleStepRows(rows, isOpen);

  if (steps.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        GoWe has not reported any steps yet.
      </p>
    );
  }

  return (
    <ul
      role="list"
      aria-label="Workflow steps"
      className="overflow-hidden rounded-md border"
    >
      {visible.map((row) => (
        <StepRowItem
          key={row.node.key}
          row={row}
          open={isOpen(row)}
          onToggle={() => {
            setToggled({ ...toggled, [row.node.key]: !isOpen(row) });
          }}
        />
      ))}
    </ul>
  );
}
