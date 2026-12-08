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
 * The files a viewer URL names. `decodedSegments` are the route's catch-all
 * segments already decoded (`readRouteParamSegments(…, "page")`); `tree` is the
 * `?tree=` value as `searchParams` gives it (already decoded).
 */
export function msaLocationFromRoute(
  decodedSegments: string[],
  tree: string | null,
): {
  alignmentPath: string;
  treePath: string | null;
  treeIsExplicit: boolean;
} | null {
  const segments = decodedSegments.filter(Boolean);
  if (segments.length === 0) return null;
  const alignmentPath = `/${segments.join("/")}`;
  if (tree) return { alignmentPath, treePath: tree, treeIsExplicit: true };
  return {
    alignmentPath,
    treePath: derivedTreePath(alignmentPath),
    treeIsExplicit: false,
  };
}
