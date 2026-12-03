import {
  Circle,
  CircleCheck,
  CircleX,
  Clock,
  Loader2,
  SkipForward,
} from "lucide-react";

import type { VaxpipeStepState } from "@/lib/vaxpipe/gowe-types";

const stepStateLabels: Record<VaxpipeStepState, string> = {
  WAITING: "Waiting",
  READY: "Ready",
  DISPATCHED: "Dispatched",
  RUNNING: "Running",
  COMPLETED: "Completed",
  FAILED: "Failed",
  SKIPPED: "Skipped",
};

/** The visible state text of a step; an unknown state is shown as GoWe sent it. */
export function stepStateLabel(
  state: VaxpipeStepState | null,
  rawState: string,
): string {
  if (state) return stepStateLabels[state];
  return rawState || "Unknown";
}

/**
 * A step's state as an icon, following the Copilot plan card. Decorative: the
 * row beside it says the state in words.
 */
export function StepStateIcon({ state }: { state: VaxpipeStepState | null }) {
  switch (state) {
    case "RUNNING":
    case "DISPATCHED":
      return (
        <Loader2
          className="size-4 shrink-0 animate-spin text-info"
          aria-hidden="true"
        />
      );
    case "COMPLETED":
      return (
        <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
      );
    case "FAILED":
      return (
        <CircleX className="size-4 shrink-0 text-destructive" aria-hidden="true" />
      );
    case "SKIPPED":
      return (
        <SkipForward
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      );
    case "WAITING":
    case "READY":
      return (
        <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      );
    case null:
      return (
        <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      );
  }
}
