"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import { rowMedianDelta } from "@/lib/vaxpipe/results/box-plot";
import {
  formatCount,
  formatDeltaReu,
  minusSign,
} from "@/lib/vaxpipe/results/format";
import {
  branchLabels,
  type BranchMutationRow,
  type VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";

import { DeltaBoxPlotSection } from "./delta-box-plot-section";
import { DeltaReuValue } from "./delta-reu-value";
import { LazyFrequencyBarChart } from "./lazy-results-charts";
import type { ResultsSelection } from "./results-selection";

/** How many of a branch's rows the table shows. */
const shownRowCount = 12;

/**
 * How many of a branch's rows the frequency chart draws: the frequency file
 * lists every substitution seen, far more than the scored top-N, and a plot of
 * a hundred bars has overlapping labels and a tab stop for each.
 */
const chartRowCount = 30;

/** The columns a row without energy data spans: median, lowest delta, SD and n. */
const energyColumnCount = 4;

const noEnergyRowText =
  "No energy row for this mutation (outside the scored top-N)";

const lowestDeltaHeader = `Min design ${minusSign} min control`;

const positionDefinition =
  "The index into the chain's sequence, not a PDB residue number.";

const lowestDeltaDefinition =
  "The lowest design total score minus the lowest relaxed wild-type (control) total score, over all the models. Not the smallest per-model ΔREU.";

const footnotes = [
  `${lowestDeltaHeader} is the lowest design total score minus the lowest relaxed wild-type total score across the models, in REU: it is not the smallest per-model ΔREU.`,
  "Median ΔREU and SD are over the n design models scored for the substitution. Position is the index into the chain's sequence, not a PDB residue number.",
] as const;

interface BranchPanelProps {
  result: BranchResult;
  selectedRank: number | null;
  /** Picks the row, or clears the pick when it is already the picked one. */
  onToggle: (rank: number) => void;
}

function EnergyCells({ row }: { row: BranchMutationRow }) {
  const { energy } = row;
  if (energy === null) {
    return (
      <TableCell colSpan={energyColumnCount}>
        <span className="block max-w-prose whitespace-normal text-muted-foreground">
          {row.joinMismatch ?? noEnergyRowText}
        </span>
      </TableCell>
    );
  }
  return (
    <>
      <TableCell>
        <DeltaReuValue value={rowMedianDelta(row)} />
      </TableCell>
      <TableCell>
        <DeltaReuValue value={energy.lowestDelta} />
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{formatDeltaReu(energy.deltaSd)}</span>
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{formatCount(energy.n)}</span>
      </TableCell>
    </>
  );
}

function MutationRow({
  row,
  selected,
  onToggle,
}: {
  row: BranchMutationRow;
  selected: boolean;
  onToggle: (rank: number) => void;
}) {
  return (
    <TableRow selectionIndicator data-state={selected ? "selected" : undefined}>
      <TableCell>
        <span className="tabular-nums">{row.rank}</span>
      </TableCell>
      <TableCell>
        <Button
          variant="link"
          size="xs"
          aria-pressed={selected}
          onClick={() => {
            onToggle(row.rank);
          }}
        >
          {row.label}
        </Button>
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{row.position}</span>
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{formatCount(row.count)}</span>
      </TableCell>
      <EnergyCells row={row} />
    </TableRow>
  );
}

function BranchTable({ result, selectedRank, onToggle }: BranchPanelProps) {
  const shown = result.rows.slice(0, shownRowCount);
  return (
    <Table aria-label={`Top mutations, ${branchLabels[result.branch]}`}>
      {result.rows.length > shown.length && (
        <TableCaption variant="sticky-start">
          {`Showing the top ${String(shown.length)} of ${formatCount(result.rows.length)}`}
        </TableCaption>
      )}
      <TableHeader>
        <TableRow>
          <TableHead>Rank</TableHead>
          <TableHead>Substitution</TableHead>
          <TableHead title={positionDefinition}>
            Position (sequence index)
          </TableHead>
          <TableHead>Count</TableHead>
          <TableHead>Median ΔREU</TableHead>
          <TableHead title={lowestDeltaDefinition}>
            {lowestDeltaHeader}
          </TableHead>
          <TableHead>SD</TableHead>
          <TableHead>n</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {shown.map((row) => (
          <MutationRow
            key={row.rank}
            row={row}
            selected={row.rank === selectedRank}
            onToggle={onToggle}
          />
        ))}
      </TableBody>
    </Table>
  );
}

function BranchPanel(props: BranchPanelProps) {
  const { result } = props;
  if (result.rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {`${branchLabels[result.branch]} reported no mutations.`}
      </p>
    );
  }
  return (
    <div className="grid gap-flow">
      <div className="grid gap-3">
        <BranchTable {...props} />
        <div className="grid gap-1 text-xs text-muted-foreground">
          {footnotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      </div>
      <LazyFrequencyBarChart
        branch={result.branch}
        rows={result.rows.slice(0, chartRowCount)}
        selectedRank={props.selectedRank}
        onSelect={props.onToggle}
      />
      {result.rows.length > chartRowCount && (
        <p className="text-xs text-muted-foreground">
          {`The chart shows the top ${String(chartRowCount)} of ${formatCount(result.rows.length)} substitutions.`}
        </p>
      )}
      <DeltaBoxPlotSection
        result={result}
        selectedRank={props.selectedRank}
        onSelect={props.onToggle}
      />
    </div>
  );
}

interface ResultsBranchCardProps {
  /** Every design branch; only the ones with rows (`ready`) get a tab. */
  branches: BranchResult[];
  selected: ResultsSelection | null;
  /** Picks a mutation, or `null` to clear the pick. */
  onSelect: (selection: ResultsSelection | null) => void;
  /**
   * Drawn after the card for the branch whose tab is shown (the structure
   * panel), so what follows the tab keeps no tab state of its own.
   */
  renderActiveBranch?: (active: BranchResult) => ReactNode;
}

/**
 * One tab per design branch that has rows, in the order given: its top
 * mutations as a table (the frequency chart's text alternative), the frequency
 * of all of them as a bar chart and the spread of their ΔREU as a box plot.
 * Table and charts pick the same mutation; the pick is cleared when the shown
 * branch changes, by a tab or by a fallback, since a pick belongs to one branch.
 * A branch with nothing to show is the shell's own alert, not a tab here.
 */
export function ResultsBranchCard({
  branches,
  selected,
  onSelect,
  renderActiveBranch,
}: ResultsBranchCardProps) {
  // The viewer's tab, `null` until a branch has rows. The branch shown is this
  // one while it has rows, else the first that does.
  const [tab, setTab] = useState<VaxpipeBranch | null>(null);
  const ready = branches.filter((item) => item.status === "ready");
  const active = ready.find((item) => item.branch === tab) ?? ready.at(0);
  const activeBranch = active?.branch ?? null;

  // A pick belongs to the branch shown. A tab click clears it (below); this is
  // the other way the shown branch changes, a fallback after the chosen one
  // lost its rows, so the pick cannot come back when that branch recovers.
  useEffect(() => {
    if (selected !== null && selected.branch !== activeBranch) onSelect(null);
  }, [selected, activeBranch, onSelect]);

  if (active === undefined) return null;
  // Whatever is shown becomes the tab, so a branch that recovers later (a
  // Retry) adds its tab without moving the viewer off the one they are on.
  if (tab !== active.branch) setTab(active.branch);

  return (
    <>
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h3>Mutations by design branch</h3>
          </CardTitle>
          <CardDescription>
            Pick a substitution in the table or a chart to see its details under
            Run facts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            value={active.branch}
            onValueChange={(value) => {
              const next = ready.find((item) => item.branch === value);
              if (next === undefined) return;
              setTab(next.branch);
              onSelect(null);
            }}
          >
            <TabsList variant="line">
              {ready.map((item) => (
                <TabsTrigger key={item.branch} value={item.branch}>
                  {branchLabels[item.branch]}
                </TabsTrigger>
              ))}
            </TabsList>
            {ready.map((item) => (
              <TabsContent key={item.branch} value={item.branch}>
                <BranchPanel
                  result={item}
                  selectedRank={
                    selected?.branch === item.branch ? selected.rank : null
                  }
                  onToggle={(rank) => {
                    onSelect(
                      selected?.branch === item.branch && selected.rank === rank
                        ? null
                        : { branch: item.branch, rank },
                    );
                  }}
                />
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
      {renderActiveBranch?.(active)}
    </>
  );
}
