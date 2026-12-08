import {
  buildEncodedSegmentPath,
  parsePathSegments,
} from "@/lib/services/workspace/path-utils";
import { encodeQueryComponent } from "@/lib/url";

const viewerBasePath = "/viewer/msa";

/** The pathname and search of the viewer page for an alignment (and optionally an explicit tree). */
export function msaViewerLocation(
  alignmentPath: string,
  treePath?: string | null,
): { pathname: string; search: string } {
  return {
    pathname: `${viewerBasePath}/${buildEncodedSegmentPath(parsePathSegments(alignmentPath))}`,
    search: treePath ? `?tree=${encodeQueryComponent(treePath)}` : "",
  };
}

/** `msaViewerLocation` as one href string. */
export function msaViewerHref(
  alignmentPath: string,
  treePath?: string | null,
): string {
  const { pathname, search } = msaViewerLocation(alignmentPath, treePath);
  return `${pathname}${search}`;
}

/** The FastTree file the MSA service writes beside `<name>.afa`. */
export function derivedTreePath(alignmentPath: string): string | null {
  return /\.afa$/i.test(alignmentPath)
    ? alignmentPath.replace(/\.afa$/i, "_fasttree.nwk")
    : null;
}

/**
 * Whether a workspace path holds a `.` or `..` segment (after the trimming
 * `parsePathSegments` does). `encodePathSegment` leaves such a segment as it
 * is, so `fetch` would resolve it and lift a preview read out of
 * `/api/workspace/preview/` onto any same-origin `/api/*` path. A name that
 * merely contains dots (`.Ftsl`, `a..b.afa`) is not one.
 */
export function hasDotSegment(path: string): boolean {
  return parsePathSegments(path).some(
    (segment) => segment === "." || segment === "..",
  );
}

/** The alignment and tree a viewer URL names. */
export interface MsaLocation {
  alignmentPath: string;
  treePath: string | null;
  treeIsExplicit: boolean;
}

/** What `msaLocationFromRoute` returns for a path it refuses to read. */
export interface InvalidMsaLocation {
  invalid: "dot-segment";
}

/**
 * The files a viewer URL names. `decodedSegments` are the route's catch-all
 * segments already decoded (`readRouteParamSegments(…, "page")`); `tree` is the
 * `?tree=` value as `searchParams` gives it (already decoded).
 */
export function msaLocationFromRoute(
  decodedSegments: string[],
  tree: string | null,
): MsaLocation | InvalidMsaLocation | null {
  const segments = decodedSegments.filter(Boolean);
  if (segments.length === 0) return null;
  // Joined first: a decoded `%2F` turns one route segment into several.
  const alignmentPath = `/${segments.join("/")}`;
  if (hasDotSegment(alignmentPath) || (tree && hasDotSegment(tree))) {
    return { invalid: "dot-segment" };
  }
  if (tree) return { alignmentPath, treePath: tree, treeIsExplicit: true };
  return {
    alignmentPath,
    treePath: derivedTreePath(alignmentPath),
    treeIsExplicit: false,
  };
}
