import dynamic from "next/dynamic";
import { createElement, type ComponentType } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { JobListItem } from "@/types/workspace";

/** What the job page hands an app's result view once the task is `completed`. */
export interface JobResultViewProps {
  task: JobListItem;
}

/**
 * Holds the page's place while a workspace view's chunk loads, padding itself with
 * `JobWorkspaceShell`'s gutters (the Frame has none) so the shell that replaces it starts where it
 * did. Built with `createElement` because this is a `.ts` module.
 */
function WorkspaceViewLoading() {
  return createElement(
    "div",
    {
      role: "status",
      "aria-label": "Loading results",
      className: "grid gap-3 px-2 pt-4 sm:px-3 lg:px-4",
    },
    createElement(Skeleton, { className: "h-8 w-full" }),
    createElement(Skeleton, { className: "h-64 w-full" }),
  );
}

/**
 * How the job page lays out a completed job's result view: `flow` sits between the page's own header
 * and logs, while `workspace` owns the whole page body in a definite-height flex column and builds
 * itself from `JobWorkspaceShell`. Only a completed job gets `workspace` (docs/architecture.md → Job
 * page and result views).
 */
export type JobResultLayout = "workspace" | "flow";

/** What an app registers: its result view and the layout the job page gives it. One entry, so the two cannot drift. */
export interface JobResultViewEntry {
  component: ComponentType<JobResultViewProps>;
  layout: JobResultLayout;
}

/**
 * The result view each app shows on the job page when its task completes, keyed by `task.app`; an app
 * without an entry gets the "Open results folder" link. Each `component` is a module-scope
 * `next/dynamic`, so a view's code loads only on its own job page.
 */
export const jobResultViews: Partial<Record<string, JobResultViewEntry>> = {
  // BLAST: the job's page as a `JobWorkspaceShell` whose Hits view is a table of hits with each hit's alignments.
  Homology: {
    component: dynamic(() => import("@/components/blast/blast-results-view"), {
      loading: WorkspaceViewLoading,
    }),
    layout: "workspace",
  },
};

export function getJobResultView(appId: string): JobResultViewEntry | null {
  // An own-key check: a plain lookup would answer `constructor` or `toString` with Object.prototype's.
  if (!Object.hasOwn(jobResultViews, appId)) return null;
  return jobResultViews[appId] ?? null;
}

export function hasJobResultView(appId: string): boolean {
  return getJobResultView(appId) !== null;
}
