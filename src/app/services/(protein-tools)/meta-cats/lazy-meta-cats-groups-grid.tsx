"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

// DataTable (TanStack Table and Virtual, the column controls, the export code)
// loads when the form first holds rows, not with the page. `ssr: false`
// because the grid draws from rows added in the browser.
// `__tests__/meta-cats-lazy-imports.test.ts` keeps the page from importing it
// any other way.

/** The grid's own height (`MetaCatsGroupsGrid`'s `h-96`), so nothing shifts when it arrives. */
function GroupsGridLoading() {
  return <Skeleton className="h-96 w-full rounded" />;
}

export const LazyMetaCatsGroupsGrid = dynamic(
  () =>
    import("./meta-cats-groups-grid").then((module) => module.MetaCatsGroupsGrid),
  { ssr: false, loading: GroupsGridLoading },
);
