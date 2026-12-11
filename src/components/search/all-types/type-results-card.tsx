import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";

import { searchTypeIcon } from "@/components/search/all-types/search-type-icon";
import {
  sectionAnchorId,
  sectionHeadingId,
} from "@/components/search/all-types/reading-position";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatCount,
  previewRowCount,
  type FactTone,
  type ResultRow,
  type RowFact,
  type TypeResults,
} from "@/lib/search/all-types-search";
import { cn } from "@/lib/utils";

function ResultTitle({ row }: { row: ResultRow }) {
  const className = cn(
    "block truncate font-medium",
    row.monoTitle && "font-mono text-xs",
  );
  return row.href ? (
    <Link
      href={row.href}
      prefetch={false}
      title={row.title}
      data-result-link
      className={cn(
        className,
        "rounded-xs text-link hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:text-foreground",
      )}
    >
      {row.title}
    </Link>
  ) : (
    <span title={row.title} className={className}>
      {row.title}
    </span>
  );
}

/** Decorative: the value beside it says the same in words. */
function ToneDot({ tone }: { tone: FactTone }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        tone === "success" && "bg-status-success",
        tone === "warning" && "bg-status-warning",
        tone === "destructive" && "bg-status-destructive",
        tone === "muted" && "bg-muted-foreground/40",
      )}
    />
  );
}

/** An outside record (GenBank, PubMed, UniProt, GEO), in a new tab. */
function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 rounded-xs text-link hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:text-foreground"
    >
      {/* The space is a text node: a screen reader's name computation
          drops one that opens the hidden span. */}
      {children}{" "}
      <ExternalLink aria-hidden className="size-3" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function FactValue({ fact }: { fact: RowFact }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {fact.tone ? <ToneDot tone={fact.tone} /> : null}
      {fact.href ? (
        <OutsideLink href={fact.href}>{fact.value}</OutsideLink>
      ) : (
        <span className="truncate">{fact.value}</span>
      )}
    </span>
  );
}

/** Each fact label once, in first-seen order, and whether it holds a count. */
function factColumns(
  rows: readonly ResultRow[],
): { label: string; numeric: boolean }[] {
  const columns = new Map<string, boolean>();
  for (const row of rows)
    for (const fact of row.facts)
      if (!columns.has(fact.label))
        columns.set(fact.label, fact.numeric === true);
  return [...columns].map(([label, numeric]) => ({ label, numeric }));
}

/** A blank cell still reads as "none" to a screen reader. */
function Blank() {
  return <span className="sr-only">None</span>;
}

/**
 * The columns a phone drops, folded into one muted line under the name, so a
 * phone row still says what the desktop row says (minus the column labels,
 * which the values mostly carry: "H1N1", "13,588 bp", "8 contigs"), outside
 * records still linked.
 */
