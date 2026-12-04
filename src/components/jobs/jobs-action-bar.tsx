"use client";

import { Eye, FolderOpen, StopCircle, RotateCcw, Bug, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "@/lib/jobs/constants";

interface ActionConfig {
  id: string;
  label: string;
  icon: LucideIcon;
  isVisible: (jobs: JobListItem[]) => boolean;
  isDisabled?: (jobs: JobListItem[]) => boolean;
  tooltip?: string;
}

const actionConfig: ActionConfig[] = [
  {
    id: "view",
    label: "VIEW",
    icon: Eye,
    isVisible: (jobs) => jobs.length === 1,
  },
  {
    id: "rerun",
    label: "RERUN",
    icon: RotateCcw,
    // A run's parameters are not in the runs list, so there is nothing to refill the form from.
    isVisible: (jobs) => jobs.length === 1 && !jobs[0].externalRun,
  },
  {
    id: "show",
    label: "SHOW",
    icon: FolderOpen,
    isVisible: (jobs) =>
      jobs.length === 1 && !!jobs[0].output_path,
  },
  {
    id: "report",
    label: "REPORT ISSUE",
    icon: Bug,
    isVisible: (jobs) => jobs.length === 1,
    isDisabled: () => true,
    tooltip: "Coming soon",
  },
  {
    id: "kill",
    label: "KILL",
    icon: StopCircle,
    isVisible: (jobs) =>
      jobs.length >= 1 &&
      jobs.every((j) => activeJobStatuses.includes(j.status)),
  },
];

interface JobsActionBarProps {
  selection: JobListItem[];
  loadingActionIds?: string[];
  onAction: (actionId: string, selection: JobListItem[]) => void;
}

export function JobsActionBar({
  selection,
  loadingActionIds,
  onAction,
}: JobsActionBarProps) {
  const visibleActions = actionConfig.filter((action) =>
    action.isVisible(selection),
  );
  const isLoading = (id: string) => loadingActionIds?.includes(id) ?? false;

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-1">
        {visibleActions.map((action) => {
          const Icon = action.icon;
          const loading = isLoading(action.id);
          const disabled =
            loading || (action.isDisabled?.(selection) ?? false);

          const button = (
            <Button
              key={action.id}
              variant="secondary"
              size="tile"
              className="w-full whitespace-normal"
              disabled={disabled}
              onClick={() => { onAction(action.id, selection); }}
            >
              {loading ? (
                <Spinner className="size-4 shrink-0" />
              ) : (
                <Icon className="size-4 shrink-0" />
              )}
              <span className="text-center text-2xs leading-none font-medium text-wrap">
                {action.label}
              </span>
            </Button>
          );

          if (action.tooltip) {
            return (
              <Tooltip key={action.id}>
                <TooltipTrigger render={<div />}>
                  {button}
                </TooltipTrigger>
                <TooltipContent side="left">
                  {action.tooltip}
                </TooltipContent>
              </Tooltip>
            );
          }

          return button;
        })}
      </div>
    </TooltipProvider>
  );
}
