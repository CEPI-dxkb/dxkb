"use client";

import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInteger } from "@/lib/number-format";
import type { NarrowingTaxon } from "@/lib/taxon-view/narrowing-taxa";
import {
  barShare,
  overLimitRow,
  percentOfLimit,
  type NarrowingGroup,
} from "@/lib/taxon-view/narrowing-display";
import { cn } from "@/lib/utils";
import { overviewTabHref, taxonomyHref } from "@/lib/views/hrefs";

export const visibleRows = 6;

const columns = {
  name: "min-w-0 flex-1 truncate",
  genomes: "w-20 shrink-0 text-right tabular-nums",
  share:
    "flex w-12 shrink-0 items-center justify-end gap-2 @lg:w-36 @lg:justify-start",
  bar: "hidden w-24 shrink-0 @lg:block",
  figure: "w-10 shrink-0 text-right tabular-nums",
  open: "flex w-4 shrink-0 justify-end",
};

const lineClass = "flex items-center gap-4 px-4";

const headerClass = cn(
  lineClass,
  "h-8 shrink-0 border-b border-border text-xs font-medium text-grid-muted-foreground",
);

const rowClass = cn(
  lineClass,
  "group/pick relative h-8 border-b border-border/70 text-xs outline-none after:absolute after:inset-y-0 after:left-0 after:w-0.5 focus-visible:bg-grid-hover focus-visible:after:bg-grid-link",
);

const railEntryClass =
  "relative flex h-10 shrink-0 items-center gap-3 rounded-md border border-transparent px-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-grid-link @3xl:h-12";

const selectedEntryClass = "bg-primary text-primary-foreground shadow-xs";

const hoverTileClass = "transition-colors duration-150 hover:bg-foreground/8";

const placeholderEntryClass = "bg-card shadow-xs ring-1 ring-foreground/10";

function SizeBar({ genomes, limit }: { genomes: number; limit: number }) {
  const over = genomes > limit;
  return (
    <span aria-hidden="true" className={columns.bar}>
      <span
        className="relative block h-1 w-full overflow-hidden rounded-full bg-foreground/10"
        style={
          { "--share": `${String(barShare(genomes, limit))}%` } as CSSProperties
        }
      >
        <span
          className={cn(
            "absolute inset-y-0 left-0 w-(--share) rounded-full",
            over ? "bg-notice" : "bg-grid-link",
          )}
        />
      </span>
    </span>
  );
}

export interface RowProps {
  taxon: NarrowingTaxon;
  limit: number;
  focusable: boolean;
  setRef: (node: HTMLElement | null) => void;
  onFocus: () => void;
}

export function TaxonRow({
  taxon,
  limit,
  tab,
  focusable,
  setRef,
  onFocus,
}: RowProps & { tab: string }) {
  const share = percentOfLimit(taxon.genomes, limit);
  return (
    <Link
      ref={setRef}
      href={overviewTabHref(taxonomyHref(taxon.taxonId), tab)}
      tabIndex={focusable ? 0 : -1}
      onFocus={onFocus}
      aria-label={`Open ${taxon.taxonName}: ${formatInteger(taxon.genomes)} genomes, ${String(share)}% of the limit`}
      title={`${formatInteger(taxon.genomes)} genomes, ${String(share)}% of the ${formatInteger(limit)} limit`}
      className={cn(rowClass, "hover:bg-grid-hover")}
    >
      <span
        className={cn(
          columns.name,
          "font-medium text-grid-link underline-offset-2 group-hover/pick:underline dark:group-hover/pick:text-foreground",
        )}
      >
        {taxon.taxonName}
      </span>
      <span className={cn(columns.genomes, "text-foreground")}>
        {formatInteger(taxon.genomes)}
      </span>
      <span className={columns.share}>
        <SizeBar genomes={taxon.genomes} limit={limit} />
        <span className={cn(columns.figure, "text-grid-muted-foreground")}>
          {share}%
        </span>
      </span>
      <span aria-hidden="true" className={columns.open}>
        <ChevronRight className="size-3.5 text-grid-muted-foreground opacity-0 transition group-hover/pick:translate-x-0.5 group-hover/pick:opacity-100 group-focus-visible/pick:translate-x-0.5 group-focus-visible/pick:opacity-100" />
      </span>
    </Link>
  );
}

export function InertRow({
  taxon,
  limit,
  focusable,
  setRef,
  onFocus,
}: RowProps) {
  const ratio = overLimitRow(taxon.genomes, limit);
  return (
    <span
      ref={setRef}
      tabIndex={focusable ? 0 : -1}
      onFocus={onFocus}
      aria-disabled="true"
      aria-label={`${taxon.taxonName}: ${formatInteger(taxon.genomes)} genomes, ${ratio} the limit, too large to open`}
      title={`${formatInteger(taxon.genomes)} genomes: still over the ${formatInteger(limit)} limit, so open a narrower group inside it`}
      className={cn(rowClass, "cursor-default")}
    >
      <span className={cn(columns.name, "text-foreground")}>
        {taxon.taxonName}
      </span>
      <span className={cn(columns.genomes, "text-grid-muted-foreground")}>
        {formatInteger(taxon.genomes)}
      </span>
      <span className={columns.share}>
        <SizeBar genomes={taxon.genomes} limit={limit} />
        <span className={cn(columns.figure, "font-semibold text-foreground")}>
          {ratio}
        </span>
      </span>
      <span aria-hidden="true" className={columns.open} />
    </span>
  );
}

