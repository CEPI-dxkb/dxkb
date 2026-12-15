"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useJobOutput } from "@/hooks/services/jobs/use-job-detail";
import type { JobListItem } from "@/types/workspace";
import { formatDate } from "@/lib/services/workspace/helpers";
import { serviceDisplayName } from "@/lib/services/service-names";
import { formatUserFacingErrorMessage } from "@/lib/utils";

const outputErrorFallback = "The job service did not return this output.";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className="relative"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => { setCopied(false); }, 1500);
        }).catch(() => { /* clipboard error ignored */ });
      }}
      title="Copy to clipboard"
    >
      <span className="relative inline-flex size-3.5 items-center justify-center">
        <Copy
          className={`absolute size-3.5 transition-all duration-200 ${
            copied ? "scale-0 opacity-0" : "scale-100 opacity-100"
          }`}
        />
        <Check
          className={`absolute size-3.5 text-success transition-all duration-200 ${
            copied ? "scale-100 opacity-100" : "scale-0 opacity-0"
          }`}
        />
      </span>
    </Button>
  );
}

function OutputSection({
  label,
  jobId,
  outputType,
}: {
  label: string;
  jobId: string;
  outputType: "stdout" | "stderr";
}) {
  const [expanded, setExpanded] = useState(false);
  const output = useJobOutput(jobId, outputType, expanded);
  const { data, isLoading } = output;
  const outputRetry = useRetryKeepingError(output, `${jobId}:${outputType}`);

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} className="border-t first:border-t-0">
      <div className="flex w-full items-center bg-muted/60 pr-2 hover:bg-muted">
        <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-xs font-semibold">
          {expanded ? (
            <ChevronDown className="size-3.5 shrink-0" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0" />
          )}
          {label}
        </CollapsibleTrigger>
        {data && <CopyButton text={data} />}
      </div>
      <CollapsibleContent>
        <div className="bg-muted/20 p-3">
          {outputRetry.error ? (
            <div role="alert" className="grid justify-items-start gap-2">
              <p className="text-xs text-destructive">
                <span className="font-medium">Failed to load output: </span>
                {formatUserFacingErrorMessage(
                  outputRetry.error,
                  outputErrorFallback,
                )}
              </p>
              <QueryRetryButton
                retrying={outputRetry.retrying}
                onRetry={outputRetry.retry}
              />
            </div>
          ) : isLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : data ? (
            <pre className="scrollbar-themed max-h-128 overflow-auto font-mono text-3xs leading-relaxed whitespace-pre">
              {data}
            </pre>
          ) : (
            <p className="text-xs text-muted-foreground italic">No output</p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    completed: "bg-success/10 text-success",
    failed: "bg-destructive/10 text-destructive",
    error: "bg-destructive/10 text-destructive",
    running: "bg-accent text-accent-foreground",
    "in-progress": "bg-accent text-accent-foreground",
    queued: "bg-warning/10 text-warning",
    pending: "bg-warning/10 text-warning",
    init: "bg-warning/10 text-warning",
    cancelled: "bg-muted text-muted-foreground",
    deleted: "bg-muted text-muted-foreground",
  };
  const colors = colorMap[status] ?? "bg-muted text-muted-foreground";
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-2xs font-medium capitalize ${colors}`}>
      {status}
    </span>
  );
}

export function JobDetailsPanel({ job }: { job: JobListItem }) {
  const appLabel = serviceDisplayName(job.app, job.parameters);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h3 className="truncate font-semibold">{job.id}</h3>
        <StatusBadge status={job.status} />
      </div>
      <div className="scrollbar-themed flex-1 overflow-y-auto px-4 py-3 text-sm">
        <div className="space-y-3">
          <dl className="grid gap-1.5">
            <div>
              <dt className="font-semibold">Service</dt>
              <dd className="break-all text-muted-foreground">{appLabel}</dd>
            </div>
            <div>
              <dt className="font-semibold">Application</dt>
              <dd className="font-mono break-all text-muted-foreground">{job.app}</dd>
            </div>
            <div>
              <dt className="font-semibold">Job ID</dt>
              <dd className="font-mono break-all text-muted-foreground">{job.id}</dd>
            </div>
            <div>
              <dt className="font-semibold">Submitted</dt>
              <dd className="text-muted-foreground">{formatDate(job.submit_time)}</dd>
            </div>
            {job.start_time && (
              <div>
                <dt className="font-semibold">Start</dt>
                <dd className="text-muted-foreground">{formatDate(job.start_time)}</dd>
              </div>
            )}
            {job.completed_time && (
              <div>
                <dt className="font-semibold">Completed</dt>
                <dd className="text-muted-foreground">{formatDate(job.completed_time)}</dd>
              </div>
            )}
            {job.output_path && (
              <div>
                <dt className="font-semibold">Output Path</dt>
                <dd className="font-mono break-all text-muted-foreground">{job.output_path}</dd>
              </div>
            )}
          </dl>
        </div>
        {job.externalRun ? (
          // Not a BV-BRC job, so there is no stdout or stderr to fetch by its id: its steps and logs
          // are on its run page.
          <Link
            href={job.externalRun.href}
            prefetch={false}
            className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3" })}
          >
            Open run page
          </Link>
        ) : (
          <div className="mt-3 overflow-hidden rounded-md border">
            <OutputSection label="Standard Output" jobId={job.id} outputType="stdout" />
            <OutputSection label="Error Output" jobId={job.id} outputType="stderr" />
          </div>
        )}
      </div>
    </div>
  );
}
