"use client";

import { useCallback, useRef, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";

import { normalizeLegacyKeyword } from "@/app/search/legacy-keyword-normalization";
import Footer from "@/components/footers/footer";
import { moveResultFocus } from "@/components/search/all-types/result-focus";
import {
  ResultsTimeline,
  ResultsTimelineSkeleton,
} from "@/components/search/all-types/results-timeline";
import {
  ResultsTimelineBar,
  ResultsTimelineBarSkeleton,
} from "@/components/search/all-types/results-timeline-bar";
import { SearchResultsHeader } from "@/components/search/all-types/search-results-header";
import {
  TypeResultsCard,
  TypeResultsCardSkeleton,
} from "@/components/search/all-types/type-results-card";
import { useReadingPosition } from "@/components/search/all-types/use-reading-position";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useViewNavCollapsed } from "@/hooks/use-view-nav-collapsed";
import { useAuth } from "@/lib/auth/provider";
import { restoreHistoryScroll } from "@/lib/history-scroll-restoration";
import { formatInteger } from "@/lib/number-format";
import { isSearchableKeyword } from "@/lib/search/all-types-query";
import {
  allTypesSearchQueryOptions,
  toAllTypesResults,
  type TypeResults,
} from "@/lib/search/all-types-search";
import { formatUserFacingErrorMessage } from "@/lib/utils";

const genericSearchErrorMessage =
  "The search could not be completed. Please try again.";

function summaryText({
  isLoading,
  error,
  busy,
  found,
  total,
}: {
  isLoading: boolean;
  error: unknown;
  busy: boolean;
  found: readonly TypeResults[];
  total: number;
}): string {
  if (isLoading) return "Searching every DXKB data type…";
  if (error) return busy ? "Retrying the search…" : "Search unavailable";
  if (found.length === 0) return "No records in any DXKB data type";
  return `${formatInteger(total)} records across ${String(found.length)} data type${found.length === 1 ? "" : "s"}`;
}

/** "Epitopes, Serology or Strains". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1) ?? ""}`;
}

interface SearchResultsProps {
  query: string;
  /**
   * What the user typed, shown in the heading and the no-match card; `query` is normalized for the
   * search (`SARS-CoV-2` becomes `SARS CoV "2"`). Without it, the normalized keyword is shown.
   */
  displayQuery?: string;
}

/**
 * The All Data Types search page: one page whose root is the only scroller under the navbar, with a
 * card per matching data type. A scroll timeline (a pinned bar below `lg`) jumps between cards, and
 * collapses like the view rail with its shared preference.
 */
export function SearchResults({ query, displayQuery }: SearchResultsProps) {
  const keyword = normalizeLegacyKeyword(query);
  // Display only: the query key, request and list links stay on `keyword`.
  const label = displayQuery?.trim() ? displayQuery : keyword;
  const { user } = useAuth();
  const search = useQuery({
    ...allTypesSearchQueryOptions(keyword, user?.id ?? "anonymous"),
    enabled: isSearchableKeyword(keyword),
  });
  const { data, isFetching } = search;
  const { error, retrying, retry } = useRetryKeepingError(search, keyword);
  // Any read in flight while an error shows is a retry: the error stays.
  const busy = retrying || (Boolean(error) && isFetching);
  const isLoading = search.isLoading && !error;
  const { types, total, bestMatch } = toAllTypesResults(data, keyword);
  const found = types.filter((type) => type.count > 0);
  const ready = !isLoading && !error;
  const showTimeline = ready && found.length > 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  // Back and forward restore the scroll offset, as the landing and entity shells do. Stable on
  // purpose (the compiler does not memoize a callback that writes a ref): a new one each render
  // re-attaches and rewrites the saved offset, cancelling a jump in flight.
  const attachScroller = useCallback((node: HTMLDivElement) => {
    scrollRef.current = node;
    const stopRestoring = restoreHistoryScroll(node);
    return () => {
      stopRestoring?.();
      scrollRef.current = null;
    };
  }, []);
  const barRef = useRef<HTMLDivElement>(null);
  const { collapsed, toggle } = useViewNavCollapsed();
  const { activeIndex, select, toTop } = useReadingPosition({
    scrollRef,
    barRef,
    types,
    found,
    enabled: showTimeline,
  });

  const missing = types.filter((type) => type.count === 0);

  const body = isLoading ? (
    <>
      <TypeResultsCardSkeleton />
      <TypeResultsCardSkeleton />
    </>
  ) : error ? (
    <Alert variant="destructive" aria-busy={busy || undefined}>
      <AlertTitle>Search results could not be loaded</AlertTitle>
      <AlertDescription>
        <p>{formatUserFacingErrorMessage(error, genericSearchErrorMessage)}</p>
        <QueryRetryButton retrying={busy} onRetry={retry} />
      </AlertDescription>
    </Alert>
  ) : found.length === 0 ? (
    <div className="rounded-lg border bg-card px-6 py-12 text-center shadow-sm">
      <h2 className="text-lg font-semibold">No results found</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        No DXKB data type matches &ldquo;{label}&rdquo;. Check the spelling or
        try a broader term.
      </p>
    </div>
  ) : (
    <>
      {/* The arrow keys move between results across every card. The
          header's best match stays outside: its menu is portaled, and its
          key presses would bubble here through the React tree. */}
      <div className="flex flex-col gap-flow" onKeyDown={moveResultFocus}>
        {found.map((type) => (
          <TypeResultsCard key={type.id} type={type} />
        ))}
      </div>
      {missing.length > 0 ? (
        <p className="px-1 text-sm text-muted-foreground">
          No matches in {listNames(missing.map((type) => type.label))}.
        </p>
      ) : null}
    </>
  );

  // `relative` keeps the footer's absolute parts inside the scroller, and the scroll padding below
  // `lg` clears the pinned phone bar. The footer is rendered here, not passed in by the server
  // page: a server-rendered element prop made React DevTools warn "children should not have
  // changed" on every load.
  return (
    <div
      ref={attachScroller}
      style={{ "--progress": 0, "--progress-bar": 0 } as CSSProperties}
      className="group/page scrollbar-themed relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-muted/30 max-lg:scroll-pt-20"
    >
      {isLoading ? <ResultsTimelineBarSkeleton /> : null}
      {showTimeline ? (
        <ResultsTimelineBar
          ref={barRef}
          types={types}
          activeIndex={activeIndex}
          onSelect={select}
        />
      ) : null}
      <div className="flex w-full flex-1 gap-flow px-gutter pb-10">
        {isLoading ? <ResultsTimelineSkeleton collapsed={collapsed} /> : null}
        {showTimeline ? (
          <ResultsTimeline
            types={types}
            activeIndex={activeIndex}
            collapsed={collapsed}
            onToggle={toggle}
            onSelect={select}
            onTop={toTop}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-flow pt-flow">
          <SearchResultsHeader
            label={label}
            summary={summaryText({ isLoading, error, busy, found, total })}
            match={showTimeline ? bestMatch : null}
            loading={isLoading}
          />
          {body}
        </div>
      </div>
      <Footer />
    </div>
  );
}
