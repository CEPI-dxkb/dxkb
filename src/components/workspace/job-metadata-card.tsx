"use client";

import { useState } from "react";
import { ChevronRight, ClipboardCopy, Dna, Eye, FileText, Globe } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Collapsible } from "@/components/ui/collapsible";
import {
  ServiceCollapsibleContent,
  ServiceCollapsibleTrigger,
} from "@/components/services/form-ui/service-collapsible";
import {
  formatElapsedSeconds,
  formatUnixTimestamp,
  jobPageHref,
} from "@/lib/jobs/formatting";
import { hasJobResultView } from "@/lib/jobs/result-views";
import { proteinMpnnAlignmentPath } from "@/lib/msa/protein-mpnn-alignment";
import { msaResultPaths } from "@/lib/msa/result-paths";
import { msaViewerHref } from "@/lib/msa/viewer-url";
import { serviceDisplayName } from "@/lib/services/service-names";
import { cn } from "@/lib/utils";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";
import { genomeHref } from "@/lib/views/hrefs";
import { getReportViewerUrl } from "./file-viewer/file-viewer-registry";
import { findReportPath, reportAppIds } from "./workspace-job-action-bar";

interface JobMetadataCardProps {
  resolvedJobMeta: ResolvedPathObject;
  annotationGenomeId?: string | null;
  className?: string;
}

/**
 * The MSA viewer's URL for a job's alignment; null for any other app, or when the alignment cannot be located.
 * An MSA job's is read from the output folder it was submitted with. A ProteinMPNN job's file is named after the
 * PDB, so it is read from the files the job recorded. The tree is not passed: the viewer derives the same
 * `_fasttree.nwk` itself (only for an `.afa` alignment, so a ProteinMPNN `.fasta` has none), and a derived tree that
 * is missing (too few sequences for FastTree) is a muted note there, where an explicit `?tree=` would make it a
 * destructive alert.
 */
function alignmentViewerHref(
  appId: string | undefined,
  parameters: Record<string, unknown>,
  outputFiles: unknown,
): string | null {
  if (appId === "StructureSequencePrediction") {
    const alignmentPath = proteinMpnnAlignmentPath(outputFiles);
    return alignmentPath ? msaViewerHref(alignmentPath) : null;
  }
  if (appId !== "MSA") return null;
  const { output_path: outputPath, output_file: outputFile } = parameters;
  if (typeof outputPath !== "string" || !outputPath) return null;
  if (typeof outputFile !== "string" || !outputFile) return null;
  return msaViewerHref(msaResultPaths(outputPath, outputFile).alignment);
}

