"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { formatElapsedSeconds } from "@/lib/jobs/formatting";
import type {
  VaxpipeRunError,
  VaxpipeStepNode,
} from "@/lib/vaxpipe/gowe-types";

import { TaskLogViewer } from "./task-log-viewer";

/** Failed leaf steps: a sub-workflow's proxy step is represented by its own failed steps. */
export function failedLeafSteps(
  steps: readonly VaxpipeStepNode[],
): VaxpipeStepNode[] {
  return steps.filter((node) => node.isLeaf && node.state === "FAILED");
}

/**
 * The sub-workflow steps a step sits under, outermost first ("esm_branch"), or
 * `null` at the top level. A node's key is `step/sub_id/step/sub_id/…/leaf`, so
 * two leaves with the same step id in different branches differ here.
 */
export function branchOf(node: VaxpipeStepNode): string | null {
  if (!node.key.endsWith(node.stepId)) return null;
  const path = node.key.slice(0, node.key.length - node.stepId.length);
  // `step/sub_id/` pairs: the step ids are the even segments.
  const steps = path
    .split("/")
    .slice(0, -1)
    .filter((_segment, index) => index % 2 === 0);
  return steps.length === 0 ? null : steps.join(" › ");
}

function RunErrorDetails({ error }: { error: VaxpipeRunError }) {
  const facts = [
    error.code,
    error.stepId === null ? null : `step ${error.stepId}`,
    error.exitCode === null ? null : `exit code ${String(error.exitCode)}`,
  ].filter((fact) => fact !== null);

  return (
    // grid-cols-1 is a minmax(0, 1fr) column: with the default auto column a long stderr line widens the track past the card, and the pre never scrolls.
    <div className="grid grid-cols-1 gap-1.5">
      {error.message && (
        <p className="text-sm font-medium text-destructive">{error.message}</p>
      )}
      {facts.length > 0 && (
        <p className="font-mono text-2xs text-muted-foreground">
          {facts.join(" · ")}
        </p>
      )}
      {error.stderr && (
        <div className="rounded-md bg-muted/40 p-2">
          <pre
            tabIndex={0}
            role="group"
            aria-label="Run error stderr (scrollable)"
            className="scrollbar-themed max-h-128 overflow-auto font-mono text-3xs leading-relaxed whitespace-pre"
          >
            {error.stderr}
          </pre>
        </div>
      )}
    </div>
  );
}

function FailedStepRow({ node }: { node: VaxpipeStepNode }) {
  const [open, setOpen] = useState(false);
  const branch = branchOf(node);
  return (
    <li className="rounded-md border bg-card">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex min-w-0 items-center gap-2 px-3 py-2">
          <span className="grid min-w-0 flex-1">
            <span
              className="truncate font-mono text-xs"
              title={node.stepId}
            >
              {node.stepId}
            </span>
            {branch !== null && (
              <span
                className="truncate text-2xs text-muted-foreground"
                title={node.key}
              >
                in {branch}
              </span>
            )}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {formatElapsedSeconds(node.wallSeconds)}
          </span>
          <CollapsibleTrigger className="flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium hover:bg-muted">
            {open ? (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-3.5" aria-hidden="true" />
            )}
            Log{" "}
            <span className="sr-only">
              of {node.stepId}
              {branch !== null && ` in ${branch}`}
            </span>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <div className="p-3">
            <TaskLogViewer
              submissionId={node.ownerSubmissionId}
              taskId={node.logTaskId}
              open={open}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * What went wrong: GoWe's run-level error first (it needs no log read), then
 * one row per failed leaf with its log on demand. Never folded away.
 */
export function FailedStepsPanel({
  error,
  steps,
}: {
  error: VaxpipeRunError | null;
  steps: readonly VaxpipeStepNode[];
}) {
  const titleId = useId();
  const failed = failedLeafSteps(steps);

  return (
    <section aria-labelledby={titleId}>
      <Card variant="panel-error" size="sm">
        <CardHeader>
          <CardTitle id={titleId}>
            <h2>{failed.length > 0 ? "Failed steps" : "Run error"}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {error && <RunErrorDetails error={error} />}
          {failed.length > 0 && (
            <ul role="list" className="grid gap-2">
              {failed.map((node) => (
                <FailedStepRow key={node.key} node={node} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
