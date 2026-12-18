"use client";

import { Cuboid } from "lucide-react";

import { ViewerTopBar } from "@/components/viewer/viewer-top-bar";
import { buildWorkspaceStructureSource } from "@/lib/protein-structure-view/source";
import { readRouteParamSegments } from "@/lib/views/route-params";
import { StructureSourceViewer } from "@/components/workspace/file-viewer/viewers/structure-source-viewer";
import type { MolstarLayoutSpec } from "@/components/workspace/file-viewer/viewers/use-molstar-plugin";

interface StructureViewerProps {
  /** The route's catch-all segments, still percent-encoded as Next gives them. */
  path?: string[];
}

const fullLayout: MolstarLayoutSpec = {
  showControls: true,
  regionState: "full",
};

/** The client half of `/viewer/structure/…`; `page.tsx` gives it the route's path and the tab title. */
export function StructureViewer({ path }: StructureViewerProps) {
  // A catch-all param arrives percent-encoded per segment;
  // `readRouteParamSegments` undoes it (route handlers must not).
  const filePath = readRouteParamSegments(path ?? [], "page").join("/");
  const source = filePath ? buildWorkspaceStructureSource(filePath) : undefined;

  if (!source) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        No file path provided.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <ViewerTopBar
        icon={<Cuboid className="size-4" aria-hidden="true" />}
        title={source.label}
        titleAttr={filePath}
      />

      <div className="relative min-h-0 flex-1">
        {/* `isolate` keeps Mol*'s z-1000+ overlays below the navbar's z-50 popups. */}
        <StructureSourceViewer
          source={source}
          layout={fullLayout}
          containerClassName="isolate size-full"
        />
      </div>
    </div>
  );
}
