"use client";

import type { ComponentType } from "react";
import dynamic from "next/dynamic";

import { supportsWebGl2 } from "@/lib/interactions/webgl-support";
import type { GraphCanvasProps } from "@/lib/interactions/types";

import { WebGl2Notice } from "./webgl2-notice";

// Sigma 4 throws without WebGL 2 (blanking the view) and its modules read `WebGL2RenderingContext` as they load, so
// the probe runs before the import and the Sigma chunk is never fetched without it. `ssr: false` keeps the probe
// client-side, where it can read `document`.
async function loadGraphCanvas(): Promise<ComponentType<GraphCanvasProps>> {
  if (!supportsWebGl2()) return WebGl2Notice;
  const { SigmaCanvas } = await import("./sigma/sigma-canvas");
  return SigmaCanvas;
}

export const GraphCanvas = dynamic<GraphCanvasProps>(loadGraphCanvas, {
  ssr: false,
  loading: () => (
    <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
      Loading graph…
    </div>
  ),
});
