import { buildEncodedSegmentPath, parsePathSegments } from "./path-utils";

/** Where the report viewer's back link goes, and what it says. */
export interface ReportBackLink {
  href: string;
  /** "job" when the report sits in a job's output folder, else "folder". */
  kind: "job" | "folder";
  /** The job's or folder's name, for the link text. */
  name: string;
}

/**
 * A job's output lives in a hidden dot-folder (`…/folder/.jobname/`) beside the
 * `job_result` object (`…/folder/jobname`), and the workspace shows the job,
 * with its Report button, at the object's path. A report inside that output
 * links back to the job; any other file links back to its folder. Null when the
 * path has no parent to go back to.
 */
export function reportBackLink(filePath: string): ReportBackLink | null {
  const segments = parsePathSegments(filePath);
  const folders = segments.slice(0, -1);
  if (folders.length === 0) return null;

  const jobIndex = folders.findIndex(
    (segment) => segment.startsWith(".") && segment.length > 1,
  );
  if (jobIndex >= 0) {
    const jobName = (folders[jobIndex] ?? "").slice(1);
    const jobSegments = [...folders.slice(0, jobIndex), jobName];
    return {
      href: `/workspace/${buildEncodedSegmentPath(jobSegments)}`,
      kind: "job",
      name: jobName,
    };
  }

  return {
    href: `/workspace/${buildEncodedSegmentPath(folders)}`,
    kind: "folder",
    name: folders.at(-1) ?? "",
  };
}
