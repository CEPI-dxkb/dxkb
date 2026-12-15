import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A details panel's scrolling body. `fill` lays its parts out as a column, so a section marked
 * `grow` (the Workspace's Preview) takes the free height; the other parts keep their own.
 */
export function DetailPanel({
  children,
  fill = false,
}: {
  children: ReactNode;
  fill?: boolean;
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden text-xs">
      <div
        className={cn(
          "scrollbar-themed @container min-h-0 flex-1 overflow-y-auto",
          fill && "flex flex-col",
        )}
      >
        {children}
      </div>
    </div>
  );
}
