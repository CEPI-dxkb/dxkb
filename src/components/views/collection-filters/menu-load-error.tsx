"use client";

import { PopoverContent } from "@/components/ui/popover";
import { PanelLoadError } from "@/components/detail-panel/panel-load-error";
import type { LazyModule, LazyModuleLoad } from "@/lib/lazy-module";

/**
 * The popup of a toolbar menu whose code did not load (a stale tab after a deploy asks for a chunk
 * that is gone): what did not load, the reason condensed, and a Retry, inside the menu's own
 * `Popover`. Drawn in place of the menu's popup by the loaders on `lazyModule`, whose failure
 * stays here rather than reaching the route's error boundary (as `React.lazy`'s did), so the
 * page keeps its state and the Retry can load the menu again.
 */
export function MenuLoadError({
  name,
  menu,
  load,
  align,
}: {
  /** What did not load, as the popup names it: "Columns could not be loaded". */
  name: string;
  /** The module whose load failed; Retry loads it again. */
  menu: LazyModule<unknown>;
  load: LazyModuleLoad<unknown>;
  align: "start" | "end";
}) {
  const title = `${name} could not be loaded`;
  return (
    <PopoverContent
      align={align}
      size="flush"
      variant="raised"
      className="w-80"
      aria-label={title}
    >
      <PanelLoadError
        title={title}
        error={load.error}
        fallback={`The ${name} menu did not load.`}
        retrying={load.retrying}
        onRetry={() => {
          void menu.preload();
        }}
      />
    </PopoverContent>
  );
}
