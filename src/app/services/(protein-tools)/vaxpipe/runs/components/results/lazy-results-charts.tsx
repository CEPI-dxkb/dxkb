"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * The results charts, one chunk each, so only a run page with results ships
 * visx. `ssr: false`: they draw from data read in the browser. A new chart is
 * one more `dynamic` export; `__tests__/results-lazy-imports.test.ts` keeps the
 * shell from importing a chart module any other way.
 */
function ChartLoading() {
  return <Skeleton className="h-64 w-full max-w-3xl rounded-lg" />;
}

/** The box plot is a 2:1 view box; the skeleton holds the same box, so the chart does not shift the page. */
function BoxPlotLoading() {
  return (
    <div className="min-w-0 overflow-x-auto">
      <Skeleton className="aspect-2/1 w-full max-w-3xl min-w-120 rounded-lg" />
    </div>
  );
}

export const LazyFrequencyBarChart = dynamic(
  () =>
    import("./frequency-bar-chart").then((module) => module.FrequencyBarChart),
  { ssr: false, loading: ChartLoading },
);

export const LazyDeltaBoxPlot = dynamic(
  () => import("./delta-box-plot").then((module) => module.DeltaBoxPlot),
  { ssr: false, loading: BoxPlotLoading },
);
