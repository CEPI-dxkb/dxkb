/**
 * A workspace page's browser-tab title (DXKBCORE-408): the folder being
 * browsed, then the kind of workspace ("Assemblies | Workspace | DXKB" once the
 * root template adds the site). `generateMetadata` receives route params
 * already decoded (`route-params.ts`), so the segments are used as given;
 * with no folder segment the title uses `fallback` ("Home").
 */
export function workspaceFolderTitle(
  segments: readonly (string | undefined)[],
  fallback: string,
  kind = "Workspace",
): string {
  const folder = segments
    .filter((segment): segment is string => !!segment && segment.trim() !== "")
    .at(-1);
  return `${folder ?? fallback} | ${kind}`;
}
