"use client";

import { useEffect, useRef, useState } from "react";
import {
  MSAViewer,
  resolveTheme,
  type MsaSelection,
  type MsaViewModel,
} from "react-msaview";

import { useAppliedTheme } from "@/components/genome-browser/use-applied-theme";

import type { MsaControls, MsaSelectionInfo } from "./msa-controls";
import { defaultSchemeFor } from "./msa-schemes";

export interface MsaPanelProps {
  /** Aligned FASTA text. */
  msa: string;
  /** Newick text; leave out for an alignment-only view. */
  tree?: string;
  /** DNA/RNA alignment: use a nucleotide color scheme. */
  nucleotide: boolean;
  /** Called after the model exists and again after every remount (new `msa` or `tree` text). */
  onReady?: (controls: MsaControls) => void;
  onSelectionChange?: (selection: MsaSelectionInfo | undefined) => void;
}

const alignmentSurfaceSelector = '[data-testid="msa_canvas"]';

/**
 * The toolbar's handle on one model. `isDark` is read at export time, so a
 * theme switched after the model was built still reaches the SVG.
 */
function createControls(
  model: MsaViewModel,
  isDark: () => boolean,
): MsaControls {
  return {
    zoomIn() {
      model.zoomIn();
    },
    zoomOut() {
      model.zoomOut();
    },
    fit() {
      model.fit();
    },
    setScheme(scheme) {
      model.setResidueScale({ scheme });
    },
    setTrackShown(track, shown) {
      model.setTracksShown([track], shown);
    },
    exportSvg(scope) {
      return model.exportSVG({
        theme: resolveTheme(isDark() ? "dark" : "light"),
        exportType: scope,
        includeMinimap: false,
        includeTracks: true,
      });
    },
    clearSelection() {
      model.clearSelection();
    },
    rowNames() {
      return [...model.rowNames];
    },
  };
}

function toSelectionInfo(
  selection: MsaSelection | undefined,
): MsaSelectionInfo | undefined {
  if (!selection) return undefined;
  const { start, end, rows } = selection;
  return rows ? { start, end, rows: [...rows] } : { start, end };
}

/**
 * react-msaview gives its alignment surface an `aria-label` but no role, which
 * axe reports as `aria-prohibited-attr`. The surface is a focusable widget that
 * handles its own keys (arrows, +/-, 0, Home, End, Escape), which is what
 * `application` means, and the library offers no prop for it, so the role is
 * set on its DOM from outside once the viewer has drawn the surface. React
 * does not manage the attribute, so it survives the viewer's re-renders.
 */
function giveSurfaceApplicationRole(host: HTMLElement): () => void {
  function apply(): boolean {
    const surface = host.querySelector(alignmentSurfaceSelector);
    if (!surface) return false;
    surface.setAttribute("role", "application");
    return true;
  }
  if (apply()) return () => undefined;
  const observer = new MutationObserver(() => {
    if (apply()) observer.disconnect();
  });
  observer.observe(host, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
  };
}

/**
 * Fills its parent. The parent must give the host a definite height (a 0 px
 * host renders nothing). Load it through `LazyMsaPanel` so react-msaview, MUI,
 * emotion and mobx stay in a lazy chunk.
 */
export default function MsaPanel({
  msa,
  tree,
  nucleotide,
  onReady,
  onSelectionChange,
}: MsaPanelProps) {
  const host = useRef<HTMLDivElement>(null);
  const model = useRef<MsaViewModel | undefined>(undefined);
  const [height, setHeight] = useState<number>();
  const dark = useAppliedTheme()?.endsWith("-dark") ?? false;
  const darkRef = useRef(dark);

  useEffect(() => {
    darkRef.current = dark;
  }, [dark]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.height);
      // A host hidden for a moment reports 0; keep the viewer (and its model).
      if (next <= 0) return;
      setHeight(next);
      // availableHeight makes the viewer fill exactly this height and drops
      // its own drag-to-resize handle.
      model.current?.setAvailableHeight(next);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  // A new msa or tree remounts the viewer, which draws a new surface.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    return giveSurfaceApplicationRole(element);
  }, [msa, tree]);

  return (
    // `isolate` keeps react-msaview's z-indexes (the minimap's scroll thumb and
    // the tree's blocks at 100, its hover canvases at 1000) inside the viewer,
    // so they cannot paint over popups, menus and dialogs portaled to body.
    <div
      ref={host}
      className="isolate size-full min-h-0 overflow-hidden"
      data-testid="msa-panel"
    >
      {height ? (
        <MSAViewer
          msa={msa}
          tree={tree}
          height={height}
          hideHeader
          theme={dark ? "dark" : "light"}
          residues={{
            encoding: {
              fill: { scale: { scheme: defaultSchemeFor(nucleotide) } },
            },
          }}
          onModel={(created) => {
            model.current = created;
            created.setAvailableHeight(height);
            created.setTracksShown(["position-ruler"], true);
            onReady?.(createControls(created, () => darkRef.current));
          }}
          onSelectionChange={
            onSelectionChange
              ? (selection) => {
                  onSelectionChange(toSelectionInfo(selection));
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
