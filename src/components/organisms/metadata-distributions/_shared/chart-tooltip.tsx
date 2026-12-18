import type { ReactNode } from "react";

import { chartTooltipStyle } from "@/lib/services/organisms/chart-utils";
import { cn } from "@/lib/utils";

interface ChartTooltipProps {
  x: number;
  y: number;
  /** The box's estimated size: it flips before it would leave the viewport. */
  width: number;
  height: number;
  offsetX?: number;
  offsetY?: number;
  /** Sit centered above the point instead of beside it, for a tooltip a legend entry raises. */
  centered?: boolean;
  /** `roomy` is for rows of content; the default fits one line. */
  size?: "compact" | "roomy";
  children: ReactNode;
}

export function ChartTooltip({
  x,
  y,
  width,
  height,
  offsetX,
  offsetY,
  centered = false,
  size = "compact",
  children,
}: ChartTooltipProps) {
  // left/right/top stay separate keys so the style below is a literal object with static keys.
  const position: { left?: number; right?: number; top: number } = centered
    ? { left: x, top: y - height - 4 }
    : chartTooltipStyle(x, y, width, height, offsetX, offsetY);

  return (
    <div
      role="status"
      className={cn(
        "pointer-events-none fixed z-50 rounded-md border border-foreground/80 bg-popover text-xs text-popover-foreground shadow-md",
        centered && "-translate-x-1/2",
        size === "roomy" ? "px-3 py-2" : "px-2 py-1",
      )}
      style={{
        left: position.left,
        right: position.right,
        top: position.top,
      }}
    >
      {children}
    </div>
  );
}
