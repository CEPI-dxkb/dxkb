"use client";

import { useState, type ReactNode } from "react";
import type { RowSelectionState, SortingState } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRow,
} from "@/components/shared/data-table";
import { estimateHeaderWidth } from "@/components/shared/data-table-utils";
import { useGridDensity } from "@/components/shared/grid/use-grid-density";
import type { CollectionColumnOption } from "@/components/views/collection-filters/types";
import { useTableLayout } from "@/hooks/use-table-layout";
import type { BlastHitDetail } from "@/lib/blast/hit-details";
import { formatEvalue } from "@/lib/blast/parse-blast-output";
import type { BlastHit } from "@/lib/blast/types";
import {
  applyBooleanOverrides,
  applyColumnOrder,
  diffBooleanOverrides,
  sameOrder,
} from "@/lib/table-layout";
import { noop } from "@/lib/utils";
import { featureHref, genomeHref } from "@/lib/views/hrefs";

/** The hit table's `useTableLayout` key: the Columns control and the table read and write the same saved layout. */
export const hitTableLayoutKey = "blast-hits";

/** DataTable's checkbox column, which leads every column order it reports. */
const selectColumnId = "__select__";

/**
 * One table row: a hit's fields under the column ids, plus what the cells need
 * to draw. It extends `Record<string, unknown>` because that is what a
 * `DataTable` row is.
 */
export interface BlastTableRow extends Record<string, unknown> {
  key: string;
  queryId: string;
  subjectId: string;
  isFeatureId: boolean;
  /** The feature the Data API found for a `fig|` subject; the feature page link falls back to the subject id. */
  featureId: string | null;
  genomeId: string | null;
  genomeName: string | null;
  product: string | null;
  /** From the Data API lookup, like `product`. */
  gene: string | null;
  refseqLocusTag: string | null;
  /**
   * The first listed HSP's alignment length, which is the best HSP in BLAST's
   * output order; 0 for a hit with none. Identity, bit score and E value come
   * from the best-bit-score HSP (`bestHsp` in the parser), both covers from the
   * union of every HSP's range, and the alignment dialog shows every HSP.
   */
  alignLength: number;
  /** Residues of the subject: amino acids for a protein database, nucleotides for a nucleotide one. */
  subjectLength: number;
  identityPercent: number;
  queryCoverPercent: number;
  subjectCoverPercent: number;
  bitScore: number;
  evalue: number;
  /** A `fig|` subject whose lookup has not answered yet, so a missing name is still to come, not absent. */
  isPending: boolean;
}

/**
 * Each query's hits together (queries by name), best bit score first within a query: BLAST's own ranking of a
 * query's hits. Identity alone put a short perfect match above a longer, better alignment and mixed the queries.
 */
export const defaultBlastSorting: SortingState = [
  { id: "queryId", desc: false },
  { id: "bitScore", desc: true },
];

/**
 * Columns that sort largest first on their first press (the best hits on top;
 * a longer alignment or subject is the larger match). Any other column starts
 * A to Z or smallest first: a smaller E value is a better hit. Without this the
 * table picks a direction from the type of its first row's value, which flips
 * with the data (an unknown product is not text).
 */
const largestFirstColumns = new Set([
  "identityPercent",
  "queryCoverPercent",
  "subjectCoverPercent",
  "alignLength",
  "subjectLength",
  "bitScore",
]);

/**
 * Set up front: the table measures its columns once, from the first rows, and
 * the product and genome name are not there yet.
 */
const defaultColumnWidths: Record<string, number> = {
  queryId: 170,
  subjectId: 190,
  genomeName: 240,
  product: 320,
  gene: 90,
  refseqLocusTag: 120,
  identityPercent: 100,
  queryCoverPercent: 110,
  subjectCoverPercent: 110,
  alignLength: 110,
  subjectLength: 110,
  bitScore: 90,
  evalue: 100,
  alignment: 110,
};

function toTableRow(
  hit: BlastHit,
  detail: BlastHitDetail | undefined,
  detailsLoading: boolean,
): BlastTableRow {
  return {
    key: hit.key,
    queryId: hit.queryId,
    subjectId: hit.subjectId,
    isFeatureId: hit.isFeatureId,
    featureId: detail?.featureId ?? null,
    genomeId: hit.genomeId,
    genomeName: hit.genomeName,
    product: hit.product,
    gene: detail?.gene ?? null,
    refseqLocusTag: detail?.refseqLocusTag ?? null,
    alignLength: hit.hsps.length > 0 ? hit.hsps[0].alignLength : 0,
    subjectLength: hit.subjectLength,
    identityPercent: hit.identityPercent,
    queryCoverPercent: hit.queryCoverPercent,
    subjectCoverPercent: hit.subjectCoverPercent,
    bitScore: hit.bitScore,
    evalue: hit.evalue,
    isPending: detailsLoading && hit.isFeatureId && detail === undefined,
  };
}

