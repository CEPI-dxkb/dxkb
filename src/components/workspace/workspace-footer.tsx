"use client";

import {
  GridFooter,
  GridFooterSummary,
  GridSelectionCount,
} from "@/components/shared/grid/grid-footer";
import { GridUpdatedButton } from "@/components/shared/grid/grid-updated-button";
import { Button } from "@/components/ui/button";
import { formatInteger } from "@/lib/number-format";

const itemNoun = { one: "item", many: "items" };

interface WorkspaceFooterProps {
  status: "loading" | "error" | "ready";
  /** Items the table shows, after the search and the Type filter. */
  shown: number;
  /** Items the folder holds that the table can show: hidden files only while they are on. */
  total: number;
  /** A search or the Type filter is set: the count reads "N of M items". */
  filtered: boolean;
  selectedCount: number;
  onClearSelection: () => void;
  /** `dataUpdatedAt` of the listing; 0 or unset before the first read. */
  updatedAt: number | undefined;
  refreshing: boolean;
  onRefresh: () => void;
}

/** The count: "12 items", or "3 of 12 items" while a search or the Type filter hides some. */
function itemCountText(shown: number, total: number, filtered: boolean) {
  const noun = total === 1 ? itemNoun.one : itemNoun.many;
  return filtered
    ? `${formatInteger(shown)} of ${formatInteger(total)} ${noun}`
    : `${formatInteger(total)} ${noun}`;
}

/**
 * The Workspace table card's footer on the shared `GridFooter`: the item count, the selection
 * with Clear selection, and the Updated button, which refreshes the folder. The folder is never
 * paged, so there is no pager.
 */
export function WorkspaceFooter({
  status,
  shown,
  total,
  filtered,
  selectedCount,
  onClearSelection,
  updatedAt,
  refreshing,
  onRefresh,
}: WorkspaceFooterProps) {
  return (
    <GridFooter
      summary={
        status === "ready" ? (
          <span className="tabular-nums">
            {itemCountText(shown, total, filtered)}
          </span>
        ) : (
          <GridFooterSummary
            state={status}
            from={0}
            to={0}
            total={0}
            noun={itemNoun}
          />
        )
      }
      selection={
        selectedCount > 0 ? (
          <GridSelectionCount count={selectedCount}>
            <Button variant="grid-link" size="text" onClick={onClearSelection}>
              Clear selection
            </Button>
          </GridSelectionCount>
        ) : undefined
      }
      end={
        <GridUpdatedButton
          updatedAt={updatedAt || undefined}
          refreshing={refreshing}
          disabled={refreshing}
          onRefresh={onRefresh}
        />
      }
    />
  );
}
