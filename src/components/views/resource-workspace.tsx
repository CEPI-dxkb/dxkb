"use client";

import { useId, type ReactNode } from "react";
import { DetailEmptyState } from "@/components/detail-panel/detail-empty-state";
import {
  ActionPanelShell,
  useStackedLayout,
} from "@/components/shared/grid/action-panel-shell";
import { useUiPreference } from "@/lib/ui-preferences/provider";

interface ResourceWorkspaceProps {
  /** The table column: a collection's `GridCard`, its toolbar inside it. */
  children: ReactNode;
  sidePanel: ReactNode;
  actionBar?: ReactNode;
  hasSidePanel?: boolean;
  hasActionRail?: boolean;
  /** What the panel says when the toggle opens it with nothing selected. */
  emptySelectionMessage?: string;
  /** Each change opens the panel (`ActionPanelShell`'s `openRequest`). */
  openRequest?: number;
}

/**
 * `panelId` is load-bearing: `ResizablePanelGroup` restores a layout cached per
 * joined panel-id key in preference to `defaultSize`, so a layout whose sizes
 * change must change the key too. The detail panel holds the 68px rail, so the
 * side-by-side minimum is the rail plus a usable body.
 */
const detailPanelSizes = {
  stacked: {
    panelId: "detail-stacked",
    defaultSize: "45%",
    minSize: "25%",
    maxSize: "60%",
  },
  sideBySide: {
    panelId: "detail-side",
    minSize: "340px",
    maxSize: "60%",
  },
} as const;

/**
 * One element tree in both layouts: crossing `md` (`useStackedLayout`) only
 * changes props and `max-md:` classes, because React cannot reconcile a subtree
 * across different ancestor types and a separate narrow tree would discard
 * table and dialog state on every resize.
 */
export function ResourceWorkspace({
  children,
  sidePanel,
  actionBar,
  hasSidePanel = true,
  hasActionRail = true,
  emptySelectionMessage = "Select a row to view details",
  openRequest,
}: ResourceWorkspaceProps) {
  // The library writes a panel's id straight into the DOM, so namespace it to
  // avoid duplicate ids across workspaces.
  const instanceId = useId();
  const [savedDetailSize, setSavedDetailSize] = useUiPreference(
    "resourceDetailPanelSize",
  );
  const isNarrow = useStackedLayout();

  const detailSizes = isNarrow
    ? detailPanelSizes.stacked
    : {
        ...detailPanelSizes.sideBySide,
        defaultSize: `${String(savedDetailSize)}%`,
      };

  return (
    <div
      // Read by tests to tell the responsive modes apart.
      data-layout={isNarrow ? "stacked" : "resizable"}
      className="flex min-h-0 w-full flex-1 overflow-hidden"
    >
      <ActionPanelShell
        tiles={actionBar}
        railHidden={!hasActionRail}
        panel={sidePanel}
        emptyPanel={<DetailEmptyState message={emptySelectionMessage} />}
        panelHasContent={hasSidePanel}
        openRequest={openRequest}
        panelBounds={{
          defaultSize: detailSizes.defaultSize,
          minSize: detailSizes.minSize,
          maxSize: detailSizes.maxSize,
        }}
        panelSize={{
          // `onCommit` only sees a user resize; the stacked split is never
          // remembered.
          onCommit: ({ detail }) => {
            if (!isNarrow) setSavedDetailSize(detail);
          },
        }}
        panelId={`${instanceId}${detailSizes.panelId}`}
        narrowLayout={isNarrow ? "stack" : "none"}
      >
        {/* The table column, the main panel's content. */}
        <div
          data-slot="resource-workspace-main"
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {children}
        </div>
      </ActionPanelShell>
    </div>
  );
}
