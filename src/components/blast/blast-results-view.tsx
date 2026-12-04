"use client";

import { JobWorkspaceShell } from "@/components/jobs/job-workspace-shell";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { JobResultViewProps } from "@/lib/jobs/result-views";
import { BlastHitsView } from "./blast-hits-view";
import { useBlastResult } from "./use-blast-result";

/**
 * The job page of a completed BLAST (`Homology`) job, registered with `layout: "workspace"`: the whole page body, a
 * `JobWorkspaceShell` (the job's header, a rail with Hits, Logs and Job details) whose Hits view is the hit table with
 * each hit's alignments. The header names the BLAST program once the result is read, from the same query the Hits
 * view reads it with, so the page makes one request, and carries the BLAST quick reference as its guide icon.
 */
export default function BlastResultsView({ task }: JobResultViewProps) {
  const program = useBlastResult(task).data?.program;
  return (
    <JobWorkspaceShell
      task={task}
      results={{ key: "hits", label: "Hits", icon: "hits" }}
      facts={program ? [program] : undefined}
      guideUrl={guideUrls.blast}
    >
      <BlastHitsView task={task} />
    </JobWorkspaceShell>
  );
}
