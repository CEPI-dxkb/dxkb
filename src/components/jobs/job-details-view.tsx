"use client";

import type { JobListItem } from "@/types/workspace";
import { JobDetailsFacts } from "./job-details-facts";
import { JobDetailsParameters } from "./job-details-parameters";

/**
 * The Job details view: one card, as tall as the view, split in two panes like the Logs view's card. The left pane
 * ("About this job") is a column of separate cards on a faint tint, each under the navbar menus' blue heading: Job
 * (service, owner), Timeline, Resources requested and Output folder (`JobDetailsFacts`). The right pane is the
 * submitted parameters with the Logs card's toolbar (`JobDetailsParameters`: Readable | JSON, Copy, Download). On a
 * phone the panes stack. The header already says the name, status, id, finish and run time.
 */
export function JobDetailsView({ task }: { task: JobListItem }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm lg:h-full lg:min-h-112 lg:flex-row">
      <aside
        aria-label="About this job"
        className="scrollbar-themed shrink-0 border-b bg-muted/20 lg:w-84 lg:overflow-y-auto lg:border-r lg:border-b-0 2xl:w-96 dark:bg-background"
      >
        <h2 className="sr-only">About this job</h2>
        <JobDetailsFacts task={task} />
      </aside>
      <JobDetailsParameters task={task} />
    </div>
  );
}
