"use client";

import { forwardRef, type RefObject } from "react";
import {
  Box,
  Copy,
  Download,
  Eye,
  Move,
  Pencil,
  Rows3,
  Share2,
  Star,
  Trash2,
  Type,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import { RailTile, railBadge } from "@/components/shared/grid/action-rail";
import { TooltipProvider } from "@/components/ui/tooltip";
import { formatInteger } from "@/lib/number-format";
import { cn } from "@/lib/utils";
import { findProtectedFolders } from "@/lib/services/workspace/protected-folders";
import {
  canEditWorkspaceItem,
  isUnownedWorkspace,
} from "@/lib/services/workspace/helpers";
import { shareBlockedReason } from "@/lib/services/workspace/share-rules";
import {
  downloadableItems,
  downloadBlockedReason,
} from "@/lib/services/workspace/download-rules";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";

export type WorkspaceActionId =
  | "view"
  | "viewer3d"
  | "msaViewer"
  | "download"
  | "copy"
  | "move"
  | "rename"
  | "editType"
  | "favorite"
  | "share"
  | "delete";

type Selection = readonly WorkspaceItem[];

export interface WorkspaceActionConfig {
  id: WorkspaceActionId;
  label: string;
  icon: LucideIcon;
  /** Why the action cannot run on `selection`; `null` when it can. */
  disabledReason: (selection: Selection) => string | null;
  /** Runs in a public (read-only) workspace: it only reads what is selected. */
  readOnlyAllowed?: boolean;
  destructive?: boolean;
  onlyWhenListingWorkspaces?: boolean;
  /** The items the tile acts on, for its bubble and "N selected". */
  counts?: (selection: Selection) => Selection;
}

const editReason = "Select items you can edit";
const readOnlyReason = `${publicWorkspacesLabel} are read-only`;

function canEditAll(selection: Selection): boolean {
  return selection.length > 0 && selection.every(canEditWorkspaceItem);
}

function removalBlockedReason(
  selection: Selection,
  verb: "delete" | "move",
): string | null {
  if (!canEditAll(selection)) return editReason;
  return selection.some(isUnownedWorkspace)
    ? `Only a workspace's owner can ${verb} it`
    : null;
}

/** A viewer opens one item of its types: more than one asks for one, ahead of the type. */
function oneOf(types: readonly string[], typeReason: string) {
  return (selection: Selection): string | null => {
    if (selection.length > 1) return "Select one item";
    return selection.length === 1 && types.includes(selection[0].type)
      ? null
      : typeReason;
  };
}

export const workspaceActions: readonly WorkspaceActionConfig[] = [
  {
    id: "view",
    label: "View",
    icon: Eye,
    readOnlyAllowed: true,
    disabledReason: oneOf(["genome_group"], "Select one genome group"),
  },
  {
    id: "viewer3d",
    label: "3D viewer",
    icon: Box,
    disabledReason: oneOf(["pdb"], "Select one PDB file"),
  },
  {
    id: "msaViewer",
    label: "MSA viewer",
    icon: Rows3,
    readOnlyAllowed: true,
    disabledReason: oneOf(
      ["aligned_protein_fasta", "aligned_dna_fasta"],
      "Select one aligned FASTA file",
    ),
  },
  {
    id: "download",
    label: "Download",
    icon: Download,
    readOnlyAllowed: true,
    counts: downloadableItems,
    disabledReason: downloadBlockedReason,
  },
  {
    id: "copy",
    label: "Copy",
    icon: Copy,
    disabledReason: (selection) =>
      selection.length > 0 ? null : "Select items to copy",
  },
  {
    id: "move",
    label: "Move",
    icon: Move,
    disabledReason: (selection) => removalBlockedReason(selection, "move"),
  },
  {
    id: "rename",
    label: "Rename",
    icon: Pencil,
    disabledReason: () =>
      "Rename has been temporarily disabled while we address a technical issue.",
  },
  {
    id: "editType",
    label: "Edit type",
    icon: Type,
    disabledReason: (selection) => {
      if (selection.some((item) => item.type === "job_result")) {
        return 'Cannot change "job_result" type';
      }
      return canEditAll(selection) ? null : editReason;
    },
  },
  {
    id: "favorite",
    label: "Favorite",
    icon: Star,
    disabledReason: (selection) =>
      selection.length > 0 && selection.every((item) => item.type === "folder")
        ? null
        : "Only folders can be favorites",
  },
  {
    id: "share",
    label: "Share",
    icon: Share2,
    onlyWhenListingWorkspaces: true,
    disabledReason: shareBlockedReason,
  },
  {
    id: "delete",
    label: "Delete",
    icon: Trash2,
    destructive: true,
    disabledReason: (selection) => {
      const paths = selection.map((item) => item.path).filter(Boolean);
      if (findProtectedFolders(paths).length > 0) {
        return "This folder is essential to your workspace and cannot be deleted.";
      }
      return removalBlockedReason(selection, "delete");
    },
  },
];

export function visibleWorkspaceActions(
  listsWorkspaces: boolean,
): readonly WorkspaceActionConfig[] {
  return workspaceActions.filter(
    (action) => action.onlyWhenListingWorkspaces !== true || listsWorkspaces,
  );
}

/** Why `action` cannot run on `selection` here; `null` when it can. A public workspace allows only reading. */
export function workspaceActionBlockedReason(
  action: WorkspaceActionConfig,
  selection: Selection,
  { readOnly }: { readOnly: boolean },
): string | null {
  if (readOnly && action.readOnlyAllowed !== true) return readOnlyReason;
  return action.disabledReason(selection);
}

function selectedNoteFor(acted: number, selected: number): string {
  const total = `${formatInteger(selected)} selected`;
  return acted === selected ? total : `${formatInteger(acted)} of ${total}`;
}

/** The Favorite tile's star while the selected folder is a favorite. */
const FilledStar = forwardRef<SVGSVGElement, LucideProps>(
  function FilledStar(props, ref) {
    return (
      <Star ref={ref} {...props} className={cn(props.className, "fill-current")} />
    );
  },
);

export interface WorkspaceActionBarProps {
  selection: WorkspaceItem[];
  loadingActionIds?: readonly WorkspaceActionId[];
  /** Tiles whose dialog is still loading its chunk: a spinner, and still usable. */
  busyActionIds?: readonly WorkspaceActionId[];
  isCurrentSelectionFavorite?: boolean;
  readOnly?: boolean;
  /** The page lists workspaces (the signed-in user's workspace list), the only place Share applies. */
  listsWorkspaces?: boolean;
  onAction?: (actionId: WorkspaceActionId, selection: WorkspaceItem[]) => void;
  /** The pointer entered, or focus reached, a tile that can run: what it opens can start loading. */
  onActionIntent?: (actionId: WorkspaceActionId) => void;
  /** The tiles a dialog hands focus back to when it closes (`finalFocus`). */
  actionRefs?: Partial<
    Record<WorkspaceActionId, RefObject<HTMLButtonElement | null>>
  >;
}

export function WorkspaceActionBar({
  selection,
  loadingActionIds,
  busyActionIds,
  isCurrentSelectionFavorite = false,
  readOnly = false,
  listsWorkspaces = false,
  onAction,
  onActionIntent,
  actionRefs,
}: WorkspaceActionBarProps) {
  return (
    <TooltipProvider>
      {/* The rail that holds the tiles (`ActionRail`) makes them its "Actions" group. A row below
         `md`, where the shell stacks and the rail is a row under the table (as `SearchActionBar`). */}
      <div className="flex flex-col items-center gap-1 max-md:flex-row">
        {visibleWorkspaceActions(listsWorkspaces).map((action) => {
          const disabledReason = workspaceActionBlockedReason(
            action,
            selection,
            { readOnly },
          );
          const counted =
            disabledReason === null
              ? action.counts?.(selection).length
              : undefined;
          // A blocked tile cannot open what its action loads, so hovering or focusing it starts nothing.
          const intent =
            disabledReason === null
              ? () => {
                  onActionIntent?.(action.id);
                }
              : undefined;
          return (
            <RailTile
              key={action.id}
              ref={actionRefs?.[action.id]}
              onPointerEnter={intent}
              onFocus={intent}
              label={action.label}
              icon={
                action.id === "favorite" && isCurrentSelectionFavorite
                  ? FilledStar
                  : action.icon
              }
              disabledReason={disabledReason}
              destructive={action.destructive}
              badge={counted === undefined ? null : railBadge(counted, false)}
              selectedNote={
                counted === undefined
                  ? undefined
                  : selectedNoteFor(counted, selection.length)
              }
              loading={loadingActionIds?.includes(action.id) ?? false}
              busy={busyActionIds?.includes(action.id) ?? false}
              onClick={() => {
                onAction?.(action.id, selection);
              }}
            />
          );
        })}
      </div>
    </TooltipProvider>
  );
}
