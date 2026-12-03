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
 * links back to the job (the nearest dot-folder, since the job's own parent can
 * be hidden too); any other file links back to its folder.
 *
 * The path cannot tell which view the user came from (their workspace, shared,
 * or `/workspace/public/…`), so the control that opens the report passes that
 * page as `from`, and the link goes there when it is a safe in-app workspace
 * address. The path-derived link is the fallback for a bookmarked or shared
 * report URL. Null when the path has no parent to go back to.
 */
export function reportBackLink(
  filePath: string,
  from?: string | null,
): ReportBackLink | null {
  const segments = parsePathSegments(filePath);
  const folders = segments.slice(0, -1);
  if (folders.length === 0) return null;

  const jobIndex = folders.findLastIndex(
    (segment) => segment.startsWith(".") && segment.length > 1,
  );
  const kind = jobIndex >= 0 ? "job" : "folder";
  const backSegments =
    jobIndex >= 0
      ? [...folders.slice(0, jobIndex), (folders[jobIndex] ?? "").slice(1)]
      : folders;

  return {
    href: isWorkspaceBackHref(from)
      ? from
      : `/workspace/${buildEncodedSegmentPath(backSegments)}`,
    kind,
    name: backSegments.at(-1) ?? "",
  };
}

/**
 * A `back` value from the report URL is user-controllable, so only an in-app
 * workspace path is followed: it starts with `/workspace/` and carries no
 * scheme, protocol-relative `//`, backslash or control character.
 */
export function isWorkspaceBackHref(
  value: string | null | undefined,
): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("/workspace/") &&
    !value.includes("//") &&
    !value.includes("\\") &&
    !/[\p{Cc}]/u.test(value)
  );
}