const sortValues: Record<string, (row: BlastTableRow) => string | number | null> =
  {
    queryId: (row) => row.queryId,
    subjectId: (row) => row.subjectId,
    genomeName: (row) => row.genomeName,
    product: (row) => row.product,
    gene: (row) => row.gene,
    refseqLocusTag: (row) => row.refseqLocusTag,
    identityPercent: (row) => row.identityPercent,
    queryCoverPercent: (row) => row.queryCoverPercent,
    subjectCoverPercent: (row) => row.subjectCoverPercent,
    alignLength: (row) => row.alignLength,
    subjectLength: (row) => row.subjectLength,
    bitScore: (row) => row.bitScore,
    evalue: (row) => row.evalue,
  };

/** Built once: a sort compares text n log n times, and `localeCompare` with options builds a collator for each call. */
const textCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function compareValues(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return textCollator.compare(String(a), String(b));
}

/**
 * The table sorts nothing itself (its sorting is the owner's), so the rows are
 * ordered here. A value still unknown sorts last in either direction, and rows
 * that compare equal keep their BLAST order.
 */
function sortRows(
  rows: BlastTableRow[],
  sorting: SortingState,
): BlastTableRow[] {
  const keys = sorting.filter((sort) => sort.id in sortValues);
  if (keys.length === 0) return rows;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      for (const { id, desc } of keys) {
        const read = sortValues[id];
        const a = read(left.row);
        const b = read(right.row);
        if (a === null || b === null) {
          if (a === b) continue;
          return a === null ? 1 : -1;
        }
        const order = compareValues(a, b);
        if (order !== 0) return desc ? -order : order;
      }
      return left.index - right.index;
    })
    .map((entry) => entry.row);
}

/**
 * The hits as table rows, in table order: the order the table shows them in,
 * which is also the order the rail's actions and the detail panel use.
 */
export function blastTableRows(
  hits: BlastHit[],
  details: Map<string, BlastHitDetail>,
  detailsLoading: boolean,
  sorting: SortingState,
): BlastTableRow[] {
  return sortRows(
    hits.map((hit) =>
      toTableRow(hit, details.get(hit.subjectId), detailsLoading),
    ),
    sorting,
  );
}

/**
 * A press on a column other than the sorted one starts that column in its own
 * direction. Pressing the sorted column again reverses it, and a shift-press
 * (several sort keys) is left as the table made it.
 */
function startInNaturalDirection(
  previous: SortingState,
  next: SortingState,
): SortingState {
  const [pressed] = next;
  if (next.length !== 1 || pressed.id === previous[0]?.id) return next;
  return [{ id: pressed.id, desc: largestFirstColumns.has(pressed.id) }];
}

/** A name still to come: a bar in place of text, and the same fact for a screen reader. */
function PendingText({ label }: { label: string }) {
  return (
    <>
      <Skeleton aria-hidden="true" className="h-3 w-20" />
      <span className="sr-only">{label}</span>
    </>
  );
}

/** A dash for a name that is not known; `label` is what a screen reader says in its place (it names the link the dash sits in). */
function UnknownText({ label }: { label?: string }) {
  if (label === undefined) return <>—</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
    </>
  );
}

function genomeCell(row: BlastTableRow): ReactNode {
  if (row.genomeName !== null) return row.genomeName;
  if (row.isPending) {
    return (
      <PendingText
        label={
          row.genomeId === null
            ? "Loading genome name"
            : `Genome ${row.genomeId}, name loading`
        }
      />
    );
  }
  return (
    <UnknownText
      label={row.genomeId === null ? undefined : `Genome ${row.genomeId}`}
    />
  );
}

function productCell(row: BlastTableRow): ReactNode {
  if (row.product !== null) {
    return (
      <span className="truncate" title={row.product}>
        {row.product}
      </span>
    );
  }
  return row.isPending ? (
    <PendingText label="Loading product" />
  ) : (
    <UnknownText />
  );
}

/**
 * A value only the Data API lookup gives (the gene, the RefSeq locus tag): the
 * text, a bar while the lookup runs, a dash once it is over without one.
 */
function lookedUpCell(
  value: string | null,
  row: BlastTableRow,
  pendingLabel: string,
): ReactNode {
  if (value !== null) return value;
  return row.isPending ? (
    <PendingText label={pendingLabel} />
  ) : (
    <UnknownText />
  );
}

