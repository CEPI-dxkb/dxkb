"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { jobStatusDisplay } from "@/lib/jobs/constants";
import { cn } from "@/lib/utils";

/**
 * A job's status as an outline badge, plain text, not a live region: the page announces changes through its one
 * `JobStatusAnnouncement`, which outlives this badge's header. The span is `flex` so the badge's line box adds
 * nothing to its line; a caller's spacing goes in `className`, on the span.
 */
export function JobStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const { icon: Icon, className: iconClassName, label } = jobStatusDisplay(status);
  return (
    <span className={cn("flex shrink-0 self-center", className)}>
      <Badge variant="outline">
        <Icon
          data-icon="inline-start"
          aria-hidden="true"
          className={iconClassName}
        />
        <span className="sr-only">Job status: </span>
        {label}
      </Badge>
    </span>
  );
}

/**
 * The job page's one live region for the job's status; it stays empty until the status changes from the first one
 * given (`undefined` while loading is not a status), so a screen reader hears the job finish, not the opening status.
 * Render it where it stays mounted.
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
        ? `Job status: ${jobStatusDisplay(status).label}`
        : null}
    </div>
  );
}
