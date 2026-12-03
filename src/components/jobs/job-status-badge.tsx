"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { statusConfig } from "@/lib/jobs/constants";
import { cn } from "@/lib/utils";

function configOf(status: string) {
  return statusConfig[status] as (typeof statusConfig)[string] | undefined;
}

/** A status's label; a status the app does not know is shown as its raw value. */
export function jobStatusLabel(status: string): string {
  return configOf(status)?.label ?? status;
}

/**
 * A job's status as an outline badge, read as "Job status: …". It is plain text, not a live region: the job page
 * announces a change of status through its one `JobStatusAnnouncement`, which outlives the header this badge sits in.
 * The span is a flex box so the badge's own line box adds nothing to the line it sits in; a caller that needs space
 * around the badge passes it as `className` (the margin sits on this one span, with no wrapper of its own).
 */
export function JobStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const config = configOf(status);
  const Icon = config?.icon ?? CircleHelp;
  return (
    <span className={cn("flex shrink-0 self-center", className)}>
      <Badge variant="outline">
        <Icon
          data-icon="inline-start"
          aria-hidden="true"
          className={config?.className}
        />
        <span className="sr-only">Job status: </span>
        {jobStatusLabel(status)}
      </Badge>
    </span>
  );
}

/**
 * The job page's one live region for the job's status (`role="status"`, polite, visually hidden). It is empty until
 * the status changes from the first one it is given (`undefined`, while the job loads, is not a status), then says
 * "Job status: …" for the current one, so a screen reader hears the job finish and never hears the status the page
 * opened on. Render it where it stays mounted across every state of the page.
 */
export function JobStatusAnnouncement({
  status,
}: {
  status: string | undefined;
}) {
  // The status this region last saw, and whether a known status has changed since; adjusted during render, as
  // React's "storing information from previous renders" pattern does, so the text lands in the same commit.
  const [seen, setSeen] = useState(status);
  const [changed, setChanged] = useState(false);
  if (status !== seen) {
    setSeen(status);
    if (seen !== undefined) setChanged(true);
  }
  return (
    <div role="status" data-slot="job-status-live-region" className="sr-only">
      {changed && status !== undefined
        ? `Job status: ${jobStatusLabel(status)}`
        : null}
    </div>
  );
}
