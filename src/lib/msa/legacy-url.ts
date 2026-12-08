import { parsePathSegments } from "@/lib/services/workspace/path-utils";
import { safeDecode } from "@/lib/url";
import type { MappedPath } from "@/lib/views/legacy-redirect";

import { hasDotSegment, msaViewerLocation } from "./viewer-url";

// The `(.*)` group always participates (it is empty when nothing follows the view name), so `match[1]` is a string, never undefined.
const legacyMsaPattern = /^\/view\/(?:MSATree|MSAView)(?:\/|$)(.*)$/;

/**
 * Old BV-BRC `/view/MSATree/&alignType=…&path=…&treePath=…` links (and
 * `MSAView`, the same viewer without a tree). The legacy URL has no `?`: its
 * parameters sit in the pathname, so they are split on `&` first and decoded
 * after, which keeps a `%26` inside a workspace path intact. `alignType` is
 * dropped: the alphabet comes from the residues.
 *
 * The result is always under `/viewer/msa/`: `path` becomes encoded segments
 * after that literal prefix (a `//host` or `https://host` value turns into
 * ordinary segments), a path that is empty or holds a `.` or `..` segment maps
 * to nothing, and `treePath` only ever reaches the `?tree=` value (a `treePath`
 * with a dot segment also maps to nothing). A repeated
 * parameter keeps its first value, in the pathname and in the query alike.
 */
export function mapLegacyMsaPath(
  pathname: string,
  search: URLSearchParams,
): MappedPath | null {
  const match = legacyMsaPattern.exec(pathname);
  if (!match) return null;

  const params = new Map<string, string>();
  for (const part of match[1].split("&")) {
    const equals = part.indexOf("=");
    if (equals <= 0) continue;
    const name = part.slice(0, equals);
    // First value wins, as `URLSearchParams#get` does for the query form.
    if (!params.has(name)) params.set(name, safeDecode(part.slice(equals + 1)));
  }

  const alignmentPath = params.get("path") ?? search.get("path");
  if (!alignmentPath) return null;
  // A `..` segment survives encoding and the URL parser collapses it, which
  // would lift the target out of `/viewer/msa/` (or, in `?tree=`, the viewer's
  // read out of the preview route); a lone `.` is merely dropped. Both are
  // refused, in the path and the tree alike.
  if (parsePathSegments(alignmentPath).length === 0) return null;
  if (hasDotSegment(alignmentPath)) return null;

  const treePath = params.get("treePath") ?? search.get("treePath");
  if (treePath && hasDotSegment(treePath)) return null;
  return msaViewerLocation(alignmentPath, treePath);
}