export function JobMetadataCard({
  resolvedJobMeta,
  annotationGenomeId,
  className,
}: JobMetadataCardProps) {
  const [parametersOpen, setParametersOpen] = useState(false);
  const router = useRouter();

  const meta = resolvedJobMeta.jobSysMeta;
  const isReportJob =
    (!!meta?.app?.id && reportAppIds.has(meta.app.id)) ||
    (meta?.output_files ?? []).some(
      (entry) => typeof entry[0] === "string" && entry[0].endsWith(".html"),
    );
  const reportPath = isReportJob ? findReportPath(resolvedJobMeta) : null;
  // The in-app report page, not the bare `/api/workspace/view/…` file (DXKBCORE-412).
  // `pathname` is this job's page, so the report's Back returns here, in the same
  // view (own, shared or public workspace) the user is browsing.
  const pathname = usePathname();
  const reportUrl = reportPath
    ? getReportViewerUrl(reportPath, pathname)
    : null;
  const taskData = resolvedJobMeta.taskData;
  const taskId = meta?.id ?? taskData?.task_id;
  const jobId = taskId ?? "—";
  const appId = meta?.app?.id ?? taskData?.app_id;
  const startTime = meta?.start_time ?? taskData?.start_time;
  const endTime = meta?.end_time ?? taskData?.end_time;
  const elapsed = meta?.elapsed_time ?? taskData?.elapsed_time;
  const parameters = meta?.parameters ?? {};
  // The app id's display name, never the backend's `app.label` description
  // ("Perform homology searches"): one name per service (DXKBCORE-409).
  const appName = appId ? serviceDisplayName(appId, parameters) : null;
  const appLabel = appName ?? resolvedJobMeta.name;
  // The job page shows this app's results (a BLAST hit table), so offer it when the task is known.
  const resultsApp =
    taskId && appId && hasJobResultView(appId) ? appName : null;
  const title = `${appLabel} Job Result`;
  // Only a finished job has an alignment to open: its `job_result` object carries an end time once it has finished.
  // A job is treated as failed when `success` is 0; not verified against a real failed MSA job.
  const finishedWithoutFailure =
    endTime !== undefined && (meta?.success ?? taskData?.success) !== 0;
  const alignmentHref = finishedWithoutFailure
    ? alignmentViewerHref(appId, parameters, meta?.output_files)
    : null;

  return (
    <div className={cn("flex shrink-0 flex-col gap-2 rounded-md border border-border p-4", className)}>
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-semibold">{title}</h2>
        {(!!annotationGenomeId || isReportJob || resultsApp || alignmentHref) && (
          <TooltipProvider>
            <div className="flex shrink-0 gap-1">
              {resultsApp && taskId && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => { router.push(jobPageHref(taskId)); }}
                >
                  <Eye className="size-4" />
                  View {resultsApp} results
                </Button>
              )}
              {alignmentHref && (
                <Link
                  href={alignmentHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({
                    variant: "secondary",
                    size: "sm",
                  })}
                >
                  <Eye className="size-4" />
                  View alignment
                  <span className="sr-only">(opens in a new tab)</span>
                </Link>
              )}
              {annotationGenomeId && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => { router.push(genomeHref(annotationGenomeId)); }}
                  >
                    <Eye className="size-4" />
                    View
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => { router.push(`${genomeHref(annotationGenomeId)}?tab=features`); }}
                  >
                    <Dna className="size-4" />
                    CDS
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => { router.push(`${genomeHref(annotationGenomeId)}?tab=genome-browser`); }}
                  >
                    <Globe className="size-4" />
                    Browser
                  </Button>
                </>
              )}
              {isReportJob && (
                reportUrl ? (
                  <Link
                    href={reportUrl}
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    <FileText className="size-4" aria-hidden="true" />
                    Report
                  </Link>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="inline-flex cursor-not-allowed">
                          <Button variant="secondary" size="sm" disabled>
                            <FileText className="size-4" />
                            Report
                          </Button>
                        </span>
                      }
                    />
                    <TooltipContent>
                      <p>Report file not found in job output</p>
                    </TooltipContent>
                  </Tooltip>
                )
              )}
            </div>
          </TooltipProvider>
        )}
      </div>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Job ID</dt>
          <dd className="font-mono text-xs">{jobId}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Run time</dt>
          <dd>{formatElapsedSeconds(elapsed)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Start time</dt>
          <dd>{formatUnixTimestamp(startTime)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">End time</dt>
          <dd>{formatUnixTimestamp(endTime)}</dd>
        </div>
      </dl>

      {/* Border and trigger corners key on the panel not being `hidden`: Base UI
         flips `data-open` at the start of the close animation but hides the panel
         only at its end. The outer radius is one step above the trigger's so the
         corners nest inside the 1px border. */}
      <Collapsible
        open={parametersOpen}
        onOpenChange={setParametersOpen}
        className="group/parameters w-full rounded-lg border border-transparent transition-colors has-[>[data-slot=collapsible-content]:not([hidden])]:border-border"
      >
        <ServiceCollapsibleTrigger className="transition-all! group-has-[>[data-slot=collapsible-content]:not([hidden])]/parameters:rounded-b-none!">
          <ChevronRight className="size-4 transition-transform group-data-open/parameters:rotate-90" />
          Job Parameters
        </ServiceCollapsibleTrigger>
        <ServiceCollapsibleContent className="transition-opacity group-data-closed/parameters:opacity-0 starting:opacity-0">
          <div className="relative">
            <Button
              type="button"
              variant="ghost-outline"
              className="absolute top-2 right-4 z-10 size-10"
              onClick={() => {
                const text = JSON.stringify(parameters, null, 2);
                void navigator.clipboard.writeText(text).then(
                  () => toast.success("Parameters copied to clipboard"),
                  () => toast.error("Failed to copy"),
                );
              }}
              title="Copy to clipboard"
            >
              <ClipboardCopy className="size-5" />
            </Button>
            <pre className="scrollbar-themed max-h-64 overflow-auto rounded bg-muted/50 p-2 pr-10 font-mono text-xs">
              {JSON.stringify(parameters, null, 2)}
            </pre>
          </div>
        </ServiceCollapsibleContent>
      </Collapsible>
    </div>
  );
}
