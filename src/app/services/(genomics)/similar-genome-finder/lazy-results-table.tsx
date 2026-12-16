"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

// DataTable (TanStack Table and Virtual, the column controls, the export code)
// loads when a search starts, not with the page; `ssr: false` because the
// table draws from a search run in the browser.
// `__tests__/similar-genome-finder-lazy-imports.test.ts` keeps the results card
// and the page from importing it any other way.

function ResultsTableLoading() {
  return <Skeleton className="h-40 w-full rounded" />;
}

export const LazyResultsTable = dynamic(
  () => import("./results-table").then((module) => module.ResultsTable),
  { ssr: false, loading: ResultsTableLoading },
);
