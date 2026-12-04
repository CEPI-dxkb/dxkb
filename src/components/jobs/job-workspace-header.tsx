import { Fragment } from "react";
import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHelpButton } from "@/components/views/page-help-button";
import {
  formatTime,
  getJobResultHref,
  getOutputName,
  runTimeText,
} from "@/lib/jobs/formatting";
import {
  defaultJobsUrlState,
  serializeJobsUrlState,
} from "@/lib/jobs/jobs-url-state";
import { serviceDisplayName } from "@/lib/services/service-names";
import { toQueryString } from "@/lib/url";
import { cn } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";
import { JobStatusBadge } from "./job-status-badge";

/** The Jobs list filtered to this job's service, as its Service filter writes it. */
function serviceJobsHref(app: string): string {
  const query = toQueryString(
    serializeJobsUrlState({ ...defaultJobsUrlState, service: app }),
  );
  return query ? `/jobs?${query}` : "/jobs";
}

/** `TaxonBreadcrumb`'s separator. */
function Chevrons() {
  return <span className="text-muted-foreground/50 select-none">»</span>;
}

/** A middle dot between two facts; a screen reader hears a comma. */
function FactSeparator() {
  return (
    <>
      <span aria-hidden="true"> · </span>
      <span className="sr-only">, </span>
    </>
  );
}

/**
 * The record header of a job page, drawn as a taxon page's (`TaxonBreadcrumb` in `EntityViewShell`'s header card):
 * the small "Job View" label, then one breadcrumb line whose last crumb is the job's output name, in the secondary
 * colour. The status badge and the job's facts sit after it (small and muted, as the taxon header puts its genome
 * count), and the card's end holds the page's one action, the output folder, then the guide icon (`PageHelpButton`).
 * The "Jobs" crumb is the way back, so there is no Back button.
 *
 * `facts` are the app's own facts about the job (BLAST's program), shown after the job id. `guideUrl` is the app's
 * quick reference, which the icon opens; without one the icon is not drawn.
 */
export function JobWorkspaceHeader({
  task,
  facts,
  guideUrl,
}: {
  task: JobListItem;
  facts?: readonly string[];
  guideUrl?: string;
}) {
  const outputName = getOutputName(task);
  const folderHref = getJobResultHref(task);

  return (
    // `EntityViewShell`'s header card; on a phone the action wraps under the breadcrumb instead of squeezing it.
    <header className="mb-0.5 flex items-center justify-between gap-4 rounded-lg border bg-card px-5 py-3 shadow-sm max-sm:flex-wrap max-sm:gap-y-2">
      <div className="min-w-0">
        <p className="text-xs/normal font-bold tracking-widest text-foreground uppercase">
          Job View
        </p>
        <div className="flex flex-wrap items-baseline gap-x-1 text-sm">
          <span className="flex items-baseline gap-x-1">
            <Link
              href="/jobs"
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              Jobs
            </Link>
            <Chevrons />
          </span>
          <span className="flex items-baseline gap-x-1">
            <Link
              href={serviceJobsHref(task.app)}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {serviceDisplayName(task.app, task.parameters)}
            </Link>
            <Chevrons />
          </span>
          <h1 className="m-0 inline text-sm leading-none font-bold text-secondary">
            {outputName}
          </h1>
          <JobStatusBadge status={task.status} className="ml-1" />
          <span className="ml-1 text-xs text-muted-foreground">
            <span className="whitespace-nowrap">Job {task.id}</span>
            {facts?.map((fact) => (
              <Fragment key={fact}>
                <FactSeparator />
                <span className="whitespace-nowrap">{fact}</span>
              </Fragment>
            ))}
            <FactSeparator />
            <span className="whitespace-nowrap">
              Finished {formatTime(task.completed_time)}
            </span>
            <FactSeparator />
            <span className="whitespace-nowrap">
              Run time{" "}
              <span className="tabular-nums">{runTimeText(task)}</span>
            </span>
          </span>
        </div>
      </div>
      {(folderHref || guideUrl) && (
        <div className="flex items-center gap-2">
          {folderHref && (
            <Link
              href={folderHref}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              <FolderOpen data-icon="inline-start" aria-hidden="true" />
              Open output folder
            </Link>
          )}
          <PageHelpButton guideUrl={guideUrl} />
        </div>
      )}
    </header>
  );
}
