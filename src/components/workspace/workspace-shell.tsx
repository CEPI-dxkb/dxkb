"use client";

import type { ReactNode } from "react";
import { DetailEmptyState } from "@/components/detail-panel/detail-empty-state";
import {
  ActionPanelShell,
  useStackedLayout,
} from "@/components/shared/grid/action-panel-shell";
import { workspacePanelIds } from "@/constants/workspace-panels";
import { useWorkspacePanel } from "@/contexts/workspace-panel-context";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { useUiPreference } from "@/lib/ui-preferences/provider";
import { LazyWorkspacePanel } from "./lazy-workspace-panel";

/**
 * The table's minimum width beside the open panel, where the row holds it beside the panel's 340px
 * minimum (a 900px row): Filters, Columns and More as icons with the search at its kit width. In a
 * narrower row (a small window, or the docked copilot chat taking 420px of a wide one) the table
 * keeps `narrowRowTableMinSize`, so the panel still opens. The toolbar keeps one line either way
 * (`GridToolbar`'s `oneLine` folds its controls), so the panel never moves the rows.
 */
const tableMinSize = "560px";
const narrowRowTableMinSize = "30%";

/**
 * Below `md` the panel opens under the table, full width, as on the collection pages
 * (`ResourceWorkspace`'s stacked sizes). Its own panel id gives the library's layout cache a key of
 * its own, so the stacked split never strands the side-by-side one, and the stacked split is never
 * saved (the group is not resizable there).
 */
const stackedPanel = {
  id: "workspace-details-stacked",
  bounds: { defaultSize: "45%", minSize: "25%", maxSize: "60%" },
};

interface WorkspaceShellProps {
  /** The table card. */
  children: ReactNode;
  /** The rail's tiles (`WorkspaceActionBar`), below the panel toggle. */
  tiles: ReactNode;
  selectedItems: WorkspaceItem[];
  memberCountByPath?: Record<string, number>;
  favoritePaths?: string[];
  /** A public workspace: the panel changes nothing. */
  readOnly?: boolean;
  /** Bumped by an Enter-opened preview: the panel's heading takes focus. */
  openRequest?: number;
  /** Bumped by every open of a file: the panel's Preview section opens if it was collapsed. */
  previewRequest?: number;
}

/**
 * The Workspace's table beside one `ActionPanelShell` card (the rail, then the details panel),
 * as on Jobs and the collections. The open state lives in `WorkspacePanelContext`: a selection
 * opens the panel unless the user hid it with the toggle, and the toggle records that choice. The
 * split is saved per device (`workspacePanelLayout`), only for a user resize of the open panel.
 * Below `md` the shell stacks (`stackedPanel`).
 */
export function WorkspaceShell({
  children,
  tiles,
  selectedItems,
  memberCountByPath,
  favoritePaths,
  readOnly = false,
  openRequest,
  previewRequest,
}: WorkspaceShellProps) {
  const { setPanelManuallyHidden, panelExpanded, setPanelExpanded } =
    useWorkspacePanel();
  const [savedLayout, setSavedLayout] = useUiPreference("workspacePanelLayout");
  const stacked = useStackedLayout();

  return (
    <ActionPanelShell
      open={panelExpanded}
      onOpenChange={(open, reason) => {
        setPanelExpanded(open);
        if (reason === "toggle") setPanelManuallyHidden(!open);
      }}
      openRequest={openRequest}
      tiles={tiles}
      panel={
        <LazyWorkspacePanel
          selection={selectedItems}
          memberCountByPath={memberCountByPath}
          favoritePaths={favoritePaths}
          readOnly={readOnly}
          previewRequest={previewRequest}
        />
      }
      emptyPanel={<DetailEmptyState message="Select an item to view details" />}
      panelHasContent={selectedItems.length > 0}
      panelBounds={
        stacked
          ? stackedPanel.bounds
          : {
              defaultSize: `${String(savedLayout[workspacePanelIds.details])}%`,
              minSize: "340px",
              maxSize: "70%",
            }
      }
      panelSize={{
        onCommit: ({ main, detail }) => {
          if (stacked) return;
          setSavedLayout({
            [workspacePanelIds.main]: main,
            [workspacePanelIds.details]: detail,
          });
        },
      }}
      mainPanelId={workspacePanelIds.main}
      // The table's minimum is a width: side by side only.
      mainMinSize={stacked ? undefined : tableMinSize}
      mainMinFallback={stacked ? undefined : narrowRowTableMinSize}
      panelId={stacked ? stackedPanel.id : workspacePanelIds.details}
      narrowLayout={stacked ? "stack" : "none"}
    >
      {children}
    </ActionPanelShell>
  );
}
