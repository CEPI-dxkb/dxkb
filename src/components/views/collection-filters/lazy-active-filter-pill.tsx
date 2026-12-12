"use client";

import dynamic from "next/dynamic";
import { loadOnce } from "@/lib/load-once";

// An active filter's pill (its popover and value list) for a page that draws none on first paint,
// as the Workspace's Type filter does (it starts at "all" on every folder): a static import would
// put the pill in that route's first-load chunk. The page preloads it when the pointer or the
// focus reaches its Filters trigger, before any pick. One import, shared by the preload and the
// render's load. The collection pages, whose pills come from the URL, import `ActiveFilterPill`
// directly.
const loadActiveFilterPill = loadOnce(() => import("./active-filter-pill"));

export const LazyActiveFilterPill = dynamic(
  () => loadActiveFilterPill().then((module) => module.ActiveFilterPill),
  { ssr: false },
);

/** Starts the pill's chunk loading before a pick draws it. A failed load is left to the render, which reports it. */
export function preloadActiveFilterPill(): void {
  loadActiveFilterPill().catch(() => undefined);
}