/**
 * The cells are built once, when the table mounts, so nothing here may read
 * state: a row carries all it needs, and `openAlignment` is a state setter.
 *
 * Column ids stay camelCase, never a Data API field name: `blastActionRows`
 * reads a request for only `feature_id` / `genome_id` as an id request, so a
 * COPY of a column named like one would get feature ids instead of hit rows.
 */
function createHitColumns(
  openAlignment: (rowKey: string) => void,
): DataTableColumn[] {
  const asRow = (row: DataTableRow) => row as BlastTableRow;
  return [
    { id: "queryId", label: "Query ID" },
    {
      id: "subjectId",
      label: "Subject ID",
      // The feature page resolves a `fig|` BRC id as well as a feature_id.
      href: (row) => {
        const { isFeatureId, featureId, subjectId } = asRow(row);
        return isFeatureId ? featureHref(featureId ?? subjectId) : undefined;
      },
    },
    {
      id: "genomeName",
      label: "Genome",
      href: (row) => {
        const { genomeId } = asRow(row);
        return genomeId === null ? undefined : genomeHref(genomeId);
      },
      displayValue: (row) => genomeCell(asRow(row)),
    },
    {
      id: "product",
      label: "Product",
      displayValue: (row) => productCell(asRow(row)),
    },
    {
      id: "gene",
      label: "Gene",
      displayValue: (row) =>
        lookedUpCell(asRow(row).gene, asRow(row), "Loading gene"),
    },
    {
      id: "refseqLocusTag",
      label: "RefSeq locus tag",
      displayValue: (row) =>
        lookedUpCell(
          asRow(row).refseqLocusTag,
          asRow(row),
          "Loading RefSeq locus tag",
        ),
    },
    { id: "identityPercent", label: "Identity (%)" },
    { id: "queryCoverPercent", label: "Query cover (%)" },
    { id: "subjectCoverPercent", label: "Subject cover (%)" },
    { id: "alignLength", label: "Alignment length" },
    { id: "subjectLength", label: "Subject length" },
    { id: "bitScore", label: "Bit score" },
    {
      id: "evalue",
      label: "E value",
      displayValue: (row) => formatEvalue(asRow(row).evalue),
    },
    {
      id: "alignment",
      label: "Alignment",
      sortable: false,
      displayValue: (row) => {
        const { key, queryId, subjectId } = asRow(row);
        return (
          <Button
            type="button"
            variant="link"
            size="text"
            aria-label={`Alignment for ${queryId} and ${subjectId}`}
            onClick={(event) => {
              // The row selects itself on a click; this press is only for the dialog.
              event.stopPropagation();
              openAlignment(key);
            }}
          >
            Alignment
          </Button>
        );
      },
    },
  ];
}

/**
 * The columns COPY writes: the table's columns without the Alignment button,
 * which holds no value. Only their ids and labels are read.
 */
export const blastCopyColumns: DataTableColumn[] = createHitColumns(noop).filter(
  (column) => column.id !== "alignment",
);

/** Every column, labels only: the Columns menu's list and the Download tile's "Visible columns". */
const columnLabels = createHitColumns(noop).map((column) => ({
  id: column.id,
  label: column.label,
}));

/**
 * `defaultColumnWidths`, each floored at its header's one-line width: fixed
 * saved widths bypass the table's own header estimate, so a short default would
 * truncate a long label.
 */
export const blastDefaultColumnWidths: Record<string, number> =
  Object.fromEntries(
    columnLabels.map((column) => [
      column.id,
      Math.max(
        defaultColumnWidths[column.id] ?? 0,
        estimateHeaderWidth(column.label),
      ),
    ]),
  );

const defaultColumnOrder = columnLabels.map((column) => column.id);

/** Every column starts shown. */
const defaultVisibility: Record<string, boolean> = Object.fromEntries(
  defaultColumnOrder.map((id) => [id, true]),
);

function columnLabelOf(id: string): string {
  return columnLabels.find((column) => column.id === id)?.label ?? id;
}

/**
 * The hit table's saved layout (`useTableLayout("blast-hits")`: localStorage, only the differences from the defaults)
 * and the toolbar's Columns controls over it, as `ResourceCollection` builds them for a collection's
 * `ResourceFilterBar`. The workspace calls it once and hands the result to both the toolbar and the table, so a
 * column hidden, moved or resized in either shows in the other.
 */
