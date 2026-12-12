"use client";

import Link from "next/link";
import { useState } from "react";
import { CircleHelp } from "lucide-react";
import {
  DetailPanel,
  DetailRow,
  DetailRows,
  PanelBand,
  PanelChip,
  PanelSection,
} from "@/components/detail-panel";
// From its own file, not the barrel: the barrel's other consumers (the workspace, BLAST and record
// panels) would load it on routes that draw no logs.
import { LogSection } from "@/components/detail-panel/log-section";
import { buttonVariants } from "@/components/ui/button-variants";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useJobOutput } from "@/hooks/services/jobs/use-job-detail";
import { activeJobStatuses, statusConfig } from "@/lib/jobs/constants";
import {
  formatDuration,
  getOutputFile,
  getOutputPath,
  runSeconds,
} from "@/lib/jobs/formatting";
import { humanizeKey, isScalar } from "@/lib/jobs/job-details";
import { failedJobStatuses } from "@/lib/jobs/status-groups";
import { jobStatusTone } from "@/lib/jobs/status-tone";
import { serviceDisplayName } from "@/lib/services/service-names";
import { formatDate } from "@/lib/services/workspace/helpers";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";

const outputErrorFallback = "The job service did not return this output.";

/** One output stream of a BV-BRC job. It reads the log only while its section is open. */
function JobOutputSection({
  job,
  title,
  outputType,
}: {
  job: JobListItem;
  title: "Standard output" | "Error output";
  outputType: "stdout" | "stderr";
}) {
  const [open, setOpen] = useState(false);
  const output = useJobOutput(job.id, outputType, open);
  const retry = useRetryKeepingError(output, `${job.id}:${outputType}`);
  const failed = retry.error != null;
  return (
    <LogSection
      title={title}
      open={open}
      onOpenChange={setOpen}
      downloadName={`job-${job.id}-${outputType}.txt`}
      state={{
        status: failed ? "error" : output.isLoading ? "pending" : "success",
        text: output.data,
        error: failed
          ? formatUserFacingErrorMessage(retry.error, outputErrorFallback)
          : undefined,
        retry: retry.retry,
        retrying: retry.retrying,
      }}
    />
  );
}

function when(time: string | undefined): string | undefined {
  return time ? formatDate(time) : undefined;
}

/** How a stop's dot reads: not reached yet, reached, or (the last stop) how the job ended. */
type StopState = "pending" | "reached" | "failed" | "done" | "ended";

function endState(job: JobListItem): StopState {
  if ((failedJobStatuses as readonly string[]).includes(job.status)) {
    return "failed";
  }
  return job.status === "completed" ? "done" : "ended";
}

function Timeline({ job }: { job: JobListItem }) {
  const failed = (failedJobStatuses as readonly string[]).includes(job.status);
  // A job still going waits on "Completed"; one whose status has not caught up with its end time
  // reads "Ended", as its dot does (`endState`).
  const finished = failed
    ? "Failed"
    : job.status === "cancelled"
      ? "Cancelled"
      : job.status === "deleted"
        ? "Deleted"
        : job.status === "completed" ||
            (activeJobStatuses.includes(job.status) && !job.completed_time)
          ? "Completed"
          : "Ended";
  const stops = [
    { label: "Submitted", at: when(job.submit_time) },
    { label: "Started", at: when(job.start_time) },
    { label: finished, at: when(job.completed_time) },
  ];
  return (
    <DetailRows marker>
      {stops.map((stop, i) => {
        const last = i === stops.length - 1;
        const state: StopState = !stop.at
          ? "pending"
          : last
            ? endState(job)
            : "reached";
        return (
          <DetailRow
            key={stop.label}
            label={stop.label}
            marker={
              <>
                {/* The dot sits 11px left of the label, under the section chevron; the connector runs to the next dot. */}
                {!last && (
                  <span
                    aria-hidden
                    className="absolute top-3 -bottom-3.5 -left-2.75 w-px -translate-x-1/2 bg-border"
                  />
                )}
                <span
                  aria-hidden
                  data-slot="timeline-dot"
                  data-state={state}
                  className="absolute top-1.75 -left-4 size-2.5 rounded-full border-2 border-card bg-border data-[state=done]:bg-success data-[state=ended]:bg-muted-foreground data-[state=failed]:bg-destructive data-[state=reached]:bg-info"
                />
              </>
            }
          >
            <span
              className={
                stop.at ? "tabular-nums" : "font-normal text-muted-foreground"
              }
            >
              {stop.at ?? "Not yet"}
            </span>
          </DetailRow>
        );
      })}
    </DetailRows>
  );
}

