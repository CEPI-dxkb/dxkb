"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Popover } from "@/components/ui/popover";
import { lazyModule } from "@/lib/lazy-module";
import type { ColumnsMenuContent } from "./columns-menu";
import {
  ColumnsMenuTrigger,
  useColumnsMenuState,
} from "./columns-menu-trigger";
import { MenuLoadError } from "./menu-load-error";
import type { CollectionColumnControls } from "./types";

// The Columns menu loads its popup on first open to keep it out of the route's first-load chunk.
// Not `next/dynamic`: `React.lazy` throws a failed import to the route's error boundary, whose Retry
// cannot load it again, so `lazyModule` records it and `MenuLoadError` says why.
const columnsMenuModule = lazyModule(() => import("./columns-menu"));

/** Starts the popup's chunk loading before the first open; a failed load is the popup's to report. */
export function preloadColumnsMenuContent(): void {
  void columnsMenuModule.preload();
}

/** The popup once its code is in (nothing before), or why it did not load. */
function LazyColumnsMenuContent(
  props: ComponentProps<typeof ColumnsMenuContent>,
) {
  const load = columnsMenuModule.useLoad();
  useEffect(() => {
    void columnsMenuModule.preload();
  }, []);

  if (load.module) return <load.module.ColumnsMenuContent {...props} />;
  if (load.error === undefined) return null;
  return (
    <MenuLoadError
      name="Columns"
      menu={columnsMenuModule}
      load={load}
      align="end"
    />
  );
}

/**
 * The Columns menu with its popup loaded on first open: a press before the code lands opens the menu
 * when it does. The popup stays mounted after its first open, so a close still plays its exit.
 */
export function LazyColumnsMenu(controls: CollectionColumnControls) {
  const menu = useColumnsMenuState();
  const [contentMounted, setContentMounted] = useState(false);
  return (
    <Popover
      open={menu.open}
      onOpenChange={(open) => {
        if (open) setContentMounted(true);
        menu.setOpen(open);
      }}
    >
      <ColumnsMenuTrigger
        columns={controls.columns}
        onPrefetch={preloadColumnsMenuContent}
      />
      {(contentMounted || menu.open) && (
        <LazyColumnsMenuContent menu={menu} {...controls} />
      )}
    </Popover>
  );
}
