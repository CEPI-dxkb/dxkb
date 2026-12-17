import { readRouteParamSegments } from "@/lib/views/route-params";

export function viewerFileTitle(
  path: string[] | undefined,
  viewerName: string,
): string {
  // `generateMetadata` gets the param already decoded (`route-params.ts`).
  const fileName = readRouteParamSegments(path ?? [], "metadata")
    .filter(Boolean)
    .at(-1);
  return fileName ? `${fileName} | ${viewerName}` : viewerName;
}