function parameterText(value: unknown): string {
  return isScalar(value) ? String(value) : JSON.stringify(value);
}

function Parameters({ job }: { job: JobListItem }) {
  const entries = Object.entries(job.parameters);
  if (entries.length === 0) {
    return (
      <p className="py-1.5 pr-3 pl-6.5 text-xs text-muted-foreground italic">
        None available
      </p>
    );
  }
  return (
    <DetailRows>
      {entries.map(([key, value]) => (
        <DetailRow key={key} label={humanizeKey(key)}>
          <span className="break-all">{parameterText(value)}</span>
        </DetailRow>
      ))}
    </DetailRows>
  );
}

/**
 * The Jobs list's details panel for one selected job: its band, Timeline, Job, Parameters, then its logs. Keyed by
 * job, so a newly selected job starts with its logs closed and compact and reads nothing the last one had open.
 */
export function JobDetailsPanel({ job }: { job: JobListItem }) {
  return <JobDetails key={job.id} job={job} />;
}

function JobDetails({ job }: { job: JobListItem }) {
  const service = serviceDisplayName(job.app, job.parameters);
  const tone = jobStatusTone(job.status);
  const config = Object.hasOwn(statusConfig, job.status)
    ? statusConfig[job.status]
    : undefined;
  const StatusIcon = config?.icon ?? CircleHelp;
  const failed = (failedJobStatuses as readonly string[]).includes(job.status);
  // A duration means something once the job has finished, not while it still runs.
  const ran = activeJobStatuses.includes(job.status)
    ? undefined
    : runSeconds(job);
  const outputPath = getOutputPath(job);

  return (
    <DetailPanel>
      <PanelBand
        tone={tone}
        emblem={<StatusIcon />}
        kicker={job.externalRun ? "Vaxpipe run" : `${service} job`}
        title={getOutputFile(job) || job.id}
        chips={
          <>
            <PanelChip tone={tone}>
              <span className="inline-flex items-center gap-1">
                <StatusIcon
                  aria-hidden
                  data-tone={tone}
                  className="size-3.5 shrink-0 text-muted-foreground data-[tone=destructive]:text-destructive data-[tone=info]:text-info data-[tone=success]:text-tone-success data-[tone=teal]:text-tone-teal data-[tone=violet]:text-tone-violet data-[tone=warning]:text-warning"
                />
                {config?.label ?? job.status}
              </span>
            </PanelChip>
            {ran !== undefined && (
              <PanelChip>
                {`${failed ? "Failed after" : "Ran"} ${formatDuration(ran)}`}
              </PanelChip>
            )}
          </>
        }
      />
      <PanelSection title="Timeline">
        <Timeline job={job} />
      </PanelSection>
      <PanelSection title="Job">
        <DetailRows>
          <DetailRow label="Service">{service}</DetailRow>
          <DetailRow label="Application" mono>
            {job.app}
          </DetailRow>
          <DetailRow
            label={job.externalRun ? "Run ID" : "Job ID"}
            mono
            copyValue={job.id}
          >
            {job.id}
          </DetailRow>
          {outputPath && (
            <DetailRow label="Output path" truncateStart copyValue={outputPath}>
              {outputPath}
            </DetailRow>
          )}
        </DetailRows>
      </PanelSection>
      <PanelSection title="Parameters" defaultOpen={false}>
        <Parameters job={job} />
      </PanelSection>
      {job.externalRun ? (
        // Not a BV-BRC job, so there is no stdout or stderr to fetch by its id: its steps and logs
        // are on its run page.
        <div className="grid justify-items-start gap-2 py-2.5 pr-3 pl-6.5">
          <p className="text-xs text-muted-foreground">
            Vaxpipe runs keep their logs on the run page, which the View tile
            opens.
          </p>
          <Link
            href={job.externalRun.href}
            prefetch={false}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open run page
          </Link>
        </div>
      ) : (
        <>
          <JobOutputSection
            job={job}
            title="Standard output"
            outputType="stdout"
          />
          <JobOutputSection
            job={job}
            title="Error output"
            outputType="stderr"
          />
        </>
      )}
    </DetailPanel>
  );
}