export function useHitTableLayout() {
  const [layout, updateLayout] = useTableLayout(hitTableLayoutKey);
  const visibility = applyBooleanOverrides(defaultVisibility, layout.visibility);
  const order = applyColumnOrder(defaultColumnOrder, layout.order);
  const columns: CollectionColumnOption[] = order.map((id) => ({
    id,
    label: columnLabelOf(id),
    visible: visibility[id] ?? false,
    defaultVisible: true,
    defaultIndex: defaultColumnOrder.indexOf(id),
  }));
  return {
    layout,
    updateLayout,
    visibility,
    order,
    /** The shown columns, in table order: the Download tile's "Visible columns". */
    visibleColumnIds: order.filter((id) => visibility[id]),
    columns,
    setColumns: (change: {
      visibility?: Record<string, boolean>;
      order?: string[];
    }) => {
      updateLayout({
        ...(change.visibility && {
          visibility: diffBooleanOverrides(defaultVisibility, {
            ...visibility,
            ...change.visibility,
          }),
        }),
        ...(change.order && {
          order: sameOrder(change.order, defaultColumnOrder)
            ? undefined
            : change.order,
        }),
      });
    },
    resetColumns: () => {
      updateLayout({ visibility: undefined, order: undefined });
    },
  };
}

type HitTableLayout = ReturnType<typeof useHitTableLayout>;

interface BlastHitsTableProps {
  /** The hits as rows, already sorted (`blastTableRows` with `sorting`). */
  rows: BlastTableRow[];
  sorting: SortingState;
  onSortingChange: (next: SortingState) => void;
  /** Keyed by `BlastTableRow.key`. */
  rowSelection: RowSelectionState;
  onRowSelectionChange: (next: RowSelectionState) => void;
  /**
   * Opens the alignment dialog of the hit with this key. Read once, when the
   * table mounts (its cells are built then), so pass a stable function such as
   * a state setter.
   */
  onOpenAlignment: (key: string) => void;
  /** The saved column layout (`useHitTableLayout`), shared with the toolbar's Columns control. */
  tableLayout: HitTableLayout;
  /** The keyword or a filter is set, so an empty table means nothing matched. */
  narrowed: boolean;
}

/**
 * The BLAST hits as a sortable, selectable table with a button per row that
 * opens the hit's alignments. Sorting and selection are the owner's state, so
 * the rail and the detail panel see the same rows in the same order. Every hit
 * is one page (the table virtualizes its rows, so a few thousand cost no more
 * than a few dozen), which is why the header checkbox selects every hit. The
 * columns' visibility, order and widths are the saved layout (`tableLayout`),
 * which the toolbar's Columns control also drives; a column drag or resize in
 * the table is written back there. The table fills its parent, which must be a
 * flex column with a bounded height and width; it scrolls inside its own
 * region, both ways.
 */
export function BlastHitsTable({
  rows,
  sorting,
  onSortingChange,
  rowSelection,
  onRowSelectionChange,
  onOpenAlignment,
  tableLayout,
  narrowed,
}: BlastHitsTableProps) {
  // The table builds its cells from the first column array it gets: a new array would remount every cell.
  const [columns] = useState(() => createHitColumns(onOpenAlignment));
  const { layout, updateLayout, visibility, order } = tableLayout;
  const [density] = useGridDensity();

  return (
    <DataTable
      id="blast-hits"
      density={density}
      resource="blast-hits"
      idField="key"
      data={rows}
      columns={columns}
      totalItems={rows.length}
      pageIndex={0}
      pageSize={Math.max(rows.length, 1)}
      sorting={sorting}
      onSortingChange={(next) => {
        onSortingChange(startInNaturalDirection(sorting, next));
      }}
      rowSelection={rowSelection}
      onRowSelectionChange={onRowSelectionChange}
      columnVisibility={visibility}
      onColumnVisibilityChange={(next) => {
        updateLayout({
          visibility: diffBooleanOverrides(defaultVisibility, next),
        });
      }}
      columnOrder={[selectColumnId, ...order]}
      onColumnOrderChange={(next) => {
        const ids = next.filter((id) => id !== selectColumnId);
        updateLayout({
          order: sameOrder(ids, defaultColumnOrder) ? undefined : ids,
        });
      }}
      savedColumnWidths={{ ...blastDefaultColumnWidths, ...layout.widths }}
      onColumnWidthsCommit={(widths) => {
        updateLayout((current) => ({
          widths: { ...current.widths, ...widths },
        }));
      }}
      crossPageSelection={false}
      showExportControls={false}
      // The toolbar's Columns control is the table's column menu, as on a collection.
      hideColumnControls
      emptyMessage={
        narrowed ? "No hits match the keyword and filters." : undefined
      }
      scrollRegionLabel="BLAST hits"
      // The workspace's `GridCard` draws the frame.
      bare
    />
  );
}
