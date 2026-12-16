"use client";

import { JobWorkspaceShell } from "@/components/jobs/job-workspace-shell";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { JobResultViewProps } from "@/lib/jobs/result-views";
import { BlastHitsView } from "./blast-hits-view";
import { useBlastResult } from "./use-blast-result";

/**
 * Registered with `layout: "workspace"`, so it is the whole page body of a completed `Homology` job. The header names
 * the BLAST program from the same query the Hits view reads, so the page makes one request.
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
