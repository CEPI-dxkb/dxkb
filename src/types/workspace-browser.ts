import type { workspaceSortFields } from "@/constants/workspace-sort";

export type WorkspaceViewMode = "home" | "shared" | "public";

/**
 * What opened a Workspace item: Enter on the table's cursor row (`"keyboard"`), or a double-click
 * or a click on its name link (`"pointer"`). An Enter-opened preview moves focus to the details
 * panel's heading.
 */
export type WorkspaceOpenSource = "keyboard" | "pointer";

export type SortField = (typeof workspaceSortFields)[number];
export type SortDirection = "asc" | "desc";

export interface WorkspaceSortConfig {
  field: SortField;
  direction: SortDirection;
}
