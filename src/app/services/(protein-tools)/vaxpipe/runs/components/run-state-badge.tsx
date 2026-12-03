import {
  Ban,
  Circle,
  CircleCheck,
  CircleX,
  Clock,
  Loader2,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  normalizeRunState,
  type VaxpipeRunState,
} from "@/lib/vaxpipe/gowe-types";

interface RunStateLook {
  label: string;
  icon: LucideIcon;
  className: string;
  iconClassName?: string;
}

const runStateLooks: Record<VaxpipeRunState, RunStateLook> = {
  PENDING: {
    label: "Pending",
    icon: Clock,
    className: "bg-muted text-muted-foreground",
  },
  RUNNING: {
    label: "Running",
    icon: Loader2,
    className: "bg-info/10 text-info",
    iconClassName: "animate-spin",
  },
  COMPLETED: {
    label: "Completed",
    icon: CircleCheck,
    className: "bg-success/10 text-success",
  },
  FAILED: {
    label: "Failed",
    icon: CircleX,
    className: "bg-destructive/10 text-destructive",
  },
  CANCELLED: {
    label: "Cancelled",
    icon: Ban,
    className: "bg-muted text-muted-foreground",
  },
};

function runStateLook(state: string): RunStateLook {
  const known = normalizeRunState(state);
  if (known) return runStateLooks[known];
  // An unknown state is shown as GoWe sent it.
  return {
    label: state || "Unknown",
    icon: Circle,
    className: "bg-muted text-muted-foreground",
  };
}

/** The text of a run's state badge: the plain word, with no icon. */
export function runStateLabel(state: string): string {
  return runStateLook(state).label;
}

/** A run's state as an icon and a visible label; colour is never the only cue. */
export function RunStateBadge({ state }: { state: string }) {
  const look = runStateLook(state);
  const Icon = look.icon;
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        look.className,
      )}
    >
      <Icon className={cn("size-3.5", look.iconClassName)} aria-hidden="true" />
      {look.label}
    </span>
  );
}
