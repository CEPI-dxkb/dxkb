import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface GridUpdatedButtonProps {
  /** `dataUpdatedAt` of the list's query; undefined before the first read. */
  updatedAt: number | undefined;
  refreshing: boolean;
  onRefresh: () => void;
  /** How often the list reads itself, for the tooltip; unset for a list that does not poll. */
  pollSeconds?: number;
  /**
   * Refuses a click, as while a read is in flight (Jobs). It stays focusable, so a poll that
   * disables it does not drop a keyboard user's focus. Off unless passed.
   */
  disabled?: boolean;
}

/**
 * "Updated 11:36:00 AM" with a refresh icon: the last read's time, and a click re-reads now. Its
 * test id is what the visual spec masks, since the time changes on every run; the Workspace footer
 * draws it too, under the same id.
 */
export function GridUpdatedButton({
  updatedAt,
  refreshing,
  onRefresh,
  pollSeconds,
  disabled = false,
}: GridUpdatedButtonProps) {
  const time = updatedAt ? new Date(updatedAt).toLocaleTimeString() : null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            data-testid="jobs-last-updated"
            aria-label={
              time === null ? "Updated never. Refresh now" : `Updated ${time}. Refresh now`
            }
            aria-busy={refreshing}
            disabled={disabled}
            // Set only while disabled, so a grid that never passes `disabled` keeps its markup.
            focusableWhenDisabled={disabled}
            onClick={onRefresh}
          />
        }
      >
        <RefreshCw
          data-icon="inline-start"
          className={cn(refreshing && "animate-spin")}
        />
        <span className="font-normal text-muted-foreground">Updated</span>
        {/* The space makes the text "Updated 11:36:00 AM", which the name starts with (axe's label-in-name rule);
            the button's gap draws the space between the two boxes either way. */}
        {" "}
        {/* A box at least 96 px wide, so the button's width (and the footer's wrapping) does not depend on the
            time of day: every en-US time fits (the widest, "12:00:00 AM", is about 76 px), and a longer time in
            another locale widens the box instead of spilling out of it. */}
        <span className="inline-block min-w-24 text-left whitespace-nowrap tabular-nums">
          {time}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {pollSeconds === undefined
          ? "Refresh now"
          : `Refresh now (polls every ${String(pollSeconds)} s)`}
      </TooltipContent>
    </Tooltip>
  );
}
