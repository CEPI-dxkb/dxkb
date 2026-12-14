"use client";

import { useEffect } from "react";
import { lazyModule } from "@/lib/lazy-module";
import type { FiltersMenuContentProps } from "./filters-menu";
import { MenuLoadError } from "./menu-load-error";

// The Filters menu's popup (its filter list and value list) for a caller that loads it on first
// open, `LazyFiltersPopover` (the Jobs list, the Workspace): a static import would put it in that
// route's first-load chunk. One load, shared by the trigger's preload and the popup. On
// `lazyModule` rather than `next/dynamic`, so a failed load says why in the popup, with a Retry,
// instead of reaching the route's error boundary. The collection pages import `FiltersMenu`
// directly.
const filtersMenuModule = lazyModule(() => import("./filters-menu"));

/** Starts the popup's chunk loading before the first open; a failed load is the popup's to report. */
export function preloadFiltersMenuContent(): void {
  void filtersMenuModule.preload();
}

/** The popup once its code is in (nothing before), or why it did not load. */
export function LazyFiltersMenuContent(props: FiltersMenuContentProps) {
  const load = filtersMenuModule.useLoad();
  useEffect(() => {
    void filtersMenuModule.preload();
  }, []);

  if (load.module) return <load.module.FiltersMenuContent {...props} />;
  if (load.error === undefined) return null;
  return (
    <MenuLoadError
      name="Filters"
      menu={filtersMenuModule}
      load={load}
      align="start"
    />
  );
}
