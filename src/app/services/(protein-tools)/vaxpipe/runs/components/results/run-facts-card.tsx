"use client";

import { useId, type ReactNode } from "react";

import { CopyTextButton } from "@/components/shared/copy-text-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/services/workspace/helpers";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import { rowMedianDelta } from "@/lib/vaxpipe/results/box-plot";
import { formatCount } from "@/lib/vaxpipe/results/format";
import {
  branchLabels,
  type ResultsManifest,
} from "@/lib/vaxpipe/results/types";

import { RunFact } from "../run-header";
import { DeltaReuValue } from "./delta-reu-value";
import type { SelectedMutation } from "./results-selection";

const emDash = "—";

/** The facts above already say these, so the parameter list leaves them out. */
const shownAbove = new Set(["sample", "chain", "variants"]);

/** The run header's format (`formatDate`), with a dash where it would print nothing or "Invalid Date". */
function formatMoment(timestamp: string | null): string {
  if (timestamp === null) return emDash;
  return Number.isFinite(Date.parse(timestamp)) ? formatDate(timestamp) : emDash;
}

function FactGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-2">
      <h4 id={titleId} className="text-xs font-medium text-muted-foreground">
        {title}
      </h4>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</dl>
    </div>
  );
}

function SelectedMutationFacts({ selected }: { selected: SelectedMutation }) {
  const { row, branch } = selected;
  const sampleCount = row.energy?.n ?? row.box?.n ?? null;
  return (
    <FactGroup title="Selected mutation">
      <RunFact label="Mutation">{row.label}</RunFact>
      <RunFact label="Branch">{branchLabels[branch]}</RunFact>
      <RunFact label="Count">{formatCount(row.count)}</RunFact>
      <RunFact label="Median ΔREU">
        <DeltaReuValue value={rowMedianDelta(row)} />
      </RunFact>
      <RunFact label="SD ΔREU">
        <DeltaReuValue value={row.energy?.deltaSd ?? null} />
      </RunFact>
      <RunFact label="n">
        <span className="tabular-nums">
          {sampleCount === null ? emDash : formatCount(sampleCount)}
        </span>
      </RunFact>
    </FactGroup>
  );
}

interface RunFactsCardProps {
  run: VaxpipeRunSummary;
  manifest: ResultsManifest;
  /** The mutation picked in a branch table or chart; `null` shows nothing about one. */
  selected: SelectedMutation | null;
}

/** What was run and with which settings, and the details of the picked mutation. */
export function RunFactsCard({ run, manifest, selected }: RunFactsCardProps) {
  const parameters = manifest.parameters.filter(
    (parameter) => !shownAbove.has(parameter.label.toLowerCase()),
  );
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h3>Run facts</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <RunFact label="Sample">{manifest.sample ?? run.sample ?? emDash}</RunFact>
          <RunFact label="Workflow">{run.workflowName ?? emDash}</RunFact>
          <RunFact label="Submission">
            <span className="min-w-0 truncate font-mono text-xs" title={run.id}>
              {run.id}
            </span>
            <CopyTextButton text={run.id} label="Copy submission id" />
          </RunFact>
          <RunFact label="Design branches">
            {manifest.variants.map((branch) => branchLabels[branch]).join(", ")}
          </RunFact>
          <RunFact label="Chain">{manifest.chain}</RunFact>
          <RunFact label="Submitted">{formatMoment(run.createdAt)}</RunFact>
          <RunFact label="Completed">{formatMoment(run.completedAt)}</RunFact>
        </dl>
        {parameters.length > 0 && (
          <FactGroup title="Parameters">
            {parameters.map((parameter) => (
              <RunFact key={parameter.label} label={parameter.label}>
                <span className="min-w-0 wrap-break-word">{parameter.value}</span>
              </RunFact>
            ))}
          </FactGroup>
        )}
        {selected !== null && <SelectedMutationFacts selected={selected} />}
      </CardContent>
    </Card>
  );
}
