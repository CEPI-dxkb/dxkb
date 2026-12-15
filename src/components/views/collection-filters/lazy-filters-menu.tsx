"use client";

import dynamic from "next/dynamic";
import { loadOnce } from "@/lib/load-once";

// The Filters menu's popup (its filter list and value list) for a caller that loads it on first
// open, as the Jobs list does: a static import would put it in that route's first-load chunk. The
// caller draws `FiltersMenuTrigger` itself, mounts this after the first open, and preloads it on
// the trigger's pointer enter and focus. One import, shared by the preload and the render's load.
// The collection pages import `FiltersMenu` directly.
const loadFiltersMenu = loadOnce(() => import("./filters-menu"));

export const LazyFiltersMenuContent = dynamic(
  () => loadFiltersMenu().then((module) => module.FiltersMenuContent),
  { ssr: false },
);

/** Starts the popup's chunk loading before the first open. A failed load is left to the render, which reports it. */
export function preloadFiltersMenuContent(): void {
  loadFiltersMenu().catch(() => undefined);
}