function PhoneFacts({ row }: { row: ResultRow }) {
  const parts = row.id
    ? [...row.facts, { label: "ID", value: row.id }]
    : row.facts;
  if (parts.length === 0) return null;
  return (
    <span
      title={parts.map((fact) => fact.value).join(" · ")}
      className="block truncate text-2xs text-muted-foreground tabular-nums sm:hidden"
    >
      {parts.map((fact, index) => (
        <Fragment key={fact.label}>
          {index > 0 ? " · " : null}
          {fact.href ? (
            <OutsideLink href={fact.href}>{fact.value}</OutsideLink>
          ) : (
            fact.value
          )}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * One data type as one white card, built like the rest of DXKB's cards: a
 * header row (icon, name, exact count, a soft "View all <type>" link), the
 * table flush inside it (no frame in a frame), and the row toggle and count
 * as its footer. A name cell holds the title over its subtitle; a status
 * value carries a colored dot, a count is right-aligned, an outside record
 * opens in a new tab, and the ID is a mono chip. Rows past five are collapsed
 * (`visibility: collapse`), so they size the columns and showing them moves
 * none.
 */
export function TypeResultsCard({ type }: { type: TypeResults }) {
  const [expanded, setExpanded] = useState(false);
  const extra = type.rows.length - previewRowCount;
  const shown = expanded
    ? type.rows.length
    : Math.min(previewRowCount, type.rows.length);
  const columns = factColumns(type.rows);
  const headingId = sectionHeadingId(type.id);
  const noun = type.label.toLowerCase();
  const hasFooter = extra > 0 || type.count > type.rows.length;

  return (
    <section
      id={sectionAnchorId(type.id)}
      aria-labelledby={headingId}
      className="overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm transition-colors duration-500 data-flash:border-secondary motion-reduce:transition-none"
    >
      <div className="flex items-center gap-2 border-b py-2.5 pr-2.5 pl-4">
        <span
          aria-hidden
          className="flex shrink-0 items-center text-muted-foreground [&_svg]:size-4"
        >
          {searchTypeIcon(type.id)}
        </span>
        {/* On a phone the count wraps under the name, never the button. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <h2
            id={headingId}
            tabIndex={-1}
            className="rounded-xs text-base font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {type.label}
          </h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatCount(type.count)} {type.count === 1 ? "match" : "matches"}
          </span>
        </div>
        <Link
          href={type.listHref}
          prefetch={false}
          className={buttonVariants({ variant: "soft", size: "sm" })}
        >
          {/* A phone shows "View all" beside the card's name, which would
              otherwise wrap ("Domains and Motifs" over three lines); the
              type stays in the link's name. The space is a text node, kept
              between the spans of an accessible name. */}
          View all{" "}
          <span className="sr-only sm:not-sr-only">{noun}</span>
          <ArrowRight data-icon="inline-end" aria-hidden />
        </Link>
      </div>
      {/* Its own wrapper: `overflow-y-hidden`, because the collapsed rows'
          content overflows the table and Table's `overflow-x-auto` alone
          would make an 8px nested vertical scroller. */}
      <div className="overflow-x-auto overflow-y-hidden">
        <Table size="xs" disableScrollWrapper>
          {/* A phone shows one stacked column, so its lone "Name" header
              is dropped. */}
          <TableHeader variant="muted" className="hidden sm:table-header-group">
            <TableRow variant="static">
              {/* The name keeps its room on a narrow screen; the table
                  scrolls sideways instead. */}
              <TableHead
                size="xs"
                className="h-8 w-full px-4 sm:w-1/4 sm:min-w-52"
              >
                Name
              </TableHead>
              <TableHead size="xs" className="hidden h-8 w-1/6 sm:table-cell">
                {type.contextLabel}
              </TableHead>
              {columns.map((column) => (
                <TableHead
                  key={column.label}
                  size="xs"
                  className="hidden h-8 sm:table-cell"
                >
                  <span className={cn("block", column.numeric && "text-right")}>
                    {column.label}
                  </span>
                </TableHead>
              ))}
              <TableHead size="xs" className="hidden h-8 px-4 sm:table-cell">
                <span className="block text-right">ID</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {type.rows.map((row, index) => {
              const hidden = !expanded && index >= previewRowCount;
              return (
                <TableRow
                  key={row.key}
                  // A collapsed row's rule still paints, over the last shown
                  // row's, so neither draws one; the footer below does.
                  variant={
                    hidden ||
                    (!expanded && index === previewRowCount - 1 && extra > 0)
                      ? "last-shown"
                      : "default"
                  }
                  inert={hidden}
                  className={cn(hidden && "collapse")}
                >
                  <TableCell className="max-w-0 px-4 py-1.5">
                    <ResultTitle row={row} />
                    {row.subtitle ? (
                      <span
                        title={row.subtitle}
                        className="block truncate text-2xs text-muted-foreground"
                      >
                        {row.subtitle}
                      </span>
                    ) : null}
                    {row.context ? (
                      <span
                        title={row.context}
                        className="block truncate text-2xs text-muted-foreground sm:hidden"
                      >
                        {row.context}
                      </span>
                    ) : null}
                    <PhoneFacts row={row} />
                  </TableCell>
                  <TableCell className="hidden max-w-0 sm:table-cell">
                    {row.context ? (
                      <span
                        title={row.context}
                        className="block truncate text-muted-foreground"
                      >
                        {row.context}
                      </span>
                    ) : (
                      <Blank />
                    )}
                  </TableCell>
                  {columns.map((column) => {
                    const fact = row.facts.find(
                      (item) => item.label === column.label,
                    );
                    return (
                      <TableCell
                        key={column.label}
                        className="hidden sm:table-cell"
                      >
                        {fact ? (
                          <span
                            className={cn(
                              "flex tabular-nums",
                              column.numeric && "justify-end",
                            )}
                          >
                            <FactValue fact={fact} />
                          </span>
                        ) : (
                          <Blank />
                        )}
                      </TableCell>
                    );
                  })}
                  <TableCell className="hidden px-4 sm:table-cell">
                    <span className="flex justify-end">
                      {row.id ? (
                        <span className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-2xs text-foreground">
                          {row.id}
                        </span>
                      ) : (
                        <Blank />
                      )}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {hasFooter ? (
        <div className="flex min-h-10 items-center gap-3 border-t bg-muted/50 py-1.5 pr-4 pl-2">
          {extra > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-expanded={expanded}
              onClick={() => {
                setExpanded(!expanded);
              }}
            >
              {expanded ? <ChevronUp /> : <ChevronDown />}
              {expanded ? (
                "Show fewer"
              ) : (
                <>
                  {/* A phone hides the type, which stays in the name. */}
                  Show {extra} more{" "}
                  <span className="sr-only sm:not-sr-only">{noun}</span>
                </>
              )}
            </Button>
          ) : null}
          <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {formatCount(shown)} of {formatCount(type.count)} shown
          </span>
        </div>
      ) : null}
    </section>
  );
}

export function TypeResultsCardSkeleton() {
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-lg border bg-card shadow-sm"
    >
      <div className="flex h-12 items-center gap-2 border-b pr-2.5 pl-4">
        <Skeleton className="size-4 rounded-sm" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="ml-auto h-7 w-28 rounded-md" />
      </div>
      <div className="h-8 border-b bg-muted" />
      <div className="divide-y">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex h-8 items-center gap-6 px-4">
            <Skeleton className="h-3 w-1/4" />
            <Skeleton className="h-3 w-1/5" />
            <Skeleton className="ml-auto h-3 w-16" />
          </div>
        ))}
      </div>
      <div className="h-10 border-t bg-muted/50" />
    </div>
  );
}
