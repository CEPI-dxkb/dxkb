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
 * The table's minimum width beside the open panel, which fits a 900px row at the panel's 340px
 * minimum. In a narrower row (a small window, or the docked copilot chat's 420px) the table keeps
 * `narrowRowTableMinSize`, so the panel still opens.
 */
const tableMinSize = "560px";
const narrowRowTableMinSize = "30%";

/**
 * Below `md` the panel opens under the table, as on the collection pages. Its own panel id keys the
 * library's layout cache separately, so the stacked split never strands the side-by-side one (and
 * is never saved).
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
 * The Workspace's table beside one `ActionPanelShell` card, as on Jobs and the collections. A
 * selection opens the panel (state in `WorkspacePanelContext`) unless the user hid it with the
 * toggle; the split is saved per device, only for a user resize of the open panel.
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
