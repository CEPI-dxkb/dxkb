"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  createViewerConfig,
  documentViewerTheme,
  loadArchaeopteryx,
  mountArchaeopteryx,
  seedViewerTheme,
  setViewerControlsCollapsed,
  syncViewerTheme,
  type ArchaeopteryxNode,
} from "@/lib/phylogeny/archaeopteryx";
import { formatUserFacingErrorMessage } from "@/lib/utils";

import { ArchaeopteryxLoading } from "./archaeopteryx-loading";

// In a narrow host the floating control panel would cover the tree, so it
// starts collapsed; the host is measured, not the viewport.
const collapsedControlsWidth = 640;

function subscribeSelectionChange(listener: () => void): () => void {
  document.addEventListener("selected_nodes_changed_event", listener);
  return () => {
    document.removeEventListener("selected_nodes_changed_event", listener);
  };
}

interface ArchaeopteryxPhylogenyProps {
  xml: string;
  title: string;
  selectable?: boolean;
  onSelect?: (node: ArchaeopteryxNode | null) => void;
}

export function ArchaeopteryxPhylogeny({
  xml,
  title,
  selectable = false,
  onSelect,
}: ArchaeopteryxPhylogenyProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  const handleSelect = useEffectEvent((node: ArchaeopteryxNode | null) => {
    onSelect?.(node);
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    // A function, so each check after an await reads the current value.
    const isCancelled = () => cancelled;
    let tornDown = false;
    let destroyRenderer: (() => void) | null = null;
    let getSelectedNodes: () => ArchaeopteryxNode[] = () => [];
    let resizeFrame: number | null = null;
    let removeSelectionListener: () => void = () => undefined;
    const isNarrowHost = () => host.clientWidth <= collapsedControlsWidth;
    let narrowHost = false;
    let controlsCollapsedForWidth = false;
    const fitControlsToHost = () => {
      const narrow = isNarrowHost();
      if (narrow === narrowHost) return;
      narrowHost = narrow;
      if (narrow) {
        controlsCollapsedForWidth = setViewerControlsCollapsed(host, true);
      } else if (controlsCollapsedForWidth) {
        controlsCollapsedForWidth = false;
        setViewerControlsCollapsed(host, false);
      }
    };
    // Archaeopteryx follows window resizes only; the host also resizes when the
    // side panel opens or is dragged.
    const resizeObserver = new ResizeObserver(() => {
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        fitControlsToHost();
        window.dispatchEvent(new Event("resize"));
      });
    });

    const teardown = () => {
      if (tornDown) return;
      tornDown = true;
      resizeObserver.disconnect();
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      removeSelectionListener();
      destroyRenderer?.();
    };

    const render = async () => {
      setStatus(undefined);
      host.replaceChildren();

      const archaeopteryx = await loadArchaeopteryx();
      if (isCancelled()) return;

      const tree = archaeopteryx.parsePhyloXML(xml);
      narrowHost = isNarrowHost();
      controlsCollapsedForWidth = narrowHost;
      const config = createViewerConfig({
        selectable,
        collapseControlPanel: narrowHost,
      });
      seedViewerTheme(documentViewerTheme());
      const viewer = mountArchaeopteryx(archaeopteryx, host, tree, config);
      destroyRenderer = viewer.destroy;
      getSelectedNodes = viewer.getSelectedNodes;
      await viewer.ready;
      if (isCancelled()) return;

      syncViewerTheme(host, documentViewerTheme());
      resizeObserver.observe(host);
      setStatus(null);
    };

    const selectionChanged = () => {
      const node = getSelectedNodes().at(-1);
      handleSelect(node && !node.children?.length ? node : null);
    };

    if (selectable) {
      removeSelectionListener = subscribeSelectionChange(selectionChanged);
    }
    void render().catch((cause: unknown) => {
      if (!cancelled) {
        teardown();
        setStatus(
          formatUserFacingErrorMessage(cause, "The tree could not be rendered."),
        );
      }
    });

    return () => {
      cancelled = true;
      teardown();
    };
  }, [selectable, xml]);

  useEffect(() => {
    let themeFrame: number | null = null;
    const updateTheme = () => {
      if (themeFrame !== null) cancelAnimationFrame(themeFrame);
      themeFrame = requestAnimationFrame(() => {
        const host = hostRef.current;
        if (host) syncViewerTheme(host, documentViewerTheme());
      });
    };
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      observer.disconnect();
      if (themeFrame !== null) cancelAnimationFrame(themeFrame);
    };
  }, []);

  if (status) {
    return (
      <div className="grid h-full min-h-64 place-items-center p-6 text-center">
        <div>
          <h2 className="font-semibold text-destructive">
            Phylogeny renderer unavailable
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{status}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="archaeopteryx-dxkb relative h-full min-h-0 overflow-hidden bg-background">
      {status === undefined && (
        <div className="absolute inset-0 z-10 bg-background">
          <ArchaeopteryxLoading />
        </div>
      )}
      {/* No minimum height: Archaeopteryx sizes its canvas to this box and the
          page region never scrolls, so extra height is cut off. */}
      <div
        ref={hostRef}
        className="size-full min-w-0"
        role="group"
        aria-label={`Interactive phylogenetic tree for ${title}`}
      />
    </div>
  );
}
