"use client";

import { useEffect, type ComponentProps } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { lazyModule } from "@/lib/lazy-module";
import type { ActiveFilterPill } from "./active-filter-pill";
import { MenuLoadError } from "./menu-load-error";

// Lazy so a page that draws no pill on first paint (the Workspace's Type filter) keeps it out of its
// first-load chunk. On `lazyModule`, not `next/dynamic`, so a failed load stays in the toolbar
// instead of reaching the route's error boundary.
const activeFilterPillModule = lazyModule(() => import("./active-filter-pill"));

/** Starts the pill's chunk loading before a pick draws it; a failed load is the pill's to report. */
export function preloadActiveFilterPill(): void {
  void activeFilterPillModule.preload();
}

/**
 * The pill once its code is in (nothing before). A failed load stands in with a button named for
 * the filter, whose popup says why, with a Retry that draws the pill.
 */
export function LazyActiveFilterPill(
  props: ComponentProps<typeof ActiveFilterPill>,
) {
  const load = activeFilterPillModule.useLoad();
  useEffect(() => {
    void activeFilterPillModule.preload();
  }, []);

  if (load.module) return <load.module.ActiveFilterPill {...props} />;
  if (load.error === undefined) return null;
  const name = `${props.view.label} filter`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="toolbar"
            aria-label={`${name} could not be loaded`}
          />
        }
      >
        <AlertCircle aria-hidden="true" className="text-destructive" />
        {props.view.label}
      </PopoverTrigger>
      <MenuLoadError
        name={name}
        menu={activeFilterPillModule}
        load={load}
        align="start"
      />
    </Popover>
  );
}
