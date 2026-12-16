"use client";

import dynamic from "next/dynamic";

import { Spinner } from "@/components/ui/spinner";
import { buildWorkspaceStructureSource } from "@/lib/protein-structure-view/source";
import { cn } from "@/lib/utils";

// Panels start hidden so it is just the model; the viewer's "Toggle Controls
// Panel" button brings in the structure tools and sequence. The state tree and
// log stay out: with all four the model shrinks to a 258px strip in a viewer
// this size.
const layout = {
  showControls: false,
  regionState: {
    left: "hidden",
    top: "full",
    right: "full",
    bottom: "hidden",
  },
  // A static structure in a small viewer needs reset, screenshot, the panels
  // and expand; the rest is for the full viewers (and Animation says "No
  // trajectory to animate" here).
  hideControls: ["settings", "illumination", "selectionMode", "animation", "xr"],
} as const;

// Mol* is a large chunk and needs WebGL, so it loads in the browser when a
// structure is chosen, not with the page.
const StructureSourceViewer = dynamic(
  () =>
    import("@/components/workspace/file-viewer/viewers/structure-source-viewer").then(
      (module) => module.StructureSourceViewer,
    ),
  {
    ssr: false,
    loading: () => (
      // The same height as the viewer, so the card is already its final size
      // while Mol* loads.
      <div className="flex h-80 items-center justify-center gap-2 text-sm text-muted-foreground md:h-96">
        <Spinner className="size-4" />
        Loading structure viewer...
      </div>
    ),
  },
);

/**
 * A 3D preview of the chosen workspace PDB in the shared Mol* viewer with its
 * panels hidden. Without a structure it is an empty frame of the same size
 * saying why, so the page does not move when one is chosen; on narrow screens
 * that frame is left out.
 */
export function StructurePreview({
  path,
  emptyMessage,
  className,
}: {
  path: string | null;
  emptyMessage: string;
  className?: string;
}) {
  const source = path ? buildWorkspaceStructureSource(path) : null;
  return (
    <section
      aria-label="Structure preview"
      className={cn(
        "self-start overflow-hidden rounded-xl border border-foreground/25 bg-background shadow-sm",
        !source && "hidden md:block",
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-foreground/20 bg-foreground/10 px-4 py-2">
        <h3 className="truncate font-semibold">
          {source?.label ?? "Structure preview"}
        </h3>
        <p className="text-sm text-muted-foreground">
          Interactive 3D molecular viewer
        </p>
      </div>
      <div className="relative h-80 md:h-96">
        {source ? (
          <StructureSourceViewer
            source={source}
            layout={layout}
            // `isolate` keeps Mol*'s overlays below the navbar's popups, until the
          // viewer is expanded (then it covers the screen).
          containerClassName="isolate size-full viewer-expands-over-page viewer-flush"
          />
        ) : (
          <p className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </p>
        )}
      </div>
      <p className="border-t border-foreground/20 bg-foreground/10 px-4 py-2 text-sm text-muted-foreground">
        Left-drag to rotate · Scroll to zoom · Right-drag to pan
      </p>
    </section>
  );
}
