"use client";

import { useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Download } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeMirrorText } from "@/components/workspace/file-viewer/viewers/codemirror-text";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useJobOutput } from "@/hooks/services/jobs/use-job-detail";
import { downloadBlob, formatUserFacingErrorMessage } from "@/lib/utils";
import { copyText } from "@/lib/clipboard";
import {
  outputLabels,
  refetchFinalOutput,
  tailLog,
  type OutputType,
} from "./job-log-tail";

const outputTypes: readonly OutputType[] = ["stdout", "stderr"];

function formatSize(length: number): string {
  if (length < 1_024) return `${String(length)} bytes`;
  if (length < 1_048_576) return `${String(Math.round(length / 1_024))} KB`;
  return `${(length / 1_048_576).toFixed(1)} MB`;
}

function LogBody({
  jobId,
  outputType,
  output,
  wrap,
}: {
  jobId: string;
  outputType: OutputType;
  output: ReturnType<typeof useJobOutput>;
  wrap: boolean;
}) {
  const retry = useRetryKeepingError(output, `${jobId}:${outputType}`);
  const label = outputLabels[outputType];

  if (retry.error) {
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertTitle>Could not load the {label.toLowerCase()}</AlertTitle>
          <AlertDescription>
            <p>
              {formatUserFacingErrorMessage(
                retry.error,
                "The job service did not return this output.",
              )}
            </p>
            <QueryRetryButton retrying={retry.retrying} onRetry={retry.retry} />
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  if (output.data === undefined) {
    return (
      <div
        role="status"
        aria-label={`Loading the ${label.toLowerCase()}`}
        className="grid gap-2 px-4 py-3"
      >
        <Skeleton className="h-3.5 w-3/4" />
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-3.5 w-5/6" />
        <Skeleton className="h-3.5 w-2/5" />
      </div>
    );
  }
  if (!output.data.trim()) {
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground">
        The job wrote no {label.toLowerCase()}.
      </div>
    );
  }
  // The file viewer's CodeMirror text, opened at the end (where a finished job's log says how it ended), numbered
  // from the tail's first line in the whole log.
  const { shown, firstLine } = tailLog(output.data);
  return (
    <CodeMirrorText
      text={shown}
      label={label}
      wrap={wrap}
      firstLine={firstLine}
      className="min-h-0 flex-1"
    />
  );
}

/**
 * A job's Standard output and Error output (the last 64 KB of each) in one card, with the site's pill sub-tabs to
 * switch between them (as a taxon page's Experiments tab places "Experiments | Biosets": top left, right under the
 * header), a Wrap lines switch, and Copy and Download of the whole output. Mount it when the view is first shown, so
 * the outputs load when someone looks at them.
 */
export function JobLogsView({ jobId }: { jobId: string }) {
  const queryClient = useQueryClient();
  const wrapId = useId();
  const [outputType, setOutputType] = useState<OutputType>("stdout");
  const [wrap, setWrap] = useState(true);
  const stdout = useJobOutput(jobId, "stdout", true);
  const stderr = useJobOutput(jobId, "stderr", true);
  const outputs = { stdout, stderr };

  // An output viewed earlier (in the Jobs panel) is cached for 60 s and may predate the job's last lines: refresh
  // once, as `JobLogTail` does for a page that opens on a finished job. The first read these outputs just started
  // is cancelled with it: the job has finished, and a read sent before that could be answered without its last lines.
  useEffect(() => {
    void refetchFinalOutput(queryClient, jobId);
  }, [jobId, queryClient]);

  const current = outputs[outputType].data;
  const label = outputLabels[outputType];
  const tail = current ? tailLog(current) : null;
  const hasText = Boolean(current?.trim());

  return (
    <Tabs
      value={outputType}
      onValueChange={(value: OutputType) => {
        setOutputType(value);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      {/* The taxon Experiments tab's second level: the site's orange pill tabs, top left under the header. */}
      <TabsList className="w-fit shrink-0" aria-label="Job logs">
        {outputTypes.map((type) => (
          <TabsTrigger key={type} value={type}>
            {outputLabels[type]}
          </TabsTrigger>
        ))}
      </TabsList>
      {/* <Tabs> keeps its own 8px gap; the 4px margin makes the pills 12px from the card, as the rail is from the page. */}
      <div className="mt-1 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card shadow-sm">
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
          {tail?.truncated && current ? (
            <p className="text-xs text-muted-foreground">
              Showing the last 64 KB of {formatSize(current.length)}
            </p>
          ) : null}
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch
                id={wrapId}
                size="sm"
                checked={wrap}
                onCheckedChange={setWrap}
              />
              <Label htmlFor={wrapId} variant="caption">
                Wrap lines
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasText}
                onClick={() => {
                  if (current) copyText(label, current);
                }}
              >
                <Copy data-icon="inline-start" aria-hidden="true" />
                Copy
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasText}
                onClick={() => {
                  if (current) {
                    downloadBlob(
                      new Blob([current], { type: "text/plain;charset=utf-8" }),
                      `job-${jobId}-${outputType}.txt`,
                    );
                  }
                }}
              >
                <Download data-icon="inline-start" aria-hidden="true" />
                Download
              </Button>
            </div>
          </div>
        </div>
        {outputTypes.map((type) => (
          <TabsContent
            key={type}
            value={type}
            className="flex min-h-0 flex-1 flex-col"
          >
            <LogBody
              jobId={jobId}
              outputType={type}
              output={outputs[type]}
              wrap={wrap}
            />
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
