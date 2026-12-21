"use client";

import dynamic from "next/dynamic";
import { SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";

function ChartVisibilityMenuLoading() {
  return (
    <Button type="button" variant="outline" size="toolbar" disabled>
      <SlidersHorizontal />
      <span>Charts</span>
    </Button>
  );
}

/** The Charts menu in its own chunk, so only an Overview loads it; the server still renders the real trigger. */
export const LazyChartVisibilityMenu = dynamic(
  () =>
    import("./chart-visibility-menu").then(
      (module) => module.ChartVisibilityMenu,
    ),
  { loading: ChartVisibilityMenuLoading },
);
