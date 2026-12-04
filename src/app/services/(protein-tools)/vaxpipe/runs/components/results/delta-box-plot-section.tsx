"use client";

import { useRef } from "react";
import { ChevronRight, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import { boxedRows, medianSampleCount } from "@/lib/vaxpipe/results/box-plot";
import { formatCount } from "@/lib/vaxpipe/results/format";
import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { LazyDeltaBoxPlot } from "./lazy-results-charts";

const signSentence =
  "Negative = design scored lower (more stable) than the relaxed wild type.";

const recomputedReason =
  "recomputed from the per-model samples, because the energy summary has no Q1 and Q3 for them. The samples are rounded to 3 decimals, so a recomputed value can differ from the tool's by about 0.001 REU.";

const legendCaption =
  "Box: Q1 to Q3. Line across the box: median. Whiskers: the minimum and maximum of the models (not Tukey's 1.5 × IQR whiskers). Dashed line: zero, no change from the wild type. Pick a box to see its details under Run facts.";

function subtitleOf(sampleCount: number | null): string {
  const scope =
    sampleCount === null
      ? ""
      : `, over a median of ${formatCount(sampleCount)} models per mutation`;
  return `Δ total score of each design against the relaxed wild type${scope}. ${signSentence}`;
}

/** Says how many of the drawn boxes had their quartiles recomputed: all of them (a run from before the summary had them) or some. */
function recomputedNoteOf(recomputed: number, drawn: number): string {
  const scope =
    recomputed === drawn
      ? "All quartiles are"
      : `The quartiles of ${formatCount(recomputed)} of the ${formatCount(drawn)} drawn mutations are`;
  return `${scope} ${recomputedReason}`;
}

/** Why a mutation has no box: it has no energy row, its energy row belongs to another mutation, or its row has no quartiles and no samples to compute them from. */
interface UndrawnCounts {
  noEnergy: number;
  mismatched: number;
  noQuartiles: number;
}

function countUndrawn(rows: readonly BranchMutationRow[]): UndrawnCounts {
  const counts: UndrawnCounts = { noEnergy: 0, mismatched: 0, noQuartiles: 0 };
  for (const row of rows) {
    if (row.box !== null) continue;
    if (row.energy !== null) counts.noQuartiles += 1;
    else if (row.joinMismatch !== null) counts.mismatched += 1;
    else counts.noEnergy += 1;
  }
  return counts;
}

function undrawnSentence(
  count: number,
  one: string,
  many: string,
): string | null {
  if (count === 0) return null;
  return count === 1
    ? `1 mutation ${one} and is not drawn.`
    : `${formatCount(count)} mutations ${many} and are not drawn.`;
}

/** One sentence per reason that applies, so a mutation is never blamed on missing energy data when its energy row is there. */
function undrawnNote(counts: UndrawnCounts): string {
  return [
    undrawnSentence(counts.noEnergy, "has no energy data", "have no energy data"),
    undrawnSentence(
      counts.mismatched,
      "has an energy row that did not match",
      "have energy rows that did not match",
    ),
    undrawnSentence(
      counts.noQuartiles,
      "has no quartiles to draw",
      "have no quartiles to draw",
    ),
  ]
    .filter((sentence) => sentence !== null)
    .join(" ");
}

function noDistributionNote(counts: UndrawnCounts): string {
  const mutations = counts.noEnergy + counts.mismatched + counts.noQuartiles;
  if (counts.noEnergy === mutations) {
    const scope =
      mutations === 1
        ? "The only mutation has no"
        : `None of the ${formatCount(mutations)} mutations has`;
    return `${scope} energy data, so there is no distribution to draw.`;
  }
  return `${undrawnNote(counts)} There is no distribution to draw.`;
}

interface DeltaBoxPlotSectionProps {
  /** A branch with rows (`status` is `ready`). */
  result: BranchResult;
  selectedRank: number | null;
  /** Picks a rank; the branch card turns a repeat pick into a clear. */
  onSelect: (rank: number) => void;
}

/**
 * The ΔREU box plot with what a reader needs to take it in: a heading that is
 * also the button that collapses it (open to start with), a line saying what
 * is plotted and which way the sign goes (kept visible when collapsed), a note
 * when the quartiles had to be recomputed, a count of the mutations with
 * nothing to draw (and why), and a caption naming the whiskers. The text lives here, not
 * in the lazy chart, so the page does not jump when the chart's chunk arrives.
 */
export function DeltaBoxPlotSection({
  result,
  selectedRank,
  onSelect,
}: DeltaBoxPlotSectionProps) {
  const boxed = boxedRows(result.rows);
  const drawn = boxed.length;
  const undrawn = countUndrawn(result.rows);
  const recomputed = boxed.filter((row) => row.boxSource === "recomputed").length;
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <Collapsible
      defaultOpen
      className="grid gap-2"
      onOpenChange={(open) => {
        // A hidden panel cannot hold focus. A click on the button moves focus
        // there in most browsers, but not in Safari, where it would stay on a
        // box inside the panel and drop to the page when the panel hides.
        if (!open) triggerRef.current?.focus();
      }}
    >
      <div className="grid gap-1">
        <h4 className="text-sm font-medium">
          <CollapsibleTrigger
            ref={triggerRef}
            className="group flex items-center gap-1 rounded-sm text-left hover:text-muted-foreground"
          >
            <ChevronRight
              className="size-4 shrink-0 transition-transform group-data-panel-open:rotate-90"
              aria-hidden="true"
            />
            ΔREU distribution by mutation
          </CollapsibleTrigger>
        </h4>
        <p className="text-xs text-muted-foreground">
          {subtitleOf(medianSampleCount(result.rows))}
        </p>
      </div>
      <CollapsibleContent>
        <div className="grid gap-2 pt-2">
          {drawn === 0 ? (
            <p className="text-sm text-muted-foreground">
              {noDistributionNote(undrawn)}
            </p>
          ) : (
            <>
              {recomputed > 0 && (
                <Alert variant="warning" size="sm" role="note">
                  <TriangleAlert aria-hidden="true" />
                  <AlertDescription>
                    {recomputedNoteOf(recomputed, drawn)}
                  </AlertDescription>
                </Alert>
              )}
              {result.rows.length > drawn && (
                <p className="text-xs text-muted-foreground">
                  {undrawnNote(undrawn)}
                </p>
              )}
              <LazyDeltaBoxPlot
                branch={result.branch}
                rows={result.rows}
                selectedRank={selectedRank}
                onSelect={onSelect}
              />
              <p className="text-xs text-muted-foreground">{legendCaption}</p>
            </>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
