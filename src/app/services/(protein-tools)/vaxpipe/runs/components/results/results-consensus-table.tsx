import { Badge } from "@/components/ui/badge";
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
import { formatCount } from "@/lib/vaxpipe/results/format";
import {
  branchLabels,
  type ConsensusRow,
} from "@/lib/vaxpipe/results/types";

import { DeltaReuValue } from "./delta-reu-value";

/** How many consensus rows the table shows. */
const shownRowCount = 20;

const columns = [
  "Substitution",
  "Position (sequence index)",
  "Branches",
  "Total count",
  "Best median ΔREU",
] as const;

const footnotes = [
  "Each branch contributes only its top-ranked mutations, so a substitution seen in one branch may simply rank below another branch's cut-off.",
  "ΔREU = design minus relaxed wild-type total score; negative means more stable. REU is not ΔΔG and is not comparable across structures.",
] as const;

function bannerText(
  substitutionCount: number,
  branchCount: number,
  sample: string | null,
): string {
  const substitutions = `${formatCount(substitutionCount)} distinct ${substitutionCount === 1 ? "substitution" : "substitutions"}`;
  const branches = `${formatCount(branchCount)} design ${branchCount === 1 ? "branch" : "branches"}`;
  const forSample = sample === null || sample === "" ? "" : ` for sample ${sample}`;
  return `${substitutions} proposed across ${branches}${forSample}`;
}

function ConsensusTableRow({ row }: { row: ConsensusRow }) {
  return (
    <TableRow variant="static-striped">
      <TableCell>
        <span className="font-medium">{row.label}</span>{" "}
        <span className="text-muted-foreground">
          {row.wildType} → {row.mutation}
        </span>
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{row.position}</span>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          {row.branches.map((item) => (
            <Badge
              key={item.branch}
              variant="secondary"
              title={`${branchLabels[item.branch]}: rank ${String(item.rank)}, count ${formatCount(item.count)}`}
            >
              <span>{`${item.branch} #${String(item.rank)}`}</span>
              <span className="sr-only">
                {` (${branchLabels[item.branch]}: rank ${String(item.rank)}, count ${formatCount(item.count)})`}
              </span>
            </Badge>
          ))}
        </div>
      </TableCell>
      <TableCell>
        <span className="tabular-nums">{formatCount(row.totalCount)}</span>
      </TableCell>
      <TableCell>
        <DeltaReuValue value={row.bestMedianDelta} />
      </TableCell>
    </TableRow>
  );
}

interface ResultsConsensusTableProps {
  /** Already in display order: `buildConsensus` sorts them. */
  rows: ConsensusRow[];
  /** The design branches whose results fed the rows. */
  branchCount: number;
  sample: string | null;
}

/**
 * How many design methods independently proposed the same substitution: the
 * run's headline. A plain table (not `DataTable`): it is 20 fixed rows read
 * top to bottom.
 */
export function ResultsConsensusTable({
  rows,
  branchCount,
  sample,
}: ResultsConsensusTableProps) {
  const shown = rows.slice(0, shownRowCount);
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h3>Consensus substitutions</h3>
        </CardTitle>
        <CardDescription>
          {bannerText(rows.length, branchCount, sample)}
        </CardDescription>
      </CardHeader>
      {rows.length > 0 && (
        <CardContent className="grid gap-3">
          <Table aria-label="Consensus substitutions">
            {rows.length > shown.length && (
              <TableCaption variant="sticky-start">
                {`Showing the top ${String(shown.length)} of ${formatCount(rows.length)}`}
              </TableCaption>
            )}
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column}>{column}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <ConsensusTableRow key={row.key} row={row} />
              ))}
            </TableBody>
          </Table>
          <div className="grid gap-1 text-xs text-muted-foreground">
            {footnotes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
