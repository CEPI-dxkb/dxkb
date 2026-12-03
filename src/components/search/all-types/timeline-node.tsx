import { searchTypeIcon } from "@/components/search/all-types/search-type-icon";
import { formatCount, type TypeResults } from "@/lib/search/all-types-search";
import { cn } from "@/lib/utils";

export type NodeState = "passed" | "current" | "upcoming" | "empty";

/**
 * A node's radius over the distance between two node centres in the column
 * (`size-7` circles in `h-12` rows, in both widths), so the page can run the
 * fill through the visible gaps only.
 */
export const columnNodeRatio = 14 / 48;
/** The phone bar's nodes are `size-6` (12px radius), spread across its width. */
export const barNodeRadius = 12;

export function nodeState(
  type: TypeResults,
  index: number,
  activeIndex: number,
): NodeState {
  if (type.count === 0) return "empty";
  if (index === activeIndex) return "current";
  return index < activeIndex ? "passed" : "upcoming";
}

export function matchesText(count: number): string {
  if (count === 0) return "No matches";
  return `${formatCount(count)} ${count === 1 ? "match" : "matches"}`;
}

/** A node's accessible name: "Genomes, 12 matches". */
export function matchesLabel(type: TypeResults): string {
  return `${type.label}, ${matchesText(type.count).toLowerCase()}`;
}

/**
 * A data type's node: its icon in a circle on the track. Current is filled
 * `primary`, passed keeps a `primary` outline and icon, upcoming stays muted,
 * and a type with no matches is a dimmed grey disc. The circle's own
 * card-coloured background hides the track behind it, so the line only shows
 * in the gaps between circles. In the collapsed column the focus ring hugs
 * the circle instead of the row, which is wider than the column's gutter.
 */
export function TimelineNode({
  type,
  state,
  size = "default",
}: {
  type: TypeResults;
  state: NodeState;
  size?: "default" | "bar";
}) {
  return (
    <span
      aria-hidden
      data-state={state}
      data-size={size}
      className={cn(
        "relative flex size-7 shrink-0 items-center justify-center rounded-full border border-muted-foreground/40 bg-card text-muted-foreground ring-ring ring-offset-2 ring-offset-background transition-colors duration-200 group-data-collapsed/timeline:group-focus-visible/node:ring-2 data-[size=bar]:size-6 data-[state=current]:border-primary data-[state=current]:bg-primary data-[state=current]:text-primary-foreground data-[state=empty]:border-transparent data-[state=empty]:bg-muted data-[state=empty]:text-muted-foreground/50 data-[state=passed]:border-primary data-[state=passed]:text-primary motion-reduce:transition-none dark:data-[state=current]:border-link dark:data-[state=current]:bg-link dark:data-[state=current]:text-background dark:data-[state=passed]:border-link dark:data-[state=passed]:text-link [&_svg]:size-3.5 data-[size=bar]:[&_svg]:size-3",
        state === "upcoming" &&
          "group-hover/node:border-primary group-hover/node:text-foreground dark:group-hover/node:border-link",
      )}
    >
      {searchTypeIcon(type.id)}
    </span>
  );
}
