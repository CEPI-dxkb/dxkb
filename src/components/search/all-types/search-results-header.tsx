import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";

import { defaultViewDescriptors } from "@/components/organisms/shared/default-nav-items";
import type { OrganismViewKey } from "@/components/organisms/types";
import { searchTypeIcon } from "@/components/search/all-types/search-type-icon";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount, type TaxonMatch } from "@/lib/search/all-types-search";

/**
 * Only tabs every taxon has: Strains, Surveillance, Serology and Phylogeny
 * depend on the taxon, and a link to a missing tab lands on the Overview.
 */
const exploredViews: readonly OrganismViewKey[] = [
  "genomes",
  "features",
  "protein-structures",
  "domains-and-motifs",
  "epitopes",
  "experiments",
];

const taxonViews = defaultViewDescriptors.filter((view) =>
  exploredViews.includes(view.key),
);

function matchFacts(match: TaxonMatch): string {
  return [
    match.rank || null,
    match.genomes === null ? null : `${formatCount(match.genomes)} genomes`,
    `Taxon ID ${match.taxonId}`,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

function TaxonName({ match }: { match: TaxonMatch }) {
  return match.href ? (
    <Link
      href={match.href}
      className="truncate rounded-xs text-sm font-semibold text-link hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:text-foreground"
    >
      {match.name}
    </Link>
  ) : (
    <span className="truncate text-sm font-semibold">{match.name}</span>
  );
}

function TaxonActions({ href, name }: { href: string; name: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="outline" size="sm" />}
        >
          Explore taxon <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{name}</DropdownMenuLabel>
            {taxonViews.map((view) => (
              <DropdownMenuItem
                key={view.key}
                render={<Link href={`${href}?tab=${view.key}`} />}
              >
                {view.icon}
                {view.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Link href={href} className={buttonVariants({ size: "sm" })}>
        Open taxon view <ArrowRight data-icon="inline-end" />
      </Link>
    </div>
  );
}

/**
 * The best-matching taxon as the header card's foot: a tinted band under a
 * rule, with its actions at the right like a type card's "View all" link.
 */
function BestMatch({ match }: { match: TaxonMatch }) {
  const lineage = match.parents.join(" › ");
  return (
    <section
      aria-label="Best match"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t bg-muted/40 px-4 py-2.5"
    >
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground [&_svg]:size-3.5"
        >
          {searchTypeIcon("taxonomy")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="text-xs font-medium text-muted-foreground">
              Best match
            </span>
            <TaxonName match={match} />
            <span className="text-xs text-muted-foreground tabular-nums">
              {matchFacts(match)}
            </span>
          </p>
          {lineage ? (
            <p
              title={lineage}
              className="truncate-start text-xs text-muted-foreground"
            >
              {lineage}
            </p>
          ) : null}
        </div>
      </div>
      {match.href ? <TaxonActions href={match.href} name={match.name} /> : null}
    </section>
  );
}

function BestMatchSkeleton() {
  return (
    <div
      aria-hidden
      className="flex items-center gap-6 border-t bg-muted/40 px-4 py-2.5"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Skeleton className="size-7 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
          <Skeleton className="h-4 w-80 max-w-full" />
          <Skeleton className="h-3 w-96 max-w-full" />
        </div>
      </div>
      <Skeleton className="hidden h-7 w-56 rounded-md sm:block" />
    </div>
  );
}

/**
 * The page's header as one white card, like the data type cards under it:
 * the search ("Results for", the keyword in the `secondary` orange) and its
 * summary, then the best-matching taxon along the card's foot, or its
 * skeleton while the search runs. Without a match (an error, no results) the
 * card holds the search alone.
 */
export function SearchResultsHeader({
  label,
  summary,
  match = null,
  loading = false,
}: {
  /** The search as the user typed it. */
  label: string;
  summary: string;
  match?: TaxonMatch | null;
  loading?: boolean;
}) {
  return (
    <header className="overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm">
      <div className="px-4 py-3">
        <h1 className="text-2xl font-semibold tracking-normal wrap-break-word">
          Results for <span className="text-secondary">{label}</span>
        </h1>
        <p
          aria-live="polite"
          className="text-base text-muted-foreground tabular-nums"
        >
          {summary}
        </p>
      </div>
      {loading ? (
        <BestMatchSkeleton />
      ) : match ? (
        <BestMatch match={match} />
      ) : null}
    </header>
  );
}
