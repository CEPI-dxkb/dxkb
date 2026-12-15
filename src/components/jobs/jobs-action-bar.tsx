"use client";

import type { Ref } from "react";
import {
  Bug,
  Eye,
  FolderOpen,
  OctagonX,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import { RailTile, railBadge } from "@/components/shared/grid/action-rail";
import { TooltipProvider } from "@/components/ui/tooltip";
import { activeJobStatuses } from "@/lib/jobs/constants";
import { formatInteger } from "@/lib/number-format";
import type { JobListItem } from "@/types/workspace";

export type JobsActionId = "view" | "rerun" | "show" | "report" | "kill";

interface ActionConfig {
  id: JobsActionId;
  label: string;
  icon: LucideIcon;
  /** Why the action cannot run on `jobs`; `null` when it can. */
  disabledReason: (jobs: JobListItem[]) => string | null;
  /** What the tile does when its label does not say. */
  hint?: (jobs: JobListItem[]) => string | undefined;
  destructive?: boolean;
  /** The tile counts the jobs it acts on (its bubble and "(N selected)"). */
  counts?: boolean;
}

function oneJob(jobs: JobListItem[]): string | null {
  return jobs.length === 1 ? null : "Select one job";
}

/** Every tile is always listed; one the selection blocks is disabled in place with its reason. */
const actionConfig: ActionConfig[] = [
  {
    id: "view",
    label: "View",
    icon: Eye,
    disabledReason: oneJob,
    hint: (jobs) =>
      jobs.length === 1 && jobs[0].externalRun
        ? "Open the Vaxpipe run page"
        : undefined,
  },
  {
    id: "rerun",
    label: "Rerun",
    icon: RotateCcw,
    // A run's parameters are not in the runs list, so there is nothing to refill the form from.
    disabledReason: (jobs) =>
      oneJob(jobs) ??
      (jobs[0].externalRun ? "Vaxpipe runs cannot be rerun here" : null),
  },
  {
    id: "show",
    label: "Show folder",
    icon: FolderOpen,
    disabledReason: (jobs) =>
      oneJob(jobs) ??
      (jobs[0].output_path ? null : "This job has no output folder yet"),
  },
  {
    id: "report",
    label: "Report issue",
    icon: Bug,
    disabledReason: () => "Coming soon",
  },
  {
    id: "kill",
    label: "Kill",
    icon: OctagonX,
    destructive: true,
    counts: true,
    disabledReason: (jobs) =>
      jobs.length > 0 && jobs.every((job) => activeJobStatuses.includes(job.status))
        ? null
        : "Only queued or running jobs can be killed",
  },
];

interface JobsActionBarProps {
  selection: JobListItem[];
  loadingActionIds?: JobsActionId[];
  /** Tiles whose dialog is still loading its chunk: a spinner, and still usable. */
  busyActionIds?: readonly JobsActionId[];
  onAction: (actionId: JobsActionId, selection: JobListItem[]) => void;
  /** The pointer entered, or focus reached, a tile that can run: what it opens can start loading. */
  onActionIntent?: (actionId: JobsActionId) => void;
  /** The Kill tile, where its dialog hands focus back. */
  killTileRef?: Ref<HTMLButtonElement>;
}

export function JobsActionBar({
  selection,
  loadingActionIds,
  busyActionIds,
  onAction,
  onActionIntent,
  killTileRef,
}: JobsActionBarProps) {
  return (
    <TooltipProvider>
      <div className="flex flex-col items-center gap-1 max-md:flex-row">
        {actionConfig.map((action) => {
          const disabledReason = action.disabledReason(selection);
          const counted = action.counts === true && disabledReason === null;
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
              ref={action.id === "kill" ? killTileRef : undefined}
              onPointerEnter={intent}
              onFocus={intent}
              label={action.label}
              icon={action.icon}
              disabledReason={disabledReason}
              hint={action.hint?.(selection)}
              destructive={action.destructive}
              badge={counted ? railBadge(selection.length, false) : null}
              selectedNote={
                counted
                  ? `${formatInteger(selection.length)} selected`
                  : undefined
              }
              loading={loadingActionIds?.includes(action.id) ?? false}
              busy={busyActionIds?.includes(action.id) ?? false}
              onClick={() => {
                onAction(action.id, selection);
              }}
            />
          );
        })}
      </div>
    </TooltipProvider>
  );
}
