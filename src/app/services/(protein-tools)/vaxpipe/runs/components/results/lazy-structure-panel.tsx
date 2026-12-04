"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * The structure panel in its own chunk, so the run page does not ship the
 * Mol* viewer's hook and skin (Mol* itself loads later still, through
 * `molstar-loader.ts`). `ssr: false`: it needs WebGL and data read in the
 * browser. `__tests__/results-lazy-imports.test.ts` keeps the shell from
 * importing the panel any other way.
 */
function StructurePanelLoading() {
  return <Skeleton className="h-96 w-full rounded-lg" />;
}

export const LazyStructurePanel = dynamic(
  () => import("./structure-panel").then((module) => module.StructurePanel),
  { ssr: false, loading: StructurePanelLoading },
);