export function ListHeader({ group }: { group: NarrowingGroup }) {
  const over = group.id === "tooLarge";
  return (
    <div className={headerClass}>
      <span className={columns.name}>{group.column}</span>
      <span className={columns.genomes}>Genomes</span>
      <span className={columns.share}>
        <span className="@lg:hidden">{over ? "Over" : "Of limit"}</span>
        <span className="hidden @lg:inline">
          {over ? "Times the limit · log" : "Share of limit"}
        </span>
      </span>
      <span className={columns.open} />
    </div>
  );
}

export function ListBody({ children }: { children: ReactNode }) {
  return <div className="h-52 overflow-y-auto overscroll-contain">{children}</div>;
}

function TaxaTreeLink() {
  const pathname = usePathname();
  return (
    <div className="absolute top-2 right-2 flex h-10 items-center border-l border-border pl-1 @3xl:top-auto @3xl:right-auto @3xl:bottom-2 @3xl:left-2 @3xl:block @3xl:h-auto @3xl:w-44 @3xl:border-t @3xl:border-l-0 @3xl:pt-1 @3xl:pl-0">
      <Link
        href={overviewTabHref(pathname, "taxa-tree")}
        aria-label="Browse the Taxa Tree"
        className="group/tree flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-grid-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-grid-link @3xl:h-12"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-xs font-medium">Taxa Tree</span>
          <span className="hidden truncate text-2xs @3xl:block">
            Browse all taxa
          </span>
        </span>
        <ArrowRight
          aria-hidden="true"
          className="size-3.5 shrink-0 transition-transform group-hover/tree:translate-x-0.5"
        />
      </Link>
    </div>
  );
}

export function ChooserKeyHints() {
  return (
    <p
      aria-hidden="true"
      className="hidden shrink-0 text-2xs text-muted-foreground opacity-0 transition-opacity group-has-[[data-chooser]:focus-within]/callout:opacity-100 md:block"
    >
      ↑↓ move · ←→ group · Enter opens
    </p>
  );
}

export function ChooserFrame({
  rail,
  children,
}: {
  rail: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container" data-chooser="">
      <div className="relative flex flex-col gap-2 border-y border-border bg-muted/40 p-2 inset-shadow-xs @3xl:flex-row dark:bg-background">
        <div className="flex shrink-0 items-stretch gap-1 overflow-x-auto pr-28 @3xl:w-44 @3xl:flex-col @3xl:overflow-visible @3xl:pr-0">
          <div
            aria-hidden="true"
            className="hidden h-8 shrink-0 items-center px-3 text-xs font-medium text-grid-muted-foreground @3xl:flex"
          >
            Groups
          </div>
          {rail}
        </div>
        <div className="min-w-0 flex-1 overflow-hidden rounded-lg bg-card shadow-sm ring-1 ring-foreground/10">
          {children}
        </div>
        <TaxaTreeLink />
      </div>
    </div>
  );
}

export function ChooserSkeleton() {
  return (
    <ChooserFrame
      rail={Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className={cn(railEntryClass, index === 0 && placeholderEntryClass)}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-2.5 w-16" />
            <Skeleton className="hidden h-2 w-24 @3xl:block" />
          </span>
          <Skeleton className="h-2.5 w-4" />
        </div>
      ))}
    >
      <div className={headerClass}>
        <Skeleton className="h-2.5 w-20" />
      </div>
      <ListBody>
        {Array.from({ length: visibleRows }, (_, index) => (
          <div
            key={index}
            className={cn(lineClass, "h-8 border-b border-border/70")}
          >
            <Skeleton className="h-2 w-40" />
          </div>
        ))}
      </ListBody>
    </ChooserFrame>
  );
}

export function RailEntry({
  group,
  selected,
  panelId,
  setRef,
  onPick,
}: {
  group: NarrowingGroup;
  selected: boolean;
  panelId: string;
  setRef: (node: HTMLButtonElement | null) => void;
  onPick: () => void;
}) {
  return (
    <button
      ref={setRef}
      type="button"
      role="tab"
      id={`${panelId}-${group.id}`}
      aria-selected={selected}
      aria-controls={panelId}
      aria-describedby={`${panelId}-${group.id}-hint`}
      tabIndex={selected ? 0 : -1}
      onClick={onPick}
      className={cn(
        railEntryClass,
        "group/rail",
        selected ? selectedEntryClass : hoverTileClass,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "truncate text-xs",
            selected
              ? "font-semibold text-primary-foreground"
              : "font-medium text-grid-muted-foreground group-hover/rail:text-foreground",
          )}
        >
          {group.label}
        </span>
        <span
          id={`${panelId}-${group.id}-hint`}
          className={cn(
            "sr-only truncate text-2xs tabular-nums @3xl:not-sr-only",
            selected ? "text-primary-foreground" : "text-grid-muted-foreground",
          )}
        >
          {formatInteger(group.genomes)} genomes
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-xs tabular-nums",
          selected
            ? "font-semibold text-primary-foreground"
            : "text-grid-muted-foreground group-hover/rail:text-foreground",
        )}
      >
        {group.taxa.length}
      </span>
    </button>
  );
}
