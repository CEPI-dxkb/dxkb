import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export type GridSortDirection = "asc" | "desc" | false

interface GridSortButtonProps {
  label: string
  direction: GridSortDirection
  /** Gets the click, so a caller can read its modifier keys (Shift adds a sort). */
  onToggle: (event: React.MouseEvent<HTMLButtonElement>) => void
  /** `end` puts the icon before the label, for numeric columns. */
  align?: "start" | "end"
  /**
   * The file list's quiet header (`FileTable look="files"`): a muted label, and the sorted column
   * marked by weight and a foreground arrow rather than the info fill.
   */
  quiet?: boolean
}

/** The sort pill in a grid header: the column label, filled while sorted. */
export function GridSortButton({
  label,
  direction,
  onToggle,
  align = "start",
  quiet = false,
}: GridSortButtonProps) {
  const SortIcon =
    direction === "asc"
      ? ArrowUp
      : direction === "desc"
        ? ArrowDown
        : ChevronsUpDown
  return (
    <Button
      type="button"
      variant={quiet ? "grid-sort-quiet" : "grid-sort"}
      size="grid-sort"
      aria-label={`Sort by ${label}`}
      data-sorted={direction === false ? undefined : ""}
      onClick={onToggle}
      className={cn("min-w-0", align === "end" && "flex-row-reverse")}
    >
      <span className="truncate">{label}</span>
      <SortIcon
        aria-hidden
        className={
          direction === false
            ? "text-muted-foreground opacity-0 group-focus-within/th:opacity-100 group-hover/th:opacity-100"
            : quiet
              ? "text-foreground"
              : "text-info"
        }
      />
    </Button>
  )
}
