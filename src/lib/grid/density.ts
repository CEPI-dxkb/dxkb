export const gridDensities = ["compact", "comfortable"] as const;
export type GridDensity = (typeof gridDensities)[number];

/** Row height in pixels per density; the virtualizer and the row classes read the same numbers. */
export const gridRowHeightPx: Record<GridDensity, number> = {
  compact: 26,
  comfortable: 32,
};

/**
 * A FileTable's look: `grid` (the data grid: stripes, column rules, the density's row height) or
 * `files` (the Workspace file list: hairline rows at a fixed height). Not a third density: the
 * density preference is global and seeded from a cookie, so a Workspace-only value there would
 * reach the density menu and the cookie schema.
 */
export type FileTableLook = "grid" | "files";

/** The file list's row height, whatever the density preference says. */
export const filesRowHeightPx = 36;

/** A FileTable's row height in pixels: `files` is fixed, `grid` follows the density. */
export function fileTableRowHeightPx(
  look: FileTableLook,
  density: GridDensity,
): number {
  return look === "files" ? filesRowHeightPx : gridRowHeightPx[density];
}
