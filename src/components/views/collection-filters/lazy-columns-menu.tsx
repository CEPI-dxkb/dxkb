"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Popover } from "@/components/ui/popover";
import { loadOnce } from "@/lib/load-once";
import {
  ColumnsMenuTrigger,
  useColumnsMenuState,
} from "./columns-menu-trigger";
import type { CollectionColumnControls } from "./types";

// The Columns menu, for the Workspace and the collection toolbar: it loads its popup (the column
// list, with its search and drag reorder) on first open, because a static import would put it in
// that route's first-load chunk. The trigger is drawn from the first paint and preloads the popup
// on pointer enter and focus. One import, shared by the preload and the render's load.
const loadColumnsMenu = loadOnce(() => import("./columns-menu"));

const LazyColumnsMenuContent = dynamic(
  () => loadColumnsMenu().then((module) => module.ColumnsMenuContent),
  { ssr: false },
);

/** Starts the popup's chunk loading before the first open. A failed load is left to the render, which reports it. */
export function preloadColumnsMenuContent(): void {
  loadColumnsMenu().catch(() => undefined);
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
