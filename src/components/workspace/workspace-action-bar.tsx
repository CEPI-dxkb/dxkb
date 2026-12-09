"use client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import {
  Box,
  Download,
  Trash2,
  Pencil,
  Copy,
  Move,
  Star,
  BookOpen,
  Type,
  Share2,
  Eye,
  Rows3,
  type LucideIcon,
} from "lucide-react";

import { findProtectedFolders } from "@/lib/services/workspace/protected-folders";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

const writePermissions = new Set(["o", "a", "w"]);

export type WorkspaceActionId =
  | "guide"
  | "view"
  | "download"
  | "delete"
  | "rename"
  | "copy"
  | "move"
  | "editType"
  | "viewer3d"
  | "msaViewer"
  | "favorite"
  | "share";

interface ActionConfig {
  id: WorkspaceActionId;
  label: string;
  icon: LucideIcon;
  validTypes: string[] | "*";
  requireWrite?: boolean;
  singleOnly?: boolean;
  disabledWithTooltip?: string;
}

const actionConfig: ActionConfig[] = [
  { id: "guide", label: "GUIDE", icon: BookOpen, validTypes: "*" },
  {
    id: "view",
    label: "VIEW",
    icon: Eye,
    validTypes: ["genome_group"],
    singleOnly: true,
  },
  { id: "download", label: "DOWNLOAD", icon: Download, validTypes: "*" },
  {
    id: "delete",
    label: "DELETE",
    icon: Trash2,
    validTypes: "*",
    requireWrite: true,
  },
  {
    id: "rename",
    label: "RENAME",
    icon: Pencil,
    validTypes: "*",
    requireWrite: true,
    disabledWithTooltip:
      "Rename has been temporarily disabled while we address a technical issue.",
  },
  { id: "copy", label: "COPY", icon: Copy, validTypes: "*" },
  {
    id: "move",
    label: "MOVE",
    icon: Move,
    validTypes: "*",
    requireWrite: true,
  },
  {
    id: "editType",
    label: "EDIT TYPE",
    icon: Type,
    validTypes: "*",
    requireWrite: true,
  },
  {
    id: "viewer3d",
    label: "3D VIEWER",
    icon: Box,
    validTypes: ["pdb"],
    singleOnly: true,
  },
  {
    id: "msaViewer",
    label: "MSA VIEWER",
    icon: Rows3,
    validTypes: ["aligned_protein_fasta", "aligned_dna_fasta"],
    singleOnly: true,
  },
  { id: "favorite", label: "FAVORITE", icon: Star, validTypes: ["folder"] },
  {
    id: "share",
    label: "SHARE",
    icon: Share2,
    validTypes: ["folder"],
    requireWrite: true,
    disabledWithTooltip: "Feature to be implemented later",
  },
];

function getSelectionDisabledTooltip(
  action: ActionConfig,
  selection: WorkspaceItem[],
): string | undefined {
  if (
    action.id === "editType" &&
    selection.some((s) => s.type === "job_result")
  ) {
    return 'Cannot change "job_result" type';
  }
  if (action.id === "delete") {
    const paths = selection
      .map((s) => s.path)
      .filter((p): p is string => Boolean(p));
    if (findProtectedFolders(paths).length > 0) {
      return "This folder is essential to your workspace and cannot be deleted.";
    }
  }
  return undefined;
}

function isActionValidForSelection(
  action: ActionConfig,
  selection: WorkspaceItem[],
): boolean {
  if (action.id === "guide") return true;
  if (selection.length === 0) return false;

  const validTypes =
    action.validTypes === "*" ? null : new Set(action.validTypes);
  const typesMatch =
    validTypes === null || selection.every((s) => validTypes.has(s.type));
  if (!typesMatch) return false;

  if (action.singleOnly && selection.length > 1) return false;

  if (action.requireWrite) {
    const hasWrite = selection.every((s) =>
      writePermissions.has(s.permissions?.user ?? ""),
    );
    if (!hasWrite) return false;
  }

  return true;
}

export interface WorkspaceActionBarProps {
  selection: WorkspaceItem[];
  workspaceGuideUrl: string;
  currentPath?: string;
  disabledActionIds?: WorkspaceActionId[];
  loadingActionIds?: WorkspaceActionId[];
  isCurrentSelectionFavorite?: boolean;
  readOnly?: boolean;
  onAction?: (actionId: WorkspaceActionId, selection: WorkspaceItem[]) => void;
}

// The MSA viewer only reads the file, so a read-only (public) workspace keeps it.
const readOnlyAllowedActions = new Set([
  "guide",
  "view",
  "download",
  "msaViewer",
]);

export function WorkspaceActionBar({
  selection,
  workspaceGuideUrl,
  disabledActionIds,
  loadingActionIds,
  isCurrentSelectionFavorite = false,
  readOnly = false,
  onAction,
}: WorkspaceActionBarProps) {
  const visibleActions = actionConfig.filter((action) => {
    if (readOnly && !readOnlyAllowedActions.has(action.id)) return false;
    return isActionValidForSelection(action, selection);
  });
  const isDisabled = (actionId: WorkspaceActionId) =>
    disabledActionIds?.includes(actionId) ?? false;
  const isLoading = (actionId: WorkspaceActionId) =>
    loadingActionIds?.includes(actionId) ?? false;
  const isPermanentlyDisabled = (action: ActionConfig) =>
    !!action.disabledWithTooltip;

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-1">
        {visibleActions.map((action) => {
          const Icon = action.icon;
          const showSpinner = isLoading(action.id);
          const isFavoriteAction = action.id === "favorite";
          const showFilledStar =
            isFavoriteAction && isCurrentSelectionFavorite && !showSpinner;
          const dynamicTooltip = getSelectionDisabledTooltip(action, selection);
          const tooltipText = action.disabledWithTooltip ?? dynamicTooltip;
          const disabled =
            isDisabled(action.id) ||
            isPermanentlyDisabled(action) ||
            !!dynamicTooltip;
          const buttonEl = (
            <Button
              key={action.id}
              variant="secondary"
              size="tile"
              className="w-full"
              disabled={disabled}
              onClick={() =>
                action.id === "guide"
                  ? window.open(
                      workspaceGuideUrl,
                      "_blank",
                      "noopener,noreferrer",
                    )
                  : onAction?.(action.id, selection)
              }
            >
              {showSpinner ? (
                <Spinner className="size-4 shrink-0" />
              ) : showFilledStar ? (
                <Star className="size-4 shrink-0 fill-current" />
              ) : (
                <Icon className="size-4 shrink-0" />
              )}
              <span className="text-[9px] leading-tight font-medium">
                {action.label}
              </span>
            </Button>
          );
          return tooltipText && disabled ? (
            <Tooltip key={action.id}>
              <TooltipTrigger
                render={
                  <span className="inline-flex w-full cursor-not-allowed">
                    {buttonEl}
                  </span>
                }
              />
              <TooltipContent side="left">
                <p>{tooltipText}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            buttonEl
          );
        })}
      </div>
    </TooltipProvider>
  );
}
