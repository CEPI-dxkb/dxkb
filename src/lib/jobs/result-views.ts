import type { ComponentType } from "react";
import type { JobListItem } from "@/types/workspace";

/** What the job page hands an app's result view once the task is `completed`. */
export interface JobResultViewProps {
  task: JobListItem;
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
 * No app registers a view yet, so every completed job links to its results folder.
 */
export const jobResultViews: Partial<Record<string, JobResultViewEntry>> = {};

export function getJobResultView(appId: string): JobResultViewEntry | null {
  // An own-key check: a plain lookup would answer `constructor` or `toString` with Object.prototype's.
  if (!Object.hasOwn(jobResultViews, appId)) return null;
  return jobResultViews[appId] ?? null;
}

export function hasJobResultView(appId: string): boolean {
  return getJobResultView(appId) !== null;
}
