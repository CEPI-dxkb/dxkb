import dynamic from "next/dynamic";
import { createElement, type ComponentType } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { JobListItem } from "@/types/workspace";

/** What the job page hands an app's result view once the task is `completed`. */
export interface JobResultViewProps {
  task: JobListItem;
}

/**
 * Holds the page's place while a workspace view's chunk loads. Built with `createElement` because this is a `.ts`
 * module. A `workspace` view is the whole page body and its Frame has no padding, so the placeholder pads itself with
 * `JobWorkspaceShell`'s gutters (`pt-4` and `px-2 sm:px-3 lg:px-4`), and the shell that replaces it starts where it
 * did.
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
 * How the job page lays out a completed job's result view. `flow`: the view sits in the page's natural flow, between
 * the job's header and its logs (the page grows with its content and `main` scrolls). `workspace`: the view owns the
 * whole page body under the navbar (no header or logs of the page's own) and is handed a definite-height flex column,
 * `main`'s full height, so a view with its own scrolling regions (a table beside a detail panel) can fill it; such a
 * view builds itself from `JobWorkspaceShell` (`src/components/jobs/job-workspace-shell.tsx`), which supplies the
 * job's header, the Logs and Job details views and the page's gutters. Only a completed job gets `workspace`; every
 * other state of the page (loading, waiting, running, failed, cancelled) flows.
 */
export type JobResultLayout = "workspace" | "flow";

/** What an app registers: its result view and the layout the job page gives it. One entry, so the two cannot drift. */
export interface JobResultViewEntry {
  component: ComponentType<JobResultViewProps>;
  layout: JobResultLayout;
}

/**
 * The result view each app shows on the job page (`/jobs/<id>`) when its task completes, keyed by app id
 * (`task.app`). An app without an entry gets the "Open results folder" link instead. Each `component` is a
 * `next/dynamic` component created here at module scope (as in
 * `src/components/organisms/taxon-views/lazy-tab-roots.tsx`), so a view's code loads only on its own job page.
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
