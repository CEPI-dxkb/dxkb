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
 * A report in a job's hidden output dot-folder (`…/folder/.jobname/`) links back to the job, any
 * other file to its folder; the nearest dot-folder counts, since the job's parent can be hidden too.
 * The path cannot tell which view opened the report, so a safe in-app `from` beats this fallback.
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
